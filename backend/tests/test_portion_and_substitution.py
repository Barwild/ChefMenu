"""Tests for portion_size scaling and ingredient substitution across list, recipes, and titles."""
from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.api.routes import (
    get_ingredient_substitutes,
    substitute_plan_ingredient,
    update_app_access_config,
    verify_app_access,
)
from app.catalog_ids import INGREDIENTS_BY_ID
from app.planner.optimizer import DietPlannerService, PlanStore
from app.prices.cache import PriceCache
from app.prices.service import PriceService
from app.schemas import (
    AppAccessAdminUpdate,
    AppAccessVerifyRequest,
    PlanRequest,
    SubstituteIngredientRequest,
)
from main import app


@pytest.fixture()
def isolated_services(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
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
    return TestClient(app)


def test_portion_size_scales_calories_and_quantities(isolated_services):
    _, planner = isolated_services
    base_req = PlanRequest(
        country="IE",
        people=2,
        diet_type="mediterranea",
        goal="equilibrada",
        budget_eur=140.0,
        budget_period="days",
        custom_days=3,
        meals_per_day=3,
        include_snacks=False,
    )
    plan_poco = planner.generate_plan(base_req.model_copy(update={"portion_size": "poco"}))
    plan_normal = planner.generate_plan(base_req.model_copy(update={"portion_size": "normal"}))
    plan_mucho = planner.generate_plan(base_req.model_copy(update={"portion_size": "mucho"}))

    assert plan_poco.nutrition_summary.avg_kcal_per_person_day < plan_normal.nutrition_summary.avg_kcal_per_person_day
    assert plan_normal.nutrition_summary.avg_kcal_per_person_day < plan_mucho.nutrition_summary.avg_kcal_per_person_day
    assert any("ligeras" in t.lower() for t in plan_poco.tips)
    assert any("abundantes" in t.lower() for t in plan_mucho.tips)


def test_ingredient_substitution_updates_list_recipes_and_titles(isolated_services):
    _, planner = isolated_services
    plan = planner.generate_plan(
        PlanRequest(
            country="IE",
            people=2,
            diet_type="mediterranea",
            goal="equilibrada",
            budget_eur=90.0,
            budget_period="days",
            custom_days=3,
            meals_per_day=3,
            include_snacks=False,
            allergies=["cacahuete"],
        )
    )
    plan_id = plan.plan_id

    # Pick a non-pantry ingredient present in the shopping list
    target_item = next(
        item
        for aisle in plan.shopping_list.aisles
        for item in aisle.items
        if not item.in_pantry
    )
    from_id = target_item.ingredient_id

    subs = get_ingredient_substitutes(plan_id=plan_id, ingredient_id=from_id)
    assert len(subs) >= 1
    assert all(s.ingredient_id != "crema_cacahuete" for s in subs)

    chosen_sub = subs[0]
    to_id = chosen_sub.ingredient_id

    updated = substitute_plan_ingredient(
        plan_id=plan_id,
        payload=SubstituteIngredientRequest(
            from_ingredient_id=from_id,
            to_ingredient_id=to_id,
        ),
    )

    # Old ingredient must no longer be in the shopping list, new one must be present
    all_list_ids = {
        item.ingredient_id
        for aisle in updated.shopping_list.aisles
        for item in aisle.items
    }
    assert from_id not in all_list_ids
    assert to_id in all_list_ids

    # Affected meals must no longer contain `from_id`, must contain `to_id`,
    # and their titles must have changed.
    orig_meals_with_from = [
        (d.day_number, m.slot, m.title)
        for d in plan.days
        for m in d.meals
        if any(i.ingredient_id == from_id for i in m.ingredients)
    ]
    assert len(orig_meals_with_from) >= 1

    for day_num, slot, old_title in orig_meals_with_from:
        updated_day = next(d for d in updated.days if d.day_number == day_num)
        updated_meal = next(m for m in updated_day.meals if m.slot == slot)
        ing_ids = {i.ingredient_id for i in updated_meal.ingredients}
        assert from_id not in ing_ids
        assert to_id in ing_ids
        assert updated_meal.title != old_title


def test_daily_kcal_target_adapts_recipes_within_diet(isolated_services):
    _, planner = isolated_services
    base_req = PlanRequest(
        country="IE",
        people=2,
        diet_type="vegetariana",
        goal="equilibrada",
        budget_eur=180.0,
        budget_period="days",
        custom_days=3,
        meals_per_day=3,
        include_snacks=False,
    )
    plan_1500 = planner.generate_plan(base_req.model_copy(update={"daily_kcal_target": 1500}))
    plan_2500 = planner.generate_plan(base_req.model_copy(update={"daily_kcal_target": 2500}))

    assert 1350 <= plan_1500.nutrition_summary.avg_kcal_per_person_day <= 1650
    assert 2350 <= plan_2500.nutrition_summary.avg_kcal_per_person_day <= 2650
    assert any("1500 kcal" in t and "vegetariana" in t.lower() for t in plan_1500.tips)
    assert any("2500 kcal" in t and "vegetariana" in t.lower() for t in plan_2500.tips)

    # Every ingredient in both plans must strictly respect the vegetarian diet
    for plan in (plan_1500, plan_2500):
        for day in plan.days:
            for meal in day.meals:
                for ing in meal.ingredients:
                    meta = INGREDIENTS_BY_ID[ing.ingredient_id]
                    assert "vegetariana" not in meta.diet_exclusions


def test_app_access_google_play_gate_and_admin_permissions(isolated_services):
    # 1. Google Play Store install is always allowed
    gp = verify_app_access(
        AppAccessVerifyRequest(
            device_id="CM-1111-2222",
            installer_package="com.android.vending",
            platform="android",
        )
    )
    assert gp.allowed is True
    assert gp.reason == "google_play"

    # 2. Sideloaded APK is blocked by default
    sideload = verify_app_access(
        AppAccessVerifyRequest(
            device_id="CM-AAAA-BBBB",
            installer_package="com.google.android.packageinstaller",
            platform="android",
        )
    )
    assert sideload.allowed is False
    assert sideload.reason == "play_store_required"

    # 2b. Web is also gated by default, same as non-Play-Store mobile
    web_blocked = verify_app_access(
        AppAccessVerifyRequest(
            device_id="CM-WEB1-0001",
            installer_package=None,
            platform="web",
        )
    )
    assert web_blocked.allowed is False
    assert web_blocked.reason == "play_store_required"

    # 3. Admin grants permission by device_id
    update_app_access_config(AppAccessAdminUpdate(add_device_id="CM-AAAA-BBBB"))
    granted = verify_app_access(
        AppAccessVerifyRequest(
            device_id="CM-AAAA-BBBB",
            installer_package=None,
            platform="android",
        )
    )
    assert granted.allowed is True
    assert granted.reason == "device_authorized"

    # 4. Admin sets unlock passcode for new devices
    update_app_access_config(AppAccessAdminUpdate(unlock_passcode="SECRET123"))
    by_code = verify_app_access(
        AppAccessVerifyRequest(
            device_id="CM-CCCC-DDDD",
            installer_package=None,
            platform="android",
            passcode="SECRET123",
        )
    )
    assert by_code.allowed is True
    assert by_code.reason == "passcode_authorized"


def test_tight_budget_converges_within_two_percent_margin(isolated_services):
    _, planner = isolated_services
    plan = planner.generate_plan(
        PlanRequest(
            country="IE",
            people=2,
            diet_type="mediterranea",
            goal="equilibrada",
            budget_eur=45.0,
            budget_period="weekly",
            meals_per_day=3,
            include_snacks=False,
        )
    )
    assert plan.estimated_total_eur <= 45.0 * 1.02 + 1e-6
    assert plan.within_budget is True


def test_substitutes_never_fallback_to_incoherent_aisle_items(isolated_services):
    from app.planner.substitutes import get_safe_substitutes, replace_ingredient_in_text

    # Even when soja (tofu) and lactosa are excluded, huevos must NEVER fall back to leche/mantequilla
    subs = get_safe_substitutes(
        ingredient_id="huevos",
        active_diets=["sin_lactosa"],
        excluded_allergens={"soja", "lactosa"},
        excluded_ing_ids=set(),
    )
    assert all(s.ingredient_id not in {"leche", "bebida_avena", "yogur_griego", "mantequilla", "queso_cottage"} for s in subs)
    assert subs == []

    # Pantry items must never fall back to sweets/sauces in the same aisle
    oil_subs = get_safe_substitutes(
        ingredient_id="aceite_oliva",
        active_diets=["sin_lactosa"],
        excluded_allergens={"lactosa"},
        excluded_ing_ids=set(),
    )
    assert oil_subs == []

    # Spanish article agreement on text replacement
    updated_step, matched = replace_ingredient_in_text(
        "Corta la pechuga de pollo en tiras y saltéala.",
        "pechuga_pollo",
        "muslo_pollo",
    )
    assert matched is True
    assert updated_step == "Corta el muslo de pollo en tiras y saltéala."

    updated_eggs, matched_eggs = replace_ingredient_in_text(
        "Vierte los huevos en la sartén.",
        "huevos",
        "tofu",
    )
    assert matched_eggs is True
    assert updated_eggs == "Vierte el tofu en la sartén."


def test_tight_budget_never_turns_egg_dishes_into_milk(isolated_services):
    _, planner = isolated_services
    plan = planner.generate_plan(
        PlanRequest(
            country="IE",
            people=2,
            diet_type="keto",
            goal="equilibrada",
            budget_eur=35.0,
            budget_period="weekly",
            meals_per_day=3,
            include_snacks=False,
            allergies=["soja"],
        )
    )
    for day in plan.days:
        for meal in day.meals:
            title_lower = meal.title.lower()
            steps_lower = " ".join(meal.steps).lower()
            if "revuelto" in title_lower or "revuelto" in steps_lower or "tortilla" in title_lower:
                ing_ids = {i.ingredient_id for i in meal.ingredients}
                assert "leche" not in ing_ids
                assert "revuelto de leche" not in title_lower
                assert "revuelto de leche" not in steps_lower


def test_meal_plan_variety_within_budget(isolated_services):
    _, planner_service = isolated_services

    # Standard weekly plan should have 7/7 unique recipes per slot and stay within budget
    standard_plan = planner_service.generate_plan(
        PlanRequest(
            country="IE",
            people=1,
            diet_type="omnivora",
            goal="equilibrada",
            budget_eur=65.0,
            budget_period="weekly",
            meals_per_day=3,
            include_snacks=True,
        )
    )
    assert standard_plan.within_budget is True
    for slot in ("desayuno", "comida", "cena", "snack"):
        ids = [m.recipe_id for d in standard_plan.days for m in d.meals if m.slot == slot]
        assert len(set(ids)) == 7
    for day in standard_plan.days:
        day_egg_meals = sum(
            1 for m in day.meals if any(i.ingredient_id == "huevos" for i in m.ingredients)
        )
        assert day_egg_meals <= 1
        for meal in day.meals:
            assert meal.title_en and meal.title_en.strip()
            assert meal.steps_en and len(meal.steps_en) == len(meal.steps)
            for ing in meal.ingredients:
                assert ing.name_en and ing.name_en.strip()
    egg_meals = sum(
        1 for d in standard_plan.days for m in d.meals
        if any(i.ingredient_id == "huevos" for i in m.ingredients)
    )
    pasta_meals = sum(
        1 for d in standard_plan.days for m in d.meals
        if any("pasta" in i.ingredient_id for i in m.ingredients)
    )
    assert egg_meals <= 4
    assert pasta_meals <= 2

    # Saving-oriented weekly plan should stay within budget with high variety (>= 4 unique/week)
    saving_plan = planner_service.generate_plan(
        PlanRequest(
            country="IE",
            people=1,
            diet_type="omnivora",
            goal="ahorro",
            budget_eur=50.0,
            budget_period="weekly",
            meals_per_day=3,
            include_snacks=True,
        )
    )
    assert saving_plan.within_budget is True
    for slot in ("desayuno", "comida", "cena", "snack"):
        ids = [m.recipe_id for d in saving_plan.days for m in d.meals if m.slot == slot]
        assert len(set(ids)) >= 4

    # Very tight budget should still stay within budget and never collapse to 1 repeated recipe
    tight_plan = planner_service.generate_plan(
        PlanRequest(
            country="IE",
            people=1,
            diet_type="omnivora",
            goal="ahorro",
            budget_eur=35.0,
            budget_period="weekly",
            meals_per_day=3,
            include_snacks=True,
        )
    )
    assert tight_plan.within_budget is True
    for slot in ("desayuno", "comida", "cena", "snack"):
        ids = [m.recipe_id for d in tight_plan.days for m in d.meals if m.slot == slot]
        assert len(set(ids)) >= 2

    # Vegan & vegetarian plans should also achieve 7/7 weekly variety within budget
    for diet in ("vegana", "vegetariana"):
        diet_plan = planner_service.generate_plan(
            PlanRequest(
                country="IE",
                people=1,
                diet_type=diet,
                goal="equilibrada",
                budget_eur=65.0,
                budget_period="weekly",
                meals_per_day=3,
                include_snacks=True,
            )
        )
        assert diet_plan.within_budget is True
        for slot in ("desayuno", "comida", "cena", "snack"):
            ids = [m.recipe_id for d in diet_plan.days for m in d.meals if m.slot == slot]
            assert len(set(ids)) == 7


def test_weight_height_established_calories_and_utensils(isolated_services):
    from app.planner.optimizer import (
        _adapt_steps_for_utensils,
        calculate_established_kcal,
    )

    _, planner = isolated_services
    est = calculate_established_kcal(80, 180, ["ganar_musculo"], "normal")
    assert 2400 <= est <= 3100

    plan = planner.generate_plan(
        PlanRequest(
            country="IE",
            people=1,
            diet_type="mediterranea",
            goal="ganar_musculo",
            weight_kg=80,
            height_cm=180,
            kitchen_utensils=["airfryer", "sarten"],
            budget_eur=90.0,
            budget_period="weekly",
            meals_per_day=3,
            include_snacks=True,
        )
    )
    assert abs(plan.nutrition_summary.avg_kcal_per_person_day - est) <= 250
    assert any("utensilios" in tip.lower() and "airfryer" in tip.lower() for tip in plan.tips)

    adapted = _adapt_steps_for_utensils(
        ("Hornea el salmón a 200 °C durante 15 min.",),
        {"airfryer"},
    )
    assert "airfryer" in adapted[0].lower()


def test_airfryer_recipes_cooking_methods_and_doralas_translation():
    from app.planner.optimizer import _resolve_meal_cooking_methods
    from app.planner.recipes import RECIPES_BY_ID
    from app.planner.recipes_en import translate_steps_en

    homemade_bites = RECIPES_BY_ID["bolitas_atun_patata_ensalada_cookpad"]
    steps_en = translate_steps_en(homemade_bites.steps)
    joined = " ".join(steps_en).lower()
    assert "dóralas" not in joined
    assert "doralas" not in joined
    assert "brown them" in joined

    airfryer_salmon = RECIPES_BY_ID["salmon_verduras_airfryer"]
    assert _resolve_meal_cooking_methods(airfryer_salmon, {"airfryer"}) == ["airfryer"]

    oven_recipe = RECIPES_BY_ID["muslos_pollo_patatas_zanahoria"]
    adapted_methods = _resolve_meal_cooking_methods(oven_recipe, {"airfryer"})
    assert "airfryer" in adapted_methods
    assert "horno" not in adapted_methods
    assert "horno" in _resolve_meal_cooking_methods(oven_recipe, {"horno"})


def test_airfryer_prioritized_in_plan_when_selected(isolated_services):
    _, planner = isolated_services
    plan = planner.generate_plan(
        PlanRequest(
            country="IE",
            people=1,
            diet_type="mediterranea",
            goal="equilibrada",
            kitchen_utensils=["airfryer", "sarten", "olla"],
            budget_eur=85.0,
            budget_period="weekly",
            meals_per_day=4,
            include_snacks=True,
        )
    )
    airfryer_meals = [
        meal
        for day in plan.days
        for meal in day.meals
        if "airfryer" in meal.cooking_methods
    ]
    assert len(airfryer_meals) >= 10


def test_no_airfryer_when_not_selected_even_with_diet_options(isolated_services):
    _, planner = isolated_services
    for utensils in (["sarten", "olla", "horno"], []):
        plan = planner.generate_plan(
            PlanRequest(
                country="IE",
                people=1,
                diet_type="mediterranea",
                diet_options=["rapido", "alta_proteina"],
                goal="equilibrada",
                kitchen_utensils=utensils,
                budget_eur=85.0,
                budget_period="weekly",
                meals_per_day=4,
                include_snacks=True,
            )
        )
        airfryer_meals = [
            meal
            for day in plan.days
            for meal in day.meals
            if "airfryer" in meal.cooking_methods or "airfryer" in meal.title.lower()
        ]
        assert airfryer_meals == []


def test_weight_loss_bmi_and_caloric_deficit(isolated_services):
    from app.planner.optimizer import (
        calculate_bmi,
        calculate_established_kcal,
        calculate_maintenance_kcal,
    )

    _, planner = isolated_services
    bmi = calculate_bmi(95, 175)
    assert 30.5 <= bmi <= 31.5
    maint = calculate_maintenance_kcal(95, 175)
    deficit_kcal = calculate_established_kcal(95, 175, ["perder_peso"], "mucho")
    assert deficit_kcal <= maint - 400

    plan = planner.generate_plan(
        PlanRequest(
            country="ES",
            people=1,
            diet_type="mediterranea",
            goal="perder_peso",
            weight_kg=95,
            height_cm=175,
            portion_size="normal",
            kitchen_utensils=["sarten", "olla"],
            budget_eur=80.0,
            budget_period="weekly",
            meals_per_day=3,
            include_snacks=True,
        )
    )
    assert plan.nutrition_summary.avg_kcal_per_person_day <= maint - 350
    assert any("imc calculado" in tip.lower() and "déficit calórico" in tip.lower() for tip in plan.tips)


def test_flexible_meals_and_breakfast_people(isolated_services):
    _, planner = isolated_services
    plan_2meals = planner.generate_plan(
        PlanRequest(
            country="ES",
            people=2,
            diet_type="mediterranea",
            goal="equilibrada",
            meals_per_day=2,
            include_snacks=False,
            budget_eur=80.0,
            budget_period="weekly",
        )
    )
    assert all([m.slot for m in d.meals] == ["comida", "cena"] for d in plan_2meals.days)

    plan_split = planner.generate_plan(
        PlanRequest(
            country="ES",
            people=2,
            diet_type="mediterranea",
            goal="equilibrada",
            meals_per_day=3,
            include_snacks=False,
            breakfast_people=1,
            budget_eur=80.0,
            budget_period="weekly",
        )
    )
    for day in plan_split.days:
        by_slot = {m.slot: m for m in day.meals}
        assert by_slot["desayuno"].servings == 1
        assert by_slot["comida"].servings == 2
        assert by_slot["cena"].servings == 2
    assert any("desayunos calculados para 1 persona" in tip.lower() for tip in plan_split.tips)


def test_eggs_never_same_day_or_consecutive_days(isolated_services):
    _, planner = isolated_services
    for diet in ("mediterranea", "alta_proteina", "omnivora"):
        plan = planner.generate_plan(
            PlanRequest(
                country="ES",
                people=1,
                diet_types=[diet],
                goal="equilibrada",
                budget_eur=35.0,
                period_days=7,
                kitchen_utensils=["airfryer", "sarten", "olla", "horno"],
            )
        )
        egg_counts = [
            sum(1 for m in d.meals if any("huevo" in i.ingredient_id for i in m.ingredients))
            for d in plan.days
        ]
        assert all(c <= 1 for c in egg_counts), f"{diet} had multiple egg meals in one day: {egg_counts}"
        for idx in range(1, len(egg_counts)):
            assert not (egg_counts[idx - 1] > 0 and egg_counts[idx] > 0), (
                f"{diet} had consecutive egg days: {egg_counts}"
            )


def test_airfryer_strong_priority_with_all_utensils(isolated_services):
    _, planner = isolated_services
    plan = planner.generate_plan(
        PlanRequest(
            country="ES",
            people=1,
            diet_types=["mediterranea"],
            goal="equilibrada",
            budget_eur=60.0,
            period_days=7,
            kitchen_utensils=["airfryer", "sarten", "olla", "horno"],
        )
    )
    af_meals = sum(
        1 for d in plan.days for m in d.meals if "airfryer" in (m.cooking_methods or [])
    )
    total_meals = sum(len(d.meals) for d in plan.days)
    assert af_meals >= total_meals // 2


def test_who_macro_balance_and_realistic_egg_cap(isolated_services):
    from app.planner.nutrition import macro_percentages

    _, planner = isolated_services
    for diet in ("mediterranea", "omnivora", "vegetariana", "vegana"):
        plan = planner.generate_plan(
            PlanRequest(
                country="ES",
                people=1,
                diet_type=diet,
                goal="equilibrada",
                budget_eur=80.0,
                budget_period="weekly",
                meals_per_day=3,
                include_snacks=False,
                daily_kcal_target=2500,
            )
        )
        ns = plan.nutrition_summary
        pp, cp, fp = macro_percentages(ns.avg_protein_g, ns.avg_carbs_g, ns.avg_fat_g)
        assert fp <= 0.31, f"{diet}: fat {fp:.2%} exceeds WHO <=30% range"
        assert cp >= 0.45, f"{diet}: carbs {cp:.2%} below WHO >=45% range"
        assert pp <= 0.22, f"{diet}: protein {pp:.2%} too high for balanced WHO plan"

        for day in plan.days:
            for meal in day.meals:
                for ing in meal.ingredients:
                    if ing.ingredient_id == "huevos":
                        if meal.slot == "desayuno":
                            assert ing.amount <= 2.0, f"{meal.recipe_id} had {ing.amount} eggs"
                        else:
                            assert ing.amount <= 3.0, f"{meal.recipe_id} had {ing.amount} eggs"
                if meal.slot == "desayuno":
                    assert meal.protein_g <= 45, f"{meal.recipe_id} had unrealistic {meal.protein_g}g protein"


def test_new_week_carries_over_leftovers_to_pantry(isolated_services):
    _, planner = isolated_services
    plan1 = planner.generate_plan(
        PlanRequest(
            country="ES",
            people=1,
            diet_type="mediterranea",
            goal="equilibrada",
            budget_eur=70.0,
            budget_period="weekly",
            meals_per_day=3,
            include_snacks=False,
        )
    )
    expected_leftovers = {
        item.ingredient_id
        for aisle in plan1.shopping_list.aisles
        for item in aisle.items
        if not item.in_pantry and item.leftover_note and "sobra" in item.leftover_note.lower()
    }
    assert len(expected_leftovers) >= 1
    plan2 = planner.generate_new_week(plan1.plan_id)
    assert expected_leftovers.issubset(set(plan2.request.pantry_items))










