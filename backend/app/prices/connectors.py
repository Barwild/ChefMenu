"""Zero-cost real-time HTTP connectors for European supermarkets & Open Prices.

Includes:
1. MercadonaDirectConnector: Free public JSON API (`tienda.mercadona.es/api/categories/`).
2. ConsumDirectConnector: Free public JSON API (`tienda.consum.es/api/rest/V1.0/catalog/product`).
3. OpenPricesConnector: Free Open Food Facts Open Prices API (`prices.openfoodfacts.org/api/v1/prices`)
   covering crowd-verified receipt & shelf prices across IE, ES, GB, PT, FR, DE, IT.
4. DirectStoreWebConnector (`DirectIrishStoreConnector`): Direct store search HTML/JSON
   connector across all 7 countries parsing Schema.org LD+JSON / __NEXT_DATA__ safely.
5. BasketWatchApifyConnector: Strictly optional external connector (only used if user
   explicitly configures an Apify token or BasketWatch key).

All network calls enforce strict timeouts (4-4.5s) and degrade gracefully on
Cloudflare/WAF blocks, 403/429 responses, timeouts, DNS errors, or offline
environments without raising unhandled exceptions or bypassing anti-bot gates.
"""
from __future__ import annotations

import html
import json
import os
import re
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Any, Iterable, Literal, Optional
from urllib.parse import quote_plus

import httpx

from app.catalog_ids import CANONICAL_INGREDIENTS, INGREDIENTS_BY_ID
from app.prices.cache import utc_now_iso
from app.prices.catalog_data import (
    ALL_EUROPE_STORE_IDS,
    CONNECTOR_SEARCH_TERMS,
    COUNTRIES_META,
    EUROPE_SEARCH_TERMS,
    REFERENCE_CATALOG,
    STORE_IDS,
    STORE_META_SPECS,
    compute_unit_price,
)
from app.schemas import CountryCode, StoreId, StoreProductPrice

DEFAULT_TIMEOUT_SECONDS = 4.0
DEFAULT_CONNECT_TIMEOUT = 2.5
APIFY_ACTOR_TIMEOUT_SECONDS = 25.0
APIFY_ACTOR_DEFAULT_LIMIT = 400

MERCADONA_CATEGORIES_URL = "https://tienda.mercadona.es/api/categories/"
CONSUM_SEARCH_URL = "https://tienda.consum.es/api/rest/V1.0/catalog/product"
CARREFOUR_EMPATHY_URL = "https://api.empathy.co/search/v1/query/carrefour/search"
OPEN_PRICES_API_URL = "https://prices.openfoodfacts.org/api/v1/prices"
OPEN_PRICES_LOCATIONS_URL = "https://prices.openfoodfacts.org/api/v1/locations"

# High-yield Mercadona grocery subcategory IDs (~16 core food aisles for fast live fetch)
MERCADONA_DEFAULT_SUBCATEGORY_IDS: tuple[int, ...] = (
    27, 29,           # Fruta y verdura
    31, 32,           # Pescado y marisco
    38, 42,           # Carne (pollo, vacuno/cerdo)
    52,               # Quesos
    59, 78,           # Panaderia y cereales/avena
    72, 77,           # Leche y huevos
    112, 118, 120, 121,  # Aceite, arroz, pasta, legumbres
    122,              # Conservas de pescado
)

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
    "Accept-Language": "en-IE,en-GB;q=0.9,es-ES;q=0.8,en;q=0.7",
    "Cache-Control": "no-cache",
}

STORE_SEARCH_URLS: dict[StoreId, str] = {
    # IE — Irlanda
    "tesco": "https://www.tesco.ie/groceries/en-IE/search?query={query}",
    "dunnes": "https://www.dunnesstoresgrocery.com/sm/delivery/rsid/258/results?q={query}",
    "supervalu": "https://shop.supervalu.ie/sm/delivery/rsid/5550/results?q={query}",
    "aldi": "https://groceries.aldi.ie/en-GB/Search?keywords={query}",
    "lidl": "https://www.lidl.ie/q/search?q={query}",
    "marks_spencer_ie": "https://www.marksandspencer.com/ie/MSFindItemsByKeyword?searchTerm={query}",
    "eurospar_ie": "https://www.eurospar.ie/?s={query}",
    # ES — España
    "mercadona": "https://tienda.mercadona.es/api/categories/?lang=es",
    "consum": "https://tienda.consum.es/api/rest/V1.0/catalog/product?q={query}&limit=5",
    "carrefour_es": "https://www.carrefour.es/supermercado/?q={query}",
    "lidl_es": "https://www.lidl.es/es/busqueda?query={query}",
    "aldi_es": "https://www.aldi.es/busqueda.html?query={query}",
    "dia": "https://www.dia.es/search?q={query}",
    "alcampo": "https://www.compraonline.alcampo.es/search?q={query}",
    "eroski": "https://supermercado.eroski.es/es/search/results/?q={query}",
    "el_corte_ingles": "https://www.elcorteingles.es/supermercado/buscar/?term={query}",
    # GB — Reino Unido
    "tesco_uk": "https://www.tesco.com/groceries/en-GB/search?query={query}",
    "sainsburys": "https://www.sainsburys.co.uk/gol-ui/SearchResults/{query}",
    "asda": "https://groceries.asda.com/search/{query}",
    "morrisons": "https://groceries.morrisons.com/search?q={query}",
    "aldi_uk": "https://groceries.aldi.co.uk/en-GB/Search?keywords={query}",
    "lidl_uk": "https://www.lidl.co.uk/q/search?q={query}",
    "waitrose": "https://www.waitrose.com/ecom/shop/search?searchTerm={query}",
    "marks_spencer_uk": "https://www.ocado.com/search?entry={query}",
    # PT — Portugal
    "continente": "https://www.continente.pt/pesquisa/?q={query}",
    "pingo_doce": "https://www.pingodoce.pt/on/demandware.store/Sites-pingo-doce-Site/pt_PT/Search-Show?q={query}",
    "mercadona_pt": "https://www.mercadona.pt/pt/atualidade?q={query}",
    "lidl_pt": "https://www.lidl.pt/q/search?q={query}",
    "aldi_pt": "https://www.aldi.pt/procurar.html?query={query}",
    "auchan_pt": "https://www.auchan.pt/pt/pesquisa?q={query}",
    "intermarche_pt": "https://lojaonline.intermarche.pt/pesquisa?q={query}",
    # FR — Francia
    "leclerc": "https://www.e.leclerc/recherche?q={query}",
    "carrefour_fr": "https://www.carrefour.fr/s?q={query}",
    "intermarche_fr": "https://www.intermarche.com/recherche/{query}",
    "auchan_fr": "https://www.auchan.fr/recherche?text={query}",
    "systeme_u": "https://www.coursesu.com/on/demandware.store/Sites-DigitalU-Site/fr_FR/Search-Show?q={query}",
    "lidl_fr": "https://www.lidl.fr/q/search?q={query}",
    "aldi_fr": "https://www.aldi.fr/recherche.html?query={query}",
    # DE — Alemania
    "rewe": "https://shop.rewe.de/productList?search={query}",
    "edeka": "https://www.edeka24.de/index.php?cl=search&searchparam={query}",
    "aldi_de": "https://www.aldi-sued.de/de/suche.html?query={query}",
    "lidl_de": "https://www.lidl.de/q/search?q={query}",
    "kaufland": "https://www.kaufland.de/item/search/?search_value={query}",
    "penny": "https://www.penny.de/suche?q={query}",
    "netto": "https://www.netto-online.de/intershop/web/WFS/Plus-NettoDE-Site/de_DE/-/EUR/ViewParametricSearch-SimpleOfferSearch?SearchTerm={query}",
    # IT — Italia
    "conad": "https://spesaonline.conad.it/ricerca?q={query}",
    "coop_it": "https://www.easycoop.com/catalogsearch/result/?q={query}",
    "esselunga": "https://spesaonline.esselunga.it/commerce/nav/supermercato/store/ricerca/{query}",
    "eurospin": "https://www.eurospin.it/?s={query}",
    "carrefour_it": "https://www.carrefour.it/spesa-online/ricerca?q={query}",
    "lidl_it": "https://www.lidl.it/q/search?q={query}",
    "aldi_it": "https://www.aldi.it/it/ricerca.html?query={query}",
}

