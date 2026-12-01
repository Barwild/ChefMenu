"""Real-time HTTP connectors for Irish supermarkets and external Apify/BasketWatch feeds.

All network calls enforce strict timeouts (4-5s) and degrade gracefully on
Cloudflare/WAF blocks, 403/429 responses, timeouts, DNS errors, or offline
environments without raising unhandled exceptions.
"""
from __future__ import annotations

import html
import json
import os
import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any, Iterable, Literal, Optional
from urllib.parse import quote_plus

import httpx

from app.catalog_ids import CANONICAL_INGREDIENTS, INGREDIENTS_BY_ID
from app.prices.cache import utc_now_iso
from app.prices.catalog_data import (
    CONNECTOR_SEARCH_TERMS,
    REFERENCE_CATALOG,
    STORE_IDS,
    STORE_META_SPECS,
    compute_unit_price,
)
from app.schemas import StoreId, StoreProductPrice

DEFAULT_TIMEOUT_SECONDS = 4.5
DEFAULT_CONNECT_TIMEOUT = 3.0
APIFY_ACTOR_TIMEOUT_SECONDS = 25.0
APIFY_ACTOR_DEFAULT_LIMIT = 400

DEFAULT_APIFY_ACTOR_SYNC_URL = (
    "https://api.apify.com/v2/acts/hawkish_gym~basketwatch-irish-grocery-data/run-sync-get-dataset-items"
)
DEFAULT_APIFY_DATASET_URL = (
    "https://api.apify.com/v2/acts/basketwatch~ireland-supermarkets-prices/runs/last/dataset/items"
)
DEFAULT_BASKETWATCH_API_URL = "https://api.basketwatch.ie/v1/prices"

DEFAULT_HEADERS: dict[str, str] = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-IE,en;q=0.9",
    "Cache-Control": "no-cache",
}

STORE_SEARCH_URLS: dict[StoreId, str] = {
    "tesco": "https://www.tesco.ie/groceries/en-IE/search?query={query}",
    "dunnes": "https://www.dunnesstoresgrocery.com/sm/delivery/rsid/258/results?q={query}",
    "supervalu": "https://shop.supervalu.ie/sm/delivery/rsid/5550/results?q={query}",
    "aldi": "https://groceries.aldi.ie/en-GB/Search?keywords={query}",
    "lidl": "https://www.lidl.ie/q/search?q={query}",
}

# Core Irish staples probed during direct live store refreshes to keep latency low
DEFAULT_DIRECT_PROBE_INGREDIENTS: tuple[str, ...] = (
    "leche",
    "huevos",
    "pechuga_pollo",
    "platano",
    "patata",
    "avena",
    "pan_integral",
    "arroz_basmati",
)

_WAF_MARKERS = (
    "cf-browser-verification",
    "just a moment...",
    "attention required! | cloudflare",
    "access denied",
    "request unsuccessful. incapsula",
    "perimeterx",
    "enable javascript and cookies to continue",
    "akamai ghost",
)

_STORE_ALIASES: dict[str, StoreId] = {
    "tesco": "tesco",
    "tesco ireland": "tesco",
    "tesco ie": "tesco",
    "tesco.ie": "tesco",
    "dunnes": "dunnes",
    "dunnes stores": "dunnes",
    "dunnesstores": "dunnes",
    "dunnesstoresgrocery": "dunnes",
    "supervalu": "supervalu",
    "super valu": "supervalu",
    "supervalu ireland": "supervalu",
    "supervalu.ie": "supervalu",
    "aldi": "aldi",
    "aldi ireland": "aldi",
    "aldi ie": "aldi",
    "aldi.ie": "aldi",
    "lidl": "lidl",
    "lidl ireland": "lidl",
    "lidl ie": "lidl",
    "lidl.ie": "lidl",
}


@dataclass
class ConnectorResult:
    store_id: StoreId
    items: list[StoreProductPrice] = field(default_factory=list)
    ok: bool = False
    blocked: bool = False
    message: str = ""
    error: Optional[str] = None


@dataclass
class ExternalConnectorResult:
    items_by_store: dict[StoreId, list[StoreProductPrice]] = field(default_factory=dict)
    provider_used: Optional[str] = None
    ok: bool = False
    message: str = ""
    error: Optional[str] = None


