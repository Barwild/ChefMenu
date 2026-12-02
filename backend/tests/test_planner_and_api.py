"""Comprehensive pytest suite for ChefMenu Ireland Planner, Shopping List & FastAPI API."""
from __future__ import annotations

import math
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from app.catalog_ids import CANONICAL_INGREDIENTS, INGREDIENTS_BY_ID
from app.planner.ai_enhancer import enhance_plan_with_ai
from app.planner.optimizer import DietPlannerService, PlanStore
from app.planner.recipes import RECIPES, RECIPES_BY_ID
from app.planner.shopping import ALL_STORE_IDS
from app.prices.cache import PriceCache
from app.prices.service import PriceService
from app.schemas import (
    DietType,
    HealthResponse,
    IngredientMeta,
    PlanRequest,
    PlanResponse,
    RefreshReport,
    RuntimeSettings,
    StoreInfo,
    StoreProductPrice,
)
from main import app

ALL_DIETS: list[DietType] = [
    "omnivora",
    "mediterranea",
    "vegetariana",
    "vegana",
    "alta_proteina",
    "keto",
    "sin_gluten",
    "sin_lactosa",
]
ALL_SLOTS = ("desayuno", "comida", "cena", "snack")


@pytest.fixture()
def isolated_services(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Provide isolated SQLite-backed PriceService & DietPlannerService for clean tests."""
    price_cache = PriceCache(db_path=tmp_path / "prices_test.db")
    price_service = PriceService(cache=price_cache)
    price_service.configure_external_provider(live_scraping_enabled=False)

    plan_store = PlanStore(db_path=tmp_path / "plans_test.db")
    planner_service = DietPlannerService(price_service=price_service, store=plan_store)

    monkeypatch.setattr("app.api.routes.get_price_service", lambda: price_service)
    monkeypatch.setattr("app.api.routes.get_planner_service", lambda _ps: planner_service)
    return price_service, planner_service


@pytest.fixture()
def client(isolated_services):
    with TestClient(app) as test_client:
        yield test_client


# ---------------------------------------------------------------------------
# 1. Recipe Catalog Integrity Tests
# ---------------------------------------------------------------------------
def test_recipe_catalog_size_and_canonical_ids():
    assert len(RECIPES) >= 55
    assert len(RECIPES_BY_ID) == len(RECIPES), "Duplicate recipe_id found"

    canonical_ids = {item.ingredient_id for item in CANONICAL_INGREDIENTS}
    for recipe in RECIPES:
        assert recipe.title.strip()
        assert recipe.prep_minutes > 0
        assert recipe.kcal_per_serving > 0
        assert recipe.protein_g >= 0
        assert recipe.carbs_g >= 0
        assert recipe.fat_g >= 0
        assert len(recipe.ingredients) >= 2
        assert len(recipe.steps) >= 1
        assert len(recipe.diets) >= 1

        for ing in recipe.ingredients:
            assert ing.ingredient_id in canonical_ids, (
                f"Recipe '{recipe.recipe_id}' references unknown ingredient '{ing.ingredient_id}'"
            )
            meta = INGREDIENTS_BY_ID[ing.ingredient_id]
            assert ing.unit == meta.default_unit, (
                f"Recipe '{recipe.recipe_id}' ingredient '{ing.ingredient_id}' uses unit '{ing.unit}' "
                f"but canonical default_unit is '{meta.default_unit}'"
            )
            assert ing.amount > 0

            # Every declared diet on the recipe must agree with ingredient diet_exclusions
            for diet in recipe.diets:
                assert diet not in meta.diet_exclusions, (
                    f"Recipe '{recipe.recipe_id}' declares diet '{diet}' but contains "
                    f"'{ing.ingredient_id}' which excludes '{diet}'"
                )


@pytest.mark.parametrize("diet", ALL_DIETS)
def test_every_diet_has_plenty_of_recipes_in_all_slots(diet: DietType):
    for slot in ALL_SLOTS:
        matching = [r for r in RECIPES if r.slot == slot and diet in r.diets]
        assert len(matching) >= 6, f"Diet '{diet}' slot '{slot}' only has {len(matching)} recipes"


# ---------------------------------------------------------------------------
# 2. Diet Generation Tests (All 8 Diets + Monthly 28-Day Plans)
# ---------------------------------------------------------------------------
@pytest.mark.parametrize("diet", ALL_DIETS)
def test_generate_weekly_plan_for_all_8_diets(client: TestClient, diet: DietType):
    resp = client.post(
        "/api/v1/plans/generate",
        json={
            "people": 2,
            "diet_type": diet,
            "goal": "equilibrada",
            "budget_eur": 120.0,
            "budget_period": "weekly",
            "preferred_store": "auto",
            "meals_per_day": 3,
            "include_snacks": True,
        },
    )
    assert resp.status_code == 200, resp.text
    plan = PlanResponse.model_validate(resp.json())

    assert plan.period_days == 7
    assert len(plan.days) == 7
    assert plan.estimated_total_eur > 0
    assert plan.estimated_total_eur == plan.shopping_list.total_eur
    assert plan.weekly_equivalent_eur == plan.estimated_total_eur
    assert len(plan.store_comparison) == len(ALL_STORE_IDS)
    assert plan.store_comparison[0].is_cheapest is True
    assert plan.selected_store == plan.store_comparison[0].store_id
    assert all(
        plan.store_comparison[i].total_eur <= plan.store_comparison[i + 1].total_eur
        for i in range(len(plan.store_comparison) - 1)
    )

    for day in plan.days:
        assert len(day.meals) == 4
        assert day.total_cost_eur > 0
        for meal in day.meals:
            assert meal.servings == 2
            for ing in meal.ingredients:
                meta = INGREDIENTS_BY_ID[ing.ingredient_id]
                assert diet not in meta.diet_exclusions

    # Verify keto stays genuinely low-carb on average
    if diet == "keto":
        assert plan.nutrition_summary.avg_carbs_g <= 55


def test_generate_monthly_28_day_plan(client: TestClient):
    resp = client.post(
        "/api/v1/plans/generate",
        json={
            "people": 2,
            "diet_type": "mediterranea",
            "goal": "ahorro",
            "budget_eur": 320.0,
            "budget_period": "monthly",
            "preferred_store": "auto",
            "meals_per_day": 3,
            "include_snacks": True,
        },
    )
    assert resp.status_code == 200, resp.text
    plan = PlanResponse.model_validate(resp.json())

    assert plan.period_days == 28
    assert len(plan.days) == 28
    assert {d.week_number for d in plan.days} == {1, 2, 3, 4}
    assert plan.weekly_equivalent_eur == round(plan.estimated_total_eur / 4.0, 2)
    assert plan.cost_per_person_day_eur == round(plan.estimated_total_eur / (28 * 2), 2)
    assert any("28 días" in tip for tip in plan.tips)


# ---------------------------------------------------------------------------
# 3. Strict Exclusion Tests (Disliked Ingredients & Allergies)
# ---------------------------------------------------------------------------
def test_disliked_ingredients_and_allergies_strictly_excluded(client: TestClient):
    resp = client.post(
        "/api/v1/plans/generate",
        json={
            "people": 2,
            "diet_type": "omnivora",
            "goal": "equilibrada",
            # Mix canonical ID, Spanish accented name, English name, and umbrella keyword
            "disliked_ingredients": ["brocoli", "Salmón", "avocado", "pollo"],
            "allergies": ["frutos_secos", "lactosa"],
            "budget_eur": 120.0,
            "budget_period": "weekly",
            "preferred_store": "auto",
            "meals_per_day": 3,
            "include_snacks": True,
        },
    )
    assert resp.status_code == 200, resp.text
    plan = PlanResponse.model_validate(resp.json())

    forbidden_ids = {"brocoli", "salmon", "aguacate", "pechuga_pollo", "muslo_pollo"}
    forbidden_allergens = {"frutos_secos", "lactosa"}

    for day in plan.days:
        for meal in day.meals:
            for ing in meal.ingredients:
                assert ing.ingredient_id not in forbidden_ids
                meta = INGREDIENTS_BY_ID[ing.ingredient_id]
                assert not forbidden_allergens.intersection(meta.allergens), (
                    f"Allergen leaked in meal '{meal.title}': {ing.ingredient_id} ({meta.allergens})"
                )

    for aisle in plan.shopping_list.aisles:
        for item in aisle.items:
            assert item.ingredient_id not in forbidden_ids
            meta = INGREDIENTS_BY_ID[item.ingredient_id]
            assert not forbidden_allergens.intersection(meta.allergens)


# ---------------------------------------------------------------------------
# 4. Budget Optimization, Pack Math & Pantry Savings Tests
# ---------------------------------------------------------------------------
def test_tight_budget_optimization_and_pack_math(client: TestClient):
    tight_resp = client.post(
        "/api/v1/plans/generate",
        json={
            "people": 1,
            "diet_type": "omnivora",
            "goal": "ahorro",
            "budget_eur": 45.0,
            "budget_period": "weekly",
            "preferred_store": "auto",
            "meals_per_day": 3,
            "include_snacks": False,
        },
    )
    assert tight_resp.status_code == 200, tight_resp.text
    plan = PlanResponse.model_validate(tight_resp.json())

    assert plan.within_budget is True
    assert plan.estimated_total_eur <= 45.0
    assert plan.budget_utilization_pct <= 100.0
    assert all(len(d.meals) == 3 for d in plan.days)

    # Verify exact pack ceiling math & aisle subtotal consistency
    recomputed_total = 0.0
    for aisle in plan.shopping_list.aisles:
        aisle_sum = 0.0
        for item in aisle.items:
            expected_packs = max(1, math.ceil((item.needed_amount - 1e-9) / item.pack_size))
            if item.needed_unit == item.pack_unit:
                assert item.packs_to_buy == expected_packs
            assert item.line_total_eur == round(item.packs_to_buy * item.pack_price_eur, 2)
            assert item.leftover_note is not None
            assert "Aprovechamiento" in item.leftover_note
            if not item.in_pantry:
                aisle_sum += item.line_total_eur
        assert aisle.subtotal_eur == round(aisle_sum, 2)
        recomputed_total += aisle.subtotal_eur

    assert plan.shopping_list.total_eur == round(recomputed_total, 2)


def test_pantry_items_reduce_basket_cost(client: TestClient):
    base_payload = {
        "people": 2,
        "diet_type": "mediterranea",
        "goal": "equilibrada",
        "budget_eur": 100.0,
        "budget_period": "weekly",
        "preferred_store": "aldi",
        "meals_per_day": 3,
        "include_snacks": True,
        "pantry_items": [],
    }
    plan_no_pantry = PlanResponse.model_validate(
        client.post("/api/v1/plans/generate", json=base_payload).json()
    )

    # Pick 4 ingredients that actually appear in the generated shopping list
    present_ids = [
        item.ingredient_id
        for aisle in plan_no_pantry.shopping_list.aisles
        for item in aisle.items
    ][:4]
    assert len(present_ids) == 4

    with_pantry_payload = dict(base_payload, pantry_items=present_ids)
    plan_with_pantry = PlanResponse.model_validate(
        client.post("/api/v1/plans/generate", json=with_pantry_payload).json()
    )

    assert plan_with_pantry.shopping_list.pantry_savings_eur > 0
    assert plan_with_pantry.estimated_total_eur < plan_no_pantry.estimated_total_eur

    pantry_items_marked = [
        item
        for aisle in plan_with_pantry.shopping_list.aisles
        for item in aisle.items
        if item.in_pantry
    ]
    assert len(pantry_items_marked) >= 1
    assert plan_with_pantry.shopping_list.pantry_savings_eur == round(
        sum(i.line_total_eur for i in pantry_items_marked), 2
    )


# ---------------------------------------------------------------------------
# 5. Switch Store & Swap Meal Tests
# ---------------------------------------------------------------------------
def test_switch_store_recomputes_shopping_list_preserving_meals(client: TestClient):
    gen = client.post(
        "/api/v1/plans/generate",
        json={
            "people": 2,
            "diet_type": "mediterranea",
            "goal": "equilibrada",
            "budget_eur": 110.0,
            "budget_period": "weekly",
            "preferred_store": "aldi",
            "meals_per_day": 3,
            "include_snacks": True,
        },
    )
    assert gen.status_code == 200
    original = PlanResponse.model_validate(gen.json())
    assert original.selected_store == "aldi"

    switched_resp = client.post(
        f"/api/v1/plans/{original.plan_id}/switch-store",
        json={"store_id": "supervalu"},
    )
    assert switched_resp.status_code == 200, switched_resp.text
    switched = PlanResponse.model_validate(switched_resp.json())

    assert switched.plan_id == original.plan_id
    assert switched.selected_store == "supervalu"
    assert switched.shopping_list.store_id == "supervalu"
    # Same meal recipes, updated store pricing
    orig_recipes = [m.recipe_id for d in original.days for m in d.meals]
    new_recipes = [m.recipe_id for d in switched.days for m in d.meals]
    assert new_recipes == orig_recipes

    sv_comp = next(c for c in original.store_comparison if c.store_id == "supervalu")
    assert switched.estimated_total_eur == sv_comp.total_eur

    # Unknown plan returns 404
    not_found = client.post(
        "/api/v1/plans/non-existent-id/switch-store",
        json={"store_id": "tesco"},
    )
    assert not_found.status_code == 404


def test_swap_meal_replaces_dish_and_keeps_restrictions(client: TestClient):
    gen = client.post(
        "/api/v1/plans/generate",
        json={
            "people": 2,
            "diet_type": "vegana",
            "goal": "equilibrada",
            "disliked_ingredients": ["champinones"],
            "allergies": ["frutos_secos"],
            "budget_eur": 110.0,
            "budget_period": "weekly",
            "preferred_store": "tesco",
            "meals_per_day": 3,
            "include_snacks": True,
        },
    )
    assert gen.status_code == 200
    original = PlanResponse.model_validate(gen.json())
    old_cena = next(m for m in original.days[0].meals if m.slot == "cena")

    swapped_resp = client.post(
        f"/api/v1/plans/{original.plan_id}/swap-meal",
        json={"day_number": 1, "slot": "cena"},
    )
    assert swapped_resp.status_code == 200, swapped_resp.text
    swapped = PlanResponse.model_validate(swapped_resp.json())
    new_cena = next(m for m in swapped.days[0].meals if m.slot == "cena")

    assert new_cena.recipe_id != old_cena.recipe_id
    for ing in new_cena.ingredients:
        assert ing.ingredient_id != "champinones"
        meta = INGREDIENTS_BY_ID[ing.ingredient_id]
        assert "vegana" not in meta.diet_exclusions
        assert "frutos_secos" not in meta.allergens

    # Shopping list stays in sync with the swapped plan
    assert swapped.estimated_total_eur == swapped.shopping_list.total_eur

    # Invalid day returns 400
    bad_day = client.post(
        f"/api/v1/plans/{original.plan_id}/swap-meal",
        json={"day_number": 20, "slot": "cena"},
    )
    assert bad_day.status_code == 400


# ---------------------------------------------------------------------------
# 6. All REST Endpoints & Settings Tests
# ---------------------------------------------------------------------------
def test_all_core_rest_endpoints(client: TestClient):
    # 1. GET /api/v1/health
    health_resp = client.get("/api/v1/health")
    assert health_resp.status_code == 200
    health = HealthResponse.model_validate(health_resp.json())
    assert health.status == "ok"
    assert set(health.stores) == set(ALL_STORE_IDS)
    assert health.ai_enhancer_enabled is False

    # 2. GET /api/v1/stores
    stores_resp = client.get("/api/v1/stores")
    assert stores_resp.status_code == 200
    stores = [StoreInfo.model_validate(s) for s in stores_resp.json()]
    assert len(stores) == len(ALL_STORE_IDS)
    assert {s.store_id for s in stores} == set(ALL_STORE_IDS)

    # 3. GET /api/v1/ingredients
    ing_resp = client.get("/api/v1/ingredients")
    assert ing_resp.status_code == 200
    ingredients = [IngredientMeta.model_validate(i) for i in ing_resp.json()]
    assert len(ingredients) == len(CANONICAL_INGREDIENTS)

    # 4. GET /api/v1/prices (filtered by store + query + category)
    prices_resp = client.get("/api/v1/prices", params={"store": "aldi", "q": "pollo"})
    assert prices_resp.status_code == 200
    prices = [StoreProductPrice.model_validate(p) for p in prices_resp.json()]
    assert len(prices) >= 2
    assert all(p.store_id == "aldi" for p in prices)

    cat_resp = client.get("/api/v1/prices", params={"category": "lacteos_huevos"})
    assert cat_resp.status_code == 200
    assert len(cat_resp.json()) >= 5 * 5

    # 5. POST /api/v1/prices/refresh (safe fallback with live scraping disabled)
    refresh_resp = client.post("/api/v1/prices/refresh", json={"stores": ["aldi", "lidl"], "force": True})
    assert refresh_resp.status_code == 200
    report = RefreshReport.model_validate(refresh_resp.json())
    assert set(report.results.keys()) == {"aldi", "lidl"}

    # 6. GET & PUT /api/v1/settings (keys masked on GET)
    s_get = client.get("/api/v1/settings")
    assert s_get.status_code == 200
    settings_before = RuntimeSettings.model_validate(s_get.json())
    assert settings_before.llm_provider == "none"
    assert settings_before.llm_key_configured is False

    s_put = client.put(
        "/api/v1/settings",
        json={
            "live_scraping_enabled": True,
            "apify_token": "secret_apify_token_123",
            "llm_provider": "gemini",
            "llm_api_key": "secret_gemini_key_456",
        },
    )
    assert s_put.status_code == 200
    raw_put = s_put.json()
    assert "secret_apify_token_123" not in str(raw_put)
    assert "secret_gemini_key_456" not in str(raw_put)
    settings_after = RuntimeSettings.model_validate(raw_put)
    assert settings_after.live_scraping_enabled is True
    assert settings_after.apify_token_configured is True
    assert settings_after.llm_provider == "gemini"
    assert settings_after.llm_key_configured is True

    # Health reflects AI enhancer enabled now
    health_after = HealthResponse.model_validate(client.get("/api/v1/health").json())
    assert health_after.ai_enhancer_enabled is True


# ---------------------------------------------------------------------------
# 7. AI Enhancer Fallback & Mocked Success Tests
# ---------------------------------------------------------------------------
@pytest.mark.anyio
async def test_ai_enhancer_mocked_success_and_graceful_fallback(isolated_services):
    _, planner = isolated_services
    plan = planner.generate_plan(
        PlanRequest(
            people=2,
            diet_type="mediterranea",
            budget_eur=95.0,
            budget_period="weekly",
            use_ai_recipes=True,
        )
    )

    # Mocked Gemini success
    with patch(
        "app.planner.ai_enhancer._call_gemini",
        new=AsyncMock(return_value=["Cuece el arroz el domingo para ahorrar 20 min.", "Guarda el hummus tapado."]),
    ):
        enhanced = await enhance_plan_with_ai(plan, provider="gemini", api_key="fake-key")
        assert enhanced.ai_enhanced is True
        assert any(t.startswith("Chef IA:") for t in enhanced.tips)

    # Graceful fallback on network/API exception
    with patch(
        "app.planner.ai_enhancer._call_openai",
        new=AsyncMock(side_effect=RuntimeError("timeout")),
    ):
        fallback = await enhance_plan_with_ai(plan, provider="openai", api_key="fake-key")
        assert fallback.ai_enhanced is False
        assert fallback.plan_id == plan.plan_id


def test_get_plan_and_checklist_sync(client: TestClient):
    gen = client.post(
        "/api/v1/plans/generate",
        json={
            "people": 2,
            "diet_type": "mediterranea",
            "goal": "equilibrada",
            "budget_eur": 90.0,
            "budget_period": "weekly",
            "preferred_store": "auto",
        },
    )
    assert gen.status_code == 200
    plan = PlanResponse.model_validate(gen.json())

    # Fetch shared plan by ID
    fetched = client.get(f"/api/v1/plans/{plan.plan_id}")
    assert fetched.status_code == 200
    assert fetched.json()["plan_id"] == plan.plan_id

    # Missing plan returns 404
    assert client.get("/api/v1/plans/missing-plan-id").status_code == 404

    # Checklist defaults to empty and persists updates
    initial = client.get(f"/api/v1/plans/{plan.plan_id}/checklist")
    assert initial.status_code == 200
    assert initial.json()["checked_ids"] == []

    saved = client.put(
        f"/api/v1/plans/{plan.plan_id}/checklist",
        json={
            "checked_ids": ["platano", "avena", "platano"],
            "pantry_override_ids": ["ajo"],
        },
    )
    assert saved.status_code == 200
    body = saved.json()
    assert body["checked_ids"] == ["platano", "avena"]
    assert body["pantry_override_ids"] == ["ajo"]
    assert body["updated_at"] is not None

    reloaded = client.get(f"/api/v1/plans/{plan.plan_id}/checklist")
    assert reloaded.status_code == 200
    assert reloaded.json()["checked_ids"] == ["platano", "avena"]


# ---------------------------------------------------------------------------
# 8. Multi-Diet Combination, Diet Options & New-Week Regeneration Tests
# ---------------------------------------------------------------------------
def test_multi_diet_combination_and_diet_options(client: TestClient):
    resp = client.post(
        "/api/v1/plans/generate",
        json={
            "people": 2,
            "diet_type": "mediterranea",
            "diet_types": ["mediterranea", "alta_proteina"],
            "diet_options": ["sin_gluten", "rapido"],
            "goal": "equilibrada",
            "budget_eur": 120.0,
            "budget_period": "weekly",
            "preferred_store": "auto",
            "meals_per_day": 3,
            "include_snacks": True,
        },
    )
    assert resp.status_code == 200, resp.text
    plan = PlanResponse.model_validate(resp.json())
    assert len(plan.days) == 7

    for day in plan.days:
        for meal in day.meals:
            recipe = RECIPES_BY_ID[meal.recipe_id]
            assert "sin_gluten" in recipe.diets
            assert "mediterranea" in recipe.diets or "alta_proteina" in recipe.diets
            for ing in meal.ingredients:
                meta = INGREDIENTS_BY_ID[ing.ingredient_id]
                assert "gluten" not in meta.allergens
                assert "sin_gluten" not in meta.diet_exclusions
                assert "mediterranea" not in meta.diet_exclusions
                assert "alta_proteina" not in meta.diet_exclusions


def test_new_week_endpoint_generates_fresh_meals_and_shopping_list(client: TestClient):
    gen = client.post(
        "/api/v1/plans/generate",
        json={
            "people": 2,
            "diet_type": "mediterranea",
            "diet_types": ["mediterranea"],
            "diet_options": ["economico"],
            "goal": "equilibrada",
            "budget_eur": 110.0,
            "budget_period": "weekly",
            "preferred_store": "auto",
            "meals_per_day": 3,
            "include_snacks": True,
        },
    )
    assert gen.status_code == 200, gen.text
    first_plan = PlanResponse.model_validate(gen.json())
    first_recipe_ids = {m.recipe_id for d in first_plan.days for m in d.meals}

    regen = client.post(f"/api/v1/plans/{first_plan.plan_id}/new-week")
    assert regen.status_code == 200, regen.text
    second_plan = PlanResponse.model_validate(regen.json())

    assert second_plan.plan_id != first_plan.plan_id
    assert second_plan.request.variation_seed == 1
    assert set(second_plan.request.exclude_recipe_ids) == first_recipe_ids
    second_recipe_ids = {m.recipe_id for d in second_plan.days for m in d.meals}
    assert second_recipe_ids != first_recipe_ids
    assert second_plan.shopping_list.total_eur > 0
    assert second_plan.shopping_list.total_items > 0
    assert len(second_plan.store_comparison) == len(ALL_STORE_IDS)

    # Missing plan returns 404
    assert client.post("/api/v1/plans/nonexistent-plan-id/new-week").status_code == 404


def test_multi_goal_healthy_mix(client: TestClient):
    resp = client.post(
        "/api/v1/plans/generate",
        json={
            "people": 2,
            "diet_type": "mediterranea",
            "diet_types": ["mediterranea"],
            "goal": "perder_peso",
            "goals": ["perder_peso", "ganar_musculo", "ahorro"],
            "budget_eur": 85.0,
            "budget_period": "weekly",
            "preferred_store": "auto",
        },
    )
    assert resp.status_code == 200, resp.text
    plan = PlanResponse.model_validate(resp.json())
    assert set(plan.request.goals) == {"perder_peso", "ganar_musculo", "ahorro"}
    assert any("Mix saludable" in tip for tip in plan.tips)
    assert len(plan.days) == 7


def test_diet_options_rapido_and_batch_cooking_are_enforced(client: TestClient):
    resp = client.post(
        "/api/v1/plans/generate",
        json={
            "people": 2,
            "diet_type": "mediterranea",
            "diet_types": ["mediterranea"],
            "diet_options": ["rapido"],
            "goal": "equilibrada",
            "budget_eur": 95.0,
            "budget_period": "weekly",
            "preferred_store": "auto",
        },
    )
    assert resp.status_code == 200, resp.text
    plan = PlanResponse.model_validate(resp.json())
    all_meals = [m for d in plan.days for m in d.meals]
    assert all(m.prep_minutes <= 20 for m in all_meals)
    # Desayuno, cena, snack should be <= 15 min
    non_lunch = [m for m in all_meals if m.slot != "comida"]
    assert all(m.prep_minutes <= 15 for m in non_lunch)
    assert any("Preferencias aplicadas" in t for t in plan.tips)


def test_custom_days_budget_period(client: TestClient):
    resp = client.post(
        "/api/v1/plans/generate",
        json={
            "country": "ES",
            "people": 2,
            "diet_type": "mediterranea",
            "goal": "equilibrada",
            "budget_eur": 45.0,
            "budget_period": "days",
            "custom_days": 4,
            "preferred_store": "mercadona",
        },
    )
    assert resp.status_code == 200, resp.text
    plan = PlanResponse.model_validate(resp.json())
    assert plan.period_days == 4
    assert len(plan.days) == 4
    assert plan.selected_store == "mercadona"


def test_ensure_store_fresh_auto_updates_once_within_window(isolated_services):
    price_service, _ = isolated_services
    price_service.configure_external_provider(live_scraping_enabled=True)

    calls: list[list[str] | None] = []
    original_refresh = price_service.refresh_prices

    def _spy_refresh(stores=None, force=False, country=None):
        calls.append(stores)
        # Simulate saving refresh metadata without making real network calls
        from app.schemas import RefreshReport, RefreshStoreResult
        from app.prices.cache import utc_now_iso

        now_iso = utc_now_iso()
        results = {}
        for sid in stores or []:
            res = RefreshStoreResult(
                store_id=sid,
                status="live",
                items_updated=1,
                live_matches=1,
                message="Mocked live refresh",
            )
            price_service.cache.save_store_refresh_meta(res, refreshed_at=now_iso, sync_blob=False)
            results[sid] = res
        return RefreshReport(refreshed_at=now_iso, results=results)

    price_service.refresh_prices = _spy_refresh  # type: ignore[method-assign]
    try:
        price_service.ensure_store_fresh("mercadona")
        price_service.ensure_store_fresh("mercadona")
        assert calls == [["mercadona"]]
    finally:
        price_service.refresh_prices = original_refresh  # type: ignore[method-assign]
        price_service.configure_external_provider(live_scraping_enabled=False)
