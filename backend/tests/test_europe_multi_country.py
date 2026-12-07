"""Comprehensive multi-country European supermarket catalog, connector, planner & API tests."""
from __future__ import annotations

from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app.catalog_ids import CANONICAL_INGREDIENTS, INGREDIENTS_BY_ID
from app.planner.optimizer import DietPlannerService, PlanStore
from app.prices import (
    ALL_EUROPE_STORE_IDS,
    COUNTRIES_META,
    COUNTRY_ORDER,
    ConsumDirectConnector,
    DirectIrishStoreConnector,
    MercadonaDirectConnector,
    OpenPricesConnector,
    PriceCache,
    PriceService,
    REFERENCE_CATALOG,
    compute_unit_price,
)
from app.schemas import CountryInfo, PlanResponse, RefreshReport, StoreInfo, StoreProductPrice
from main import app

EXPECTED_COUNTRY_STORES: dict[str, tuple[str, ...]] = {
    "IE": ("tesco", "dunnes", "supervalu", "aldi", "lidl", "marks_spencer_ie", "eurospar_ie"),
    "ES": (
        "mercadona",
        "carrefour_es",
        "lidl_es",
        "aldi_es",
        "consum",
        "dia",
        "alcampo",
        "eroski",
        "el_corte_ingles",
    ),
    "GB": (
        "tesco_uk",
        "sainsburys",
        "asda",
        "morrisons",
        "aldi_uk",
        "lidl_uk",
        "waitrose",
        "marks_spencer_uk",
    ),
    "PT": (
        "continente",
        "pingo_doce",
        "mercadona_pt",
        "lidl_pt",
        "aldi_pt",
        "auchan_pt",
        "intermarche_pt",
    ),
    "FR": (
        "leclerc",
        "carrefour_fr",
        "intermarche_fr",
        "auchan_fr",
        "systeme_u",
        "lidl_fr",
        "aldi_fr",
    ),
    "DE": ("rewe", "edeka", "aldi_de", "lidl_de", "kaufland", "penny", "netto"),
    "IT": ("conad", "coop_it", "esselunga", "eurospin", "carrefour_it", "lidl_it", "aldi_it"),
}


@pytest.fixture()
def multi_country_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    price_cache = PriceCache(db_path=tmp_path / "eu_prices.db")
    price_service = PriceService(cache=price_cache)
    price_service.configure_external_provider(live_scraping_enabled=False)

    plan_store = PlanStore(db_path=tmp_path / "eu_plans.db")
    planner_service = DietPlannerService(price_service=price_service, store=plan_store)

    monkeypatch.setattr("app.api.routes.get_price_service", lambda: price_service)
    monkeypatch.setattr("app.api.routes.get_planner_service", lambda _ps: planner_service)

    with TestClient(app) as test_client:
        yield test_client, price_service, planner_service


def test_all_7_countries_and_52_stores_have_72_valid_ingredients() -> None:
    assert COUNTRY_ORDER == ("IE", "ES", "GB", "PT", "FR", "DE", "IT")
    assert len(ALL_EUROPE_STORE_IDS) == 52
    assert len(CANONICAL_INGREDIENTS) >= 76

    expected_suffix = {"g": "/kg", "ml": "/L", "ud": "/ud"}

    for ccode, expected_sids in EXPECTED_COUNTRY_STORES.items():
        cspec = COUNTRIES_META[ccode]  # type: ignore[index]
        assert cspec.store_ids == expected_sids
        expected_sym = "£" if ccode == "GB" else "€"
        expected_curr = "GBP" if ccode == "GB" else "EUR"
        assert cspec.currency_symbol == expected_sym
        assert cspec.currency_code == expected_curr

        for sid in expected_sids:
            store_catalog = REFERENCE_CATALOG[sid]
            assert len(store_catalog) == len(CANONICAL_INGREDIENTS)
            assert set(store_catalog.keys()) == set(INGREDIENTS_BY_ID.keys())

            for iid, item in store_catalog.items():
                meta = INGREDIENTS_BY_ID[iid]
                assert item.country_code == ccode
                assert item.currency_symbol == expected_sym
                assert item.price_eur > 0
                assert item.pack_size > 0
                assert item.pack_unit == meta.default_unit
                assert item.unit_price_label.startswith(expected_sym)
                assert item.unit_price_label.endswith(expected_suffix[item.pack_unit])

                effective = item.promo_price_eur if item.promo_price_eur is not None else item.price_eur
                expected_u, expected_lbl = compute_unit_price(
                    effective, item.pack_size, item.pack_unit, currency_symbol=expected_sym
                )
                assert item.unit_price_eur == expected_u
                assert item.unit_price_label == expected_lbl

    # Verify authentic local own-brands across countries
    assert "Hacendado" in REFERENCE_CATALOG["mercadona"]["arroz_basmati"].brand
    assert "Carrefour" in REFERENCE_CATALOG["carrefour_es"]["arroz_basmati"].brand
    assert "By Sainsbury's" in REFERENCE_CATALOG["sainsburys"]["leche"].brand
    assert "ja!" in REFERENCE_CATALOG["rewe"]["arroz_basmati"].brand
    assert "GUT & GÜNSTIG" in REFERENCE_CATALOG["edeka"]["arroz_basmati"].brand
    assert "Continente" in REFERENCE_CATALOG["continente"]["arroz_basmati"].brand
    assert "Esselunga" in REFERENCE_CATALOG["esselunga"]["pasta_integral"].brand


