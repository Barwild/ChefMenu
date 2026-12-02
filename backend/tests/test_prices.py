"""Comprehensive unit and integration tests for the Ireland Supermarket Price Engine."""
from __future__ import annotations

import json
import time
from pathlib import Path

import httpx
import pytest

from app.catalog_ids import CANONICAL_INGREDIENTS, INGREDIENTS_BY_ID
from app.prices import (
    BasketWatchApifyConnector,
    DEFAULT_TTL_SECONDS,
    DirectIrishStoreConnector,
    PriceCache,
    PriceService,
    REFERENCE_CATALOG,
    STORE_IDS,
    compute_unit_price,
    get_price_service,
    reset_price_service,
)
from app.prices.connectors import parse_pack_size, parse_price_eur
from app.schemas import StoreProductPrice


def _make_isolated_service(
    tmp_path: Path,
    direct_transport: httpx.BaseTransport | None = None,
    external_transport: httpx.BaseTransport | None = None,
    ttl_seconds: int = DEFAULT_TTL_SECONDS,
) -> PriceService:
    db_file = tmp_path / "nested_dir" / "test_prices_cache.db"
    cache = PriceCache(db_path=db_file, ttl_seconds=ttl_seconds)
    direct_client = httpx.Client(transport=direct_transport) if direct_transport else None
    ext_client = httpx.Client(transport=external_transport) if external_transport else None
    direct_conn = DirectIrishStoreConnector(
        timeout_seconds=2.0,
        max_queries_per_store=2,
        client=direct_client,
    )
    ext_conn = BasketWatchApifyConnector(
        timeout_seconds=2.0,
        client=ext_client,
    )
    return PriceService(
        cache=cache,
        direct_connector=direct_conn,
        external_connector=ext_conn,
        ttl_seconds=ttl_seconds,
    )


def test_full_canonical_coverage_across_all_5_irish_stores(tmp_path: Path) -> None:
    service = _make_isolated_service(tmp_path)
    catalog = service.get_ingredient_catalog()
    assert len(catalog) == len(CANONICAL_INGREDIENTS)
    assert len(catalog) >= 71

    stores = service.get_stores()
    assert [s.store_id for s in stores] == list(STORE_IDS)
    assert len(stores) == 7

    for store in stores:
        assert store.item_count == len(CANONICAL_INGREDIENTS)
        assert store.brand_color.startswith("#")
        assert store.website.startswith("https://")
        assert store.loyalty_program
        assert store.price_freshness == "reference"

        store_map = service.get_store_prices_map(store.store_id)
        assert set(store_map.keys()) == set(INGREDIENTS_BY_ID.keys())

    all_prices = service.get_all_prices()
    assert len(all_prices) == len(CANONICAL_INGREDIENTS) * len(STORE_IDS)


def test_positive_prices_pack_sizes_units_and_unit_price_math() -> None:
    expected_label_suffix = {"g": "/kg", "ml": "/L", "ud": "/ud"}

    for store_id in STORE_IDS:
        for meta in CANONICAL_INGREDIENTS:
            item = REFERENCE_CATALOG[store_id][meta.ingredient_id]
            assert item.price_eur > 0
            assert item.pack_size > 0
            assert item.pack_unit == meta.default_unit
            assert item.unit_price_eur > 0
            assert item.unit_price_label.startswith("€")
            assert item.unit_price_label.endswith(expected_label_suffix[item.pack_unit])

            effective = item.price_eur
            if item.promo_price_eur is not None:
                assert 0 < item.promo_price_eur < item.price_eur
                assert item.loyalty_label
                effective = item.promo_price_eur

            expected_unit_eur, expected_label = compute_unit_price(
                effective, item.pack_size, item.pack_unit
            )
            assert item.unit_price_eur == expected_unit_eur
            assert item.unit_price_label == expected_label