def _normalize_text(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text.lower())
    ascii_only = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    cleaned = re.sub(r"[^a-z0-9%\s]+", " ", ascii_only)
    return re.sub(r"\s+", " ", cleaned).strip()


def normalize_store_id(raw: Any) -> Optional[StoreId]:
    if not raw or not isinstance(raw, str):
        return None
    key = _normalize_text(raw.replace(".", " "))
    if key in _STORE_ALIASES:
        return _STORE_ALIASES[key]
    raw_low = raw.strip().lower()
    if raw_low in _STORE_ALIASES:
        return _STORE_ALIASES[raw_low]
    for alias, sid in _STORE_ALIASES.items():
        if alias in raw_low:
            return sid
    return None


def parse_price_eur(raw: Any) -> Optional[float]:
    """Parse EUR price from float, int, or string like '€2.49' / '2,49 €'."""
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, (int, float)):
        val = float(raw)
    elif isinstance(raw, str):
        cleaned = raw.strip().replace(",", ".")
        match = re.search(r"(\d+(?:\.\d{1,2})?)", cleaned)
        if not match:
            return None
        val = float(match.group(1))
    else:
        return None
    if val <= 0.05 or val > 120.0:
        return None
    return round(val, 2)


def parse_pack_size(
    text: str,
    expected_unit: Literal["g", "ml", "ud"],
) -> Optional[float]:
    """Extract normalized pack size (g, ml, or ud) from a grocery product title."""
    if not text:
        return None
    low = text.lower().replace(",", ".")

    if expected_unit == "g":
        # Multipack e.g. 4 x 145g, 4x160g
        mp = re.search(r"(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(kg|g|gr)\b", low)
        if mp:
            count = float(mp.group(1))
            amount = float(mp.group(2))
            unit = mp.group(3)
            total = count * amount * (1000.0 if unit == "kg" else 1.0)
            return round(total, 2) if total > 0 else None
        single = re.search(r"(\d+(?:\.\d+)?)\s*(kg|g|gr)\b", low)
        if single:
            amount = float(single.group(1))
            unit = single.group(2)
            total = amount * (1000.0 if unit == "kg" else 1.0)
            return round(total, 2) if total > 0 else None
        return None

    if expected_unit == "ml":
        mp = re.search(r"(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(ml|cl|l|lt|litre|litres|liter|liters)\b", low)
        if mp:
            count = float(mp.group(1))
            amount = float(mp.group(2))
            unit = mp.group(3)
            mult = 1000.0 if unit.startswith("l") else (10.0 if unit == "cl" else 1.0)
            total = count * amount * mult
            return round(total, 2) if total > 0 else None
        single = re.search(r"(\d+(?:\.\d+)?)\s*(ml|cl|l|lt|litre|litres|liter|liters)\b", low)
        if single:
            amount = float(single.group(1))
            unit = single.group(2)
            mult = 1000.0 if unit.startswith("l") else (10.0 if unit == "cl" else 1.0)
            total = amount * mult
            return round(total, 2) if total > 0 else None
        return None

    # expected_unit == "ud"
    pack_match = re.search(
        r"\b(\d+)\s*(?:pack|pk|eggs?|wraps?|bulbs?|cubes?|uds?|units?|pieces?|pcs?)\b",
        low,
    )
    if pack_match:
        val = float(pack_match.group(1))
        if 1 <= val <= 48:
            return val
    leading_count = re.search(r"(?:^|\s)(\d+)\s+(?:irish|free|medium|large|wholemeal|unwaxed)", low)
    if leading_count:
        val = float(leading_count.group(1))
        if 1 <= val <= 48:
            return val
    return None


def _build_match_index() -> list[tuple[str, str, int]]:
    """Build (ingredient_id, normalized_phrase, specificity_score) sorted by longest phrase first."""
    entries: list[tuple[str, str, int]] = []
    for meta in CANONICAL_INGREDIENTS:
        iid = meta.ingredient_id
        phrases = list(CONNECTOR_SEARCH_TERMS.get(iid, []))
        phrases.extend([meta.name_en, meta.name_es])
        seen: set[str] = set()
        for phrase in phrases:
            norm = _normalize_text(phrase)
            if norm and norm not in seen:
                seen.add(norm)
                entries.append((iid, norm, len(norm)))
    entries.sort(key=lambda item: item[2], reverse=True)
    return entries


_MATCH_INDEX: list[tuple[str, str, int]] = _build_match_index()