def test_countries_and_stores_endpoints(multi_country_client) -> None:
    client, _, _ = multi_country_client

    resp = client.get("/api/v1/countries")
    assert resp.status_code == 200
    countries = [CountryInfo.model_validate(c) for c in resp.json()]
    assert [c.country_code for c in countries] == ["IE", "ES", "GB", "PT", "FR", "DE", "IT"]
    assert sum(len(c.stores) for c in countries) == 52

    es_info = next(c for c in countries if c.country_code == "ES")
    assert es_info.name == "España"
    assert es_info.flag == "🇪🇸"
    assert es_info.currency_symbol == "€"
    assert es_info.default_weekly_budget == 70.0
    assert len(es_info.stores) == 9

    gb_info = next(c for c in countries if c.country_code == "GB")
    assert gb_info.name == "Reino Unido"
    assert gb_info.flag == "🇬🇧"
    assert gb_info.currency_code == "GBP"
    assert gb_info.currency_symbol == "£"
    assert len(gb_info.stores) == 8

    # GET /api/v1/stores?country=ES
    es_stores_resp = client.get("/api/v1/stores", params={"country": "ES"})
    assert es_stores_resp.status_code == 200
    es_stores = [StoreInfo.model_validate(s) for s in es_stores_resp.json()]
    assert [s.store_id for s in es_stores] == list(EXPECTED_COUNTRY_STORES["ES"])

    # GET /api/v1/prices?country=GB&q=milk
    gb_prices_resp = client.get("/api/v1/prices", params={"country": "GB", "q": "milk"})
    assert gb_prices_resp.status_code == 200
    gb_prices = [StoreProductPrice.model_validate(p) for p in gb_prices_resp.json()]
    assert len(gb_prices) >= 8
    assert all(p.country_code == "GB" and p.currency_symbol == "£" for p in gb_prices)


def test_generate_plan_spain_mercadona_and_switch_store(multi_country_client) -> None:
    client, _, _ = multi_country_client

    gen = client.post(
        "/api/v1/plans/generate",
        json={
            "country": "ES",
            "people": 2,
            "diet_type": "mediterranea",
            "goal": "equilibrada",
            "budget_eur": 75.0,
            "budget_period": "weekly",
            "preferred_store": "mercadona",
            "meals_per_day": 3,
            "include_snacks": True,
        },
    )
    assert gen.status_code == 200, gen.text
    plan = PlanResponse.model_validate(gen.json())
    assert plan.country == "ES"
    assert plan.country_name == "España"
    assert plan.currency_code == "EUR"
    assert plan.currency_symbol == "€"
    assert plan.selected_store == "mercadona"
    assert plan.selected_store_name == "Mercadona"
    assert plan.shopping_list.country_code == "ES"
    assert plan.shopping_list.currency_symbol == "€"
    assert len(plan.store_comparison) == 9
    assert {c.store_id for c in plan.store_comparison} == set(EXPECTED_COUNTRY_STORES["ES"])
    assert any("Mercadona" in t or "Hacendado" in t for t in plan.tips)

    # Switch store within Spain -> Carrefour España
    sw = client.post(
        f"/api/v1/plans/{plan.plan_id}/switch-store",
        json={"store_id": "carrefour_es"},
    )
    assert sw.status_code == 200, sw.text
    switched = PlanResponse.model_validate(sw.json())
    assert switched.selected_store == "carrefour_es"
    assert switched.shopping_list.store_id == "carrefour_es"
    assert switched.country == "ES"

    # Switching a Spanish plan to an Irish store should return 400 cleanly
    bad_sw = client.post(
        f"/api/v1/plans/{plan.plan_id}/switch-store",
        json={"store_id": "dunnes"},
    )
    assert bad_sw.status_code == 400