# Core staples probed during direct live store refreshes to keep latency low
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
    "datadome",
)

# Country-specific aliases for multi-country chains (Lidl, Aldi, Tesco, Carrefour, Mercadona, Auchan, Intermarché, M&S)
_MULTI_COUNTRY_CHAIN_BY_COUNTRY: dict[str, dict[CountryCode, StoreId]] = {
    "lidl": {
        "IE": "lidl",
        "ES": "lidl_es",
        "GB": "lidl_uk",
        "PT": "lidl_pt",
        "FR": "lidl_fr",
        "DE": "lidl_de",
        "IT": "lidl_it",
    },
    "aldi": {
        "IE": "aldi",
        "ES": "aldi_es",
        "GB": "aldi_uk",
        "PT": "aldi_pt",
        "FR": "aldi_fr",
        "DE": "aldi_de",
        "IT": "aldi_it",
    },
    "tesco": {
        "IE": "tesco",
        "GB": "tesco_uk",
    },
    "carrefour": {
        "ES": "carrefour_es",
        "FR": "carrefour_fr",
        "IT": "carrefour_it",
    },
    "mercadona": {
        "ES": "mercadona",
        "PT": "mercadona_pt",
    },
    "auchan": {
        "PT": "auchan_pt",
        "FR": "auchan_fr",
        "ES": "alcampo",
    },
    "intermarche": {
        "PT": "intermarche_pt",
        "FR": "intermarche_fr",
    },
    "marks spencer": {
        "IE": "marks_spencer_ie",
        "GB": "marks_spencer_uk",
    },
    "m s": {
        "IE": "marks_spencer_ie",
        "GB": "marks_spencer_uk",
    },
}