def match_ingredient_id(
    product_name: str,
    explicit_ingredient_id: Optional[str] = None,
) -> Optional[str]:
    """Match an external product name to a canonical ingredient_id."""
    if explicit_ingredient_id and explicit_ingredient_id in INGREDIENTS_BY_ID:
        return explicit_ingredient_id
    if not product_name:
        return None
    norm_name = _normalize_text(product_name)
    if not norm_name:
        return None

    # Exact phrase substring match (longest/most specific first)
    for iid, phrase, _ in _MATCH_INDEX:
        if re.search(rf"(?:^|\s){re.escape(phrase)}(?:$|\s)", norm_name):
            return iid

    # Fallback: all words of a multi-word phrase present in product_name
    name_tokens = set(norm_name.split())
    best_iid: Optional[str] = None
    best_score = 0
    for iid, phrase, length in _MATCH_INDEX:
        phrase_tokens = set(phrase.split())
        if len(phrase_tokens) >= 2 and phrase_tokens.issubset(name_tokens):
            score = len(phrase_tokens) * 100 + length
            if score > best_score:
                best_score = score
                best_iid = iid
    return best_iid


def build_validated_live_price(
    *,
    ingredient_id: str,
    store_id: StoreId,
    product_name: str,
    price_eur: float,
    brand: Optional[str] = None,
    pack_size: Optional[float] = None,
    pack_unit: Optional[str] = None,
    promo_price_eur: Optional[float] = None,
    loyalty_label: Optional[str] = None,
    product_url: Optional[str] = None,
    updated_at: Optional[str] = None,
) -> Optional[StoreProductPrice]:
    """Normalize and sanity-check a live product record against canonical catalog bounds."""
    if ingredient_id not in INGREDIENTS_BY_ID or store_id not in STORE_META_SPECS:
        return None
    meta = INGREDIENTS_BY_ID[ingredient_id]
    ref = REFERENCE_CATALOG[store_id][ingredient_id]

    parsed_price = parse_price_eur(price_eur)
    if parsed_price is None:
        return None

    parsed_promo = parse_price_eur(promo_price_eur) if promo_price_eur is not None else None
    if parsed_promo is not None and parsed_promo >= parsed_price:
        parsed_promo = None

    resolved_size: Optional[float] = None
    if pack_size is not None and pack_size > 0 and (pack_unit is None or pack_unit == meta.default_unit):
        resolved_size = float(pack_size)
    else:
        resolved_size = parse_pack_size(product_name, meta.default_unit)
    if resolved_size is None or resolved_size <= 0:
        resolved_size = ref.pack_size

    effective_price = parsed_promo if parsed_promo is not None else parsed_price
    unit_price_eur, unit_price_label = compute_unit_price(
        effective_price, resolved_size, meta.default_unit
    )

    # Sanity-check against reference unit price to reject banners / delivery fees / wrong packs
    if ref.unit_price_eur > 0:
        ratio = unit_price_eur / ref.unit_price_eur
        if ratio < 0.25 or ratio > 3.5:
            return None

    clean_name = html.unescape(product_name).strip()
    if not clean_name:
        clean_name = ref.product_name

    clean_brand = (brand or "").strip() or STORE_META_SPECS[store_id].name

    return StoreProductPrice(
        ingredient_id=ingredient_id,
        store_id=store_id,
        product_name=clean_name,
        brand=clean_brand,
        pack_size=round(resolved_size, 2),
        pack_unit=meta.default_unit,
        price_eur=parsed_price,
        promo_price_eur=parsed_promo,
        loyalty_label=loyalty_label,
        unit_price_eur=unit_price_eur,
        unit_price_label=unit_price_label,
        source="live",
        product_url=product_url or STORE_META_SPECS[store_id].website,
        updated_at=updated_at or utc_now_iso(),
    )


def _is_waf_blocked(status_code: int, body_text: str) -> bool:
    if status_code in (401, 403, 429, 503):
        return True
    sample = body_text[:4000].lower()
    return any(marker in sample for marker in _WAF_MARKERS)