def test_generate_plan_uk_gbp_currency_and_other_european_countries(multi_country_client) -> None:
    client, _, _ = multi_country_client

    # UK plan in GBP (£)
    gb_resp = client.post(
        "/api/v1/plans/generate",
        json={
            "country": "GB",
            "people": 2,
            "diet_type": "omnivora",
            "goal": "ahorro",
            "budget_eur": 70.0,
            "budget_period": "weekly",
            "preferred_store": "auto",
            "meals_per_day": 3,
            "include_snacks": True,
        },
    )
    assert gb_resp.status_code == 200, gb_resp.text
    gb_plan = PlanResponse.model_validate(gb_resp.json())
    assert gb_plan.country == "GB"
    assert gb_plan.country_name == "Reino Unido"
    assert gb_plan.currency_code == "GBP"
    assert gb_plan.currency_symbol == "£"
    assert gb_plan.shopping_list.country_code == "GB"
    assert gb_plan.shopping_list.currency_symbol == "£"
    assert len(gb_plan.store_comparison) == 8
    assert gb_plan.selected_store in EXPECTED_COUNTRY_STORES["GB"]
    assert any("£" in tip for tip in gb_plan.tips)
    for aisle in gb_plan.shopping_list.aisles:
        for item in aisle.items:
            assert item.unit_price_label.startswith("£")

    # PT, FR, DE, IT plans + automatic fallback if foreign preferred_store is passed
    for ccode, expected_name in [
        ("PT", "Portugal"),
        ("FR", "Francia"),
        ("DE", "Alemania"),
        ("IT", "Italia"),
    ]:
        resp = client.post(
            "/api/v1/plans/generate",
            json={
                "country": ccode,
                "people": 2,
                "diet_type": "mediterranea",
                "goal": "equilibrada",
                "budget_eur": 85.0,
                "budget_period": "weekly",
                # Intentionally pass foreign store on PT to verify safe auto fallback
                "preferred_store": "tesco" if ccode == "PT" else "auto",
            },
        )
        assert resp.status_code == 200, resp.text
        p = PlanResponse.model_validate(resp.json())
        assert p.country == ccode
        assert p.country_name == expected_name
        assert p.currency_symbol == "€"
        assert len(p.store_comparison) == 7
        assert p.selected_store in EXPECTED_COUNTRY_STORES[ccode]


