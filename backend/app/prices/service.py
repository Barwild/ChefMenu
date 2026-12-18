"""Multi-Country European Supermarket Real-Time Price Service.

Combines:
1. Curated & country-calibrated reference catalog across 7 European countries
   and 52 supermarkets (72 ingredients x 52 stores = 3,744 items).
2. SQLite cache with 6-hour live window / 7-day TTL and runtime settings.
3. Zero-cost live connectors (Mercadona public JSON API, Consum public JSON API,
   Open Food Facts Open Prices API across all 7 countries, and direct supermarket
   LD+JSON / __NEXT_DATA__ web connectors) + optional Apify/BasketWatch feed.
"""
from __future__ import annotations

import os
import re
import threading
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError, as_completed
from typing import Optional

from app.catalog_ids import CANONICAL_INGREDIENTS, INGREDIENTS_BY_ID
from app.prices.cache import DEFAULT_TTL_SECONDS, PriceCache, utc_now_iso
from app.prices.catalog_data import (
    ALL_EUROPE_STORE_IDS,
    COUNTRIES_META,
    COUNTRY_ORDER,
    REFERENCE_CATALOG,
    REFERENCE_CATALOG_UPDATED_AT,
    STORE_IDS,
    STORE_META_SPECS,
    build_store_info,
)
from app.prices.connectors import (
    BasketWatchApifyConnector,
    ConnectorResult,
    DirectIrishStoreConnector,
    OpenPricesConnector,
)
from app.schemas import (
    CountryCode,
    CountryInfo,
    IngredientMeta,
    PriceSource,
    RefreshReport,
    RefreshStoreResult,
    StoreId,
    StoreInfo,
    StoreProductPrice,
)


_COUNTRY_NAMES_EN: dict[str, str] = {
    "IE": "Ireland",
    "ES": "Spain",
    "GB": "United Kingdom",
    "PT": "Portugal",
    "FR": "France",
    "DE": "Germany",
    "IT": "Italy",
}


def _norm_search(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text.lower())
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch)).strip()


