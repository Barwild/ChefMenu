"""SQLite persistence layer for Ireland supermarket prices, refresh metadata, and runtime settings."""
from __future__ import annotations

import os
import sqlite3
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Optional

from app.prices.blob_store import VercelBlobStore
from app.prices.europe_catalog import EUROPE_STORE_SPECS
from app.schemas import PriceSource, RefreshStoreResult, StoreId, StoreProductPrice

DEFAULT_TTL_SECONDS = 7 * 24 * 3600  # 7 days (weekly Thursday refresh stays valid all week)
LIVE_FRESH_WINDOW_SECONDS = 6 * 3600  # 6 hours considered "live", then "cached" until 7-day TTL
PRICES_SNAPSHOT_BLOB_PATH = "chefmenu/prices_snapshot.json"


def _resolve_default_db_path() -> Path:
    custom_dir = os.environ.get("CHEFMENU_DATA_DIR")
    if custom_dir:
        return Path(custom_dir) / "prices_cache.db"
    if os.environ.get("VERCEL"):
        return Path("/tmp/chefmenu/prices_cache.db")
    return Path(__file__).resolve().parents[2] / "data" / "prices_cache.db"


DEFAULT_DB_PATH = _resolve_default_db_path()


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class PriceCache:
    """Thread-safe SQLite store for cached live prices, store freshness, and provider settings."""

    def __init__(
        self,
        db_path: Path | str | None = None,
        ttl_seconds: int = DEFAULT_TTL_SECONDS,
        live_window_seconds: int = LIVE_FRESH_WINDOW_SECONDS,
        blob_store: Optional[VercelBlobStore] = None,
    ) -> None:
        self.db_path = Path(db_path) if db_path is not None else DEFAULT_DB_PATH
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.ttl_seconds = ttl_seconds
        self.live_window_seconds = live_window_seconds
        self.blob_store = blob_store if blob_store is not None else VercelBlobStore()
        self.last_blob_persisted: bool = False
        self._lock = threading.RLock()
        self._init_schema()
        self.hydrate_from_blob(force=False)

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=5.0)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._lock:
            with self._connect() as conn:
                conn.executescript(
                    """
                    CREATE TABLE IF NOT EXISTS cached_prices (
                        ingredient_id TEXT NOT NULL,
                        store_id TEXT NOT NULL,
                        product_name TEXT NOT NULL,
                        brand TEXT NOT NULL,
                        pack_size REAL NOT NULL,
                        pack_unit TEXT NOT NULL,
                        price_eur REAL NOT NULL,
                        promo_price_eur REAL,
                        loyalty_label TEXT,
                        unit_price_eur REAL NOT NULL,
                        unit_price_label TEXT NOT NULL,
                        source TEXT NOT NULL,
                        product_url TEXT,
                        updated_at TEXT NOT NULL,
                        fetched_epoch REAL NOT NULL,
                        PRIMARY KEY (ingredient_id, store_id)
                    );

                    CREATE INDEX IF NOT EXISTS idx_cached_prices_store
                        ON cached_prices (store_id);

                    CREATE TABLE IF NOT EXISTS store_refresh_meta (
                        store_id TEXT PRIMARY KEY,
                        status TEXT NOT NULL,
                        items_updated INTEGER NOT NULL,
                        live_matches INTEGER NOT NULL,
                        message TEXT NOT NULL,
                        last_refreshed_at TEXT NOT NULL,
                        last_refreshed_epoch REAL NOT NULL
                    );

                    CREATE TABLE IF NOT EXISTS runtime_settings (
                        key TEXT PRIMARY KEY,
                        value TEXT,
                        updated_at TEXT NOT NULL
                    );
                    """
                )
                conn.commit()

    def hydrate_from_blob(self, force: bool = False) -> bool:
        """Hydrate SQLite cached_prices and store_refresh_meta from Vercel Blob on cold start."""
        if not self.blob_store.enabled:
            return False
        with self._lock:
            if not force:
                with self._connect() as conn:
                    count_row = conn.execute("SELECT COUNT(*) AS cnt FROM cached_prices").fetchone()
                    if count_row is not None and int(count_row["cnt"]) > 0:
                        return False

        snapshot = self.blob_store.get_json(PRICES_SNAPSHOT_BLOB_PATH)
        if not isinstance(snapshot, dict):
            return False

        raw_prices = snapshot.get("prices")
        raw_meta = snapshot.get("refresh_meta")

        price_rows: list[tuple[Any, ...]] = []
        if isinstance(raw_prices, list):
            for entry in raw_prices:
                if not isinstance(entry, dict):
                    continue
                try:
                    price_rows.append(
                        (
                            str(entry["ingredient_id"]),
                            str(entry["store_id"]),
                            str(entry["product_name"]),
                            str(entry["brand"]),
                            float(entry["pack_size"]),
                            str(entry["pack_unit"]),
                            float(entry["price_eur"]),
                            (
                                float(entry["promo_price_eur"])
                                if entry.get("promo_price_eur") is not None
                                else None
                            ),
                            entry.get("loyalty_label"),
                            float(entry["unit_price_eur"]),
                            str(entry["unit_price_label"]),
                            str(entry.get("source") or "cached"),
                            entry.get("product_url"),
                            str(entry.get("updated_at") or utc_now_iso()),
                            float(entry.get("fetched_epoch") or time.time()),
                        )
                    )
                except (KeyError, TypeError, ValueError):
                    continue

        meta_entries: list[dict[str, Any]] = []
        if isinstance(raw_meta, dict):
            for sid, m in raw_meta.items():
                if isinstance(m, dict):
                    merged = dict(m)
                    merged.setdefault("store_id", sid)
                    meta_entries.append(merged)
        elif isinstance(raw_meta, list):
            for m in raw_meta:
                if isinstance(m, dict):
                    meta_entries.append(m)

        meta_rows: list[tuple[Any, ...]] = []
        for m in meta_entries:
            try:
                meta_rows.append(
                    (
                        str(m["store_id"]),
                        str(m.get("status") or "cached"),
                        int(m.get("items_updated") or 0),
                        int(m.get("live_matches") or 0),
                        str(m.get("message") or ""),
                        str(m.get("last_refreshed_at") or utc_now_iso()),
                        float(m.get("last_refreshed_epoch") or time.time()),
                    )
                )
            except (KeyError, TypeError, ValueError):
                continue

        if not price_rows and not meta_rows:
            return False

        with self._lock:
            with self._connect() as conn:
                if price_rows:
                    conn.executemany(
                        """
                        INSERT INTO cached_prices (
                            ingredient_id, store_id, product_name, brand,
                            pack_size, pack_unit, price_eur, promo_price_eur,
                            loyalty_label, unit_price_eur, unit_price_label,
                            source, product_url, updated_at, fetched_epoch
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT(ingredient_id, store_id) DO UPDATE SET
                            product_name = excluded.product_name,
                            brand = excluded.brand,
                            pack_size = excluded.pack_size,
                            pack_unit = excluded.pack_unit,
                            price_eur = excluded.price_eur,
                            promo_price_eur = excluded.promo_price_eur,
                            loyalty_label = excluded.loyalty_label,
                            unit_price_eur = excluded.unit_price_eur,
                            unit_price_label = excluded.unit_price_label,
                            source = excluded.source,
                            product_url = excluded.product_url,
                            updated_at = excluded.updated_at,
                            fetched_epoch = excluded.fetched_epoch
                        """,
                        price_rows,
                    )
                if meta_rows:
                    conn.executemany(
                        """
                        INSERT INTO store_refresh_meta (
                            store_id, status, items_updated, live_matches,
                            message, last_refreshed_at, last_refreshed_epoch
                        ) VALUES (?, ?, ?, ?, ?, ?, ?)
                        ON CONFLICT(store_id) DO UPDATE SET
                            status = excluded.status,
                            items_updated = excluded.items_updated,
                            live_matches = excluded.live_matches,
                            message = excluded.message,
                            last_refreshed_at = excluded.last_refreshed_at,
                            last_refreshed_epoch = excluded.last_refreshed_epoch
                        """,
                        meta_rows,
                    )
                conn.commit()
        return True

    def export_snapshot(self) -> dict[str, Any]:
        """Serialize current SQLite cached_prices and store_refresh_meta for Blob storage."""
        with self._lock:
            with self._connect() as conn:
                price_rows = conn.execute("SELECT * FROM cached_prices").fetchall()
                meta_rows = conn.execute("SELECT * FROM store_refresh_meta").fetchall()
        return {
            "version": 1,
            "updated_at": utc_now_iso(),
            "prices": [dict(row) for row in price_rows],
            "refresh_meta": {row["store_id"]: dict(row) for row in meta_rows},
        }

    def persist_snapshot_to_blob(self) -> bool:
        """Best-effort upload of consolidated price snapshot to Vercel Blob."""
        if not self.blob_store.enabled:
            self.last_blob_persisted = False
            return False
        try:
            snapshot = self.export_snapshot()
            url = self.blob_store.put_json(PRICES_SNAPSHOT_BLOB_PATH, snapshot)
            self.last_blob_persisted = bool(url)
            return self.last_blob_persisted
        except Exception:
            self.last_blob_persisted = False
            return False

    def _row_to_product_price(
        self,
        row: sqlite3.Row,
        now_epoch: float,
        live_window_seconds: int,
    ) -> StoreProductPrice:
        age = max(0.0, now_epoch - float(row["fetched_epoch"]))
        stored_source = row["source"]
        effective_source: PriceSource
        if stored_source == "live" and age <= live_window_seconds:
            effective_source = "live"
        elif stored_source in ("live", "cached"):
            effective_source = "cached"
        else:
            effective_source = "reference"

        spec = EUROPE_STORE_SPECS.get(row["store_id"])
        country_code = spec.country_code if spec is not None else "IE"
        currency_symbol = spec.currency_symbol if spec is not None else "€"

        return StoreProductPrice(
            ingredient_id=row["ingredient_id"],
            store_id=row["store_id"],
            country_code=country_code,
            currency_symbol=currency_symbol,
            product_name=row["product_name"],
            brand=row["brand"],
            pack_size=float(row["pack_size"]),
            pack_unit=row["pack_unit"],
            price_eur=float(row["price_eur"]),
            promo_price_eur=float(row["promo_price_eur"]) if row["promo_price_eur"] is not None else None,
            loyalty_label=row["loyalty_label"],
            unit_price_eur=float(row["unit_price_eur"]),
            unit_price_label=row["unit_price_label"],
            source=effective_source,
            product_url=row["product_url"],
            updated_at=row["updated_at"],
        )

    def save_prices(
        self,
        items: Iterable[StoreProductPrice],
        fetched_epoch: Optional[float] = None,
        sync_blob: bool = True,
    ) -> int:
        now_epoch = time.time() if fetched_epoch is None else float(fetched_epoch)
        rows = [
            (
                item.ingredient_id,
                item.store_id,
                item.product_name,
                item.brand,
                float(item.pack_size),
                item.pack_unit,
                float(item.price_eur),
                float(item.promo_price_eur) if item.promo_price_eur is not None else None,
                item.loyalty_label,
                float(item.unit_price_eur),
                item.unit_price_label,
                item.source,
                item.product_url,
                item.updated_at,
                now_epoch,
            )
            for item in items
        ]
        if not rows:
            return 0
        with self._lock:
            with self._connect() as conn:
                conn.executemany(
                    """
                    INSERT INTO cached_prices (
                        ingredient_id, store_id, product_name, brand,
                        pack_size, pack_unit, price_eur, promo_price_eur,
                        loyalty_label, unit_price_eur, unit_price_label,
                        source, product_url, updated_at, fetched_epoch
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(ingredient_id, store_id) DO UPDATE SET
                        product_name = excluded.product_name,
                        brand = excluded.brand,
                        pack_size = excluded.pack_size,
                        pack_unit = excluded.pack_unit,
                        price_eur = excluded.price_eur,
                        promo_price_eur = excluded.promo_price_eur,
                        loyalty_label = excluded.loyalty_label,
                        unit_price_eur = excluded.unit_price_eur,
                        unit_price_label = excluded.unit_price_label,
                        source = excluded.source,
                        product_url = excluded.product_url,
                        updated_at = excluded.updated_at,
                        fetched_epoch = excluded.fetched_epoch
                    """,
                    rows,
                )
                conn.commit()
        if sync_blob and self.blob_store.enabled:
            self.persist_snapshot_to_blob()
        return len(rows)

    def get_price(
        self,
        ingredient_id: str,
        store_id: StoreId,
        ttl_seconds: Optional[int] = None,
        allow_expired: bool = False,
    ) -> Optional[StoreProductPrice]:
        ttl = self.ttl_seconds if ttl_seconds is None else ttl_seconds
        now_epoch = time.time()
        with self._lock:
            with self._connect() as conn:
                row = conn.execute(
                    """
                    SELECT * FROM cached_prices
                    WHERE ingredient_id = ? AND store_id = ?
                    """,
                    (ingredient_id, store_id),
                ).fetchone()
        if row is None:
            return None
        if not allow_expired and (now_epoch - float(row["fetched_epoch"])) > ttl:
            return None
        return self._row_to_product_price(row, now_epoch, self.live_window_seconds)

    def get_store_prices(
        self,
        store_id: StoreId,
        ttl_seconds: Optional[int] = None,
        allow_expired: bool = False,
    ) -> dict[str, StoreProductPrice]:
        ttl = self.ttl_seconds if ttl_seconds is None else ttl_seconds
        now_epoch = time.time()
        cutoff = now_epoch - ttl
        with self._lock:
            with self._connect() as conn:
                if allow_expired:
                    rows = conn.execute(
                        "SELECT * FROM cached_prices WHERE store_id = ?",
                        (store_id,),
                    ).fetchall()
                else:
                    rows = conn.execute(
                        """
                        SELECT * FROM cached_prices
                        WHERE store_id = ? AND fetched_epoch >= ?
                        """,
                        (store_id, cutoff),
                    ).fetchall()
        return {
            row["ingredient_id"]: self._row_to_product_price(row, now_epoch, self.live_window_seconds)
            for row in rows
        }

    def get_all_valid_prices(
        self,
        ttl_seconds: Optional[int] = None,
    ) -> dict[str, dict[str, StoreProductPrice]]:
        ttl = self.ttl_seconds if ttl_seconds is None else ttl_seconds
        now_epoch = time.time()
        cutoff = now_epoch - ttl
        with self._lock:
            with self._connect() as conn:
                rows = conn.execute(
                    "SELECT * FROM cached_prices WHERE fetched_epoch >= ?",
                    (cutoff,),
                ).fetchall()
        grouped: dict[str, dict[str, StoreProductPrice]] = {}
        for row in rows:
            price = self._row_to_product_price(row, now_epoch, self.live_window_seconds)
            grouped.setdefault(price.store_id, {})[price.ingredient_id] = price
        return grouped

    def clear_prices(self, store_id: Optional[StoreId] = None) -> None:
        with self._lock:
            with self._connect() as conn:
                if store_id is None:
                    conn.execute("DELETE FROM cached_prices")
                else:
                    conn.execute("DELETE FROM cached_prices WHERE store_id = ?", (store_id,))
                conn.commit()

    def save_store_refresh_meta(
        self,
        result: RefreshStoreResult,
        refreshed_at: Optional[str] = None,
        refreshed_epoch: Optional[float] = None,
        sync_blob: bool = True,
    ) -> None:
        ts_iso = refreshed_at or utc_now_iso()
        ts_epoch = time.time() if refreshed_epoch is None else float(refreshed_epoch)
        with self._lock:
            with self._connect() as conn:
                conn.execute(
                    """
                    INSERT INTO store_refresh_meta (
                        store_id, status, items_updated, live_matches,
                        message, last_refreshed_at, last_refreshed_epoch
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(store_id) DO UPDATE SET
                        status = excluded.status,
                        items_updated = excluded.items_updated,
                        live_matches = excluded.live_matches,
                        message = excluded.message,
                        last_refreshed_at = excluded.last_refreshed_at,
                        last_refreshed_epoch = excluded.last_refreshed_epoch
                    """,
                    (
                        result.store_id,
                        result.status,
                        int(result.items_updated),
                        int(result.live_matches),
                        result.message,
                        ts_iso,
                        ts_epoch,
                    ),
                )
                conn.commit()
        if sync_blob and self.blob_store.enabled:
            self.persist_snapshot_to_blob()

    def get_store_refresh_meta(self, store_id: StoreId) -> Optional[dict]:
        with self._lock:
            with self._connect() as conn:
                row = conn.execute(
                    "SELECT * FROM store_refresh_meta WHERE store_id = ?",
                    (store_id,),
                ).fetchone()
        if row is None:
            return None
        return dict(row)

    def get_all_refresh_meta(self) -> dict[str, dict]:
        with self._lock:
            with self._connect() as conn:
                rows = conn.execute("SELECT * FROM store_refresh_meta").fetchall()
        return {row["store_id"]: dict(row) for row in rows}

    def is_store_cache_fresh(
        self,
        store_id: StoreId,
        ttl_seconds: Optional[int] = None,
    ) -> bool:
        ttl = self.ttl_seconds if ttl_seconds is None else ttl_seconds
        meta = self.get_store_refresh_meta(store_id)
        if not meta:
            return False
        age = time.time() - float(meta["last_refreshed_epoch"])
        if age > ttl:
            return False
        return len(self.get_store_prices(store_id, ttl_seconds=ttl)) > 0

    def get_setting(self, key: str, default: Optional[str] = None) -> Optional[str]:
        with self._lock:
            with self._connect() as conn:
                row = conn.execute(
                    "SELECT value FROM runtime_settings WHERE key = ?",
                    (key,),
                ).fetchone()
        if row is None or row["value"] is None:
            return default
        return str(row["value"])

    def set_setting(self, key: str, value: Optional[str]) -> None:
        now_iso = utc_now_iso()
        with self._lock:
            with self._connect() as conn:
                if value is None:
                    conn.execute("DELETE FROM runtime_settings WHERE key = ?", (key,))
                else:
                    conn.execute(
                        """
                        INSERT INTO runtime_settings (key, value, updated_at)
                        VALUES (?, ?, ?)
                        ON CONFLICT(key) DO UPDATE SET
                            value = excluded.value,
                            updated_at = excluded.updated_at
                        """,
                        (key, str(value), now_iso),
                    )
                conn.commit()

    def get_all_settings(self) -> dict[str, str]:
        with self._lock:
            with self._connect() as conn:
                rows = conn.execute("SELECT key, value FROM runtime_settings").fetchall()
        return {row["key"]: str(row["value"]) for row in rows if row["value"] is not None}
