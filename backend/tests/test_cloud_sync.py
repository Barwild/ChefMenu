"""Comprehensive pytest suite for Vercel Blob persistence, weekly cron, and Apify BasketWatch integration."""
from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.planner.optimizer import DietPlannerService, PlanStore
from app.prices.blob_store import VERCEL_BLOB_API_BASE, VercelBlobStore
from app.prices.cache import (
    DEFAULT_TTL_SECONDS,
    LIVE_FRESH_WINDOW_SECONDS,
    PRICES_SNAPSHOT_BLOB_PATH,
    PriceCache,
)
from app.prices.catalog_data import ALL_EUROPE_STORE_IDS, STORE_IDS
from app.prices.connectors import (
    APIFY_ACTOR_TIMEOUT_SECONDS,
    DEFAULT_APIFY_ACTOR_SYNC_URL,
    BasketWatchApifyConnector,
    DirectIrishStoreConnector,
)
from app.prices.service import PriceService
from app.schemas import PlanRequest, RefreshStoreResult, StoreProductPrice
from main import app


class InMemoryVercelBlobTransport(httpx.BaseTransport):
    """Mock httpx transport emulating Vercel Blob REST API v7 (PUT, list GET, download GET)."""

    def __init__(self, expected_token: str = "vercel_blob_rw_test_token") -> None:
        self.expected_token = expected_token
        self.blobs: dict[str, bytes] = {}
        self.requests: list[httpx.Request] = []
        self.fail_mode: bool = False

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.fail_mode:
            raise httpx.ConnectError("Simulated Vercel Blob outage")

        host = request.url.host
        # Blob download CDN request
        if host == "mock-cdn.public.blob.vercel-storage.com":
            pathname = request.url.path.lstrip("/")
            if pathname not in self.blobs:
                return httpx.Response(404, json={"error": "not found"})
            return httpx.Response(
                200,
                content=self.blobs[pathname],
                headers={"content-type": "application/json"},
            )

        # Control-plane API calls require Bearer auth + x-api-version: 7
        if request.headers.get("authorization") != f"Bearer {self.expected_token}":
            return httpx.Response(401, json={"error": "unauthorized"})
        if request.headers.get("x-api-version") != "7":
            return httpx.Response(400, json={"error": "missing x-api-version"})

        if request.method == "PUT":
            pathname = request.url.path.lstrip("/")
            self.blobs[pathname] = request.read()
            cdn_url = f"https://mock-cdn.public.blob.vercel-storage.com/{pathname}"
            return httpx.Response(
                200,
                json={
                    "url": cdn_url,
                    "downloadUrl": f"{cdn_url}?download=1",
                    "pathname": pathname,
                    "contentType": "application/json",
                },
            )

        if request.method == "GET":
            prefix = request.url.params.get("prefix", "")
            limit = int(request.url.params.get("limit", "10"))
            matched = []
            for path in sorted(self.blobs.keys()):
                if path.startswith(prefix):
                    cdn_url = f"https://mock-cdn.public.blob.vercel-storage.com/{path}"
                    matched.append(
                        {
                            "url": cdn_url,
                            "downloadUrl": f"{cdn_url}?download=1",
                            "pathname": path,
                            "size": len(self.blobs[path]),
                        }
                    )
            return httpx.Response(200, json={"blobs": matched[:limit]})

        return httpx.Response(405)