def normalize_refresh_message(
    raw_msg: str,
    store_id: StoreId,
    fallback_mode: PriceSource = "reference",
) -> tuple[str, str]:
    """Normalize raw connector/status messages into clean (Spanish, English) pairs."""
    spec = STORE_META_SPECS.get(store_id)
    store_name = spec.name if spec else store_id
    ccode = spec.country_code if spec else "IE"
    country_es = COUNTRIES_META[ccode].name if ccode in COUNTRIES_META else "Irlanda"
    country_en = _COUNTRY_NAMES_EN.get(ccode, country_es)

    if fallback_mode == "cached":
        fb_es = "usando precios válidos en caché"
        fb_en = "using valid cached prices"
    else:
        fb_es = f"usando el catálogo de referencia de {country_es}"
        fb_en = f"using {country_en} reference catalog"

    msg = (raw_msg or "").strip()
    if not msg:
        if fallback_mode == "cached":
            return (
                f"Usando precios en caché para {store_name}.",
                f"Using cached prices for {store_name}.",
            )
        return (
            f"Usando el catálogo curado de referencia de {country_es}.",
            f"Using curated {country_en} reference catalog.",
        )

    # Multi-part notes joined by " · "
    if " · " in msg:
        parts_es: list[str] = []
        parts_en: list[str] = []
        for part in msg.split(" · "):
            p_es, p_en = normalize_refresh_message(part, store_id, fallback_mode=fallback_mode)
            parts_es.append(p_es)
            parts_en.append(p_en)
        return " · ".join(parts_es), " · ".join(parts_en)

    m = re.match(r"^Using cached prices \((\d+) live items within TTL\)\.?$", msg, re.I)
    if m:
        n = m.group(1)
        return (
            f"Usando precios en caché ({n} productos válidos dentro del TTL).",
            f"Using cached prices ({n} live items within TTL).",
        )

    m = re.match(r"^(.+?) blocked direct scraping \(HTTP (\d+)\)", msg, re.I)
    if m:
        st, code = m.group(1), m.group(2)
        return (
            f"{st} bloqueó la consulta directa (HTTP {code}); {fb_es}.",
            f"{st} blocked direct scraping (HTTP {code}); {fb_en}.",
        )

    m = re.match(r"^No parseable live product signals returned by (.+?);", msg, re.I)
    if m:
        st = m.group(1)
        return (
            f"{st} no devolvió señales de precios en vivo legibles; {fb_es}.",
            f"No parseable live product signals returned by {st}; {fb_en}.",
        )

    m = re.match(r"^Updated (\d+) live prices (?:from|for) (.+?)\.?$", msg, re.I)
    if m:
        n, st = m.group(1), m.group(2)
        return (
            f"Actualizados {n} precios en vivo de {st}.",
            f"Updated {n} live prices from {st}.",
        )

    m = re.match(r"^Actualizados (\d+) precios en vivo desde la API pública de Mercadona\.?$", msg)
    if m:
        n = m.group(1)
        return (
            f"Actualizados {n} precios en vivo desde la API pública de Mercadona.",
            f"Updated {n} live prices from the public Mercadona API.",
        )

    m = re.match(r"^Actualizados (\d+) precios en vivo desde Consum España\.?$", msg)
    if m:
        n = m.group(1)
        return (
            f"Actualizados {n} precios en vivo desde Consum España.",
            f"Updated {n} live prices from Consum Spain.",
        )

    m = re.match(r"^Actualizados (\d+) precios en vivo desde Carrefour España\.?$", msg)
    if m:
        n = m.group(1)
        return (
            f"Actualizados {n} precios en vivo desde Carrefour España.",
            f"Updated {n} live prices from Carrefour Spain.",
        )

    m = re.match(r"^(Aldi|Lidl) API directa \((.+?)\):\s*(\d+) precios reales\.?$", msg, re.I)
    if m:
        chain, st, n = m.group(1), m.group(2), m.group(3)
        return (
            f"API directa de {chain} ({st}): {n} precios reales actualizados.",
            f"{chain} direct API ({st}): {n} live prices updated.",
        )

    m = re.match(r"^(Aldi|Lidl) API sin coincidencias para (.+?);", msg, re.I)
    if m:
        chain, st = m.group(1), m.group(2)
        return (
            f"API de {chain} sin coincidencias para {st}; {fb_es}.",
            f"No direct matches from {chain} API for {st}; {fb_en}.",
        )

    m = re.match(r"^Error conectando con (Aldi|Lidl) API \((.+?)\):", msg, re.I)
    if m:
        chain, st = m.group(1), m.group(2)
        return (
            f"Error al conectar con la API de {chain} ({st}); {fb_es}.",
            f"Error connecting to {chain} API ({st}); {fb_en}.",
        )

    m = re.match(r"^(Mercadona|Consum|Carrefour) API devolvió HTTP (\d+);", msg, re.I)
    if m:
        chain, code = m.group(1), m.group(2)
        return (
            f"La API de {chain} devolvió HTTP {code}; {fb_es}.",
            f"{chain} API returned HTTP {code}; {fb_en}.",
        )

    m = re.match(r"^Sin coincidencias directas en (.+?);", msg)
    if m:
        st_es = m.group(1)
        st_en = st_es.replace("España", "Spain")
        return (
            f"Sin coincidencias directas en {st_es}; {fb_es}.",
            f"No direct matches on {st_en}; {fb_en}.",
        )

    m = re.match(r"^Error de red consultando (.+?);", msg)
    if m:
        st_es = m.group(1)
        st_en = st_es.replace("España", "Spain")
        return (
            f"Error de red al consultar {st_es}; {fb_es}.",
            f"Network error querying {st_en}; {fb_en}.",
        )

    m = re.match(r"^Timeout contacting (.+?);", msg, re.I) or re.match(
        r"^(.+?) timed out;", msg, re.I
    )
    if m:
        st = m.group(1)
        return (
            f"Tiempo de espera agotado al consultar {st}; {fb_es}.",
            f"Timed out contacting {st}; {fb_en}.",
        )

    m = re.match(r"^Network unavailable for (.+?);", msg, re.I)
    if m:
        st = m.group(1)
        return (
            f"Red no disponible al consultar {st}; {fb_es}.",
            f"Network unavailable for {st}; {fb_en}.",
        )

    if msg.lower().startswith(("direct connector error", "direct refresh failed")):
        return (
            f"Error temporal al consultar {store_name}; {fb_es}.",
            f"Temporary error querying {store_name}; {fb_en}.",
        )

    m = re.match(r"^Open Prices:\s*\+(\d+) precios verificados en (.+?)\.?$", msg)
    if m:
        n, st = m.group(1), m.group(2)
        return (
            f"Open Prices: +{n} precios verificados en {st}.",
            f"Open Prices: +{n} verified prices at {st}.",
        )

    m = re.match(r"^Open Prices tiendas \((.+?)\):\s*\+(\d+) precios\.?$", msg)
    if m:
        st, n = m.group(1), m.group(2)
        return (
            f"Open Prices tiendas ({st}): +{n} precios.",
            f"Open Prices stores ({st}): +{n} prices.",
        )

    m = re.match(r"^Ingested (\d+) live Ireland prices from (.+?)\.?$", msg, re.I)
    if m:
        n, provider = m.group(1), m.group(2)
        return (
            f"Importados {n} precios en vivo de Irlanda desde {provider}.",
            f"Ingested {n} live Ireland prices from {provider}.",
        )

    if msg.lower().startswith("no external basketwatch or apify credentials"):
        return (
            f"Sin credenciales externas de BasketWatch o Apify configuradas; {fb_es}.",
            f"No external BasketWatch or Apify credentials configured; {fb_en}.",
        )

    if msg.lower().startswith(("external price provider unavailable", "external provider unexpected error")):
        return (
            f"Proveedor externo de precios no disponible; {fb_es}.",
            f"External price provider unavailable; {fb_en}.",
        )

    if msg.lower().startswith("live fetch disabled"):
        return (
            "Consulta en vivo desactivada; se mantienen los precios válidos en caché.",
            "Live fetch disabled; kept valid cached prices.",
        )

    if msg.lower().startswith("live scraping disabled"):
        return (
            f"Consulta en vivo desactivada en ajustes; usando el catálogo de referencia de {country_es}.",
            f"Live scraping disabled in settings; using {country_en} reference catalog.",
        )

    if msg.lower().startswith("using curated"):
        return (
            f"Usando el catálogo curado de referencia de {country_es}.",
            f"Using curated {country_en} reference catalog.",
        )

    return msg, msg


