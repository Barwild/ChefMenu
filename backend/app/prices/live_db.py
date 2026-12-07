"""Standalone SQLite database for complete live/app supermarket prices and history."""
from __future__ import annotations

import json
import sqlite3
from pathlib import Path
from typing import Any

from app.catalog_ids import CANONICAL_INGREDIENTS
from app.prices.cache import utc_now_iso
from app.prices.catalog_data import COUNTRIES_META, STORE_META_SPECS
from app.prices.europe_catalog import EUROPE_STORE_SPECS

DEFAULT_LIVE_DB_PATH = Path(__file__).resolve().parents[2] / "data" / "live_app_prices.db"


class LiveAppPricesDB:
    """Dedicated SQLite store for supermarket metadata, canonical ingredients, live prices, and snapshots."""

    def __init__(self, db_path: Path | str | None = None) -> None:
        self.db_path = Path(db_path) if db_path is not None else DEFAULT_LIVE_DB_PATH
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=5.0)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS stores (
                    store_id TEXT PRIMARY KEY,
                    store_name TEXT NOT NULL,
                    country_code TEXT NOT NULL,
                    country_name TEXT NOT NULL,
                    currency_code TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS ingredients (
                    ingredient_id TEXT PRIMARY KEY,
                    display_name TEXT NOT NULL,
                    aisle TEXT NOT NULL,
                    default_unit TEXT NOT NULL,
                    allergens_json TEXT NOT NULL,
                    diet_exclusions_json TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS live_prices (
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
                    PRIMARY KEY (ingredient_id, store_id)
                );

                CREATE INDEX IF NOT EXISTS idx_live_prices_store
                    ON live_prices (store_id);

                CREATE TABLE IF NOT EXISTS price_snapshots (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    captured_at TEXT NOT NULL,
                    store_id TEXT NOT NULL,
                    ingredient_id TEXT NOT NULL,
                    price_eur REAL NOT NULL,
                    promo_price_eur REAL,
                    source TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_price_snapshots_store_time
                    ON price_snapshots (store_id, captured_at);
                """
            )
            conn.commit()

    def sync_from_price_service(self, price_service: Any, record_snapshot: bool = True) -> dict[str, int]:
        """Populate stores, ingredients, live_prices, and optional snapshot history from PriceService."""
        now = utc_now_iso()
        all_specs: list[tuple[str, str, str]] = []
        for sid, spec in STORE_META_SPECS.items():
            all_specs.append((sid, spec.name, spec.country_code))
        for sid, espec in EUROPE_STORE_SPECS.items():
            if not any(s[0] == sid for s in all_specs):
                ccode = getattr(espec, "country_code", getattr(espec, "country", "IE"))
                all_specs.append((sid, espec.name, ccode))

        stores_rows = []
        for sid, sname, ccode in all_specs:
            cmeta = COUNTRIES_META.get(ccode)
            cname = cmeta.name if cmeta else ccode
            curr = cmeta.currency_code if cmeta else "EUR"
            stores_rows.append((sid, sname, ccode, cname, curr, now))

        ing_rows = [
            (
                ing.ingredient_id,
                ing.name_es,
                ing.aisle_name,
                ing.default_unit,
                json.dumps(list(ing.allergens), ensure_ascii=False),
                json.dumps(list(ing.diet_exclusions), ensure_ascii=False),
            )
            for ing in CANONICAL_INGREDIENTS
        ]

        price_rows = []
        snapshot_rows = []
        for sid, _, _ in all_specs:
            pmap = price_service.get_store_prices_map(sid)
            for ing_id, item in pmap.items():
                price_rows.append(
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
                        str(item.source),
                        item.product_url,
                        item.updated_at or now,
                    )
                )
                if record_snapshot:
                    snapshot_rows.append(
                        (
                            now,
                            item.store_id,
                            item.ingredient_id,
                            float(item.price_eur),
                            float(item.promo_price_eur) if item.promo_price_eur is not None else None,
                            str(item.source),
                        )
                    )

        with self._connect() as conn:
            conn.executemany(
                """
                INSERT INTO stores (store_id, store_name, country_code, country_name, currency_code, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(store_id) DO UPDATE SET
                    store_name=excluded.store_name,
                    country_code=excluded.country_code,
                    country_name=excluded.country_name,
                    currency_code=excluded.currency_code,
                    updated_at=excluded.updated_at
                """,
                stores_rows,
            )
            conn.executemany(
                """
                INSERT INTO ingredients (ingredient_id, display_name, aisle, default_unit, allergens_json, diet_exclusions_json)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(ingredient_id) DO UPDATE SET
                    display_name=excluded.display_name,
                    aisle=excluded.aisle,
                    default_unit=excluded.default_unit,
                    allergens_json=excluded.allergens_json,
                    diet_exclusions_json=excluded.diet_exclusions_json
                """,
                ing_rows,
            )
            conn.executemany(
                """
                INSERT INTO live_prices (
                    ingredient_id, store_id, product_name, brand, pack_size, pack_unit,
                    price_eur, promo_price_eur, loyalty_label, unit_price_eur, unit_price_label,
                    source, product_url, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(ingredient_id, store_id) DO UPDATE SET
                    product_name=excluded.product_name,
                    brand=excluded.brand,
                    pack_size=excluded.pack_size,
                    pack_unit=excluded.pack_unit,
                    price_eur=excluded.price_eur,
                    promo_price_eur=excluded.promo_price_eur,
                    loyalty_label=excluded.loyalty_label,
                    unit_price_eur=excluded.unit_price_eur,
                    unit_price_label=excluded.unit_price_label,
                    source=excluded.source,
                    product_url=excluded.product_url,
                    updated_at=excluded.updated_at
                """,
                price_rows,
            )
            if snapshot_rows:
                conn.executemany(
                    """
                    INSERT INTO price_snapshots (captured_at, store_id, ingredient_id, price_eur, promo_price_eur, source)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    snapshot_rows,
                )
            conn.commit()

        return {
            "stores": len(stores_rows),
            "ingredients": len(ing_rows),
            "live_prices": len(price_rows),
            "snapshots_added": len(snapshot_rows),
        }