# ---------------------------------------------------------------------------
# 1. VercelBlobStore Tests
# ---------------------------------------------------------------------------
def test_vercel_blob_store_put_get_headers_and_fail_safe(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("BLOB_READ_WRITE_TOKEN", raising=False)

    disabled_store = VercelBlobStore()
    assert disabled_store.enabled is False
    assert disabled_store.put_json("chefmenu/test.json", {"a": 1}) is None
    assert disabled_store.get_json("chefmenu/test.json") is None

    transport = InMemoryVercelBlobTransport(expected_token="tok-blob-123")
    monkeypatch.setenv("BLOB_READ_WRITE_TOKEN", "tok-blob-123")
    store = VercelBlobStore(client=httpx.Client(transport=transport))
    assert store.enabled is True

    # Seed a prefix-colliding blob to verify exact pathname matching
    store.put_json("chefmenu/plans/abc-extra.json", {"wrong": True})
    url = store.put_json("chefmenu/plans/abc.json", {"plan_id": "abc", "total": 42.5})
    assert url == "https://mock-cdn.public.blob.vercel-storage.com/chefmenu/plans/abc.json"

    put_req = transport.requests[-1]
    assert put_req.method == "PUT"
    assert str(put_req.url) == f"{VERCEL_BLOB_API_BASE}/chefmenu/plans/abc.json"
    assert put_req.headers["authorization"] == "Bearer tok-blob-123"
    assert put_req.headers["x-api-version"] == "7"
    assert put_req.headers["x-content-type"] == "application/json"
    assert put_req.headers["x-cache-control-max-age"] == "60"
    assert put_req.headers["x-add-random-suffix"] == "0"
    assert put_req.headers["x-allow-overwrite"] == "1"

    loaded = store.get_json("chefmenu/plans/abc.json")
    assert loaded == {"plan_id": "abc", "total": 42.5}
    assert store.get_json("chefmenu/plans/does-not-exist.json") is None

    # Fail-safe guarantee: network outages never raise
    transport.fail_mode = True
    assert store.put_json("chefmenu/plans/abc.json", {"plan_id": "abc"}) is None
    assert store.get_json("chefmenu/plans/abc.json") is None


# ---------------------------------------------------------------------------
# 2. PriceCache Cold-Start Hydration + 7-Day TTL Tests
# ---------------------------------------------------------------------------
def test_price_cache_7_day_ttl_and_cold_start_blob_hydration(tmp_path: Path) -> None:
    assert DEFAULT_TTL_SECONDS == 7 * 24 * 3600
    assert LIVE_FRESH_WINDOW_SECONDS == 6 * 3600

    transport = InMemoryVercelBlobTransport(expected_token="blob-prices-tok")
    blob_store = VercelBlobStore(
        token="blob-prices-tok",
        client=httpx.Client(transport=transport),
    )

    warm_cache = PriceCache(
        db_path=tmp_path / "warm" / "prices.db",
        blob_store=blob_store,
    )

    now = time.time()
    four_days_ago = now - (4 * 24 * 3600)
    eight_days_ago = now - (8 * 24 * 3600)

    milk_recent = StoreProductPrice(
        ingredient_id="leche",
        store_id="aldi",
        product_name="Clonbawn Irish Milk 2L",
        brand="Clonbawn",
        pack_size=2000.0,
        pack_unit="ml",
        price_eur=1.89,
        unit_price_eur=0.95,
        unit_price_label="€0.95/L",
        source="live",
        updated_at="2026-12-01T06:00:00Z",
    )
    oats_midweek = StoreProductPrice(
        ingredient_id="avena",
        store_id="tesco",
        product_name="Flahavan's Porridge Oats 1kg",
        brand="Flahavan's",
        pack_size=1000.0,
        pack_unit="g",
        price_eur=2.15,
        promo_price_eur=1.85,
        loyalty_label="Clubcard Price",
        unit_price_eur=1.85,
        unit_price_label="€1.85/kg",
        source="live",
        updated_at="2026-11-27T06:00:00Z",
    )
    stale_item = StoreProductPrice(
        ingredient_id="huevos",
        store_id="lidl",
        product_name="Lidl 12 Eggs",
        brand="Lidl",
        pack_size=12.0,
        pack_unit="ud",
        price_eur=2.99,
        unit_price_eur=0.25,
        unit_price_label="€0.25/ud",
        source="live",
        updated_at="2026-11-20T06:00:00Z",
    )

    warm_cache.save_prices([milk_recent], fetched_epoch=now)
    warm_cache.save_prices([oats_midweek], fetched_epoch=four_days_ago)
    warm_cache.save_prices([stale_item], fetched_epoch=eight_days_ago)
    warm_cache.save_store_refresh_meta(
        RefreshStoreResult(
            store_id="aldi",
            status="live",
            items_updated=1,
            live_matches=1,
            message="Weekly Thursday refresh OK",
        ),
        refreshed_at="2026-12-01T06:00:00Z",
        refreshed_epoch=now,
    )

    assert warm_cache.last_blob_persisted is True
    assert PRICES_SNAPSHOT_BLOB_PATH in transport.blobs

    # Simulate a brand-new serverless cold start with an empty SQLite DB
    cold_cache = PriceCache(
        db_path=tmp_path / "cold" / "prices.db",
        blob_store=blob_store,
    )

    # Hydrated fresh item stays "live" within 6h window
    hydrated_milk = cold_cache.get_price("leche", "aldi")
    assert hydrated_milk is not None
    assert hydrated_milk.price_eur == 1.89
    assert hydrated_milk.source == "live"

    # Hydrated 4-day-old item stays valid as "cached" under 7-day TTL
    hydrated_oats = cold_cache.get_price("avena", "tesco")
    assert hydrated_oats is not None
    assert hydrated_oats.price_eur == 2.15
    assert hydrated_oats.promo_price_eur == 1.85
    assert hydrated_oats.source == "cached"

    # 8-day-old item is expired past 7-day TTL
    assert cold_cache.get_price("huevos", "lidl") is None

    # Refresh metadata was hydrated too
    meta = cold_cache.get_store_refresh_meta("aldi")
    assert meta is not None
    assert meta["message"] == "Weekly Thursday refresh OK"
    assert meta["last_refreshed_at"] == "2026-12-01T06:00:00Z"


# ---------------------------------------------------------------------------
# 3. PlanStore Plan & Checklist Blob Sync Tests
# ---------------------------------------------------------------------------
def test_plan_store_syncs_plans_and_checklists_across_cold_starts(tmp_path: Path) -> None:
    transport = InMemoryVercelBlobTransport(expected_token="blob-plan-tok")
    blob_store = VercelBlobStore(
        token="blob-plan-tok",
        client=httpx.Client(transport=transport),
    )

    price_cache = PriceCache(db_path=tmp_path / "prices.db", blob_store=VercelBlobStore(token=""))
    price_service = PriceService(cache=price_cache)
    price_service.configure_external_provider(live_scraping_enabled=False)

    store_instance_1 = PlanStore(db_path=tmp_path / "inst1" / "plans.db", blob_store=blob_store)
    planner = DietPlannerService(price_service=price_service, store=store_instance_1)

    plan = planner.generate_plan(
        PlanRequest(
            people=2,
            diet_type="mediterranea",
            goal="equilibrada",
            budget_eur=95.0,
            budget_period="weekly",
            preferred_store="auto",
        )
    )
    assert f"chefmenu/plans/{plan.plan_id}.json" in transport.blobs

    saved_cl = store_instance_1.save_checklist(
        plan_id=plan.plan_id,
        checked_ids=["leche", "avena", "leche"],
        pantry_override_ids=["aceite_oliva"],
    )
    assert saved_cl["checked_ids"] == ["leche", "avena"]
    assert f"chefmenu/checklists/{plan.plan_id}.json" in transport.blobs

    # Cold-start second serverless instance with empty SQLite database
    store_instance_2 = PlanStore(db_path=tmp_path / "inst2" / "plans.db", blob_store=blob_store)

    restored_plan = store_instance_2.get_plan(plan.plan_id)
    assert restored_plan is not None
    assert restored_plan.plan_id == plan.plan_id
    assert restored_plan.selected_store == plan.selected_store
    assert restored_plan.estimated_total_eur == plan.estimated_total_eur

    restored_cl = store_instance_2.get_checklist(plan.plan_id)
    assert restored_cl["checked_ids"] == ["leche", "avena"]
    assert restored_cl["pantry_override_ids"] == ["aceite_oliva"]
    assert restored_cl["updated_at"] == saved_cl["updated_at"]

    # Outage fail-safe: local SQLite cache still works even if Blob fails
    transport.fail_mode = True
    assert store_instance_2.get_plan(plan.plan_id) is not None
    offline_cl = store_instance_2.get_checklist(plan.plan_id)
    assert offline_cl["checked_ids"] == ["leche", "avena"]


# ---------------------------------------------------------------------------
# 4. Cron Endpoint Auth & Vercel Schedule Tests
# ---------------------------------------------------------------------------
def test_cron_refresh_prices_auth_and_blob_persistence(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    blob_transport = InMemoryVercelBlobTransport(expected_token="cron-blob-tok")
    blob_store = VercelBlobStore(
        token="cron-blob-tok",
        client=httpx.Client(transport=blob_transport),
    )

    def blocked_direct(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403, text="Blocked")

    price_cache = PriceCache(db_path=tmp_path / "cron_prices.db", blob_store=blob_store)
    price_service = PriceService(
        cache=price_cache,
        direct_connector=DirectIrishStoreConnector(
            timeout_seconds=1.5,
            max_queries_per_store=1,
            client=httpx.Client(transport=httpx.MockTransport(blocked_direct)),
        ),
    )
    price_service.configure_external_provider(live_scraping_enabled=False)

    monkeypatch.setattr("app.api.routes.get_price_service", lambda: price_service)
    monkeypatch.setenv("CRON_SECRET", "super-secret-thursday-cron")

    with TestClient(app) as client:
        # Missing Authorization header -> 401
        r_missing = client.post("/api/v1/cron/refresh-prices")
        assert r_missing.status_code == 401

        # Wrong Bearer token -> 401
        r_wrong = client.post(
            "/api/v1/cron/refresh-prices",
            headers={"Authorization": "Bearer wrong-secret"},
        )
        assert r_wrong.status_code == 401

        # GET alias also enforces CRON_SECRET
        r_get_unauth = client.get("/api/v1/cron/refresh-prices")
        assert r_get_unauth.status_code == 401

        # Valid POST -> 200 with Blob persisted
        r_ok = client.post(
            "/api/v1/cron/refresh-prices",
            headers={"Authorization": "Bearer super-secret-thursday-cron"},
        )
        assert r_ok.status_code == 200, r_ok.text
        body = r_ok.json()
        assert body["refreshed_at"]
        assert set(body["results"].keys()) == set(ALL_EUROPE_STORE_IDS)
        assert body["blob_persisted"] is True
        assert body["schedule"] == "weekly_thursday_06_dublin"
        assert PRICES_SNAPSHOT_BLOB_PATH in blob_transport.blobs

        # Valid GET alias -> 200
        r_get_ok = client.get(
            "/api/v1/cron/refresh-prices",
            headers={"Authorization": "Bearer super-secret-thursday-cron"},
        )
        assert r_get_ok.status_code == 200
        assert r_get_ok.json()["schedule"] == "weekly_thursday_06_dublin"

        # When CRON_SECRET is unset (local dev), endpoint allows unauthenticated trigger
        monkeypatch.delenv("CRON_SECRET", raising=False)
        r_local = client.post("/api/v1/cron/refresh-prices")
        assert r_local.status_code == 200


def test_vercel_json_weekly_schedule_config() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    vercel_cfg = json.loads((repo_root / "vercel.json").read_text(encoding="utf-8"))

    assert "buildCommand" in vercel_cfg
    assert "cp -r public/* ../public/" in vercel_cfg["buildCommand"]
    assert "api/index.py" in vercel_cfg["functions"]
    assert any(h["source"] == "/manifest.json" for h in vercel_cfg["headers"])
    assert any(h["source"] == "/" for h in vercel_cfg["headers"])

    schedule = vercel_cfg["schedules"]["weekly-ireland-prices"]
    assert schedule == {
        "schedule": "0 6 * * 4",
        "timezone": "Europe/Dublin",
        "path": "/api/v1/cron/refresh-prices",
        "requestMethod": "POST",
    }


# ---------------------------------------------------------------------------
# 5. BasketWatch Ireland Apify Actor Endpoint & 5-Store Normalization Tests
# ---------------------------------------------------------------------------
def test_apify_basketwatch_actor_endpoint_and_5_store_normalization(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("APIFY_DATASET_ID", raising=False)
    monkeypatch.delenv("APIFY_DATASET_URL", raising=False)

    actor_items: list[dict[str, Any]] = [
        {
            "storeName": "Tesco Ireland",
            "title": "Tesco Irish Chicken Breast Fillets 600g",
            "brand": "Tesco",
            "price": "€5.99",
            "clubcardPrice": "€4.99",
            "promoText": "Clubcard Price",
            "url": "https://www.tesco.ie/groceries/en-IE/products/1",
        },
        {
            "retailer": "Dunnes Stores",
            "productName": "Dunnes Stores 12 Irish Free Range Eggs",
            "brand": "Dunnes Stores",
            "currentPrice": 3.55,
            "size": 12,
            "unit": "ud",
        },
        {
            "supermarket": "SuperValu Ireland",
            "name": "Flahavan's Progress Oatlets",
            "brand": "Flahavan's",
            "price": 2.39,
            "size": 1,
            "unit": "kg",
        },
        {
            "store": "Aldi",
            "name": "Nature's Pick Fairtrade Bananas 750g",
            "brand": "Nature's Pick",
            "price": 1.05,
            "offerPrice": 0.79,
            "promotion": "Aldi Super 6",
        },
        {
            "chain": "Lidl Ireland",
            "product_name": "Coolree Creamery Irish Fresh Milk",
            "brand": "Coolree Creamery",
            "price": 1.92,
            "volume": 2,
            "unit": "L",
        },
    ]

    captured_requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_requests.append(request)
        if "hawkish_gym~basketwatch-irish-grocery-data/run-sync-get-dataset-items" in str(request.url):
            assert request.method == "POST"
            assert request.url.params.get("token") == "apify-actor-secret"
            assert request.url.params.get("limit") == "400"
            return httpx.Response(201, json=actor_items)
        if "/v2/datasets/ds_custom_99/items" in str(request.url):
            assert request.method == "GET"
            assert request.url.params.get("token") == "apify-actor-secret"
            return httpx.Response(200, json=actor_items[:2])
        return httpx.Response(404)

    connector = BasketWatchApifyConnector(client=httpx.Client(transport=httpx.MockTransport(handler)))
    assert connector.actor_timeout_seconds == APIFY_ACTOR_TIMEOUT_SECONDS == 25.0
    assert connector.apify_actor_url == DEFAULT_APIFY_ACTOR_SYNC_URL

    # Default path (no APIFY_DATASET_ID) invokes BasketWatch Ireland Apify Actor
    monkeypatch.setenv("APIFY_TOKEN", "apify-actor-secret")
    res = connector.fetch_prices()
    assert res.ok is True
    assert res.provider_used == "apify_actor"
    assert set(res.items_by_store.keys()) == {"tesco", "dunnes", "supervalu", "aldi", "lidl"}

    tesco_map = {i.ingredient_id: i for i in res.items_by_store["tesco"]}
    assert tesco_map["pechuga_pollo"].price_eur == 5.99
    assert tesco_map["pechuga_pollo"].promo_price_eur == 4.99
    assert tesco_map["pechuga_pollo"].loyalty_label == "Clubcard Price"

    dunnes_map = {i.ingredient_id: i for i in res.items_by_store["dunnes"]}
    assert dunnes_map["huevos"].price_eur == 3.55
    assert dunnes_map["huevos"].pack_size == 12.0

    sv_map = {i.ingredient_id: i for i in res.items_by_store["supervalu"]}
    assert sv_map["avena"].price_eur == 2.39
    assert sv_map["avena"].pack_size == 1000.0
    assert sv_map["avena"].pack_unit == "g"

    aldi_map = {i.ingredient_id: i for i in res.items_by_store["aldi"]}
    assert aldi_map["platano"].promo_price_eur == 0.79

    lidl_map = {i.ingredient_id: i for i in res.items_by_store["lidl"]}
    assert lidl_map["leche"].price_eur == 1.92
    assert lidl_map["leche"].pack_size == 2000.0
    assert lidl_map["leche"].pack_unit == "ml"

    # Explicit APIFY_DATASET_ID falls back to dataset items endpoint
    monkeypatch.setenv("APIFY_DATASET_ID", "ds_custom_99")
    ds_res = connector.fetch_prices(apify_token="apify-actor-secret")
    assert ds_res.ok is True
    assert ds_res.provider_used == "apify"
    assert set(ds_res.items_by_store.keys()) == {"tesco", "dunnes"}


def test_admin_secret_blocks_public_price_refresh_and_settings(monkeypatch, tmp_path):
    monkeypatch.setenv("ADMIN_SECRET", "super-secret-admin-key")
    from fastapi.testclient import TestClient
    from main import app

    client = TestClient(app)

    # Public refresh & settings updates are forbidden (403)
    assert client.post("/api/v1/prices/refresh", json={"force": True}).status_code == 403
    assert client.put("/api/v1/settings", json={"live_scraping_enabled": False}).status_code == 403
    assert client.post("/api/v1/admin/verify", headers={"X-Admin-Key": "wrong"}).status_code == 403

    # Valid admin key succeeds (200)
    ok_headers = {"X-Admin-Key": "super-secret-admin-key"}
    assert client.post("/api/v1/admin/verify", headers=ok_headers).status_code == 200
    assert client.put("/api/v1/settings", json={"live_scraping_enabled": False}, headers=ok_headers).status_code == 200
    assert client.post("/api/v1/prices/refresh", json={"stores": ["aldi"], "force": False}, headers=ok_headers).status_code == 200