def test_realistic_ireland_store_price_differentiation(tmp_path: Path) -> None:
    service = _make_isolated_service(tmp_path)

    totals: dict[str, float] = {}
    for store_id in STORE_IDS:
        price_map = service.get_store_prices_map(store_id)
        totals[store_id] = round(
            sum(
                (p.promo_price_eur if p.promo_price_eur is not None else p.price_eur)
                for p in price_map.values()
            ),
            2,
        )

    # Aldi and Lidl should be cheaper overall than Dunnes Stores and SuperValu
    assert totals["aldi"] < totals["dunnes"]
    assert totals["lidl"] < totals["dunnes"]
    assert totals["aldi"] < totals["supervalu"]
    assert totals["lidl"] < totals["supervalu"]

    # Tesco Ireland should include Clubcard Price promos
    tesco_promos = [
        p
        for p in service.get_store_prices_map("tesco").values()
        if p.loyalty_label == "Clubcard Price" and p.promo_price_eur is not None
    ]
    assert len(tesco_promos) >= 5


def test_search_and_filter_queries_and_validation(tmp_path: Path) -> None:
    service = _make_isolated_service(tmp_path)

    # Filter by store
    aldi_prices = service.get_all_prices(store_id="aldi")
    assert len(aldi_prices) == len(CANONICAL_INGREDIENTS)
    assert all(p.store_id == "aldi" for p in aldi_prices)

    # Filter by category (aisle_id)
    frozen_prices = service.get_all_prices(category="congelados")
    assert len(frozen_prices) == 3 * len(STORE_IDS)
    assert {p.ingredient_id for p in frozen_prices} == {
        "guisantes_congelados",
        "frutos_rojos_congelados",
        "edamame",
    }

    # Accent-insensitive Spanish search
    banana_no_accent = service.get_all_prices(query="platano")
    banana_with_accent = service.get_all_prices(query="Plátano")
    assert len(banana_no_accent) == len(STORE_IDS)
    assert len(banana_with_accent) == len(STORE_IDS)
    assert all(p.ingredient_id == "platano" for p in banana_no_accent)

    # English search + store filter
    tesco_salmon = service.get_all_prices(store_id="tesco", query="salmon")
    assert len(tesco_salmon) == 1
    assert tesco_salmon[0].ingredient_id == "salmon"
    assert tesco_salmon[0].store_id == "tesco"

    # Brand search
    kerrygold = service.get_all_prices(query="Kerrygold")
    assert len(kerrygold) == 1
    assert kerrygold[0].store_id == "supervalu"
    assert kerrygold[0].ingredient_id == "mantequilla"

    # Invalid store / ingredient handling
    with pytest.raises(ValueError):
        service.get_price("leche", "walmart")
    with pytest.raises(KeyError):
        service.get_price("nonexistent_item", "aldi")


def test_sqlite_cache_roundtrip_ttl_and_settings(tmp_path: Path) -> None:
    db_path = tmp_path / "auto_created" / "prices_cache.db"
    cache = PriceCache(db_path=db_path, ttl_seconds=3600, live_window_seconds=600)
    assert db_path.exists()

    sample = StoreProductPrice(
        ingredient_id="leche",
        store_id="aldi",
        product_name="Clonbawn Irish Low Fat Fresh Milk 2L",
        brand="Clonbawn",
        pack_size=2000.0,
        pack_unit="ml",
        price_eur=1.99,
        unit_price_eur=1.00,
        unit_price_label="€1.00/L",
        source="live",
        product_url="https://www.aldi.ie",
        updated_at="2026-12-01T10:00:00Z",
    )

    now = time.time()
    saved = cache.save_prices([sample], fetched_epoch=now)
    assert saved == 1

    # Fresh within live window -> source stays "live"
    fresh_item = cache.get_price("leche", "aldi")
    assert fresh_item is not None
    assert fresh_item.price_eur == 1.99
    assert fresh_item.source == "live"

    # Older than live window (600s) but within TTL (3600s) -> transitions to "cached"
    cache.save_prices([sample], fetched_epoch=now - 1200)
    cached_item = cache.get_price("leche", "aldi")
    assert cached_item is not None
    assert cached_item.source == "cached"

    # Expired past TTL (3600s) -> returns None
    cache.save_prices([sample], fetched_epoch=now - 7200)
    assert cache.get_price("leche", "aldi") is None

    # Settings persistence and masked reporting via PriceService
    service = PriceService(cache=cache)
    service.configure_external_provider(
        apify_token="secret-apify-token-123",
        basketwatch_api_key="secret-bw-key-456",
        live_scraping_enabled=False,
    )
    settings = service.get_runtime_settings()
    assert settings == {
        "live_scraping_enabled": False,
        "apify_token_configured": True,
        "basketwatch_key_configured": True,
    }
    assert "secret-apify-token-123" not in json.dumps(settings)
    assert "secret-bw-key-456" not in json.dumps(settings)

    # Clearing a token with empty string
    service.configure_external_provider(apify_token="")
    assert service.get_runtime_settings()["apify_token_configured"] is False
    assert service.get_runtime_settings()["basketwatch_key_configured"] is True


