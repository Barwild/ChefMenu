"""Ireland Supermarket Real-Time Price Service.

Combines:
1. Curated 100% canonical Ireland reference catalog (72 ingredients x 5 stores).
2. SQLite cache with 6-hour TTL and persistent runtime provider settings.
3. Pluggable BasketWatch / Apify dataset connector and direct Irish store HTTP
   connectors with strict timeouts and graceful per-store fallback.
"""
from __future__ import annotations

import os
import threading
import unicodedata
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Optional

from app.catalog_ids import CANONICAL_INGREDIENTS, INGREDIENTS_BY_ID
from app.prices.cache import DEFAULT_TTL_SECONDS, PriceCache, utc_now_iso
from app.prices.catalog_data import (
    REFERENCE_CATALOG,
    REFERENCE_CATALOG_UPDATED_AT,
    STORE_IDS,
    build_store_info,
)
from app.prices.connectors import (
    BasketWatchApifyConnector,
    ConnectorResult,
    DirectIrishStoreConnector,
)
from app.schemas import (
    IngredientMeta,
    PriceSource,
    RefreshReport,
    RefreshStoreResult,
    StoreId,
    StoreInfo,
    StoreProductPrice,
)


def _norm_search(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text.lower())
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch)).strip()


class PriceService:
    """Facade for Ireland supermarket pricing, live refreshes, and provider settings."""

    def __init__(
        self,
        cache: Optional[PriceCache] = None,
        direct_connector: Optional[DirectIrishStoreConnector] = None,
        external_connector: Optional[BasketWatchApifyConnector] = None,
        ttl_seconds: int = DEFAULT_TTL_SECONDS,
    ) -> None:
        self.cache = cache if cache is not None else PriceCache(ttl_seconds=ttl_seconds)
        self.direct_connector = (
            direct_connector if direct_connector is not None else DirectIrishStoreConnector()
        )
        self.external_connector = (
            external_connector if external_connector is not None else BasketWatchApifyConnector()
        )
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

    def _validate_store_id(self, store_id: str) -> StoreId:
        if store_id not in STORE_IDS:
            raise ValueError(
                f"Unknown Irish supermarket '{store_id}'. Supported stores: {', '.join(STORE_IDS)}"
            )
        return store_id  # type: ignore[return-value]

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

    def get_stores(self) -> list[StoreInfo]:
        all_cached = self.cache.get_all_valid_prices(ttl_seconds=self.ttl_seconds)
        refresh_meta = self.cache.get_all_refresh_meta()
        stores: list[StoreInfo] = []

        for store_id in STORE_IDS:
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
    ) -> list[StoreProductPrice]:
        target_stores: list[StoreId] = (
            [self._validate_store_id(store_id.strip())]
            if store_id and store_id.strip()
            else list(STORE_IDS)
        )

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

    def refresh_prices(
        self,
        stores: Optional[list[str]] = None,
        force: bool = False,
    ) -> RefreshReport:
        target_stores: list[StoreId] = (
            [self._validate_store_id(s) for s in stores] if stores else list(STORE_IDS)
        )
        # Preserve order, deduplicate
        unique_stores: list[StoreId] = list(dict.fromkeys(target_stores))
        refreshed_at = utc_now_iso()
        results: dict[str, RefreshStoreResult] = {}

        stores_to_fetch: list[StoreId] = []
        for sid in unique_stores:
            if not force and self.cache.is_store_cache_fresh(sid, ttl_seconds=self.ttl_seconds):
                cached_count = len(self.cache.get_store_prices(sid, ttl_seconds=self.ttl_seconds))
                res = RefreshStoreResult(
                    store_id=sid,
                    status="cached",
                    items_updated=0,
                    live_matches=cached_count,
                    message=f"Using cached prices ({cached_count} live items within TTL).",
                )
                results[sid] = res
            else:
                stores_to_fetch.append(sid)

        if not stores_to_fetch:
            return RefreshReport(refreshed_at=refreshed_at, results=results)

        apify_token = (self.cache.get_setting("apify_token") or "").strip() or None
        bw_key = (self.cache.get_setting("basketwatch_api_key") or "").strip() or None
        live_enabled = self.get_runtime_settings()["live_scraping_enabled"]

        external_items_by_store: dict[StoreId, list[StoreProductPrice]] = {}
        external_note: Optional[str] = None

        # Step 1: Try BasketWatch / Apify feed when credentials are configured
        if apify_token or bw_key:
            ext_res = self.external_connector.fetch_prices(
                apify_token=apify_token or "",
                basketwatch_api_key=bw_key or "",
                stores=stores_to_fetch,
            )
            external_note = ext_res.message
            if ext_res.ok:
                for sid, items in ext_res.items_by_store.items():
                    if items:
                        self.cache.save_prices(items, sync_blob=False)
                        external_items_by_store[sid] = items

        # Step 2: Direct Irish supermarket connectors for stores still missing live data
        stores_for_direct = [
            sid for sid in stores_to_fetch if sid not in external_items_by_store
        ]
        direct_results: dict[StoreId, ConnectorResult] = {}

        if live_enabled and stores_for_direct:
            max_workers = min(5, len(stores_for_direct))
            with ThreadPoolExecutor(max_workers=max_workers) as executor:
                future_map = {
                    executor.submit(self.direct_connector.fetch_store_prices, sid): sid
                    for sid in stores_for_direct
                }
                for future in as_completed(future_map):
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
                    if conn_res.items:
                        self.cache.save_prices(conn_res.items, sync_blob=False)

        # Step 3: Build per-store RefreshStoreResult and persist metadata
        for sid in stores_to_fetch:
            ext_items = external_items_by_store.get(sid, [])
            dir_res = direct_results.get(sid)
            dir_items = dir_res.items if dir_res else []
            new_live_count = len(ext_items) + len(dir_items)

            if new_live_count > 0:
                msg = (
                    external_note
                    if ext_items and external_note
                    else (dir_res.message if dir_res else f"Updated {new_live_count} live prices.")
                )
                store_result = RefreshStoreResult(
                    store_id=sid,
                    status="live",
                    items_updated=new_live_count,
                    live_matches=new_live_count,
                    message=msg,
                )
            else:
                existing_cached = self.cache.get_store_prices(sid, ttl_seconds=self.ttl_seconds)
                if existing_cached:
                    fallback_reason = (
                        dir_res.message
                        if dir_res
                        else (external_note or "Live fetch disabled; kept valid cached prices.")
                    )
                    store_result = RefreshStoreResult(
                        store_id=sid,
                        status="cached",
                        items_updated=0,
                        live_matches=len(existing_cached),
                        message=fallback_reason,
                    )
                else:
                    if not live_enabled and not (apify_token or bw_key):
                        fallback_reason = (
                            "Live scraping disabled in settings; using Ireland reference catalog."
                        )
                    elif dir_res and dir_res.message:
                        fallback_reason = dir_res.message
                    elif external_note:
                        fallback_reason = f"{external_note}. Using Ireland reference catalog."
                    else:
                        fallback_reason = "Using curated Ireland reference catalog."
                    store_result = RefreshStoreResult(
                        store_id=sid,
                        status="reference",
                        items_updated=0,
                        live_matches=0,
                        message=fallback_reason,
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
        cached_items_count = 0
        for sid in STORE_IDS:
            cmap = all_cached.get(sid, {})
            cached_items_count += len(cmap)
            stores_freshness[sid] = self._resolve_store_freshness(sid, cmap)

        fresh_values = set(stores_freshness.values())
        if fresh_values == {"live"}:
            mode = "live"
        elif (
            "live" in fresh_values
            or "cached" in fresh_values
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