class PriceService:
    """Facade for multi-country European supermarket pricing, live refreshes, and settings."""

    def __init__(
        self,
        cache: Optional[PriceCache] = None,
        direct_connector: Optional[DirectIrishStoreConnector] = None,
        external_connector: Optional[BasketWatchApifyConnector] = None,
        open_prices_connector: Optional[OpenPricesConnector] = None,
        ttl_seconds: int = DEFAULT_TTL_SECONDS,
    ) -> None:
        self.cache = cache if cache is not None else PriceCache(ttl_seconds=ttl_seconds)
        self.direct_connector = (
            direct_connector if direct_connector is not None else DirectIrishStoreConnector()
        )
        self.external_connector = (
            external_connector if external_connector is not None else BasketWatchApifyConnector()
        )
        if open_prices_connector is not None:
            self.open_prices_connector = open_prices_connector
        else:
            injected_http = getattr(self.direct_connector, "_injected_client", None)
            self.open_prices_connector = OpenPricesConnector(client=injected_http)
        self.ttl_seconds = ttl_seconds
        self._lock = threading.RLock()

        # Bootstrap defaults from environment variables only when not yet stored in SQLite
        self._bootstrap_env_settings()

    def _bootstrap_env_settings(self) -> None:
        if self.cache.get_setting("apify_token") is None:
            env_apify = os.environ.get("APIFY_TOKEN", "").strip()
            if env_apify:
                self.cache.set_setting("apify_token", env_apify)

        if self.cache.get_setting("basketwatch_api_key") is None:
            env_bw = os.environ.get("BASKETWATCH_API_KEY", "").strip()
            if env_bw:
                self.cache.set_setting("basketwatch_api_key", env_bw)

        if self.cache.get_setting("live_scraping_enabled") is None:
            env_live = os.environ.get("LIVE_SCRAPING_ENABLED", "true").strip().lower()
            enabled = env_live not in ("0", "false", "no", "off")
            self.cache.set_setting("live_scraping_enabled", "true" if enabled else "false")

    def _validate_country(self, country: str) -> CountryCode:
        code = country.strip().upper()
        if code not in COUNTRIES_META:
            supported = ", ".join(COUNTRY_ORDER)
            raise ValueError(f"Unsupported country '{country}'. Supported countries: {supported}")
        return code  # type: ignore[return-value]

    def _validate_store_id(self, store_id: str) -> StoreId:
        cleaned = store_id.strip()
        if cleaned not in STORE_META_SPECS:
            raise ValueError(
                f"Unknown supermarket '{store_id}'. Supported stores: {', '.join(ALL_EUROPE_STORE_IDS)}"
            )
        return cleaned

    def _resolve_store_freshness(
        self,
        store_id: StoreId,
        cached_map: dict[str, StoreProductPrice],
    ) -> PriceSource:
        if not cached_map:
            return "reference"
        if any(item.source == "live" for item in cached_map.values()):
            return "live"
        return "cached"

    def _build_store_infos(self, store_ids: list[StoreId] | tuple[StoreId, ...]) -> list[StoreInfo]:
        all_cached = self.cache.get_all_valid_prices(ttl_seconds=self.ttl_seconds)
        refresh_meta = self.cache.get_all_refresh_meta()
        stores: list[StoreInfo] = []

        for store_id in store_ids:
            cached_map = all_cached.get(store_id, {})
            freshness = self._resolve_store_freshness(store_id, cached_map)
            meta = refresh_meta.get(store_id)
            if meta and meta.get("last_refreshed_at"):
                last_updated = str(meta["last_refreshed_at"])
            elif cached_map:
                last_updated = max(item.updated_at for item in cached_map.values())
            else:
                last_updated = REFERENCE_CATALOG_UPDATED_AT

            stores.append(
                build_store_info(
                    store_id=store_id,
                    item_count=len(REFERENCE_CATALOG[store_id]),
                    price_freshness=freshness,
                    last_updated=last_updated,
                )
            )
        return stores

    def get_countries(self) -> list[CountryInfo]:
        """Return all 7 supported European countries with their full supermarket metadata."""
        all_store_infos = {
            s.store_id: s for s in self._build_store_infos(ALL_EUROPE_STORE_IDS)
        }
        countries: list[CountryInfo] = []
        for ccode in COUNTRY_ORDER:
            cspec = COUNTRIES_META[ccode]
            countries.append(
                CountryInfo(
                    country_code=cspec.country_code,
                    name=cspec.name,
                    flag=cspec.flag,
                    currency_code=cspec.currency_code,
                    currency_symbol=cspec.currency_symbol,
                    default_weekly_budget=cspec.default_weekly_budget,
                    stores=[all_store_infos[sid] for sid in cspec.store_ids],
                )
            )
        return countries

    def get_stores(self, country: Optional[str] = None) -> list[StoreInfo]:
        """Return StoreInfo list for the given country (defaults to IE; 'ALL' returns all 52)."""
        if country is None or not country.strip():
            target_ids: tuple[StoreId, ...] = STORE_IDS
        elif country.strip().upper() == "ALL":
            target_ids = ALL_EUROPE_STORE_IDS
        else:
            ccode = self._validate_country(country)
            target_ids = COUNTRIES_META[ccode].store_ids
        return self._build_store_infos(target_ids)

    def get_ingredient_catalog(self) -> list[IngredientMeta]:
        return list(CANONICAL_INGREDIENTS)

    def get_price(self, ingredient_id: str, store_id: str) -> StoreProductPrice:
        valid_store = self._validate_store_id(store_id)
        if ingredient_id not in INGREDIENTS_BY_ID:
            raise KeyError(f"Unknown ingredient_id '{ingredient_id}'")

        cached = self.cache.get_price(
            ingredient_id=ingredient_id,
            store_id=valid_store,
            ttl_seconds=self.ttl_seconds,
        )
        if cached is not None:
            return cached
        return REFERENCE_CATALOG[valid_store][ingredient_id]

    def get_store_prices_map(self, store_id: str) -> dict[str, StoreProductPrice]:
        valid_store = self._validate_store_id(store_id)
        merged = dict(REFERENCE_CATALOG[valid_store])
        cached = self.cache.get_store_prices(valid_store, ttl_seconds=self.ttl_seconds)
        for iid, item in cached.items():
            if iid in merged:
                merged[iid] = item
        return merged

    def get_all_prices(
        self,
        store_id: Optional[str] = None,
        query: Optional[str] = None,
        category: Optional[str] = None,
        country: Optional[str] = None,
    ) -> list[StoreProductPrice]:
        if store_id and store_id.strip():
            valid_sid = self._validate_store_id(store_id)
            if country and country.strip() and country.strip().upper() != "ALL":
                ccode = self._validate_country(country)
                if STORE_META_SPECS[valid_sid].country_code != ccode:
                    raise ValueError(
                        f"Store '{valid_sid}' does not belong to country '{ccode}'."
                    )
            target_stores: list[StoreId] = [valid_sid]
        elif country and country.strip():
            if country.strip().upper() == "ALL":
                target_stores = list(ALL_EUROPE_STORE_IDS)
            else:
                ccode = self._validate_country(country)
                target_stores = list(COUNTRIES_META[ccode].store_ids)
        else:
            target_stores = list(STORE_IDS)

        norm_query = _norm_search(query) if query else ""
        norm_category = _norm_search(category) if category else ""

        store_maps: dict[StoreId, dict[str, StoreProductPrice]] = {
            sid: self.get_store_prices_map(sid) for sid in target_stores
        }

        results: list[StoreProductPrice] = []
        for meta in CANONICAL_INGREDIENTS:
            if norm_category:
                if (
                    _norm_search(meta.aisle_id) != norm_category
                    and norm_category not in _norm_search(meta.aisle_name)
                ):
                    continue

            iid = meta.ingredient_id
            for sid in target_stores:
                item = store_maps[sid][iid]
                if norm_query:
                    haystack = _norm_search(
                        " ".join(
                            [
                                iid,
                                meta.name_es,
                                meta.name_en,
                                meta.aisle_name,
                                item.product_name,
                                item.brand,
                                item.loyalty_label or "",
                            ]
                        )
                    )
                    if norm_query not in haystack:
                        continue
                results.append(item)

        return results

    def configure_external_provider(
        self,
        apify_token: Optional[str] = None,
        basketwatch_api_key: Optional[str] = None,
        live_scraping_enabled: Optional[bool] = None,
    ) -> None:
        with self._lock:
            if apify_token is not None:
                cleaned = apify_token.strip()
                self.cache.set_setting("apify_token", cleaned if cleaned else None)
            if basketwatch_api_key is not None:
                cleaned = basketwatch_api_key.strip()
                self.cache.set_setting("basketwatch_api_key", cleaned if cleaned else None)
            if live_scraping_enabled is not None:
                self.cache.set_setting(
                    "live_scraping_enabled", "true" if live_scraping_enabled else "false"
                )

    def get_runtime_settings(self) -> dict[str, bool]:
        live_raw = self.cache.get_setting("live_scraping_enabled", "true")
        live_enabled = str(live_raw).lower() not in ("0", "false", "no", "off")
        apify_configured = bool((self.cache.get_setting("apify_token") or "").strip())
        bw_configured = bool((self.cache.get_setting("basketwatch_api_key") or "").strip())
        return {
            "live_scraping_enabled": live_enabled,
            "apify_token_configured": apify_configured,
            "basketwatch_key_configured": bw_configured,
        }

    def ensure_store_fresh(self, store_id: Optional[str]) -> None:
        """Auto-refresh live prices for `store_id` if never refreshed or older than live window."""
        if not store_id or not store_id.strip():
            return
        try:
            valid_store = self._validate_store_id(store_id)
        except ValueError:
            return

        settings = self.get_runtime_settings()
        if not settings["live_scraping_enabled"] and not (
            settings["apify_token_configured"] or settings["basketwatch_key_configured"]
        ):
            return

        with self._lock:
            meta = self.cache.get_store_refresh_meta(valid_store)
            if meta and meta.get("last_refreshed_epoch") is not None:
                age = time.time() - float(meta["last_refreshed_epoch"])
                if age < self.ttl_seconds:
                    return
            try:
                self.refresh_prices(stores=[valid_store], force=True)
            except Exception:
                # Never break plan generation or catalog browsing if live fetch fails
                return

    def refresh_prices(
        self,
        stores: Optional[list[str]] = None,
        force: bool = False,
        country: Optional[str] = None,
    ) -> RefreshReport:
        if stores:
            target_stores: list[StoreId] = [self._validate_store_id(s) for s in stores]
        elif country and country.strip():
            if country.strip().upper() == "ALL":
                target_stores = list(ALL_EUROPE_STORE_IDS)
            else:
                ccode = self._validate_country(country)
                target_stores = list(COUNTRIES_META[ccode].store_ids)
        else:
            target_stores = list(STORE_IDS)

        unique_stores: list[StoreId] = list(dict.fromkeys(target_stores))
        refreshed_at = utc_now_iso()
        results: dict[str, RefreshStoreResult] = {}

        stores_to_fetch: list[StoreId] = []
        for sid in unique_stores:
            if not force and self.cache.is_store_cache_fresh(sid, ttl_seconds=self.ttl_seconds):
                cached_count = len(self.cache.get_store_prices(sid, ttl_seconds=self.ttl_seconds))
                msg_es, msg_en = normalize_refresh_message(
                    f"Using cached prices ({cached_count} live items within TTL).",
                    sid,
                    fallback_mode="cached",
                )
                res = RefreshStoreResult(
                    store_id=sid,
                    status="cached",
                    items_updated=0,
                    live_matches=cached_count,
                    message=msg_es,
                    message_en=msg_en,
                )
                results[sid] = res
            else:
                stores_to_fetch.append(sid)

        if not stores_to_fetch:
            return RefreshReport(refreshed_at=refreshed_at, results=results)

        apify_token = (self.cache.get_setting("apify_token") or "").strip() or None
        bw_key = (self.cache.get_setting("basketwatch_api_key") or "").strip() or None
        live_enabled = self.get_runtime_settings()["live_scraping_enabled"]

        live_by_store: dict[StoreId, dict[str, StoreProductPrice]] = {
            sid: {} for sid in stores_to_fetch
        }
        source_notes: dict[StoreId, list[str]] = {sid: [] for sid in stores_to_fetch}
        external_note: Optional[str] = None

        # Step 1 (Strictly optional): BasketWatch / Apify only if user configured credentials
        if apify_token or bw_key:
            ext_res = self.external_connector.fetch_prices(
                apify_token=apify_token or "",
                basketwatch_api_key=bw_key or "",
                stores=stores_to_fetch,
            )
            external_note = ext_res.message
            if ext_res.ok:
                for sid, items in ext_res.items_by_store.items():
                    if sid in live_by_store and items:
                        for it in items:
                            live_by_store[sid][it.ingredient_id] = it
                        if ext_res.message:
                            source_notes[sid].append(ext_res.message)

        # Step 2 (100% Free): Direct store connectors (Mercadona JSON, Consum JSON, LD+JSON web)
        # + Open Food Facts Open Prices crowd-verified public API per country
        stores_for_direct = [sid for sid in stores_to_fetch if not live_by_store[sid]]
        direct_results: dict[StoreId, ConnectorResult] = {}

        if live_enabled and stores_for_direct:
            refresh_deadline = time.monotonic() + (18.0 if os.environ.get("VERCEL") == "1" else 45.0)
            max_workers = min(12, len(stores_for_direct))
            executor = ThreadPoolExecutor(max_workers=max_workers)
            try:
                future_map = {
                    executor.submit(self.direct_connector.fetch_store_prices, sid): sid
                    for sid in stores_for_direct
                }
                remaining = max(1.0, refresh_deadline - time.monotonic() - 4.0)
                try:
                    for future in as_completed(future_map, timeout=remaining):
                        sid = future_map[future]
                        try:
                            conn_res = future.result()
                        except Exception as exc:
                            conn_res = ConnectorResult(
                                store_id=sid,
                                ok=False,
                                blocked=True,
                                message=f"Direct refresh failed gracefully: {exc}",
                                error=str(exc),
                            )
                        direct_results[sid] = conn_res
                        for it in conn_res.items:
                            live_by_store[sid][it.ingredient_id] = it
                        if conn_res.items and conn_res.message:
                            source_notes[sid].append(conn_res.message)
                except FuturesTimeoutError:
                    for future, sid in future_map.items():
                        if sid not in direct_results:
                            future.cancel()
                            direct_results[sid] = ConnectorResult(
                                store_id=sid,
                                ok=False,
                                blocked=True,
                                message=f"{STORE_META_SPECS[sid].name} timed out; using cached/reference prices.",
                                error="timeout_budget",
                            )
            finally:
                executor.shutdown(wait=False, cancel_futures=True)

            # Enrich with Open Food Facts Open Prices public API only if time budget remains
            if time.monotonic() < refresh_deadline - 3.0:
                countries_to_query: dict[CountryCode, list[StoreId]] = {}
                for sid in stores_for_direct:
                    ccode = STORE_META_SPECS[sid].country_code
                    countries_to_query.setdefault(ccode, []).append(sid)

                def _query_op_country(item: tuple[CountryCode, list[StoreId]]):
                    ccode, country_sids = item
                    return self.open_prices_connector.fetch_country_prices(
                        country=ccode,
                        target_stores=country_sids,
                    )

                op_exec = ThreadPoolExecutor(max_workers=min(7, max(1, len(countries_to_query))))
                try:
                    op_futures = [
                        op_exec.submit(_query_op_country, item)
                        for item in countries_to_query.items()
                    ]
                    op_remaining = max(0.5, refresh_deadline - time.monotonic() - 1.5)
                    for op_fut in as_completed(op_futures, timeout=op_remaining):
                        op_res = op_fut.result()
                        if op_res.ok:
                            for sid, items in op_res.items_by_store.items():
                                added_for_sid = 0
                                for it in items:
                                    if it.ingredient_id not in live_by_store[sid]:
                                        live_by_store[sid][it.ingredient_id] = it
                                        added_for_sid += 1
                                if added_for_sid > 0:
                                    source_notes[sid].append(
                                        f"Open Prices: +{added_for_sid} precios verificados en {STORE_META_SPECS[sid].name}."
                                    )
                except FuturesTimeoutError:
                    pass
                finally:
                    op_exec.shutdown(wait=False, cancel_futures=True)

            # Targeted per-store Open Prices lookup for focused single-store/country refreshes
            fetch_store_fn = getattr(self.open_prices_connector, "fetch_store_prices", None)
            if callable(fetch_store_fn) and len(stores_to_fetch) <= 10 and time.monotonic() < refresh_deadline - 2.0:
                sparse_stores = [sid for sid in stores_for_direct if len(live_by_store[sid]) < 10]
                for sid in sparse_stores:
                    if time.monotonic() >= refresh_deadline - 1.0:
                        break
                    ccode = STORE_META_SPECS[sid].country_code
                    store_op_items = fetch_store_fn(sid, ccode)
                    added_store_op = 0
                    for it in store_op_items:
                        if it.ingredient_id not in live_by_store[sid]:
                            live_by_store[sid][it.ingredient_id] = it
                            added_store_op += 1
                    if added_store_op > 0:
                        source_notes[sid].append(
                            f"Open Prices tiendas ({STORE_META_SPECS[sid].name}): +{added_store_op} precios."
                        )

        # Persist all newly discovered live items once per store
        for sid, imap in live_by_store.items():
            if imap:
                self.cache.save_prices(list(imap.values()), sync_blob=False)

        # Step 3: Build per-store RefreshStoreResult and persist metadata
        for sid in stores_to_fetch:
            matched_items = live_by_store[sid]
            new_live_count = len(matched_items)
            dir_res = direct_results.get(sid)
            country_name = COUNTRIES_META[STORE_META_SPECS[sid].country_code].name

            if new_live_count > 0:
                raw_live_msg = " · ".join(source_notes[sid]) if source_notes[sid] else (
                    f"Updated {new_live_count} live prices for {STORE_META_SPECS[sid].name}."
                )
                msg_es, msg_en = normalize_refresh_message(
                    raw_live_msg, sid, fallback_mode="live"
                )
                store_result = RefreshStoreResult(
                    store_id=sid,
                    status="live",
                    items_updated=new_live_count,
                    live_matches=new_live_count,
                    message=msg_es,
                    message_en=msg_en,
                )
            else:
                existing_cached = self.cache.get_store_prices(sid, ttl_seconds=self.ttl_seconds)
                if existing_cached:
                    raw_cached_reason = (
                        dir_res.message
                        if dir_res and dir_res.message
                        else (external_note or "Live fetch disabled; kept valid cached prices.")
                    )
                    msg_es, msg_en = normalize_refresh_message(
                        raw_cached_reason, sid, fallback_mode="cached"
                    )
                    store_result = RefreshStoreResult(
                        store_id=sid,
                        status="cached",
                        items_updated=0,
                        live_matches=len(existing_cached),
                        message=msg_es,
                        message_en=msg_en,
                    )
                else:
                    country_name_en = _COUNTRY_NAMES_EN.get(
                        STORE_META_SPECS[sid].country_code, country_name
                    )
                    if not live_enabled and not (apify_token or bw_key):
                        msg_es = (
                            f"Consulta en vivo desactivada en ajustes; usando el catálogo de referencia de {country_name}."
                        )
                        msg_en = (
                            f"Live scraping disabled in settings; using {country_name_en} reference catalog."
                        )
                    elif dir_res and dir_res.message:
                        msg_es, msg_en = normalize_refresh_message(
                            dir_res.message, sid, fallback_mode="reference"
                        )
                    elif external_note:
                        msg_es, msg_en = normalize_refresh_message(
                            external_note, sid, fallback_mode="reference"
                        )
                    else:
                        msg_es = f"Usando el catálogo curado de referencia de {country_name}."
                        msg_en = f"Using curated {country_name_en} reference catalog."
                    store_result = RefreshStoreResult(
                        store_id=sid,
                        status="reference",
                        items_updated=0,
                        live_matches=0,
                        message=msg_es,
                        message_en=msg_en,
                    )

            self.cache.save_store_refresh_meta(store_result, refreshed_at=refreshed_at, sync_blob=False)
            results[sid] = store_result

        # Step 4: Persist consolidated price + refresh metadata snapshot once to Vercel Blob
        self.cache.persist_snapshot_to_blob()

        return RefreshReport(refreshed_at=refreshed_at, results=results)

    def get_health_meta(self) -> dict:
        all_cached = self.cache.get_all_valid_prices(ttl_seconds=self.ttl_seconds)
        refresh_meta = self.cache.get_all_refresh_meta()
        settings = self.get_runtime_settings()

        stores_freshness: dict[str, PriceSource] = {}
        for sid in STORE_IDS:
            cmap = all_cached.get(sid, {})
            stores_freshness[sid] = self._resolve_store_freshness(sid, cmap)

        cached_items_count = sum(len(cmap) for cmap in all_cached.values())

        fresh_values = set(stores_freshness.values())
        if fresh_values == {"live"}:
            mode = "live"
        elif (
            "live" in fresh_values
            or "cached" in fresh_values
            or cached_items_count > 0
            or settings["live_scraping_enabled"]
            or settings["apify_token_configured"]
            or settings["basketwatch_key_configured"]
        ):
            mode = "hybrid"
        else:
            mode = "reference"

        last_refresh: Optional[str] = None
        if refresh_meta:
            timestamps = [
                str(m["last_refreshed_at"])
                for m in refresh_meta.values()
                if m.get("last_refreshed_at")
            ]
            if timestamps:
                last_refresh = max(timestamps)

        return {
            "stores": list(STORE_IDS),
            "price_source_mode": mode,
            "last_price_refresh": last_refresh,
            "stores_freshness": stores_freshness,
            "cached_items_count": cached_items_count,
        }


_singleton_lock = threading.Lock()
_price_service_instance: Optional[PriceService] = None


def get_price_service() -> PriceService:
    """Return process-wide singleton PriceService instance."""
    global _price_service_instance
    if _price_service_instance is None:
        with _singleton_lock:
            if _price_service_instance is None:
                _price_service_instance = PriceService()
    return _price_service_instance


def reset_price_service() -> None:
    """Reset the singleton instance (primarily for tests)."""
    global _price_service_instance
    with _singleton_lock:
        _price_service_instance = None