def _extract_ld_json_products(obj: Any, out: list[dict[str, Any]]) -> None:
    if isinstance(obj, list):
        for entry in obj:
            _extract_ld_json_products(entry, out)
        return
    if not isinstance(obj, dict):
        return

    item_type = obj.get("@type")
    types = [item_type] if isinstance(item_type, str) else (item_type if isinstance(item_type, list) else [])
    types_low = {str(t).lower() for t in types}

    if "product" in types_low:
        offers = obj.get("offers")
        offer_list = offers if isinstance(offers, list) else ([offers] if isinstance(offers, dict) else [])
        price_val = None
        url_val = obj.get("url")
        for offer in offer_list:
            if not isinstance(offer, dict):
                continue
            currency = str(offer.get("priceCurrency") or "EUR").upper()
            if currency not in ("EUR", "€", ""):
                continue
            candidate_price = offer.get("price") or offer.get("lowPrice")
            if candidate_price is not None:
                price_val = candidate_price
                url_val = url_val or offer.get("url")
                break
        if obj.get("name") and price_val is not None:
            brand_obj = obj.get("brand")
            brand_name = brand_obj.get("name") if isinstance(brand_obj, dict) else brand_obj
            out.append(
                {
                    "name": str(obj.get("name")),
                    "price": price_val,
                    "brand": str(brand_name) if brand_name else None,
                    "url": str(url_val) if url_val else None,
                }
            )

    if "itemlist" in types_low and isinstance(obj.get("itemListElement"), list):
        for elem in obj["itemListElement"]:
            if isinstance(elem, dict) and "item" in elem:
                _extract_ld_json_products(elem["item"], out)
            else:
                _extract_ld_json_products(elem, out)

    if "@graph" in obj:
        _extract_ld_json_products(obj["@graph"], out)


def extract_products_from_json(payload: Any) -> list[dict[str, Any]]:
    """Extract normalized candidate product dictionaries from JSON payloads."""
    results: list[dict[str, Any]] = []

    def _walk(node: Any, depth: int = 0) -> None:
        if depth > 6:
            return
        if isinstance(node, list):
            for entry in node:
                _walk(entry, depth + 1)
            return
        if not isinstance(node, dict):
            return

        name = (
            node.get("product_name")
            or node.get("productName")
            or node.get("name")
            or node.get("title")
            or node.get("item_name")
        )
        raw_price = next(
            (
                node[k]
                for k in (
                    "price_eur",
                    "price",
                    "current_price",
                    "currentPrice",
                    "regular_price",
                    "regularPrice",
                )
                if node.get(k) is not None
            ),
            None,
        )
        if isinstance(raw_price, dict):
            raw_price = raw_price.get("value") or raw_price.get("amount") or raw_price.get("eur")

        if isinstance(name, str) and raw_price is not None:
            promo = (
                node.get("promo_price_eur")
                or node.get("promoPrice")
                or node.get("clubcard_price")
                or node.get("clubcardPrice")
                or node.get("offer_price")
                or node.get("offerPrice")
                or node.get("sale_price")
                or node.get("salePrice")
                or node.get("discount_price")
                or node.get("member_price")
            )
            brand = node.get("brand") or node.get("brandName")
            if isinstance(brand, dict):
                brand = brand.get("name")
            results.append(
                {
                    "ingredient_id": node.get("ingredient_id"),
                    "store": (
                        node.get("store_id")
                        or node.get("store")
                        or node.get("storeName")
                        or node.get("store_name")
                        or node.get("supermarket")
                        or node.get("retailer")
                        or node.get("shop")
                        or node.get("chain")
                    ),
                    "name": name,
                    "brand": str(brand) if brand else None,
                    "price": raw_price,
                    "promo_price": promo,
                    "loyalty_label": (
                        node.get("loyalty_label")
                        or node.get("promo_label")
                        or node.get("offer_label")
                        or node.get("promotion")
                        or node.get("promoText")
                    ),
                    "pack_size": (
                        node.get("pack_size")
                        or node.get("packSize")
                        or node.get("size")
                        or node.get("weight")
                        or node.get("volume")
                    ),
                    "pack_unit": node.get("pack_unit") or node.get("packUnit") or node.get("unit"),
                    "url": node.get("product_url") or node.get("productUrl") or node.get("url") or node.get("link"),
                    "updated_at": (
                        node.get("updated_at")
                        or node.get("updatedAt")
                        or node.get("scraped_at")
                        or node.get("scrapedAt")
                        or node.get("timestamp")
                    ),
                }
            )
            return

        for key in ("items", "products", "results", "data", "productItems", "props", "pageProps"):
            if key in node:
                _walk(node[key], depth + 1)

    _walk(payload)
    return results