_STORE_ALIASES: dict[str, StoreId] = {
    # Exact store_ids
    **{sid: sid for sid in ALL_EUROPE_STORE_IDS},
    # IE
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
    "aldi ireland": "aldi",
    "aldi ie": "aldi",
    "aldi.ie": "aldi",
    "lidl ireland": "lidl",
    "lidl ie": "lidl",
    "lidl.ie": "lidl",
    "eurospar": "eurospar_ie",
    "eurospar ireland": "eurospar_ie",
    "m&s ireland": "marks_spencer_ie",
    # ES
    "mercadona": "mercadona",
    "mercadona espana": "mercadona",
    "carrefour espana": "carrefour_es",
    "carrefour.es": "carrefour_es",
    "lidl espana": "lidl_es",
    "aldi espana": "aldi_es",
    "consum": "consum",
    "supermercados consum": "consum",
    "dia": "dia",
    "supermercados dia": "dia",
    "alcampo": "alcampo",
    "eroski": "eroski",
    "el corte ingles": "el_corte_ingles",
    "hipercor": "el_corte_ingles",
    "supercor": "el_corte_ingles",
    # GB
    "tesco uk": "tesco_uk",
    "tesco express": "tesco_uk",
    "tesco extra": "tesco_uk",
    "tesco.com": "tesco_uk",
    "sainsbury": "sainsburys",
    "sainsburys": "sainsburys",
    "sainsbury s": "sainsburys",
    "asda": "asda",
    "morrisons": "morrisons",
    "aldi uk": "aldi_uk",
    "lidl gb": "lidl_uk",
    "lidl uk": "lidl_uk",
    "waitrose": "waitrose",
    "waitrose & partners": "waitrose",
    "marks & spencer": "marks_spencer_uk",
    "m&s food": "marks_spencer_uk",
    # PT
    "continente": "continente",
    "continente modelo": "continente",
    "continente bom dia": "continente",
    "pingo doce": "pingo_doce",
    "mercadona portugal": "mercadona_pt",
    "lidl portugal": "lidl_pt",
    "aldi portugal": "aldi_pt",
    "auchan portugal": "auchan_pt",
    "intermarche portugal": "intermarche_pt",
    # FR
    "leclerc": "leclerc",
    "e leclerc": "leclerc",
    "e.leclerc": "leclerc",
    "carrefour france": "carrefour_fr",
    "carrefour market": "carrefour_fr",
    "carrefour city": "carrefour_fr",
    "intermarche": "intermarche_fr",
    "intermarche super": "intermarche_fr",
    "auchan france": "auchan_fr",
    "auchan supermarche": "auchan_fr",
    "systeme u": "systeme_u",
    "super u": "systeme_u",
    "hyper u": "systeme_u",
    "u express": "systeme_u",
    "cooperative u": "systeme_u",
    "lidl france": "lidl_fr",
    "aldi france": "aldi_fr",
    # DE
    "rewe": "rewe",
    "rewe city": "rewe",
    "rewe center": "rewe",
    "edeka": "edeka",
    "edeka center": "edeka",
    "e center": "edeka",
    "aldi sud": "aldi_de",
    "aldi nord": "aldi_de",
    "aldi sued": "aldi_de",
    "aldi deutschland": "aldi_de",
    "lidl deutschland": "lidl_de",
    "kaufland": "kaufland",
    "penny": "penny",
    "penny markt": "penny",
    "netto": "netto",
    "netto marken discount": "netto",
    # IT
    "conad": "conad",
    "conad city": "conad",
    "spazio conad": "conad",
    "coop": "coop_it",
    "coop italia": "coop_it",
    "ipercoop": "coop_it",
    "unicoop": "coop_it",
    "esselunga": "esselunga",
    "eurospin": "eurospin",
    "carrefour italia": "carrefour_it",
    "lidl italia": "lidl_it",
    "aldi italia": "aldi_it",
    # Default IE fallbacks when no country is supplied
    "tesco": "tesco",
    "aldi": "aldi",
    "lidl": "lidl",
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
    cleaned = re.sub(r"[^a-z0-9%\s_]+", " ", ascii_only)
    return re.sub(r"\s+", " ", cleaned).strip()


def normalize_store_id(raw: Any, country_code: Optional[CountryCode] = None) -> Optional[StoreId]:
    """Resolve an external store/chain label to a canonical StoreId, respecting country when given."""
    if not raw or not isinstance(raw, str):
        return None
    raw_clean = raw.strip()
    if raw_clean in ALL_EUROPE_STORE_IDS:
        if country_code is None or STORE_META_SPECS[raw_clean].country_code == country_code:
            return raw_clean

    key = _normalize_text(raw_clean.replace(".", " ").replace("&", " ").replace("-", " "))

    if country_code is not None:
        for chain_prefix, country_map in _MULTI_COUNTRY_CHAIN_BY_COUNTRY.items():
            if country_code in country_map and (
                key == chain_prefix or key.startswith(f"{chain_prefix} ") or f" {chain_prefix}" in key
            ):
                return country_map[country_code]

    if key in _STORE_ALIASES:
        sid = _STORE_ALIASES[key]
        if country_code is None or STORE_META_SPECS[sid].country_code == country_code:
            return sid

    raw_low = raw_clean.lower()
    if raw_low in _STORE_ALIASES:
        sid = _STORE_ALIASES[raw_low]
        if country_code is None or STORE_META_SPECS[sid].country_code == country_code:
            return sid

    # Longest-alias substring fallback
    for alias, sid in sorted(_STORE_ALIASES.items(), key=lambda kv: len(kv[0]), reverse=True):
        if len(alias) >= 3 and re.search(rf"(?:^|\W){re.escape(alias)}(?:$|\W)", key):
            if country_code is None or STORE_META_SPECS[sid].country_code == country_code:
                return sid

    return None


def parse_price_eur(raw: Any) -> Optional[float]:
    """Parse retail price (EUR € or GBP £) from float, int, or string like '€2.49' / '£1.95' / '2,49 €'."""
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
        mp = re.search(r"(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(ml|cl|l|lt|litre|litres|liter|liters|litro|litros)\b", low)
        if mp:
            count = float(mp.group(1))
            amount = float(mp.group(2))
            unit = mp.group(3)
            mult = 1000.0 if unit.startswith("l") else (10.0 if unit == "cl" else 1.0)
            total = count * amount * mult
            return round(total, 2) if total > 0 else None
        single = re.search(r"(\d+(?:\.\d+)?)\s*(ml|cl|l|lt|litre|litres|liter|liters|litro|litros)\b", low)
        if single:
            amount = float(single.group(1))
            unit = single.group(2)
            mult = 1000.0 if unit.startswith("l") else (10.0 if unit == "cl" else 1.0)
            total = amount * mult
            return round(total, 2) if total > 0 else None
        return None

    # expected_unit == "ud"
    pack_match = re.search(
        r"\b(\d+)\s*(?:pack|pk|eggs?|huevos?|ovos?|oeufs?|eier|uova|wraps?|bulbs?|cabezas?|dientes?|cubes?|pastillas?|uds?|unidades?|units?|pieces?|pcs?|pz|er)\b",
        low,
    )
    if pack_match:
        val = float(pack_match.group(1))
        if 1 <= val <= 48:
            return val
    leading_count = re.search(
        r"(?:^|\s)(\d+)\s+(?:irish|british|free|medium|large|wholemeal|unwaxed|huevos|ovos|oeufs)",
        low,
    )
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
        phrases.extend(EUROPE_SEARCH_TERMS.get(iid, []))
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

# Words indicating processed snacks/desserts/flavoured items to avoid false positives on raw staples
_PROCESSED_NOISE_WORDS = frozenset(
    {
        "chocolate",
        "choco",
        "galleta",
        "galletas",
        "biscuit",
        "biscuits",
        "chips",
        "helado",
        "ice",
        "batido",
        "pizza",
        "croquetas",
        "empanadilla",
        "perro",
        "gato",
        "champu",
        "corporal",
        "facial",
    }
)


def match_ingredient_id(
    product_name: str,
    explicit_ingredient_id: Optional[str] = None,
) -> Optional[str]:
    """Match an external European supermarket product name to a canonical ingredient_id."""
    if explicit_ingredient_id and explicit_ingredient_id in INGREDIENTS_BY_ID:
        return explicit_ingredient_id
    if not product_name:
        return None
    norm_name = _normalize_text(product_name)
    if not norm_name:
        return None

    name_tokens = set(norm_name.split())
    if name_tokens.intersection(_PROCESSED_NOISE_WORDS):
        return None

    # Exact phrase substring match (longest/most specific first)
    for iid, phrase, _ in _MATCH_INDEX:
        if re.search(rf"(?:^|\s){re.escape(phrase)}(?:$|\s)", norm_name):
            return iid

    # Fallback: all words of a multi-word phrase present in product_name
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
    spec = STORE_META_SPECS[store_id]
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
        effective_price,
        resolved_size,
        meta.default_unit,
        currency_symbol=spec.currency_symbol,
    )

    # Sanity-check against reference unit price to reject banners / delivery fees / wrong packs
    if ref.unit_price_eur > 0:
        ratio = unit_price_eur / ref.unit_price_eur
        if ratio < 0.25 or ratio > 3.5:
            return None

    clean_name = html.unescape(product_name).strip()
    if not clean_name:
        clean_name = ref.product_name

    clean_brand = (brand or "").strip() or spec.name

    return StoreProductPrice(
        ingredient_id=ingredient_id,
        store_id=store_id,
        country_code=spec.country_code,
        currency_symbol=spec.currency_symbol,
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
        product_url=product_url or spec.website,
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
            if currency not in ("EUR", "€", "GBP", "£", ""):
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
        if depth > 7:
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
            or node.get("display_name")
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
        if raw_price is None and isinstance(node.get("price_instructions"), dict):
            raw_price = node["price_instructions"].get("unit_price")

        if isinstance(raw_price, dict):
            raw_price = (
                raw_price.get("value")
                or raw_price.get("amount")
                or raw_price.get("eur")
                or raw_price.get("gbp")
            )

        if isinstance(name, str) and raw_price is not None:
            promo = (
                node.get("promo_price_eur")
                or node.get("promoPrice")
                or node.get("clubcard_price")
                or node.get("clubcardPrice")
                or node.get("nectar_price")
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
                    "url": (
                        node.get("product_url")
                        or node.get("productUrl")
                        or node.get("share_url")
                        or node.get("url")
                        or node.get("link")
                    ),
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

        for key in (
            "items",
            "products",
            "results",
            "categories",
            "data",
            "productItems",
            "props",
            "pageProps",
        ):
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
        r'"(?:name|title|display_name)"\s*:\s*"([^"]{4,120})"[^{}]{0,240}"price"\s*:\s*"?[€£]?(\d+\.\d{2})"?',
        re.IGNORECASE,
    )
    for m in snippet_pattern.finditer(html_text):
        candidates.append({"name": m.group(1), "price": m.group(2)})
        if len(candidates) >= 25:
            break

    return candidates


def _convert_size_unit(
    raw_size: Any,
    raw_unit: Any,
    expected_unit: Literal["g", "ml", "ud"],
) -> tuple[Optional[float], Optional[str]]:
    """Normalize size + unit (e.g. 1.5 + 'l' -> 1500.0, 'ml') to canonical pack unit."""
    if not isinstance(raw_size, (int, float, str)):
        return None, None
    try:
        val = float(str(raw_size).replace(",", "."))
    except ValueError:
        return None, None
    if val <= 0:
        return None, None

    u = str(raw_unit or "").strip().lower()
    if expected_unit == "g":
        if u in ("kg", "kilo", "kilos", "kilogram", "kilograms"):
            return round(val * 1000.0, 2), "g"
        if u in ("g", "gr", "gram", "grams", "gramos"):
            return round(val, 2), "g"
    elif expected_unit == "ml":
        if u in ("l", "lt", "litre", "litres", "liter", "liters", "litro", "litros"):
            return round(val * 1000.0, 2), "ml"
        if u == "cl":
            return round(val * 10.0, 2), "ml"
        if u in ("ml", "millilitre", "millilitres", "mililitros"):
            return round(val, 2), "ml"
    elif expected_unit == "ud":
        if u in ("ud", "uds", "unidad", "unidades", "unit", "units", "pack", "pk", "pcs", "docena"):
            mult = 12.0 if u == "docena" else 1.0
            total = val * mult
            if 1 <= total <= 48:
                return round(total, 2), "ud"
    return None, None


class MercadonaDirectConnector:
    """Zero-cost direct public JSON connector for Mercadona Spain (`tienda.mercadona.es/api/categories/`)."""

    def __init__(
        self,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
        subcategory_ids: Iterable[int] = MERCADONA_DEFAULT_SUBCATEGORY_IDS,
        max_subcategories: int = 56,
        client: Optional[httpx.Client] = None,
    ) -> None:
        self.timeout_seconds = max(1.0, min(float(timeout_seconds), 5.0))
        self.subcategory_ids = tuple(subcategory_ids)[: max(1, int(max_subcategories))]
        self._injected_client = client

    def _get_client(self) -> tuple[httpx.Client, bool]:
        if self._injected_client is not None:
            return self._injected_client, False
        client = httpx.Client(
            timeout=httpx.Timeout(self.timeout_seconds, connect=min(DEFAULT_CONNECT_TIMEOUT, self.timeout_seconds)),
            headers={
                "User-Agent": DEFAULT_HEADERS["User-Agent"],
                "Accept": "application/json",
                "Accept-Language": "es-ES,es;q=0.9",
            },
            follow_redirects=True,
        )
        return client, True

    def parse_mercadona_payload(self, payload: Any) -> dict[str, StoreProductPrice]:
        matched: dict[str, StoreProductPrice] = {}

        def _visit(node: Any) -> None:
            if isinstance(node, list):
                for item in node:
                    _visit(item)
                return
            if not isinstance(node, dict):
                return

            pi = node.get("price_instructions")
            disp_name = node.get("display_name") or node.get("name")
            if isinstance(pi, dict) and isinstance(disp_name, str) and pi.get("unit_price") is not None:
                iid = match_ingredient_id(disp_name, node.get("ingredient_id"))
                if iid and iid not in matched:
                    unit_price_val = parse_price_eur(pi.get("unit_price"))
                    prev_price_val = parse_price_eur(pi.get("previous_unit_price"))
                    if unit_price_val is not None:
                        if prev_price_val is not None and prev_price_val > unit_price_val:
                            base_price = prev_price_val
                            promo_price: Optional[float] = unit_price_val
                            badge: Optional[str] = "Bajada de precio"
                        else:
                            base_price = unit_price_val
                            promo_price = None
                            badge = None

                        expected_unit = INGREDIENTS_BY_ID[iid].default_unit
                        raw_size = pi.get("unit_size") or pi.get("total_units") or pi.get("pack_size")
                        raw_fmt = pi.get("size_format") or pi.get("unit_name")
                        pack_sz, pack_un = _convert_size_unit(raw_size, raw_fmt, expected_unit)
                        brand = "Hacendado" if "hacendado" in disp_name.lower() else "Mercadona"

                        built = build_validated_live_price(
                            ingredient_id=iid,
                            store_id="mercadona",
                            product_name=disp_name,
                            brand=brand,
                            price_eur=base_price,
                            promo_price_eur=promo_price,
                            loyalty_label=badge,
                            pack_size=pack_sz,
                            pack_unit=pack_un,
                            product_url=node.get("share_url") or "https://tienda.mercadona.es",
                        )
                        if built is not None:
                            matched[iid] = built
                return

            for k in ("results", "categories", "products", "items", "data"):
                if k in node:
                    _visit(node[k])

        _visit(payload)
        return matched

    def fetch_prices(self) -> ConnectorResult:
        client, owns_client = self._get_client()
        matched: dict[str, StoreProductPrice] = {}
        try:
            root_resp = client.get(f"{MERCADONA_CATEGORIES_URL}?lang=es")
            if _is_waf_blocked(root_resp.status_code, root_resp.text or ""):
                return ConnectorResult(
                    store_id="mercadona",
                    ok=False,
                    blocked=True,
                    message=f"Mercadona API devolvió HTTP {root_resp.status_code}; usando catálogo de referencia.",
                    error=f"http_{root_resp.status_code}",
                )

            available_sub_ids: set[int] = set()
            if root_resp.status_code == 200:
                root_json = root_resp.json()
                matched.update(self.parse_mercadona_payload(root_json))
                if isinstance(root_json, dict):
                    for top_cat in root_json.get("results", []):
                        if isinstance(top_cat, dict):
                            for sub in top_cat.get("categories", []):
                                if isinstance(sub, dict) and isinstance(sub.get("id"), int):
                                    available_sub_ids.add(sub["id"])

            sub_ids_to_query = [
                sid for sid in self.subcategory_ids if (not available_sub_ids or sid in available_sub_ids)
            ]
            if self._injected_client is not None or len(sub_ids_to_query) <= 1:
                for sub_id in sub_ids_to_query:
                    try:
                        sub_resp = client.get(f"{MERCADONA_CATEGORIES_URL}{sub_id}/?lang=es")
                        if sub_resp.status_code == 200:
                            for iid, price_obj in self.parse_mercadona_payload(sub_resp.json()).items():
                                matched.setdefault(iid, price_obj)
                    except (httpx.HTTPError, ValueError):
                        continue
            else:
                def _fetch_sub(sub_id: int) -> dict[str, StoreProductPrice]:
                    try:
                        with httpx.Client(
                            timeout=httpx.Timeout(self.timeout_seconds, connect=min(DEFAULT_CONNECT_TIMEOUT, self.timeout_seconds)),
                            headers={
                                "User-Agent": DEFAULT_HEADERS["User-Agent"],
                                "Accept": "application/json",
                                "Accept-Language": "es-ES,es;q=0.9",
                            },
                            follow_redirects=True,
                        ) as tclient:
                            sub_resp = tclient.get(f"{MERCADONA_CATEGORIES_URL}{sub_id}/?lang=es")
                            if sub_resp.status_code == 200:
                                return self.parse_mercadona_payload(sub_resp.json())
                    except (httpx.HTTPError, ValueError):
                        pass
                    return {}

                with ThreadPoolExecutor(max_workers=6) as pool:
                    for sub_matched in pool.map(_fetch_sub, sub_ids_to_query):
                        for iid, price_obj in sub_matched.items():
                            matched.setdefault(iid, price_obj)

            if matched:
                return ConnectorResult(
                    store_id="mercadona",
                    items=list(matched.values()),
                    ok=True,
                    blocked=False,
                    message=f"Actualizados {len(matched)} precios en vivo desde la API pública de Mercadona.",
                )
            return ConnectorResult(
                store_id="mercadona",
                items=[],
                ok=False,
                blocked=False,
                message="Sin coincidencias directas en Mercadona; usando catálogo de referencia.",
            )
        except Exception as exc:
            return ConnectorResult(
                store_id="mercadona",
                items=list(matched.values()),
                ok=bool(matched),
                blocked=True,
                message="Error de red consultando Mercadona; usando catálogo de referencia.",
                error=str(exc),
            )
        finally:
            if owns_client:
                client.close()


class ConsumDirectConnector:
    """Zero-cost direct public JSON connector for Consum Spain (`tienda.consum.es/api/rest/V1.0/catalog/product`)."""

    DEFAULT_QUERIES: tuple[tuple[str, str], ...] = (
        ("leche", "leche semidesnatada"),
        ("huevos", "huevos camperos"),
        ("pechuga_pollo", "pechuga de pollo"),
        ("platano", "platano"),
        ("arroz_basmati", "arroz basmati"),
        ("aceite_oliva", "aceite de oliva virgen extra"),
        ("garbanzos", "garbanzo cocido"),
        ("avena", "copos de avena"),
        ("salmon", "salmon"),
        ("atun_lata", "atun claro"),
        ("tomate", "tomate"),
        ("patata", "patata"),
        ("cebolla", "cebolla"),
        ("pan_integral", "pan integral"),
        ("yogur_griego", "yogur griego"),
        ("queso_fresco", "queso fresco"),
        ("pasta_integral", "pasta integral"),
        ("lentejas", "lentejas"),
        ("manzana", "manzana"),
        ("espinacas", "espinacas"),
    )

    def __init__(
        self,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
        max_queries: int = 12,
        client: Optional[httpx.Client] = None,
    ) -> None:
        self.timeout_seconds = max(1.0, min(float(timeout_seconds), 5.0))
        self.max_queries = max(1, int(max_queries))
        self._injected_client = client

    def _get_client(self) -> tuple[httpx.Client, bool]:
        if self._injected_client is not None:
            return self._injected_client, False
        client = httpx.Client(
            timeout=httpx.Timeout(self.timeout_seconds, connect=min(DEFAULT_CONNECT_TIMEOUT, self.timeout_seconds)),
            headers={
                "User-Agent": DEFAULT_HEADERS["User-Agent"],
                "Accept": "application/json",
                "Accept-Language": "es-ES,es;q=0.9",
            },
            follow_redirects=True,
        )
        return client, True

    def parse_consum_payload(self, payload: Any) -> dict[str, StoreProductPrice]:
        matched: dict[str, StoreProductPrice] = {}
        products = payload.get("products", []) if isinstance(payload, dict) else (payload if isinstance(payload, list) else [])
        for entry in products:
            if not isinstance(entry, dict):
                continue
            pdata = entry.get("productData") if isinstance(entry.get("productData"), dict) else entry
            price_data = entry.get("priceData") if isinstance(entry.get("priceData"), dict) else {}

            raw_name = str(pdata.get("description") or pdata.get("name") or "")
            if not raw_name:
                continue
            iid = match_ingredient_id(raw_name, entry.get("ingredient_id"))
            if iid is None or iid in matched:
                continue

            base_price: Optional[float] = None
            promo_price: Optional[float] = None
            prices_arr = price_data.get("prices") if isinstance(price_data.get("prices"), list) else []
            for pobj in prices_arr:
                if not isinstance(pobj, dict):
                    continue
                pid = str(pobj.get("id") or "").upper()
                val_dict = pobj.get("value") if isinstance(pobj.get("value"), dict) else {}
                amt = parse_price_eur(val_dict.get("centAmount") or pobj.get("price"))
                if amt is None:
                    continue
                if "OFFER" in pid or "PROMO" in pid:
                    promo_price = amt
                elif base_price is None:
                    base_price = amt

            if base_price is None:
                base_price = parse_price_eur(entry.get("price") or pdata.get("price"))
            if base_price is None:
                continue

            brand_obj = pdata.get("brand")
            brand_name = brand_obj.get("name") if isinstance(brand_obj, dict) else brand_obj
            built = build_validated_live_price(
                ingredient_id=iid,
                store_id="consum",
                product_name=raw_name,
                brand=str(brand_name).title() if brand_name else "Consum",
                price_eur=base_price,
                promo_price_eur=promo_price,
                loyalty_label="Mundo Consum" if promo_price else None,
                product_url=pdata.get("url") or "https://tienda.consum.es",
            )
            if built is not None:
                matched[iid] = built
        return matched

    def fetch_prices(self) -> ConnectorResult:
        client, owns_client = self._get_client()
        matched: dict[str, StoreProductPrice] = {}
        try:
            queries = [q_text for _, q_text in self.DEFAULT_QUERIES[: self.max_queries]]
            if self._injected_client is not None or len(queries) <= 1:
                for q_text in queries:
                    resp = client.get(CONSUM_SEARCH_URL, params={"q": q_text, "limit": "12"})
                    if _is_waf_blocked(resp.status_code, resp.text or ""):
                        return ConnectorResult(
                            store_id="consum",
                            items=list(matched.values()),
                            ok=bool(matched),
                            blocked=True,
                            message=f"Consum API devolvió HTTP {resp.status_code}; usando referencia.",
                            error=f"http_{resp.status_code}",
                        )
                    if resp.status_code != 200:
                        continue
                    for iid, item in self.parse_consum_payload(resp.json()).items():
                        matched.setdefault(iid, item)
            else:
                def _fetch_query(q_text: str) -> dict[str, StoreProductPrice]:
                    try:
                        resp = client.get(CONSUM_SEARCH_URL, params={"q": q_text, "limit": "12"})
                        if resp.status_code == 200 and not _is_waf_blocked(resp.status_code, resp.text or ""):
                            return self.parse_consum_payload(resp.json())
                    except (httpx.HTTPError, ValueError):
                        pass
                    return {}

                with ThreadPoolExecutor(max_workers=6) as pool:
                    for q_matched in pool.map(_fetch_query, queries):
                        for iid, item in q_matched.items():
                            matched.setdefault(iid, item)

            if matched:
                return ConnectorResult(
                    store_id="consum",
                    items=list(matched.values()),
                    ok=True,
                    blocked=False,
                    message=f"Actualizados {len(matched)} precios en vivo desde Consum España.",
                )
            return ConnectorResult(
                store_id="consum",
                items=[],
                ok=False,
                blocked=False,
                message="Sin coincidencias directas en Consum; usando catálogo de referencia.",
            )
        except Exception as exc:
            return ConnectorResult(
                store_id="consum",
                items=list(matched.values()),
                ok=bool(matched),
                blocked=True,
                message="Error de red consultando Consum; usando catálogo de referencia.",
                error=str(exc),
            )
        finally:
            if owns_client:
                client.close()


class AldiDirectConnector:
    """Zero-cost direct public JSON connector for Aldi IE and Aldi UK via api.aldi.{ie,co.uk}/v3/product-search."""

    STORE_CONFIG: dict[StoreId, tuple[str, str, str]] = {
        "aldi": ("https://api.aldi.ie/v3/product-search", "EUR", "https://www.aldi.ie"),
        "aldi_uk": ("https://api.aldi.co.uk/v3/product-search", "GBP", "https://www.aldi.co.uk"),
    }

    DEFAULT_QUERIES: tuple[str, ...] = (
        "milk",
        "eggs",
        "chicken breast",
        "banana",
        "basmati rice",
        "olive oil",
        "oats",
        "salmon",
        "tuna",
        "tomato",
        "greek yogurt",
        "potatoes",
    )

    def __init__(
        self,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
        max_queries: int = 12,
        client: Optional[httpx.Client] = None,
    ) -> None:
        self.timeout_seconds = max(1.0, min(float(timeout_seconds), 5.0))
        self.max_queries = max(1, int(max_queries))
        self._injected_client = client

    def _get_client(self) -> tuple[httpx.Client, bool]:
        if self._injected_client is not None:
            return self._injected_client, False
        client = httpx.Client(
            timeout=httpx.Timeout(self.timeout_seconds, connect=min(DEFAULT_CONNECT_TIMEOUT, self.timeout_seconds)),
            headers={
                "User-Agent": "Mozilla/5.0",
                "Accept": "*/*",
            },
            follow_redirects=True,
        )
        return client, True

    def parse_aldi_payload(self, payload: Any, store_id: StoreId = "aldi") -> dict[str, StoreProductPrice]:
        matched: dict[str, StoreProductPrice] = {}
        items = payload.get("data", []) if isinstance(payload, dict) else []
        if not isinstance(items, list):
            return matched

        _, _, web_base = self.STORE_CONFIG.get(store_id, ("", "EUR", "https://www.aldi.ie"))
        for entry in items:
            if not isinstance(entry, dict):
                continue
            raw_name = str(entry.get("name") or "").strip()
            if not raw_name:
                continue
            selling_size = str(entry.get("sellingSize") or "").strip()
            full_label = f"{raw_name} {selling_size}".strip() if selling_size else raw_name
            iid = match_ingredient_id(full_label) or match_ingredient_id(raw_name)
            if iid is None or iid in matched:
                continue

            price_obj = entry.get("price") or {}
            cents = price_obj.get("amountRelevant") or price_obj.get("amount")
            if not isinstance(cents, (int, float)) or cents <= 0:
                continue
            price_val = round(float(cents) / 100.0, 2)

            slug = str(entry.get("urlSlugText") or "").strip().lstrip("/")
            sku = str(entry.get("sku") or "").strip()
            prod_url = f"{web_base}/product/{slug}-{sku}" if slug and sku else web_base
            brand_raw = str(entry.get("brandName") or "").strip() or "Aldi"

            built = build_validated_live_price(
                ingredient_id=iid,
                store_id=store_id,
                product_name=full_label,
                brand=brand_raw,
                price_eur=price_val,
                product_url=prod_url,
            )
            if built is not None:
                matched[iid] = built
        return matched

    def fetch_prices(self, store_id: StoreId = "aldi", queries: Optional[Iterable[str]] = None) -> ConnectorResult:
        if store_id not in self.STORE_CONFIG:
            return ConnectorResult(store_id=store_id, ok=False, message=f"Unsupported Aldi store '{store_id}'")

        endpoint, currency, _ = self.STORE_CONFIG[store_id]
        query_list = list(queries or self.DEFAULT_QUERIES)[: self.max_queries]
        matched: dict[str, StoreProductPrice] = {}
        client, owns_client = self._get_client()

        try:
            deadline = time.monotonic() + 10.0
            for q in query_list:
                if time.monotonic() > deadline:
                    break
                try:
                    resp = client.get(
                        endpoint,
                        params={"q": q, "currency": currency, "serviceType": "walk-in", "limit": 12},
                    )
                    if resp.status_code != 200:
                        continue
                    parsed = self.parse_aldi_payload(resp.json(), store_id=store_id)
                    for iid, item in parsed.items():
                        matched.setdefault(iid, item)
                except Exception:
                    continue

            if matched:
                return ConnectorResult(
                    store_id=store_id,
                    items=list(matched.values()),
                    ok=True,
                    blocked=False,
                    message=f"Aldi API directa ({STORE_META_SPECS[store_id].name}): {len(matched)} precios reales.",
                )
            return ConnectorResult(
                store_id=store_id,
                items=[],
                ok=False,
                blocked=False,
                message=f"Aldi API sin coincidencias para {STORE_META_SPECS[store_id].name}; usando caché/referencia.",
            )
        except Exception as exc:
            return ConnectorResult(
                store_id=store_id,
                items=[],
                ok=False,
                blocked=True,
                message=f"Error conectando con Aldi API ({STORE_META_SPECS[store_id].name}): {exc}",
                error=str(exc),
            )
        finally:
            if owns_client:
                client.close()


class LidlDirectConnector:
    """Zero-cost direct public JSON connector for Lidl via www.lidl.*/q/api/search."""

    STORE_CONFIG: dict[StoreId, tuple[str, str, str, tuple[str, ...]]] = {
        "lidl_es": (
            "https://www.lidl.es",
            "ES",
            "es_ES",
            ("aceite de oliva", "pechuga de pollo", "arroz", "leche", "huevos", "salmon", "garbanzos", "tomate", "avena", "queso"),
        ),
        "lidl_de": (
            "https://www.lidl.de",
            "DE",
            "de_DE",
            ("olivenol", "milch", "reis", "haferflocken", "kase", "tomaten"),
        ),
        "lidl_fr": (
            "https://www.lidl.fr",
            "FR",
            "fr_FR",
            ("huile d olive", "lait", "riz", "flocons d avoine", "fromage"),
        ),
        "lidl_it": (
            "https://www.lidl.it",
            "IT",
            "it_IT",
            ("olio extravergine", "latte", "riso", "avena", "formaggio"),
        ),
        "lidl_pt": (
            "https://www.lidl.pt",
            "PT",
            "pt_PT",
            ("azeite", "leite", "arroz", "aveia", "queijo"),
        ),
        "lidl_uk": (
            "https://www.lidl.co.uk",
            "GB",
            "en_GB",
            ("olive oil", "milk", "rice", "oats", "cheese"),
        ),
    }

    def __init__(
        self,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
        max_queries: int = 10,
        client: Optional[httpx.Client] = None,
    ) -> None:
        self.timeout_seconds = max(1.0, min(float(timeout_seconds), 5.0))
        self.max_queries = max(1, int(max_queries))
        self._injected_client = client

    def _get_client(self) -> tuple[httpx.Client, bool]:
        if self._injected_client is not None:
            return self._injected_client, False
        client = httpx.Client(
            timeout=httpx.Timeout(self.timeout_seconds, connect=min(DEFAULT_CONNECT_TIMEOUT, self.timeout_seconds)),
            headers={
                "User-Agent": "Mozilla/5.0",
                "Accept": "*/*",
            },
            follow_redirects=True,
        )
        return client, True

    def parse_lidl_payload(self, payload: Any, store_id: StoreId = "lidl_es") -> dict[str, StoreProductPrice]:
        matched: dict[str, StoreProductPrice] = {}
        items = payload.get("items", []) if isinstance(payload, dict) else []
        if not isinstance(items, list):
            return matched

        base_url = self.STORE_CONFIG.get(store_id, ("https://www.lidl.es", "ES", "es_ES", ()))[0]
        for entry in items:
            if not isinstance(entry, dict):
                continue
            gd = entry.get("gridbox", {}).get("data", {})
            if not isinstance(gd, dict):
                continue
            raw_name = str(gd.get("fullTitle") or gd.get("title") or "").strip()
            if not raw_name:
                continue
            # Filter out pet food / appliances when matching food staples
            low_name = raw_name.lower()
            if any(bad in low_name for bad in ("perro", "gato", "dog", "cat", "arrocera", "molinillo", "radiador", "cafetera")):
                continue

            iid = match_ingredient_id(raw_name)
            if iid is None or iid in matched:
                continue

            price_obj = gd.get("price")
            if not isinstance(price_obj, dict):
                continue
            active_val = parse_price_eur(price_obj.get("price"))
            if active_val is None or active_val <= 0:
                continue

            discount_obj = price_obj.get("discount")
            deleted_val = (
                parse_price_eur(discount_obj.get("deletedPrice"))
                if isinstance(discount_obj, dict)
                else None
            )
            if deleted_val is not None and deleted_val > active_val:
                base_price = deleted_val
                promo_price: Optional[float] = active_val
                badge: Optional[str] = "Oferta Lidl"
            else:
                base_price = active_val
                promo_price = None
                badge = None

            canon = str(gd.get("canonicalUrl") or "").strip()
            prod_url = f"{base_url}{canon}" if canon.startswith("/") else base_url
            brand_obj = gd.get("brand")
            brand_name = (
                str(brand_obj.get("name") or "").strip()
                if isinstance(brand_obj, dict)
                else str(brand_obj or "").strip()
            ) or "Lidl"

            built = build_validated_live_price(
                ingredient_id=iid,
                store_id=store_id,
                product_name=raw_name,
                brand=brand_name,
                price_eur=base_price,
                promo_price_eur=promo_price,
                loyalty_label=badge,
                product_url=prod_url,
            )
            if built is not None:
                matched[iid] = built
        return matched

    def fetch_prices(self, store_id: StoreId = "lidl_es", queries: Optional[Iterable[str]] = None) -> ConnectorResult:
        if store_id not in self.STORE_CONFIG:
            return ConnectorResult(store_id=store_id, ok=False, message=f"Unsupported Lidl store '{store_id}'")

        base_url, assortment, locale, default_qs = self.STORE_CONFIG[store_id]
        query_list = list(queries or default_qs)[: self.max_queries]
        matched: dict[str, StoreProductPrice] = {}
        client, owns_client = self._get_client()

        try:
            deadline = time.monotonic() + 10.0
            for q in query_list:
                if time.monotonic() > deadline:
                    break
                try:
                    resp = client.get(
                        f"{base_url}/q/api/search",
                        params={"q": q, "assortment": assortment, "locale": locale, "version": "v2.0.0"},
                    )
                    if resp.status_code != 200:
                        continue
                    parsed = self.parse_lidl_payload(resp.json(), store_id=store_id)
                    for iid, item in parsed.items():
                        matched.setdefault(iid, item)
                except Exception:
                    continue

            if matched:
                return ConnectorResult(
                    store_id=store_id,
                    items=list(matched.values()),
                    ok=True,
                    blocked=False,
                    message=f"Lidl API directa ({STORE_META_SPECS[store_id].name}): {len(matched)} precios reales.",
                )
            return ConnectorResult(
                store_id=store_id,
                items=[],
                ok=False,
                blocked=False,
                message=f"Lidl API sin coincidencias para {STORE_META_SPECS[store_id].name}; usando caché/referencia.",
            )
        except Exception as exc:
            return ConnectorResult(
                store_id=store_id,
                items=[],
                ok=False,
                blocked=True,
                message=f"Error conectando con Lidl API ({STORE_META_SPECS[store_id].name}): {exc}",
                error=str(exc),
            )
        finally:
            if owns_client:
                client.close()


class CarrefourEsDirectConnector:
    """Zero-cost direct public JSON connector for Carrefour Spain via Empathy search API."""

    DEFAULT_QUERIES: tuple[str, ...] = (
        "leche semidesnatada",
        "huevos",
        "pechuga de pollo",
        "platano",
        "arroz basmati",
        "aceite de oliva virgen extra",
        "garbanzos",
        "copos de avena",
        "salmon",
        "atun claro",
        "tomate",
        "yogur griego",
    )

    def __init__(
        self,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
        max_queries: int = 12,
        client: Optional[httpx.Client] = None,
    ) -> None:
        self.timeout_seconds = max(1.0, min(float(timeout_seconds), 5.0))
        self.max_queries = max(1, int(max_queries))
        self._injected_client = client

    def _get_client(self) -> tuple[httpx.Client, bool]:
        if self._injected_client is not None:
            return self._injected_client, False
        client = httpx.Client(
            timeout=httpx.Timeout(self.timeout_seconds, connect=min(DEFAULT_CONNECT_TIMEOUT, self.timeout_seconds)),
            headers={
                "User-Agent": DEFAULT_HEADERS["User-Agent"],
                "Accept": "application/json",
                "Accept-Language": "es-ES,es;q=0.9",
            },
            follow_redirects=True,
        )
        return client, True

    def parse_carrefour_payload(self, payload: Any) -> dict[str, StoreProductPrice]:
        matched: dict[str, StoreProductPrice] = {}
        content = payload.get("catalog", {}).get("content", []) if isinstance(payload, dict) else []
        if not isinstance(content, list):
            return matched

        for entry in content:
            if not isinstance(entry, dict):
                continue
            raw_name = str(entry.get("display_name") or entry.get("name") or "").strip()
            if not raw_name:
                continue
            iid = match_ingredient_id(raw_name, entry.get("ingredient_id"))
            if iid is None or iid in matched:
                continue

            active_val = parse_price_eur(entry.get("active_price") or entry.get("price"))
            list_val = parse_price_eur(entry.get("list_price"))
            if active_val is None:
                continue

            if list_val is not None and list_val > active_val:
                base_price = list_val
                promo_price: Optional[float] = active_val
                badge: Optional[str] = "Oferta Carrefour"
            else:
                base_price = active_val
                promo_price = None
                badge = None

            brand_raw = entry.get("brand")
            brand_name = str(brand_raw).title() if brand_raw else "Carrefour"
            built = build_validated_live_price(
                ingredient_id=iid,
                store_id="carrefour_es",
                product_name=raw_name,
                brand=brand_name,
                price_eur=base_price,
                promo_price_eur=promo_price,
                loyalty_label=badge,
                product_url=str(entry.get("url") or "https://www.carrefour.es/supermercado"),
            )
            if built is not None:
                matched[iid] = built
        return matched

    def fetch_prices(self) -> ConnectorResult:
        client, owns_client = self._get_client()
        matched: dict[str, StoreProductPrice] = {}
        try:
            queries = list(self.DEFAULT_QUERIES[: self.max_queries])
            if self._injected_client is not None or len(queries) <= 1:
                for q_text in queries:
                    resp = client.get(
                        CARREFOUR_EMPATHY_URL,
                        params={
                            "query": q_text,
                            "scope": "desktop",
                            "lang": "es",
                            "rows": "12",
                            "start": "0",
                            "origin": "default:external",
                        },
                    )
                    if _is_waf_blocked(resp.status_code, resp.text or ""):
                        return ConnectorResult(
                            store_id="carrefour_es",
                            items=list(matched.values()),
                            ok=bool(matched),
                            blocked=True,
                            message=f"Carrefour API devolvió HTTP {resp.status_code}; usando referencia.",
                            error=f"http_{resp.status_code}",
                        )
                    if resp.status_code != 200:
                        continue
                    for iid, item in self.parse_carrefour_payload(resp.json()).items():
                        matched.setdefault(iid, item)
            else:
                def _fetch_query(q_text: str) -> dict[str, StoreProductPrice]:
                    try:
                        with httpx.Client(
                            timeout=httpx.Timeout(self.timeout_seconds, connect=min(DEFAULT_CONNECT_TIMEOUT, self.timeout_seconds)),
                            headers={
                                "User-Agent": DEFAULT_HEADERS["User-Agent"],
                                "Accept": "application/json",
                                "Accept-Language": "es-ES,es;q=0.9",
                            },
                            follow_redirects=True,
                        ) as tclient:
                            resp = tclient.get(
                                CARREFOUR_EMPATHY_URL,
                                params={
                                    "query": q_text,
                                    "scope": "desktop",
                                    "lang": "es",
                                    "rows": "12",
                                    "start": "0",
                                    "origin": "default:external",
                                },
                            )
                            if resp.status_code == 200 and not _is_waf_blocked(resp.status_code, resp.text or ""):
                                return self.parse_carrefour_payload(resp.json())
                    except (httpx.HTTPError, ValueError):
                        pass
                    return {}

                with ThreadPoolExecutor(max_workers=6) as pool:
                    for q_matched in pool.map(_fetch_query, queries):
                        for iid, item in q_matched.items():
                            matched.setdefault(iid, item)

            if matched:
                return ConnectorResult(
                    store_id="carrefour_es",
                    items=list(matched.values()),
                    ok=True,
                    blocked=False,
                    message=f"Actualizados {len(matched)} precios en vivo desde Carrefour España.",
                )
            return ConnectorResult(
                store_id="carrefour_es",
                items=[],
                ok=False,
                blocked=False,
                message="Sin coincidencias directas en Carrefour España; usando catálogo de referencia.",
            )
        except Exception as exc:
            return ConnectorResult(
                store_id="carrefour_es",
                items=list(matched.values()),
                ok=bool(matched),
                blocked=True,
                message="Error de red consultando Carrefour España; usando catálogo de referencia.",
                error=str(exc),
            )
        finally:
            if owns_client:
                client.close()


class OpenPricesConnector:
    """100% Free Public API connector for Open Food Facts — Open Prices across Europe."""

    def __init__(
        self,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
        page_size: int = 100,
        max_pages: int = 2,
        api_url: str = OPEN_PRICES_API_URL,
        client: Optional[httpx.Client] = None,
    ) -> None:
        self.timeout_seconds = max(1.0, min(float(timeout_seconds), 5.0))
        self.page_size = max(10, min(int(page_size), 100))
        self.max_pages = max(1, min(int(max_pages), 5))
        self.api_url = api_url
        self._injected_client = client

    def _get_client(self) -> tuple[httpx.Client, bool]:
        if self._injected_client is not None:
            return self._injected_client, False
        client = httpx.Client(
            timeout=httpx.Timeout(self.timeout_seconds, connect=min(DEFAULT_CONNECT_TIMEOUT, self.timeout_seconds)),
            headers={
                "User-Agent": "ChefMenu-Europe/1.0 (https://github.com/openfoodfacts/open-prices)",
                "Accept": "application/json",
            },
            follow_redirects=True,
        )
        return client, True

    def parse_open_prices_payload(
        self,
        payload: Any,
        country: CountryCode,
        target_stores: Optional[Iterable[StoreId]] = None,
    ) -> dict[StoreId, list[StoreProductPrice]]:
        country_spec = COUNTRIES_META[country]
        allowed_stores = (
            set(target_stores) & set(country_spec.store_ids)
            if target_stores is not None
            else set(country_spec.store_ids)
        )
        deduped: dict[StoreId, dict[str, StoreProductPrice]] = {sid: {} for sid in allowed_stores}

        items = payload.get("items", []) if isinstance(payload, dict) else (payload if isinstance(payload, list) else [])
        for entry in items:
            if not isinstance(entry, dict):
                continue

            loc = entry.get("location") if isinstance(entry.get("location"), dict) else {}
            loc_country = str(
                loc.get("osm_address_country_code")
                or entry.get("osm_address_country_code")
                or country
            ).upper()
            if loc_country and loc_country != country:
                continue

            currency = str(entry.get("currency") or country_spec.currency_code).upper()
            if currency != country_spec.currency_code:
                continue

            raw_store_name = (
                entry.get("location_osm_name")
                or entry.get("osm_name")
                or loc.get("osm_name")
                or loc.get("osm_brand")
                or entry.get("store")
            )
            store_id = normalize_store_id(raw_store_name, country_code=country)
            if store_id is None or store_id not in allowed_stores:
                continue

            prod = entry.get("product") if isinstance(entry.get("product"), dict) else {}
            prod_name = str(entry.get("product_name") or prod.get("product_name") or "")
            if not prod_name:
                continue

            iid = match_ingredient_id(prod_name, entry.get("ingredient_id"))
            if iid is None or iid in deduped[store_id]:
                continue

            raw_price = entry.get("price")
            raw_undiscounted = entry.get("price_without_discount")
            is_disc = bool(entry.get("price_is_discounted"))
            price_val = parse_price_eur(raw_price)
            if price_val is None:
                continue

            if is_disc and raw_undiscounted is not None:
                undisc_val = parse_price_eur(raw_undiscounted)
                if undisc_val is not None and undisc_val > price_val:
                    base_price = undisc_val
                    promo_price: Optional[float] = price_val
                else:
                    base_price = price_val
                    promo_price = None
            else:
                base_price = price_val
                promo_price = None

            expected_unit = INGREDIENTS_BY_ID[iid].default_unit
            pack_sz, pack_un = _convert_size_unit(
                prod.get("product_quantity"),
                prod.get("product_quantity_unit"),
                expected_unit,
            )
            if pack_sz is None and isinstance(prod.get("quantity"), str):
                pack_sz = parse_pack_size(prod["quantity"], expected_unit)
                if pack_sz is not None:
                    pack_un = expected_unit

            brand_str = str(prod.get("brands") or "").split(",")[0].strip() or None
            built = build_validated_live_price(
                ingredient_id=iid,
                store_id=store_id,
                product_name=prod_name,
                brand=brand_str,
                price_eur=base_price,
                promo_price_eur=promo_price,
                loyalty_label="Open Prices Oferta" if promo_price else None,
                pack_size=pack_sz,
                pack_unit=pack_un,
                product_url=STORE_META_SPECS[store_id].website,
                updated_at=str(entry.get("date") or entry.get("created") or utc_now_iso()),
            )
            if built is not None:
                deduped[store_id][iid] = built

        return {sid: list(m.values()) for sid, m in deduped.items() if m}

    def fetch_country_prices(
        self,
        country: CountryCode = "IE",
        target_stores: Optional[Iterable[StoreId]] = None,
    ) -> ExternalConnectorResult:
        client, owns_client = self._get_client()
        try:
            def _fetch_page(page_num: int) -> tuple[int, Any]:
                resp = client.get(
                    self.api_url,
                    params={
                        "osm_address_country_code": country,
                        "location__osm_address_country_code": country,
                        "size": str(self.page_size),
                        "page": str(page_num),
                        "order_by": "-created",
                    },
                )
                if resp.status_code != 200:
                    return resp.status_code, None
                return 200, resp.json()

            page_payloads: list[Any] = []
            last_status = 200
            if self._injected_client is not None or self.max_pages == 1:
                status, data = _fetch_page(1)
                last_status = status
                if data is not None:
                    page_payloads.append(data)
            else:
                with ThreadPoolExecutor(max_workers=self.max_pages) as pool:
                    for status, data in pool.map(_fetch_page, range(1, self.max_pages + 1)):
                        if status != 200:
                            last_status = status
                        if data is not None:
                            page_payloads.append(data)

            if not page_payloads:
                return ExternalConnectorResult(
                    items_by_store={},
                    provider_used="open_prices",
                    ok=False,
                    message=f"Open Prices HTTP {last_status} para {country}.",
                    error=f"http_{last_status}",
                )

            merged_by_store: dict[StoreId, dict[str, StoreProductPrice]] = {}
            for payload in page_payloads:
                parsed_page = self.parse_open_prices_payload(payload, country=country, target_stores=target_stores)
                for sid, items in parsed_page.items():
                    smap = merged_by_store.setdefault(sid, {})
                    for it in items:
                        smap.setdefault(it.ingredient_id, it)

            parsed = {sid: list(m.values()) for sid, m in merged_by_store.items() if m}
            total = sum(len(v) for v in parsed.values())
            return ExternalConnectorResult(
                items_by_store=parsed,
                provider_used="open_prices",
                ok=total > 0,
                message=(
                    f"Open Prices ({country}): {total} precios reales verificados."
                    if total > 0
                    else f"Open Prices ({country}) consultado sin coincidencias directas en este lote."
                ),
            )
        except Exception as exc:
            return ExternalConnectorResult(
                items_by_store={},
                provider_used="open_prices",
                ok=False,
                message=f"Open Prices no disponible temporalmente ({country}).",
                error=str(exc),
            )
        finally:
            if owns_client:
                client.close()

    def _store_brand_query(self, store_id: StoreId) -> str:
        spec = STORE_META_SPECS.get(store_id)
        if not spec:
            return store_id
        name = spec.name
        for suffix in (" Ireland", " España", " UK", " Portugal", " France", " Deutschland", " Italia", " Stores"):
            if name.endswith(suffix):
                name = name[: -len(suffix)].strip()
        if store_id == "el_corte_ingles":
            return "El Corte"
        if store_id in ("marks_spencer_ie", "marks_spencer_uk"):
            return "Marks"
        return name

    def fetch_store_prices(
        self,
        store_id: StoreId,
        country: Optional[CountryCode] = None,
    ) -> list[StoreProductPrice]:
        """Fetch crowd-verified prices from the top Open Prices locations for a specific store."""
        if store_id not in STORE_META_SPECS:
            return []
        ccode = country or STORE_META_SPECS[store_id].country_code
        brand_q = self._store_brand_query(store_id)
        client, owns_client = self._get_client()
        merged: dict[str, StoreProductPrice] = {}
        try:
            loc_resp = client.get(
                OPEN_PRICES_LOCATIONS_URL,
                params={
                    "osm_address_country_code": ccode,
                    "osm_name__like": brand_q,
                    "order_by": "-price_count",
                    "size": "5",
                },
            )
            if loc_resp.status_code != 200:
                return []
            locs = loc_resp.json().get("items", []) if isinstance(loc_resp.json(), dict) else []
            loc_ids = [
                loc["id"]
                for loc in locs
                if isinstance(loc, dict)
                and isinstance(loc.get("id"), int)
                and (loc.get("price_count") or 0) > 0
            ][:3]
            if not loc_ids:
                return []

            def _fetch_loc(loc_id: int) -> list[StoreProductPrice]:
                try:
                    p_resp = client.get(
                        self.api_url,
                        params={"location_id": str(loc_id), "size": "100", "order_by": "-created"},
                    )
                    if p_resp.status_code != 200:
                        return []
                    parsed = self.parse_open_prices_payload(
                        p_resp.json(), country=ccode, target_stores=[store_id]
                    )
                    return parsed.get(store_id, [])
                except (httpx.HTTPError, ValueError):
                    return []

            for loc_id in loc_ids:
                for it in _fetch_loc(loc_id):
                    merged.setdefault(it.ingredient_id, it)
            return list(merged.values())
        except Exception:
            return []
        finally:
            if owns_client:
                client.close()


class DirectIrishStoreConnector:
    """Direct HTTP search/catalog connector for supermarkets across all 7 European countries.

    Routes Mercadona (`mercadona`) and Consum (`consum`) to their dedicated zero-cost
    public JSON endpoints, and queries store search pages for LD+JSON / __NEXT_DATA__
    across IE, ES, GB, PT, FR, DE, IT with strict 4s timeouts and graceful WAF fallback.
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

    def _search_term_for_store(self, iid: str, store_id: StoreId) -> str:
        ccode = STORE_META_SPECS[store_id].country_code if store_id in STORE_META_SPECS else "IE"
        if ccode in ("IE", "GB"):
            terms = CONNECTOR_SEARCH_TERMS.get(iid) or [INGREDIENTS_BY_ID[iid].name_en]
            return terms[0].replace("irish ", "").strip() if ccode == "GB" else terms[0]
        if ccode == "ES":
            return INGREDIENTS_BY_ID[iid].name_es.replace(" irlandesas", "").replace(" irlandesa", "").replace(" irlandés", "")
        eu_terms = EUROPE_SEARCH_TERMS.get(iid)
        if eu_terms:
            # Pick language-appropriate synonym index when available
            idx_map = {"PT": 1, "FR": 2, "DE": 3, "IT": 4}
            idx = idx_map.get(ccode, 0)
            if idx < len(eu_terms):
                return eu_terms[idx]
            return eu_terms[0]
        return INGREDIENTS_BY_ID[iid].name_en

    def fetch_store_prices(
        self,
        store_id: StoreId,
        ingredient_ids: Optional[list[str]] = None,
    ) -> ConnectorResult:
        if store_id == "mercadona":
            return MercadonaDirectConnector(
                timeout_seconds=self.timeout_seconds,
                client=self._injected_client,
            ).fetch_prices()

        if store_id == "consum":
            return ConsumDirectConnector(
                timeout_seconds=self.timeout_seconds,
                client=self._injected_client,
            ).fetch_prices()

        if store_id == "carrefour_es":
            return CarrefourEsDirectConnector(
                timeout_seconds=self.timeout_seconds,
                client=self._injected_client,
            ).fetch_prices()

        if store_id in AldiDirectConnector.STORE_CONFIG:
            return AldiDirectConnector(
                timeout_seconds=self.timeout_seconds,
                client=self._injected_client,
            ).fetch_prices(store_id=store_id)

        if store_id in LidlDirectConnector.STORE_CONFIG:
            return LidlDirectConnector(
                timeout_seconds=self.timeout_seconds,
                client=self._injected_client,
            ).fetch_prices(store_id=store_id)

        if store_id not in STORE_SEARCH_URLS or store_id not in STORE_META_SPECS:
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
            deadline = time.monotonic() + 10.0
            for iid in target_ids:
                if time.monotonic() > deadline:
                    break
                if iid not in INGREDIENTS_BY_ID:
                    continue
                query = quote_plus(self._search_term_for_store(iid, store_id))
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
        except Exception as exc:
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


DirectStoreWebConnector = DirectIrishStoreConnector


class BasketWatchApifyConnector:
    """Strictly optional connector for BasketWatch Ireland API and Apify Actor / dataset runs."""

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
                "User-Agent": "ChefMenu-Europe/1.0",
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
        allowed_stores = set(target_stores) if target_stores is not None else set(ALL_EUROPE_STORE_IDS)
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