def test_zero_cost_mercadona_consum_and_open_prices_connectors(tmp_path: Path) -> None:
    mercadona_root = {
        "results": [
            {
                "id": 6,
                "name": "Huevos, leche y mantequilla",
                "categories": [{"id": 72, "name": "Leche y bebidas vegetales"}],
            }
        ]
    }
    mercadona_sub_72 = {
        "id": 72,
        "categories": [
            {
                "id": 721,
                "products": [
                    {
                        "id": "1001",
                        "display_name": "Leche semidesnatada Hacendado",
                        "share_url": "https://tienda.mercadona.es/product/1001",
                        "price_instructions": {
                            "unit_size": 1.0,
                            "size_format": "l",
                            "unit_price": "0.91",
                            "previous_unit_price": "0.99",
                        },
                    },
                    {
                        "id": "1002",
                        "display_name": "Bebida de avena Hacendado",
                        "share_url": "https://tienda.mercadona.es/product/1002",
                        "price_instructions": {
                            "unit_size": 1.0,
                            "size_format": "l",
                            "unit_price": "0.95",
                        },
                    },
                ],
            }
        ],
    }

    consum_payload = {
        "products": [
            {
                "productData": {
                    "name": "Huevos Camperos",
                    "description": "Huevos Camperos 12 uds",
                    "brand": {"name": "CONSUM"},
                    "url": "https://tienda.consum.es/es/p/huevos/1",
                },
                "priceData": {
                    "prices": [
                        {"id": "PRICE", "value": {"centAmount": 2.95}},
                        {"id": "OFFER_PRICE", "value": {"centAmount": 2.65}},
                    ]
                },
            }
        ]
    }

    open_prices_es_payload = {
        "items": [
            {
                "price": 1.45,
                "currency": "EUR",
                "date": "2026-12-01",
                "location": {
                    "osm_name": "Lidl",
                    "osm_address_country_code": "ES",
                },
                "product": {
                    "product_name": "Arroz basmati Golden Sun",
                    "brands": "Golden Sun",
                    "product_quantity": 1000,
                    "product_quantity_unit": "g",
                },
            },
            {
                # Outlier price (99.99 EUR for 1kg rice) must be rejected by sanity bounds
                "price": 99.99,
                "currency": "EUR",
                "location": {"osm_name": "Carrefour", "osm_address_country_code": "ES"},
                "product": {
                    "product_name": "Arroz basmati Carrefour",
                    "product_quantity": 1000,
                    "product_quantity_unit": "g",
                },
            },
        ]
    }

    open_prices_gb_payload = {
        "items": [
            {
                "price": 1.45,
                "currency": "GBP",
                "date": "2026-12-01",
                "location": {
                    "osm_name": "Sainsbury's",
                    "osm_address_country_code": "GB",
                },
                "product": {
                    "product_name": "By Sainsbury's Semi-Skimmed Milk 2L",
                    "brands": "By Sainsbury's",
                    "quantity": "2L",
                },
            }
        ]
    }

    def mock_handler(request: httpx.Request) -> httpx.Response:
        url_str = str(request.url)
        if "tienda.mercadona.es/api/categories/72/" in url_str:
            return httpx.Response(200, json=mercadona_sub_72)
        if "tienda.mercadona.es/api/categories/" in url_str:
            return httpx.Response(200, json=mercadona_root)
        if "tienda.consum.es/api/rest/V1.0/catalog/product" in url_str:
            return httpx.Response(200, json=consum_payload)
        if "prices.openfoodfacts.org/api/v1/prices" in url_str:
            cc = request.url.params.get("osm_address_country_code")
            if cc == "ES":
                return httpx.Response(200, json=open_prices_es_payload)
            if cc == "GB":
                return httpx.Response(200, json=open_prices_gb_payload)
            return httpx.Response(200, json={"items": []})
        return httpx.Response(403, text="WAF")

    mock_client = httpx.Client(transport=httpx.MockTransport(mock_handler))
    cache = PriceCache(db_path=tmp_path / "free_connectors.db")
    service = PriceService(
        cache=cache,
        direct_connector=DirectIrishStoreConnector(
            timeout_seconds=2.0, max_queries_per_store=2, client=mock_client
        ),
        open_prices_connector=OpenPricesConnector(timeout_seconds=2.0, client=mock_client),
    )

    # Confirm zero Apify/BasketWatch tokens configured
    settings = service.get_runtime_settings()
    assert settings["apify_token_configured"] is False
    assert settings["basketwatch_key_configured"] is False

    # Refresh Spain via 100% free Mercadona + Consum + Open Prices connectors
    es_report: RefreshReport = service.refresh_prices(country="ES", force=True)
    assert set(es_report.results.keys()) == set(EXPECTED_COUNTRY_STORES["ES"])
    assert es_report.results["mercadona"].status == "live"
    assert es_report.results["mercadona"].items_updated == 2
    assert es_report.results["consum"].status == "live"
    assert es_report.results["consum"].items_updated >= 1
    assert es_report.results["lidl_es"].status == "live"
    assert es_report.results["carrefour_es"].status == "reference"  # outlier rejected

    merc_milk = service.get_price("leche", "mercadona")
    assert merc_milk.source == "live"
    assert merc_milk.price_eur == 0.99
    assert merc_milk.promo_price_eur == 0.91
    assert merc_milk.pack_size == 1000.0
    assert merc_milk.unit_price_label == "€0.91/L"

    consum_eggs = service.get_price("huevos", "consum")
    assert consum_eggs.source == "live"
    assert consum_eggs.price_eur == 2.95
    assert consum_eggs.promo_price_eur == 2.65

    lidl_es_rice = service.get_price("arroz_basmati", "lidl_es")
    assert lidl_es_rice.source == "live"
    assert lidl_es_rice.price_eur == 1.45

    # Refresh UK via Open Prices GBP feed
    gb_report = service.refresh_prices(stores=["sainsburys"], force=True)
    assert gb_report.results["sainsburys"].status == "live"
    sains_milk = service.get_price("leche", "sainsburys")
    assert sains_milk.source == "live"
    assert sains_milk.country_code == "GB"
    assert sains_milk.currency_symbol == "£"
    assert sains_milk.unit_price_label.startswith("£")

    # Standalone connector classes also work directly
    assert MercadonaDirectConnector(client=mock_client).fetch_prices().ok is True
    assert ConsumDirectConnector(max_queries=1, client=mock_client).fetch_prices().ok is True