def extract_products_from_html(html_text: str) -> list[dict[str, Any]]:
    """Safely extract product/price signals from LD+JSON, __NEXT_DATA__, or inline HTML."""
    candidates: list[dict[str, Any]] = []
    if not html_text:
        return candidates

    # 1. Embedded JSON-LD blocks
    ld_pattern = re.compile(
        r'<script[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
        re.IGNORECASE | re.DOTALL,
    )
    for match in ld_pattern.finditer(html_text):
        raw_block = match.group(1).strip()
        if not raw_block:
            continue
        try:
            parsed = json.loads(raw_block)
        except ValueError:
            continue
        _extract_ld_json_products(parsed, candidates)

    if candidates:
        return candidates

    # 2. Embedded __NEXT_DATA__ script payload
    next_match = re.search(
        r'<script[^>]*id=["\']__NEXT_DATA__["\'][^>]*>(.*?)</script>',
        html_text,
        re.IGNORECASE | re.DOTALL,
    )
    if next_match:
        try:
            next_json = json.loads(next_match.group(1).strip())
            candidates.extend(extract_products_from_json(next_json))
        except ValueError:
            pass

    if candidates:
        return candidates

    # 3. Lightweight embedded JSON product snippet pattern ("name": "...", "price": 1.29)
    snippet_pattern = re.compile(
        r'"(?:name|title)"\s*:\s*"([^"]{4,120})"[^{}]{0,240}"price"\s*:\s*"?€?(\d+\.\d{2})"?',
        re.IGNORECASE,
    )
    for m in snippet_pattern.finditer(html_text):
        candidates.append({"name": m.group(1), "price": m.group(2)})
        if len(candidates) >= 25:
            break

    return candidates


