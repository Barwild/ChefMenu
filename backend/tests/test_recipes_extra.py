"""Tests for EXTRA_RECIPES catalog integrity and clean English translations."""
from __future__ import annotations

import re

from app.catalog_ids import INGREDIENTS_BY_ID
from app.planner.optimizer import DietPlannerService, PlanStore
from app.planner.recipes import RECIPES, RECIPES_BY_ID
from app.planner.recipes_en import translate_culinary_text_en
from app.planner.recipes_extra import EXTRA_RECIPES
from app.prices.cache import PriceCache
from app.prices.service import PriceService
from app.schemas import PlanRequest


def test_extra_recipes_count_and_uniqueness():
    assert len(EXTRA_RECIPES) >= 64
    assert len(RECIPES) >= 230
    ids = [r.recipe_id for r in RECIPES]
    assert len(ids) == len(set(ids)) == len(RECIPES_BY_ID)


def test_extra_recipes_canonical_ingredients_and_diets():
    for r in EXTRA_RECIPES:
        assert r.ingredients
        assert r.steps
        # Macro consistency: 4*P + 4*C + 9*F within +/- 15% of kcal_per_serving (min 35 kcal tolerance)
        macro_kcal = 4 * r.protein_g + 4 * r.carbs_g + 9 * r.fat_g
        assert abs(macro_kcal - r.kcal_per_serving) <= max(35, r.kcal_per_serving * 0.15), r.recipe_id
        for ing in r.ingredients:
            meta = INGREDIENTS_BY_ID.get(ing.ingredient_id)
            assert meta is not None, f"{r.recipe_id}: unknown ingredient {ing.ingredient_id}"
            assert ing.unit == meta.default_unit, f"{r.recipe_id}: unit mismatch for {ing.ingredient_id}"
            for diet in r.diets:
                assert diet not in meta.diet_exclusions, (
                    f"{r.recipe_id}: {ing.ingredient_id} excludes diet {diet}"
                )


def test_all_recipes_english_translations_clean():
    spanglish_re = re.compile(
        r"\b(bate|cuaja|cuajar|laminas|láminas|molde|apto|trozos|rodajas|hornea|mezcla|añade|"
        r"sirve|calienta|cocina|corta|pela|escurre|saltea|minutos|fuego|sarten|sartén|olla|cazo|"
        r"bandeja|hilo|chorrito|pizca|gusto|mitad|encima|pepper red|sofríe|sofreir|casca|desmenuza|"
        r"desmenuzado|ralla|rallado|dados|tiras|reparte|cubre|tapa|tritura|incorpora|agrega|tuesta|"
        r"unta|espolvorea|remueve|agita|voltéalo|voltea|pincela|marina|aliña|dora|dorar|cuece|"
        r"escalda|reserva|sirviendo|emplata|enfría|reposa)\b",
        re.IGNORECASE,
    )
    for r in RECIPES:
        t_en = translate_culinary_text_en(r.title)
        assert not spanglish_re.search(t_en), f"{r.recipe_id} title: {t_en}"
        for s in r.steps:
            s_en = translate_culinary_text_en(s)
            assert not spanglish_re.search(s_en), f"{r.recipe_id} step: {s_en}"
            assert " a 1" not in s_en and " a 2" not in s_en, f"{r.recipe_id} temp prep: {s_en}"


def test_all_recipes_have_detailed_steps():
    for r in RECIPES:
        assert len(r.steps) >= 2, f"{r.recipe_id}: expected >= 2 steps"
        total_chars = sum(len(s) for s in r.steps)
        assert total_chars >= 120, f"{r.recipe_id}: steps too brief ({total_chars} chars)"


def test_existing_saved_plan_refreshes_recipe_steps_on_load(tmp_path):
    cache = PriceCache(db_path=tmp_path / "prices.db")
    price_service = PriceService(cache=cache)
    store = PlanStore(db_path=tmp_path / "plans.db")
    planner = DietPlannerService(price_service=price_service, store=store)

    plan = planner.generate_plan(
        PlanRequest(
            country="IE",
            people=2,
            diet_type="mediterranea",
            goal="equilibrada",
            budget_eur=80.0,
            budget_period="weekly",
            meals_per_day=3,
            include_snacks=True,
        )
    )
    target_meal = plan.days[0].meals[0]
    expected_steps = list(target_meal.steps)
    expected_steps_en = list(target_meal.steps_en or [])

    # Simulate an older saved plan with brief legacy steps
    target_meal.steps = ["Paso corto antiguo."]
    target_meal.steps_en = ["Old short step."]
    store.save_plan(plan)
    store._mem_plans.clear()

    reloaded = store.get_plan(plan.plan_id)
    assert reloaded is not None
    reloaded_meal = reloaded.days[0].meals[0]
    assert reloaded_meal.steps == expected_steps
    assert reloaded_meal.steps_en == expected_steps_en