def test_graceful_fallback_on_timeout_waf_and_network_errors(tmp_path: Path) -> None:
    def failing_handler(request: httpx.Request) -> httpx.Response:
        host = request.url.host
        if "tesco" in host:
            raise httpx.ReadTimeout("Simulated Tesco timeout")
        if "dunnes" in host:
            return httpx.Response(403, text="<html>Attention Required! | Cloudflare</html>")
        if "supervalu" in host:
            raise httpx.ConnectError("Simulated offline DNS error")
        if "aldi" in host:
            return httpx.Response(429, text="Too Many Requests")
        return httpx.Response(200, text="<html><body>No structured prices here</body></html>")

    service = _make_isolated_service(
        tmp_path,
        direct_transport=httpx.MockTransport(failing_handler),
    )

    report = service.refresh_prices(force=True)
    assert set(report.results.keys()) == set(STORE_IDS)
    for sid in STORE_IDS:
        assert report.results[sid].status == "reference"
        assert report.results[sid].items_updated == 0
        assert report.results[sid].message

    # Reference prices must still be intact and servable
    milk = service.get_price("leche", "tesco")
    assert milk.source == "reference"
    assert milk.price_eur > 0

    health = service.get_health_meta()
    assert health["stores"] == list(STORE_IDS)
    assert health["last_price_refresh"] == report.refreshed_at
    assert health["price_source_mode"] == "hybrid"


def test_direct_html_ld_json_connector_parses_live_prices_and_rejects_outliers(
    tmp_path: Path,
) -> None:
    ld_json_html = """
    <html><head>
    <script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      "itemListElement": [
        {
          "@type": "Product",
          "name": "Tesco Irish Light Semi-Skimmed Milk 2L",
          "brand": {"@type": "Brand", "name": "Tesco"},
          "url": "https://www.tesco.ie/groceries/en-IE/products/12345",
          "offers": {"@type": "Offer", "price": "2.15", "priceCurrency": "EUR"}
        },
        {
          "@type": "Product",
          "name": "Tesco 12 Irish Free Range Eggs",
          "brand": {"@type": "Brand", "name": "Tesco"},
          "offers": {"@type": "Offer", "price": "99.99", "priceCurrency": "EUR"}
        }
      ]
    }
    </script>
    </head><body>Tesco Ireland</body></html>
    """

    def tesco_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text=ld_json_html, headers={"content-type": "text/html"})

    service = _make_isolated_service(
        tmp_path,
        direct_transport=httpx.MockTransport(tesco_handler),
    )

    report = service.refresh_prices(stores=["tesco"], force=True)
    assert report.results["tesco"].status == "live"
    assert report.results["tesco"].items_updated == 1

    # Valid milk price was ingested; absurd €99.99 eggs outlier was rejected
    milk = service.get_price("leche", "tesco")
    assert milk.source == "live"
    assert milk.price_eur == 2.15
    assert milk.unit_price_label == "€1.07/L" or milk.unit_price_label == "€1.08/L"

    eggs = service.get_price("huevos", "tesco")
    assert eggs.source == "reference"


