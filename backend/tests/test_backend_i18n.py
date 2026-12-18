"""Tests for backend i18n: tips_en, message_en, and Accept-Language error localization."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.planner.optimizer import DietPlannerService, PlanStore
from app.prices.cache import PriceCache
from app.prices.service import PriceService
from app.schemas import PlanRequest
from main import app


@pytest.fixture()
def services(tmp_path):
    cache = PriceCache(db_path=tmp_path / "prices.db")
    price_service = PriceService(cache=cache)
    plan_store = PlanStore(db_path=tmp_path / "plans.db")
    planner_service = DietPlannerService(price_service=price_service, store=plan_store)
    return price_service, planner_service


def test_plan_tips_en_populated(services):
    _, planner_service = services
    plan = planner_service.generate_plan(
        PlanRequest(
            country="IE",
            people=2,
            diet_type="mediterranea",
            goal="equilibrada",
            budget_eur=80.0,
            budget_period="weekly",
            meals_per_day=3,
            include_snacks=True,
            kitchen_utensils=["airfryer", "sarten"],
        )
    )
    assert plan.tips
    assert plan.tips_en is not None
    assert len(plan.tips_en) == len(plan.tips)
    assert all(t.strip() for t in plan.tips_en)


def test_refresh_prices_message_en_populated(services):
    price_service, _ = services
    report = price_service.refresh_prices(stores=["aldi"], force=False, country="IE")
    assert "aldi" in report.results
    res = report.results["aldi"]
    assert res.message
    assert res.message_en
    assert res.message_en.strip()


def test_routes_accept_language_en_errors(monkeypatch):
    client = TestClient(app)

    # 404 missing plan
    r_es = client.get("/api/v1/plans/nonexistent_plan_123")
    assert r_es.status_code == 404
    assert "no encontrado" in r_es.json()["detail"].lower()

    r_en = client.get(
        "/api/v1/plans/nonexistent_plan_123",
        headers={"Accept-Language": "en-US,en;q=0.9"},
    )
    assert r_en.status_code == 404
    assert "not found" in r_en.json()["detail"].lower()

    # 400 invalid plan id
    r_bad_en = client.get(
        "/api/v1/plans/invalid!id",
        headers={"Accept-Language": "en"},
    )
    assert r_bad_en.status_code == 400
    assert "invalid plan id" in r_bad_en.json()["detail"].lower()

    # 403 admin auth error
    monkeypatch.setenv("ADMIN_SECRET", "top-secret-test")
    r_admin_en = client.post(
        "/api/v1/admin/verify",
        headers={"Accept-Language": "en", "X-Admin-Key": "wrong"},
    )
    assert r_admin_en.status_code == 403
    assert "administrator" in r_admin_en.json()["detail"].lower()