class DirectIrishStoreConnector:
    """Direct HTTP search/catalog connector for Irish supermarket websites.

    Gracefully short-circuits per-store when blocked by Cloudflare/WAF, rate-limited,
    timed out, or offline so callers can fall back cleanly to cache/reference data.
    """

    def __init__(
        self,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
        max_queries_per_store: int = len(DEFAULT_DIRECT_PROBE_INGREDIENTS),
        client: Optional[httpx.Client] = None,
    ) -> None:
        self.timeout_seconds = max(1.0, min(float(timeout_seconds), 5.0))
        self.max_queries_per_store = max(1, int(max_queries_per_store))
        self._injected_client = client

    def _get_client(self) -> tuple[httpx.Client, bool]:
        if self._injected_client is not None:
            return self._injected_client, False
        client = httpx.Client(
            timeout=httpx.Timeout(self.timeout_seconds, connect=min(DEFAULT_CONNECT_TIMEOUT, self.timeout_seconds)),
            headers=DEFAULT_HEADERS,
            follow_redirects=True,
        )
        return client, True

    def fetch_store_prices(
        self,
        store_id: StoreId,
        ingredient_ids: Optional[list[str]] = None,
    ) -> ConnectorResult:
        if store_id not in STORE_SEARCH_URLS:
            return ConnectorResult(
                store_id=store_id,
                ok=False,
                message=f"Unsupported store '{store_id}'",
                error="unsupported_store",
            )

        target_ids = list(ingredient_ids or DEFAULT_DIRECT_PROBE_INGREDIENTS)[: self.max_queries_per_store]
        url_template = STORE_SEARCH_URLS[store_id]
        matched: dict[str, StoreProductPrice] = {}
        client, owns_client = self._get_client()

        try:
            for iid in target_ids:
                if iid not in INGREDIENTS_BY_ID:
                    continue
                terms = CONNECTOR_SEARCH_TERMS.get(iid) or [INGREDIENTS_BY_ID[iid].name_en]
                query = quote_plus(terms[0])
                url = url_template.format(query=query)

                try:
                    response = client.get(url)
                except httpx.TimeoutException as exc:
                    return ConnectorResult(
                        store_id=store_id,
                        items=list(matched.values()),
                        ok=bool(matched),
                        blocked=True,
                        message=f"Timeout contacting {STORE_META_SPECS[store_id].name}; using fallback catalog.",
                        error=f"timeout: {exc}",
                    )
                except httpx.HTTPError as exc:
                    return ConnectorResult(
                        store_id=store_id,
                        items=list(matched.values()),
                        ok=bool(matched),
                        blocked=True,
                        message=f"Network unavailable for {STORE_META_SPECS[store_id].name}; using fallback catalog.",
                        error=f"http_error: {exc}",
                    )

                body_text = response.text or ""
                if _is_waf_blocked(response.status_code, body_text):
                    return ConnectorResult(
                        store_id=store_id,
                        items=list(matched.values()),
                        ok=bool(matched),
                        blocked=True,
                        message=(
                            f"{STORE_META_SPECS[store_id].name} blocked direct scraping "
                            f"(HTTP {response.status_code}); using cached/reference prices."
                        ),
                        error=f"waf_blocked_{response.status_code}",
                    )

                if response.status_code >= 400:
                    continue

                content_type = response.headers.get("content-type", "").lower()
                raw_candidates: list[dict[str, Any]] = []
                if "application/json" in content_type or body_text.lstrip().startswith(("{", "[")):
                    try:
                        raw_candidates = extract_products_from_json(response.json())
                    except ValueError:
                        raw_candidates = []
                else:
                    raw_candidates = extract_products_from_html(body_text)

                for cand in raw_candidates:
                    cand_name = str(cand.get("name") or "")
                    cand_iid = match_ingredient_id(cand_name, cand.get("ingredient_id"))
                    if cand_iid is None:
                        continue
                    # Prioritize exact requested ingredient or any valid canonical match
                    price_val = parse_price_eur(cand.get("price"))
                    if price_val is None:
                        continue
                    built = build_validated_live_price(
                        ingredient_id=cand_iid,
                        store_id=store_id,
                        product_name=cand_name,
                        brand=cand.get("brand"),
                        price_eur=price_val,
                        promo_price_eur=parse_price_eur(cand.get("promo_price")),
                        loyalty_label=cand.get("loyalty_label"),
                        pack_size=cand.get("pack_size"),
                        pack_unit=cand.get("pack_unit"),
                        product_url=cand.get("url") or url,
                    )
                    if built is not None and cand_iid not in matched:
                        matched[cand_iid] = built

            if matched:
                return ConnectorResult(
                    store_id=store_id,
                    items=list(matched.values()),
                    ok=True,
                    blocked=False,
                    message=f"Updated {len(matched)} live prices from {STORE_META_SPECS[store_id].name}.",
                )

            return ConnectorResult(
                store_id=store_id,
                items=[],
                ok=False,
                blocked=False,
                message=(
                    f"No parseable live product signals returned by {STORE_META_SPECS[store_id].name}; "
                    "using cached/reference prices."
                ),
            )
        except Exception as exc:  # Defensive guarantee: never crash refresh pipeline
            return ConnectorResult(
                store_id=store_id,
                items=list(matched.values()),
                ok=bool(matched),
                blocked=True,
                message=f"Direct connector error for {STORE_META_SPECS[store_id].name}; using fallback.",
                error=str(exc),
            )
        finally:
            if owns_client:
                client.close()