def test_mocked_apify_and_basketwatch_live_payload_ingestion(tmp_path: Path) -> None:
    apify_payload = [
        {
            "supermarket": "Aldi Ireland",
            "name": "Nature's Pick Fairtrade Bananas 5 Pack 750g",
            "brand": "Nature's Pick",
            "price": "€1.09",
            "promo_price_eur": 0.85,
            "loyalty_label": "Aldi Super 6",
            "url": "https://www.aldi.ie/bananas",
        },
        {
            "store": "Tesco.ie",
            "ingredient_id": "pechuga_pollo",
            "product_name": "Tesco Irish Chicken Breast Fillets 600g",
            "brand": "Tesco",
            "price": 6.19,
            "clubcard_price": 5.25,
            "loyalty_label": "Clubcard Price",
            "pack_size": 600,
            "pack_unit": "g",
        },
        {
            "retailer": "SuperValu",
            "title": "Flahavan's Progress Oatlets 1kg",
            "brand": "Flahavan's",
            "price": 2.45,
        },
    ]

    basketwatch_payload = {
        "data": [
            {
                "store_id": "lidl",
                "product_name": "Coolree Creamery Irish Low Fat Milk 2L",
                "brand": "Coolree Creamery",
                "price_eur": 1.95,
            },
            {
                "store_id": "dunnes",
                "ingredient_id": "huevos",
                "product_name": "Dunnes Stores 12 Irish Free Range Eggs",
                "brand": "Dunnes Stores",
                "price_eur": 3.49,
                "pack_size": 12,
                "pack_unit": "ud",
            },
            {
                "store_id": "marks_spencer_ie",
                "ingredient_id": "leche",
                "product_name": "M&S Irish Dairy Milk 2L",
                "brand": "M&S Irish Dairy",
                "price_eur": 2.49,
            },
            {
                "store_id": "eurospar_ie",
                "ingredient_id": "leche",
                "product_name": "Spar Irish Milk 2L",
                "brand": "Spar Irish",
                "price_eur": 2.35,
            },
        ]
    }

    def external_handler(request: httpx.Request) -> httpx.Response:
        if "basketwatch.ie" in request.url.host:
            assert request.headers.get("X-API-Key") == "bw-test-key"
            return httpx.Response(200, json=basketwatch_payload)
        if "api.apify.com" in request.url.host:
            assert request.url.params.get("token") == "apify-test-token"
            return httpx.Response(200, json=apify_payload)
        return httpx.Response(404)

    def blocked_direct(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403, text="Cloudflare blocked")

    service = _make_isolated_service(
        tmp_path,
        direct_transport=httpx.MockTransport(blocked_direct),
        external_transport=httpx.MockTransport(external_handler),
    )

    # 1. Test Apify dataset ingestion
    service.configure_external_provider(apify_token="apify-test-token", live_scraping_enabled=True)
    report_apify = service.refresh_prices(stores=["aldi", "tesco", "supervalu"], force=True)
    assert report_apify.results["aldi"].status == "live"
    assert report_apify.results["tesco"].status == "live"
    assert report_apify.results["supervalu"].status == "live"

    aldi_banana = service.get_price("platano", "aldi")
    assert aldi_banana.source == "live"
    assert aldi_banana.price_eur == 1.09
    assert aldi_banana.promo_price_eur == 0.85
    assert aldi_banana.loyalty_label == "Aldi Super 6"

    tesco_chicken = service.get_price("pechuga_pollo", "tesco")
    assert tesco_chicken.source == "live"
    assert tesco_chicken.promo_price_eur == 5.25
    assert tesco_chicken.unit_price_eur == 8.75

    sv_oats = service.get_price("avena", "supervalu")
    assert sv_oats.source == "live"
    assert sv_oats.price_eur == 2.45
    assert sv_oats.unit_price_label == "€2.45/kg"

    # Non-forced refresh should hit cache immediately without re-fetching
    cached_report = service.refresh_prices(stores=["aldi"], force=False)
    assert cached_report.results["aldi"].status == "cached"
    assert cached_report.results["aldi"].live_matches >= 1

    # 2. Test BasketWatch API ingestion for Lidl, Dunnes, M&S IE, and Eurospar IE
    service.configure_external_provider(
        apify_token="",
        basketwatch_api_key="bw-test-key",
        live_scraping_enabled=False,
    )
    report_bw = service.refresh_prices(
        stores=["lidl", "dunnes", "marks_spencer_ie", "eurospar_ie"], force=True
    )
    assert report_bw.results["lidl"].status == "live"
    assert report_bw.results["dunnes"].status == "live"
    assert report_bw.results["marks_spencer_ie"].status == "live"
    assert report_bw.results["eurospar_ie"].status == "live"

    assert service.get_price("leche", "lidl").price_eur == 1.95
    assert service.get_price("huevos", "dunnes").price_eur == 3.49

    # All 7 Irish stores now have live items -> health mode reports "live"
    health = service.get_health_meta()
    assert health["price_source_mode"] == "live"
    assert health["cached_items_count"] == 7

    stores_info = {s.store_id: s for s in service.get_stores()}
    for sid in STORE_IDS:
        assert stores_info[sid].price_freshness == "live"


def test_pack_size_and_price_parsers_and_singleton() -> None:
    assert parse_price_eur("€2.49") == 2.49
    assert parse_price_eur("2,99 €") == 2.99
    assert parse_price_eur(0) is None
    assert parse_price_eur("€999.00") is None

    assert parse_pack_size("Tuna Chunks 4 x 145g", "g") == 580.0
    assert parse_pack_size("Irish Rooster Potatoes 2kg", "g") == 2000.0
    assert parse_pack_size("Fresh Irish Milk 2L", "ml") == 2000.0
    assert parse_pack_size("Coconut Milk 400ml", "ml") == 400.0
    assert parse_pack_size("12 Irish Free Range Eggs", "ud") == 12.0
    assert parse_pack_size("Wholemeal Tortilla Wraps 8 Pack", "ud") == 8.0

    reset_price_service()
    svc1 = get_price_service()
    svc2 = get_price_service()
    assert svc1 is svc2
    reset_price_service()


def test_cached_fallback_when_forced_refresh_fails_and_disabled_scraping_mode(
    tmp_path: Path,
) -> None:
    def failing_direct(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403, text="Access Denied")

    service = _make_isolated_service(
        tmp_path,
        direct_transport=httpx.MockTransport(failing_direct),
    )

    # Empty string filters should behave like None
    assert len(service.get_all_prices(store_id="", query="", category="")) == (
        len(CANONICAL_INGREDIENTS) * len(STORE_IDS)
    )

    # Disabled live scraping with no external credentials -> reference mode
    service.configure_external_provider(live_scraping_enabled=False)
    ref_report = service.refresh_prices(stores=["aldi"], force=True)
    assert ref_report.results["aldi"].status == "reference"
    assert service.get_health_meta()["price_source_mode"] == "reference"

    # Seed valid cached item, re-enable scraping, force refresh against 403 -> keeps cached status
    seeded = StoreProductPrice(
        ingredient_id="avena",
        store_id="aldi",
        product_name="Kavanagh's Organic Irish Porridge Oats 1kg",
        brand="Kavanagh's",
        pack_size=1000.0,
        pack_unit="g",
        price_eur=1.19,
        unit_price_eur=1.19,
        unit_price_label="€1.19/kg",
        source="live",
        updated_at="2026-12-01T10:00:00Z",
    )
    service.cache.save_prices(
        [seeded],
        fetched_epoch=time.time() - (service.cache.live_window_seconds + 200),
    )
    service.configure_external_provider(live_scraping_enabled=True)

    fallback_report = service.refresh_prices(stores=["aldi"], force=True)
    assert fallback_report.results["aldi"].status == "cached"
    assert fallback_report.results["aldi"].live_matches == 1
    assert service.get_price("avena", "aldi").source == "cached"
    assert service.get_price("avena", "aldi").price_eur == 1.19