class BasketWatchApifyConnector:
    """Pluggable connector for BasketWatch Ireland API and Apify Actor / dataset runs."""

    def __init__(
        self,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
        apify_dataset_url: Optional[str] = None,
        apify_actor_url: Optional[str] = None,
        apify_dataset_id: Optional[str] = None,
        actor_timeout_seconds: float = APIFY_ACTOR_TIMEOUT_SECONDS,
        actor_limit: int = APIFY_ACTOR_DEFAULT_LIMIT,
        basketwatch_api_url: Optional[str] = None,
        client: Optional[httpx.Client] = None,
    ) -> None:
        self.timeout_seconds = max(1.0, min(float(timeout_seconds), 5.0))
        self.actor_timeout_seconds = max(1.0, float(actor_timeout_seconds))
        self.actor_limit = max(1, int(actor_limit))
        self._explicit_apify_dataset_url = apify_dataset_url
        self._explicit_apify_dataset_id = apify_dataset_id
        self.apify_actor_url = (
            apify_actor_url
            or os.environ.get("APIFY_ACTOR_URL")
            or DEFAULT_APIFY_ACTOR_SYNC_URL
        )
        self.apify_dataset_url = (
            apify_dataset_url
            or os.environ.get("APIFY_DATASET_URL")
            or DEFAULT_APIFY_DATASET_URL
        )
        self.basketwatch_api_url = (
            basketwatch_api_url
            or os.environ.get("BASKETWATCH_API_URL")
            or DEFAULT_BASKETWATCH_API_URL
        )
        self._injected_client = client

    def _get_client(self) -> tuple[httpx.Client, bool]:
        if self._injected_client is not None:
            return self._injected_client, False
        client = httpx.Client(
            timeout=httpx.Timeout(self.timeout_seconds, connect=min(DEFAULT_CONNECT_TIMEOUT, self.timeout_seconds)),
            headers={
                "Accept": "application/json",
                "User-Agent": "ChefMenu-Ireland/1.0",
            },
            follow_redirects=True,
        )
        return client, True

    def _resolve_apify_endpoint(self) -> tuple[str, str]:
        """Return (mode, url) for Apify: 'dataset' when explicit dataset configured, else 'actor'."""
        dataset_id = (
            self._explicit_apify_dataset_id
            or os.environ.get("APIFY_DATASET_ID", "").strip()
        )
        if dataset_id:
            return "dataset", f"https://api.apify.com/v2/datasets/{dataset_id}/items"

        explicit_url = (
            self._explicit_apify_dataset_url
            or os.environ.get("APIFY_DATASET_URL", "").strip()
        )
        if explicit_url:
            return "dataset", explicit_url

        return "actor", self.apify_actor_url

    def parse_payload(
        self,
        payload: Any,
        target_stores: Optional[Iterable[StoreId]] = None,
    ) -> dict[StoreId, list[StoreProductPrice]]:
        """Normalize an Apify or BasketWatch JSON payload into validated StoreProductPrice items."""
        allowed_stores = set(target_stores) if target_stores is not None else set(STORE_IDS)
        raw_items = extract_products_from_json(payload)
        deduped: dict[StoreId, dict[str, StoreProductPrice]] = {sid: {} for sid in allowed_stores}

        for item in raw_items:
            store_id = normalize_store_id(item.get("store"))
            if store_id is None or store_id not in allowed_stores:
                continue
            product_name = str(item.get("name") or "")
            ingredient_id = match_ingredient_id(product_name, item.get("ingredient_id"))
            if ingredient_id is None:
                continue
            price_val = parse_price_eur(item.get("price"))
            if price_val is None:
                continue

            expected_unit = INGREDIENTS_BY_ID[ingredient_id].default_unit
            raw_pack_size = item.get("pack_size")
            raw_pack_unit = item.get("pack_unit")
            normalized_unit: Optional[str] = None
            parsed_pack_size: Optional[float] = None

            if isinstance(raw_pack_unit, str) and raw_pack_unit.strip():
                u_low = raw_pack_unit.strip().lower()
                if u_low in ("g", "gr", "grams", "gram"):
                    normalized_unit = "g"
                elif u_low in ("kg", "kilogram", "kilograms"):
                    normalized_unit = "kg"
                elif u_low in ("ml", "millilitre", "millilitres", "milliliter", "milliliters"):
                    normalized_unit = "ml"
                elif u_low in ("cl",):
                    normalized_unit = "cl"
                elif u_low in ("l", "lt", "litre", "litres", "liter", "liters"):
                    normalized_unit = "l"
                elif u_low in ("ud", "unit", "units", "pack", "pk", "each", "ea", "pcs"):
                    normalized_unit = "ud"

            if isinstance(raw_pack_size, (int, float)) and raw_pack_size > 0:
                val = float(raw_pack_size)
                if normalized_unit == "kg" and expected_unit == "g":
                    parsed_pack_size = val * 1000.0
                    normalized_unit = "g"
                elif normalized_unit == "l" and expected_unit == "ml":
                    parsed_pack_size = val * 1000.0
                    normalized_unit = "ml"
                elif normalized_unit == "cl" and expected_unit == "ml":
                    parsed_pack_size = val * 10.0
                    normalized_unit = "ml"
                else:
                    parsed_pack_size = val
            elif isinstance(raw_pack_size, str):
                parsed_pack_size = parse_pack_size(raw_pack_size, expected_unit)
                if parsed_pack_size is not None:
                    normalized_unit = expected_unit

            built = build_validated_live_price(
                ingredient_id=ingredient_id,
                store_id=store_id,
                product_name=product_name,
                brand=item.get("brand"),
                price_eur=price_val,
                promo_price_eur=parse_price_eur(item.get("promo_price")),
                loyalty_label=item.get("loyalty_label"),
                pack_size=parsed_pack_size,
                pack_unit=normalized_unit,
                product_url=item.get("url"),
                updated_at=item.get("updated_at"),
            )
            if built is not None:
                deduped[store_id][ingredient_id] = built

        return {sid: list(items.values()) for sid, items in deduped.items() if items}

    def fetch_prices(
        self,
        *,
        apify_token: Optional[str] = None,
        basketwatch_api_key: Optional[str] = None,
        stores: Optional[list[StoreId]] = None,
    ) -> ExternalConnectorResult:
        effective_apify_token = (
            apify_token.strip()
            if apify_token is not None
            else os.environ.get("APIFY_TOKEN", "").strip()
        ) or None
        effective_bw_key = (
            basketwatch_api_key.strip()
            if basketwatch_api_key is not None
            else os.environ.get("BASKETWATCH_API_KEY", "").strip()
        ) or None

        if not effective_apify_token and not effective_bw_key:
            return ExternalConnectorResult(
                items_by_store={},
                ok=False,
                message="No external BasketWatch or Apify credentials configured.",
            )

        target_stores = stores or list(STORE_IDS)
        client, owns_client = self._get_client()
        errors: list[str] = []

        try:
            # 1. Try BasketWatch Ireland API first when key is present
            if effective_bw_key:
                try:
                    resp = client.get(
                        self.basketwatch_api_url,
                        params={"stores": ",".join(target_stores)},
                        headers={
                            "Authorization": f"Bearer {effective_bw_key}",
                            "X-API-Key": effective_bw_key,
                        },
                    )
                    if resp.status_code == 200:
                        parsed = self.parse_payload(resp.json(), target_stores=target_stores)
                        total = sum(len(v) for v in parsed.values())
                        if total > 0:
                            return ExternalConnectorResult(
                                items_by_store=parsed,
                                provider_used="basketwatch",
                                ok=True,
                                message=f"Ingested {total} live Ireland prices from BasketWatch API.",
                            )
                        errors.append("BasketWatch returned 0 matched items")
                    else:
                        errors.append(f"BasketWatch HTTP {resp.status_code}")
                except (httpx.HTTPError, ValueError) as exc:
                    errors.append(f"BasketWatch error: {exc}")

            # 2. Try Apify Actor (BasketWatch Ireland) or explicit Apify Dataset when token is present
            if effective_apify_token:
                mode, endpoint_url = self._resolve_apify_endpoint()
                try:
                    if mode == "actor":
                        actor_timeout = httpx.Timeout(
                            self.actor_timeout_seconds,
                            connect=min(5.0, self.actor_timeout_seconds),
                        )
                        resp = client.post(
                            endpoint_url,
                            params={
                                "token": effective_apify_token,
                                "limit": str(self.actor_limit),
                                "clean": "true",
                                "format": "json",
                            },
                            json={},
                            timeout=actor_timeout,
                        )
                    else:
                        resp = client.get(
                            endpoint_url,
                            params={
                                "token": effective_apify_token,
                                "clean": "true",
                                "format": "json",
                            },
                        )

                    if resp.status_code in (200, 201):
                        parsed = self.parse_payload(resp.json(), target_stores=target_stores)
                        total = sum(len(v) for v in parsed.values())
                        if total > 0:
                            label = (
                                "BasketWatch Ireland Apify Actor"
                                if mode == "actor"
                                else "Apify dataset"
                            )
                            return ExternalConnectorResult(
                                items_by_store=parsed,
                                provider_used="apify_actor" if mode == "actor" else "apify",
                                ok=True,
                                message=f"Ingested {total} live Ireland prices from {label}.",
                            )
                        errors.append(f"Apify {mode} returned 0 matched items")
                    else:
                        errors.append(f"Apify {mode} HTTP {resp.status_code}")
                except (httpx.HTTPError, ValueError) as exc:
                    errors.append(f"Apify {mode} error: {exc}")

            return ExternalConnectorResult(
                items_by_store={},
                ok=False,
                message="External price provider unavailable: " + "; ".join(errors),
                error="; ".join(errors),
            )
        except Exception as exc:
            return ExternalConnectorResult(
                items_by_store={},
                ok=False,
                message=f"External provider unexpected error: {exc}",
                error=str(exc),
            )
        finally:
            if owns_client:
                client.close()
