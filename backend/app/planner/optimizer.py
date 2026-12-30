"""Deterministic diet planner, budget optimizer, and plan persistence for ChefMenu Ireland."""
from __future__ import annotations

import hmac
import json
import math
import os
import sqlite3
import uuid
import zlib
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, get_args

from app.catalog_ids import INGREDIENTS_BY_ID
from app.prices.blob_store import VercelBlobStore
from app.prices.catalog_data import COUNTRIES_META, STORE_META_SPECS
from app.planner.nutrition import (
    INGREDIENT_NUTRITION,
    MAX_EGGS_PER_PERSON_BY_SLOT,
    WHO_MACRO_TARGETS,
    macro_percentages,
)
from app.planner.recipes import (
    DAY_NAMES_ES,
    RECIPES,
    RECIPES_BY_ID,
    SLOT_LABELS,
    RecipeDef,
)
from app.planner.recipes_en import (
    translate_culinary_text_en,
    translate_steps_en,
)
from app.planner.shopping import (
    ALL_STORE_IDS,
    _convert_amount,
    build_shopping_list,
    build_store_comparison,
    compute_meal_ingredients_cost_eur,
    compute_recipe_cost_eur,
    effective_pack_price,
    format_meal_measure,
    get_country_store_ids,
    normalize_text,
    resolve_ingredient_ids,
)
from app.planner.substitutes import (
    get_safe_substitutes,
    substitute_ingredient_in_days,
)
from app.schemas import (
    DietType,
    MealIngredient,
    MealSlot,
    NutritionSummary,
    PlanRequest,
    PlanResponse,
    PlannedDay,
    PlannedMeal,
    StoreComparisonItem,
    StoreId,
    StoreProductPrice,
    SubstituteOption,
)

_ALLERGY_ALIASES: dict[str, tuple[str, ...]] = {
    "frutos secos": ("frutos_secos",),
    "frutos_secos": ("frutos_secos",),
    "nuts": ("frutos_secos",),
    "tree nuts": ("frutos_secos",),
    "cacahuete": ("cacahuete",),
    "cacahuetes": ("cacahuete",),
    "peanut": ("cacahuete",),
    "peanuts": ("cacahuete",),
    "lactosa": ("lactosa",),
    "lacteos": ("lactosa",),
    "leche": ("lactosa",),
    "dairy": ("lactosa",),
    "milk": ("lactosa",),
    "gluten": ("gluten",),
    "trigo": ("gluten",),
    "wheat": ("gluten",),
    "huevo": ("huevo",),
    "huevos": ("huevo",),
    "egg": ("huevo",),
    "eggs": ("huevo",),
    "pescado": ("pescado",),
    "fish": ("pescado",),
    "marisco": ("marisco",),
    "mariscos": ("marisco",),
    "crustaceos": ("marisco",),
    "shellfish": ("marisco",),
    "soja": ("soja",),
    "soy": ("soja",),
    "sesamo": ("sesamo",),
    "sesame": ("sesamo",),
}

_GOAL_DAILY_KCAL: dict[str, int] = {
    "ahorro": 1950,
    "equilibrada": 2050,
    "perder_peso": 1620,
    "ganar_musculo": 2480,
}

_DIET_DAILY_KCAL: dict[str, int] = {
    "omnivora": 2050,
    "mediterranea": 2050,
    "vegetariana": 1950,
    "vegana": 1900,
    "alta_proteina": 2300,
    "keto": 2000,
    "sin_gluten": 2000,
    "sin_lactosa": 2000,
}

_DIET_LABELS_ES: dict[str, str] = {
    "omnivora": "Omnívora",
    "mediterranea": "Mediterránea",
    "vegetariana": "Vegetariana",
    "vegana": "Vegana",
    "alta_proteina": "Alta en proteína",
    "keto": "Keto",
    "sin_gluten": "Sin gluten",
    "sin_lactosa": "Sin lactosa",
}

_DIET_LABELS_EN: dict[str, str] = {
    "omnivora": "Omnivore",
    "mediterranea": "Mediterranean",
    "vegetariana": "Vegetarian",
    "vegana": "Vegan",
    "alta_proteina": "High-protein",
    "keto": "Keto",
    "sin_gluten": "Gluten-free",
    "sin_lactosa": "Lactose-free",
}

_COUNTRY_NAMES_EN: dict[str, str] = {
    "IE": "Ireland",
    "ES": "Spain",
    "GB": "United Kingdom",
    "PT": "Portugal",
    "FR": "France",
    "DE": "Germany",
    "IT": "Italy",
}

_PORTION_MULTIPLIERS: dict[str, float] = {
    "poco": 0.78,
    "normal": 1.0,
    "mucho": 1.28,
}


def portion_multiplier_for_request(request: PlanRequest) -> float:
    return _PORTION_MULTIPLIERS.get(getattr(request, "portion_size", "normal"), 1.0)


def calculate_bmi(weight_kg: float, height_cm: int | float) -> float:
    """Calculate Body Mass Index (IMC) from weight (kg) and height (cm)."""
    height_m = max(0.5, float(height_cm) / 100.0)
    return round(float(weight_kg) / (height_m * height_m), 1)


def bmi_category_es(bmi: float) -> str:
    """Return Spanish BMI category label."""
    if bmi < 18.5:
        return "Bajo peso"
    if bmi < 25.0:
        return "Normopeso"
    if bmi < 30.0:
        return "Sobrepeso"
    return "Obesidad"


def bmi_category_en(bmi: float) -> str:
    """Return English BMI category label."""
    if bmi < 18.5:
        return "Underweight"
    if bmi < 25.0:
        return "Normal weight"
    if bmi < 30.0:
        return "Overweight"
    return "Obesity"


def calculate_maintenance_kcal(weight_kg: float, height_cm: int | float) -> int:
    """Estimate maintenance TDEE (kcal/day) from weight (kg) and height (cm)."""
    bmr = (10.0 * float(weight_kg)) + (6.25 * float(height_cm)) - (5.0 * 30.0) - 78.0
    tdee = bmr * 1.45
    return int(max(1200, min(4000, round(tdee / 50.0) * 50)))


def calculate_established_kcal(
    weight_kg: float,
    height_cm: int | float,
    goals: list[str],
    portion_size: str = "normal",
) -> int:
    """Estimate daily kcal from weight (kg), height (cm), BMI, goals, and portion preference."""
    bmr = (10.0 * float(weight_kg)) + (6.25 * float(height_cm)) - (5.0 * 30.0) - 78.0
    tdee = bmr * 1.45
    bmi = calculate_bmi(weight_kg, height_cm)
    is_weight_loss = "perder_peso" in goals and "ganar_musculo" not in goals
    is_muscle_gain = "ganar_musculo" in goals and "perder_peso" not in goals

    if is_weight_loss:
        if bmi < 18.5:
            # Avoid unsafe deficit if already underweight
            target = max(1400.0, tdee)
        elif bmi < 25.0:
            target = tdee - max(350.0, tdee * 0.18)
        elif bmi < 30.0:
            target = tdee - max(450.0, tdee * 0.20)
        else:
            target = tdee - min(700.0, max(500.0, tdee * 0.22))
        portion_adj = {"poco": 0.93, "normal": 1.0, "mucho": 1.04}.get(portion_size, 1.0)
        raw = round((target * portion_adj) / 50.0) * 50
        return int(max(1200, min(3800, raw)))

    if is_muscle_gain:
        tdee += 300.0
    portion_adj = {"poco": 0.90, "normal": 1.0, "mucho": 1.12}.get(portion_size, 1.0)
    raw = round((tdee * portion_adj) / 50.0) * 50
    return int(max(1200, min(3800, raw)))


def effective_daily_kcal_target(request: PlanRequest) -> int:
    """Resolve daily kcal target from explicit user choice, weight/height, or diet + goal blend."""
    if getattr(request, "daily_kcal_target", None) is not None:
        return int(request.daily_kcal_target)  # type: ignore[arg-type]
    active_goals = effective_goals(request)
    weight_kg = getattr(request, "weight_kg", None)
    height_cm = getattr(request, "height_cm", None)
    if weight_kg is not None and height_cm is not None:
        return calculate_established_kcal(
            weight_kg,
            height_cm,
            active_goals,
            getattr(request, "portion_size", "normal"),
        )
    active_diets = effective_diet_types(request)
    goal_kcal = sum(_GOAL_DAILY_KCAL.get(g, 2050) for g in active_goals) / max(1, len(active_goals))
    diet_kcal = sum(_DIET_DAILY_KCAL.get(d, 2050) for d in active_diets) / max(1, len(active_diets))
    return round((0.6 * goal_kcal + 0.4 * diet_kcal) * portion_multiplier_for_request(request))


def _day_calorie_multiplier(day_recipes: list[RecipeDef], request: PlanRequest) -> float:
    """Compute per-day portion multiplier to match explicit or body-metrics calorie target."""
    has_explicit = getattr(request, "daily_kcal_target", None) is not None
    has_metrics = (
        getattr(request, "weight_kg", None) is not None
        and getattr(request, "height_cm", None) is not None
    )
    if not has_explicit and not has_metrics:
        return portion_multiplier_for_request(request)
    target = float(effective_daily_kcal_target(request))
    raw_kcal = sum(r.kcal_per_serving for r in day_recipes)
    mult = target / max(1.0, float(raw_kcal))
    return max(0.55, min(2.5, mult))

_SLOT_KCAL_SHARE: dict[MealSlot, float] = {
    "desayuno": 0.22,
    "comida": 0.35,
    "cena": 0.28,
    "snack": 0.15,
}


def resolve_allergies(allergies: list[str]) -> tuple[set[str], set[str]]:
    """Return (canonical_allergen_tags, extra_excluded_ingredient_ids)."""
    allergen_tags: set[str] = set()
    extra_ing_ids: set[str] = set()
    for raw in allergies:
        norm = normalize_text(raw)
        if not norm:
            continue
        space_norm = norm.replace("_", " ")
        if norm in _ALLERGY_ALIASES:
            allergen_tags.update(_ALLERGY_ALIASES[norm])
        elif space_norm in _ALLERGY_ALIASES:
            allergen_tags.update(_ALLERGY_ALIASES[space_norm])
        else:
            allergen_tags.add(norm.replace(" ", "_"))
            extra_ing_ids.update(resolve_ingredient_ids([raw]))
    return allergen_tags, extra_ing_ids


def _slot_people(slot: MealSlot, request: PlanRequest) -> int:
    """Return effective servings count for a meal slot, supporting per-person breakfast."""
    bp = getattr(request, "breakfast_people", None)
    if slot == "desayuno" and bp is not None:
        return max(0, min(request.people, int(bp)))
    return request.people


def active_slots_for_request(request: PlanRequest) -> list[MealSlot]:
    """Resolve daily meal slots from meals_per_day, include_snacks, and breakfast_people."""
    bp = getattr(request, "breakfast_people", None)
    skip_breakfast = bp is not None and int(bp) == 0
    if request.meals_per_day == 2 or skip_breakfast:
        slots: list[MealSlot] = ["comida", "cena"]
        if request.include_snacks:
            slots.append("snack")
        return slots
    if request.meals_per_day == 3:
        slots = ["desayuno", "comida", "cena"]
        if request.include_snacks:
            slots.append("snack")
        return slots
    return ["desayuno", "comida", "cena", "snack"]


_VALID_DIET_TYPES: set[str] = set(get_args(DietType))
_HARD_RESTRICTION_DIETS: set[str] = {
    "vegana",
    "vegetariana",
    "sin_gluten",
    "sin_lactosa",
    "keto",
}


def effective_diet_types(request: PlanRequest) -> list[DietType]:
    """Resolve effective active diet types from diet_types, diet_type, and diet_options."""
    raw: list[DietType] = []
    if request.diet_types:
        raw.extend(request.diet_types)
    else:
        raw.append(request.diet_type)
    for opt in request.diet_options:
        if opt in _VALID_DIET_TYPES:
            raw.append(opt)  # type: ignore[arg-type]
    return list(dict.fromkeys(raw))


_GOAL_LABELS_ES: dict[str, str] = {
    "ahorro": "Ahorro",
    "equilibrada": "Equilibrada",
    "perder_peso": "Perder peso",
    "ganar_musculo": "Ganar músculo",
}

_GOAL_LABELS_EN: dict[str, str] = {
    "ahorro": "Savings",
    "equilibrada": "Balanced",
    "perder_peso": "Weight loss",
    "ganar_musculo": "Muscle gain",
}


_OPT_LABELS_ES: dict[str, str] = {
    "sin_gluten": "Sin gluten",
    "sin_lactosa": "Sin lactosa",
    "alta_proteina": "Extra proteína",
    "rapido": "Recetas rápidas (≤15 min)",
    "economico": "Máximo ahorro",
    "bajo_carbohidratos": "Bajo en carbohidratos",
    "batch_cooking": "Ideal para táper",
}

_OPT_LABELS_EN: dict[str, str] = {
    "sin_gluten": "Gluten-free",
    "sin_lactosa": "Lactose-free",
    "alta_proteina": "Extra protein",
    "rapido": "Quick recipes (≤15 min)",
    "economico": "Maximum savings",
    "bajo_carbohidratos": "Low-carb",
    "batch_cooking": "Meal-prep friendly",
}


def effective_goals(request: PlanRequest) -> list[str]:
    """Resolve active nutrition goals from goals (multi-select) or fallback goal."""
    raw = list(request.goals) if request.goals else [request.goal]
    return list(dict.fromkeys(raw))


def _matches_diet_option(recipe: RecipeDef, opt: str) -> bool:
    if opt == "rapido":
        return recipe.prep_minutes <= 15 or "rapido" in recipe.tags
    if opt == "economico":
        return "economico" in recipe.tags
    if opt == "batch_cooking":
        return any(t in recipe.tags for t in ("meal_prep", "para_llevar", "batch_cooking", "saciante"))
    if opt == "bajo_carbohidratos":
        return "keto" in recipe.diets or recipe.carbs_g <= 28
    if opt == "alta_proteina":
        return "alta_proteina" in recipe.diets or recipe.protein_g >= 24
    if opt in _VALID_DIET_TYPES:
        return opt in recipe.diets
    return True


def _recipe_culinary_families(recipe: RecipeDef) -> frozenset[str]:
    """Identify primary protein/carb culinary families to avoid monotonous consecutive or same-day meals."""
    ing_ids = {i.ingredient_id for i in recipe.ingredients}
    families: set[str] = set()
    if "huevos" in ing_ids:
        families.add("huevos")
    if "pasta_integral" in ing_ids or "pasta_sin_gluten" in ing_ids:
        families.add("pasta")
    if "arroz_integral" in ing_ids or "arroz_basmati" in ing_ids:
        families.add("arroz")
    if "porridge" in recipe.recipe_id:
        families.add("porridge")
    if "tostadas" in recipe.recipe_id or "pan_integral" in ing_ids or "pan_sin_gluten" in ing_ids:
        families.add("tostadas")
    if ing_ids & {"lentejas", "garbanzos", "alubias_negras"}:
        families.add("legumbres")
    if ing_ids & {"pechuga_pollo", "muslo_pollo"}:
        families.add("pollo")
    if ing_ids & {"pavo_picado", "pavo_lonchas"}:
        families.add("pavo")
    if ing_ids & {"salmon", "bacalao", "atun_lata", "gambas"}:
        families.add("pescado")
    return frozenset(families)


_UTENSIL_LABELS_ES: dict[str, str] = {
    "sarten": "Sartén",
    "olla": "Olla / Cazo",
    "horno": "Horno",
    "airfryer": "Airfryer",
    "plancha": "Plancha",
    "microondas": "Microondas",
    "batidora": "Batidora",
}

_UTENSIL_LABELS_EN: dict[str, str] = {
    "sarten": "Skillet",
    "olla": "Pot / Saucepan",
    "horno": "Oven",
    "airfryer": "Airfryer",
    "plancha": "Griddle",
    "microondas": "Microwave",
    "batidora": "Blender",
}


def _infer_recipe_utensils(recipe: RecipeDef) -> set[str]:
    """Infer kitchen utensils used by a recipe from its title, tags, and steps."""
    text = normalize_text(" ".join([recipe.title, *recipe.tags, *recipe.steps]))
    found: set[str] = set()
    if any(k in text for k in ("airfryer", "freidora de aire")):
        found.add("airfryer")
    if any(k in text for k in ("horno", "hornea", "gratin")):
        found.add("horno")
    if any(k in text for k in ("sarten", "saltea", "sofr", "dora")):
        found.add("sarten")
    if any(k in text for k in ("olla", "cazo", "hierve", "cuece", "guis")):
        found.add("olla")
    if "plancha" in text:
        found.add("plancha")
    if "microondas" in text:
        found.add("microondas")
    if any(k in text for k in ("batidora", "tritura", "licua")):
        found.add("batidora")
    return found


def _utensil_compatibility_score(recipe: RecipeDef, user_utensils: set[str]) -> tuple[int, int, int]:
    """Return (missing_count, -airfryer_tier, -direct_match_count); adaptable utensils count as compatible."""
    if not user_utensils:
        return (0, 0, 0)
    required = _infer_recipe_utensils(recipe)
    if not required:
        return (0, 0, 0)
    effective_user = set(user_utensils)
    if "airfryer" in user_utensils:
        effective_user.add("horno")
    if "sarten" in user_utensils:
        effective_user.add("plancha")
    if "plancha" in user_utensils:
        effective_user.add("sarten")
    if "microondas" in user_utensils:
        effective_user.add("olla")
    missing = len(required - effective_user)
    direct = len(required & user_utensils)
    airfryer_tier = 0
    if "airfryer" in user_utensils:
        if "airfryer" in required:
            airfryer_tier = 2
        elif "horno" in required:
            airfryer_tier = 1
    return (missing, -airfryer_tier, -direct)


_UTENSIL_ORDER: tuple[str, ...] = (
    "airfryer",
    "horno",
    "sarten",
    "plancha",
    "olla",
    "microondas",
    "batidora",
)


def _resolve_meal_cooking_methods(recipe: RecipeDef, user_utensils: set[str]) -> list[str]:
    """Return ordered cooking methods for a meal, reflecting airfryer/other adaptations."""
    methods = set(_infer_recipe_utensils(recipe))
    if "airfryer" in user_utensils and "horno" not in user_utensils and "horno" in methods:
        methods.discard("horno")
        methods.add("airfryer")
    if "sarten" in user_utensils and "plancha" not in user_utensils and "plancha" in methods:
        methods.discard("plancha")
        methods.add("sarten")
    if "horno" in user_utensils and "sarten" not in user_utensils and "sarten" in methods:
        methods.add("horno")
    if "microondas" in user_utensils and "olla" not in user_utensils and "olla" in methods:
        methods.add("microondas")
    return [u for u in _UTENSIL_ORDER if u in methods]


def _adapt_steps_for_utensils(steps: tuple[str, ...], user_utensils: set[str]) -> list[str]:
    """Adapt recipe cooking steps to match the user's available kitchen utensils."""
    if not user_utensils:
        return list(steps)
    adapted: list[str] = []
    for step in steps:
        s = step
        low = normalize_text(s)
        if "airfryer" in user_utensils and "horno" not in user_utensils:
            if "horno" in low or "hornea" in low:
                s = (
                    f"{s} (Adaptación airfryer: cocina en freidora de aire a 180-190 °C "
                    f"durante 12-15 min agitando a mitad de cocción)."
                )
        if "sarten" in user_utensils and "plancha" not in user_utensils and "a la plancha" in low:
            s = s.replace("a la plancha", "en sartén antiadherente a fuego medio-alto").replace(
                "A la plancha", "En sartén antiadherente a fuego medio-alto"
            )
        if "horno" in user_utensils and "sarten" not in user_utensils and "sartén" in s.lower():
            s = f"{s} (Opción horno: puedes hacerlo en bandeja de horno a 190 °C unos 15-18 min)."
        if (
            "microondas" in user_utensils
            and "olla" not in user_utensils
            and ("cazo" in low or "olla" in low)
        ):
            s = f"{s} (Opción microondas: calienta en recipiente apto 2-4 min removiendo a mitad)."
        adapted.append(s)
    return adapted


def filter_recipes_for_slot(
    slot: MealSlot,
    request: PlanRequest,
    excluded_ing_ids: set[str],
    excluded_allergens: set[str],
) -> list[RecipeDef]:
    """Return strictly safe recipes matching slot, active diets, diet_options, dislikes, and allergies."""
    active_diets = effective_diet_types(request)
    hard_diets = [d for d in active_diets if d in _HARD_RESTRICTION_DIETS]
    extra_opts = [o for o in request.diet_options if o not in _VALID_DIET_TYPES]

    def _passes_hard_exclusions(recipe: RecipeDef) -> bool:
        if recipe.slot != slot:
            return False
        for ing in recipe.ingredients:
            if ing.ingredient_id in excluded_ing_ids:
                return False
            meta = INGREDIENTS_BY_ID[ing.ingredient_id]
            if any(d in meta.diet_exclusions for d in active_diets):
                return False
            if excluded_allergens.intersection(meta.allergens):
                return False
        return True

    safe_recipes = [r for r in RECIPES if _passes_hard_exclusions(r)]
    if not safe_recipes:
        return []

    tier1 = [r for r in safe_recipes if all(d in r.diets for d in active_diets)]
    if len(tier1) >= 7:
        base_pool = tier1
    else:
        tier2 = [
            r
            for r in safe_recipes
            if all(d in r.diets for d in hard_diets)
            and (not active_diets or any(d in r.diets for d in active_diets))
        ]
        # Keep tier1 first, then expand with tier2 up to at least 6 options for weekly variety
        seen_ids = {r.recipe_id for r in tier1}
        expanded = list(tier1) + [r for r in tier2 if r.recipe_id not in seen_ids]
        base_pool = expanded if expanded else safe_recipes

    user_utensils = set(getattr(request, "kitchen_utensils", []) or [])

    def _apply_utensil_filter(candidates: list[RecipeDef]) -> list[RecipeDef]:
        if not candidates:
            return []
        pool_ut = candidates
        # Never serve airfryer-only recipes when the user does not have an airfryer
        if "airfryer" not in user_utensils:
            no_airfryer = [r for r in pool_ut if "airfryer" not in _infer_recipe_utensils(r)]
            if no_airfryer:
                pool_ut = no_airfryer
        if user_utensils:
            compatible = [r for r in pool_ut if _utensil_compatibility_score(r, user_utensils)[0] == 0]
            if compatible:
                return sorted(
                    compatible,
                    key=lambda r: (*_utensil_compatibility_score(r, user_utensils), r.prep_minutes, r.recipe_id),
                )
        return sorted(
            pool_ut,
            key=lambda r: (*_utensil_compatibility_score(r, user_utensils), r.prep_minutes, r.recipe_id),
        )

    if extra_opts:
        opt_matched = [r for r in base_pool if all(_matches_diet_option(r, o) for o in extra_opts)]
        utensil_opt_matched = _apply_utensil_filter(opt_matched) if opt_matched else []
        utensil_base = _apply_utensil_filter(base_pool)
        if utensil_opt_matched:
            if len(utensil_opt_matched) >= 7:
                return utensil_opt_matched
            # Expand small option-filtered pools (e.g. batch_cooking breakfasts) so weekly variety & airfryer options stay rich
            seen_opt = {r.recipe_id for r in utensil_opt_matched}
            extra_pad = sorted(
                (r for r in utensil_base if r.recipe_id not in seen_opt),
                key=lambda r: (
                    -sum(1 for o in extra_opts if _matches_diet_option(r, o)),
                    *_utensil_compatibility_score(r, user_utensils),
                    r.prep_minutes,
                    r.recipe_id,
                ),
            )
            needed = max(0, min(7, len(utensil_base)) - len(utensil_opt_matched))
            return utensil_opt_matched + extra_pad[:needed]
        # Fallback only if zero recipes match all extra_opts + utensils; still apply utensil filter first
        return sorted(
            utensil_base,
            key=lambda r: (
                -sum(1 for o in extra_opts if _matches_diet_option(r, o)),
                *_utensil_compatibility_score(r, user_utensils),
                r.prep_minutes,
                r.recipe_id,
            ),
        )

    return _apply_utensil_filter(base_pool)


def _who_macro_penalty(
    day_recipes: list[RecipeDef],
    active_diets: list[DietType],
    diet_opts: set[str],
    active_goals: list[str],
) -> float:
    """Penalty measuring deviation from WHO/OMS macronutrient energy distribution."""
    if not day_recipes:
        return 0.0
    if "keto" in active_diets or "bajo_carbohidratos" in diet_opts:
        return 0.0
    is_high_protein = (
        "alta_proteina" in active_diets
        or "alta_proteina" in diet_opts
        or "ganar_musculo" in active_goals
    )
    target_p, target_c, target_f = WHO_MACRO_TARGETS[
        "alta_proteina" if is_high_protein else "standard"
    ]
    total_p = sum(r.protein_g for r in day_recipes)
    total_c = sum(r.carbs_g for r in day_recipes)
    total_f = sum(r.fat_g for r in day_recipes)
    pp, cp, fp = macro_percentages(total_p, total_c, total_f)

    penalty = (
        4.0 * abs(pp - target_p)
        + 4.5 * abs(cp - target_c)
        + 5.5 * abs(fp - target_f)
    )
    # WHO upper fat limit (<=30% total energy) and minimum carbs (>=45% total energy)
    if fp > 0.30:
        penalty += 10.0 * (fp - 0.30)
    if cp < 0.45:
        penalty += 8.0 * (0.45 - cp)
    if not is_high_protein and pp > 0.20:
        penalty += 6.0 * (pp - 0.20)
    return penalty


def _fast_basket_total(
    grid: list[list[RecipeDef]],
    effective_servings: float,
    store_prices: dict[str, StoreProductPrice],
    pantry_ids: set[str],
    request: PlanRequest | None = None,
) -> tuple[float, dict[str, float]]:
    """Fast pack-rounded basket total (excluding pantry) for local search optimization."""
    totals: dict[str, float] = {}
    for day_recipes in grid:
        day_mult = (
            _day_calorie_multiplier(day_recipes, request)
            if request is not None and getattr(request, "daily_kcal_target", None) is not None
            else (effective_servings / max(1, request.people) if request is not None else effective_servings)
        )
        for recipe in day_recipes:
            slot_ppl = _slot_people(recipe.slot, request) if request is not None else 1
            meal_servings = slot_ppl * day_mult if request is not None else effective_servings
            max_eggs = MAX_EGGS_PER_PERSON_BY_SLOT.get(recipe.slot, 3) * max(1, slot_ppl)
            for ing in recipe.ingredients:
                if ing.ingredient_id in pantry_ids:
                    continue
                price = store_prices.get(ing.ingredient_id)
                pack_unit = price.pack_unit if price is not None else ing.unit
                raw_amt = ing.amount * meal_servings
                if ing.ingredient_id == "huevos" and ing.unit == "ud":
                    raw_amt = min(raw_amt, float(max_eggs))
                amt = _convert_amount(raw_amt, ing.unit, pack_unit, ing.ingredient_id)
                totals[ing.ingredient_id] = totals.get(ing.ingredient_id, 0.0) + amt

    basket_total = 0.0
    for ing_id, needed in totals.items():
        price = store_prices.get(ing_id)
        if price is None or price.pack_size <= 0:
            continue
        packs = max(1, math.ceil((needed - 1e-9) / price.pack_size))
        basket_total += packs * effective_pack_price(price)
    return round(basket_total, 2), totals


def _build_planned_meal(
    recipe: RecipeDef,
    people: int,
    store_prices: dict[str, StoreProductPrice],
    portion_multiplier: float = 1.0,
    kitchen_utensils: list[str] | None = None,
) -> PlannedMeal:
    scale = people * portion_multiplier
    ingredients: list[MealIngredient] = []
    capped_kcal_delta = 0.0
    capped_p_delta = 0.0
    capped_c_delta = 0.0
    capped_f_delta = 0.0
    max_eggs_total = MAX_EGGS_PER_PERSON_BY_SLOT.get(recipe.slot, 3) * max(1, people)

    for ing in recipe.ingredients:
        meta = INGREDIENTS_BY_ID[ing.ingredient_id]
        scaled_amount = round(ing.amount * scale, 2)
        if ing.ingredient_id == "huevos" and ing.unit == "ud" and scaled_amount > max_eggs_total:
            excess_per_person = (scaled_amount - max_eggs_total) / max(1, people)
            egg_nut = INGREDIENT_NUTRITION["huevos"]
            capped_kcal_delta += excess_per_person * egg_nut.kcal
            capped_p_delta += excess_per_person * egg_nut.protein_g
            capped_c_delta += excess_per_person * egg_nut.carbs_g
            capped_f_delta += excess_per_person * egg_nut.fat_g
            scaled_amount = float(max_eggs_total)
        ingredients.append(
            MealIngredient(
                ingredient_id=ing.ingredient_id,
                name=meta.name_es,
                name_en=meta.name_en,
                amount=scaled_amount,
                unit=ing.unit,
                display_measure=format_meal_measure(scaled_amount, ing.unit),
            )
        )
    est_cost = (
        compute_meal_ingredients_cost_eur(ingredients, store_prices)
        if capped_kcal_delta > 0
        else compute_recipe_cost_eur(recipe, scale, store_prices)
    )
    adapted_steps = _adapt_steps_for_utensils(
        recipe.steps, set(kitchen_utensils or [])
    )
    cooking_methods = _resolve_meal_cooking_methods(
        recipe, set(kitchen_utensils or [])
    )
    return PlannedMeal(
        slot=recipe.slot,
        slot_label=SLOT_LABELS[recipe.slot],
        recipe_id=recipe.recipe_id,
        title=recipe.title,
        title_en=translate_culinary_text_en(recipe.title),
        prep_minutes=recipe.prep_minutes,
        servings=people,
        estimated_cost_eur=est_cost,
        kcal_per_serving=max(1, round(recipe.kcal_per_serving * portion_multiplier - capped_kcal_delta)),
        protein_g=max(0, round(recipe.protein_g * portion_multiplier - capped_p_delta)),
        carbs_g=max(0, round(recipe.carbs_g * portion_multiplier - capped_c_delta)),
        fat_g=max(0, round(recipe.fat_g * portion_multiplier - capped_f_delta)),
        tags=list(recipe.tags),
        cooking_methods=cooking_methods,
        ingredients=ingredients,
        steps=adapted_steps,
        steps_en=translate_steps_en(tuple(adapted_steps)),
    )


def _build_days_from_grid(
    grid: list[list[RecipeDef]],
    people: int,
    store_prices: dict[str, StoreProductPrice],
    portion_multiplier: float = 1.0,
    request: PlanRequest | None = None,
) -> list[PlannedDay]:
    days: list[PlannedDay] = []
    utensils = list(getattr(request, "kitchen_utensils", []) or []) if request is not None else []
    for day_idx, day_recipes in enumerate(grid):
        day_mult = (
            _day_calorie_multiplier(day_recipes, request)
            if request is not None
            else portion_multiplier
        )
        meals = [
            _build_planned_meal(
                r,
                _slot_people(r.slot, request) if request is not None else people,
                store_prices,
                portion_multiplier=day_mult,
                kitchen_utensils=utensils,
            )
            for r in day_recipes
        ]
        day_cost = round(sum(m.estimated_cost_eur for m in meals), 2)
        day_kcal = sum(m.kcal_per_serving for m in meals)
        days.append(
            PlannedDay(
                day_number=day_idx + 1,
                day_name=DAY_NAMES_ES[day_idx % 7],
                week_number=(day_idx // 7) + 1,
                total_cost_eur=day_cost,
                kcal_per_person=day_kcal,
                meals=meals,
            )
        )
    return days


def _reprice_days(
    days: list[PlannedDay],
    store_prices: dict[str, StoreProductPrice],
) -> list[PlannedDay]:
    updated: list[PlannedDay] = []
    for day in days:
        new_meals: list[PlannedMeal] = []
        for meal in day.meals:
            cost = compute_meal_ingredients_cost_eur(meal.ingredients, store_prices)
            new_meals.append(meal.model_copy(update={"estimated_cost_eur": cost}))
        updated.append(
            day.model_copy(
                update={
                    "meals": new_meals,
                    "total_cost_eur": round(sum(m.estimated_cost_eur for m in new_meals), 2),
                }
            )
        )
    return updated


def _compute_nutrition_summary(days: list[PlannedDay]) -> NutritionSummary:
    n = max(1, len(days))
    total_kcal = sum(m.kcal_per_serving for d in days for m in d.meals)
    total_p = sum(m.protein_g for d in days for m in d.meals)
    total_c = sum(m.carbs_g for d in days for m in d.meals)
    total_f = sum(m.fat_g for d in days for m in d.meals)
    return NutritionSummary(
        avg_kcal_per_person_day=round(total_kcal / n),
        avg_protein_g=round(total_p / n),
        avg_carbs_g=round(total_c / n),
        avg_fat_g=round(total_f / n),
    )


def _generate_tips(
    request: PlanRequest,
    selected_store: StoreId,
    selected_store_name: str,
    estimated_total_eur: float,
    weekly_equivalent_eur: float,
    pantry_savings_eur: float,
    comparison: list[StoreComparisonItem],
    shopping_items_reused: list[str],
    nutrition_summary: NutritionSummary | None = None,
) -> list[str]:
    tips: list[str] = []
    cspec = COUNTRIES_META[request.country]
    sym = cspec.currency_symbol

    selected_comp = next((c for c in comparison if c.store_id == selected_store), comparison[0])
    cheapest_comp = comparison[0]
    most_expensive = max(comparison, key=lambda c: c.total_eur)

    if selected_comp.savings_vs_most_expensive_eur >= 0.50:
        tips.append(
            f"Comprar en {selected_store_name} ahorra {sym}{selected_comp.savings_vs_most_expensive_eur:.2f} "
            f"frente a {most_expensive.store_name} para este mismo menú en {cspec.name}."
        )
    elif cheapest_comp.store_id != selected_store:
        diff = round(selected_comp.total_eur - cheapest_comp.total_eur, 2)
        if diff >= 0.50:
            tips.append(
                f"Si cambias tu lista a {cheapest_comp.store_name} ahorrarías {sym}{diff:.2f} adicionales."
            )

    if estimated_total_eur <= request.budget_eur + 1e-6:
        margin = round(request.budget_eur - estimated_total_eur, 2)
        if margin >= 1.0:
            tips.append(
                f"Menú dentro de presupuesto con {sym}{margin:.2f} de margen sobre tu límite de {sym}{request.budget_eur:.2f}."
            )
    elif estimated_total_eur <= (request.budget_eur * 1.02) + 1e-6:
        diff = round(estimated_total_eur - request.budget_eur, 2)
        tips.append(
            f"Menú ajustado dentro del margen del 2% sobre tu presupuesto (+{sym}{diff:.2f})."
        )
    else:
        over = round(estimated_total_eur - request.budget_eur, 2)
        tips.append(
            f"Tu presupuesto es muy ajustado ({sym}{over:.2f} sobre el objetivo): marca básicos que ya tengas en despensa "
            f"o elige el objetivo 'Ahorro' para reducir envases."
        )

    if shopping_items_reused:
        sample = ", ".join(shopping_items_reused[:4])
        tips.append(
            f"Se han reutilizado ingredientes clave ({sample}) en varias recetas para aprovechar mejor cada envase."
        )

    if pantry_savings_eur >= 0.50:
        tips.append(
            f"Has ahorrado {sym}{pantry_savings_eur:.2f} gracias a los ingredientes marcados en tu despensa."
        )

    utensils = getattr(request, "kitchen_utensils", None) or []
    if utensils:
        names = ", ".join(_UTENSIL_LABELS_ES.get(u, u) for u in utensils)
        tips.append(f"Recetas y pasos adaptados a tus utensilios: {names}.")

    bp = getattr(request, "breakfast_people", None)
    if bp is not None and 0 < int(bp) < request.people:
        tips.append(
            f"Desayunos calculados para {int(bp)} persona(s) y comidas/cenas para {request.people} personas."
        )

    weight_kg = getattr(request, "weight_kg", None)
    height_cm = getattr(request, "height_cm", None)
    if weight_kg is not None and height_cm is not None:
        bmi = calculate_bmi(weight_kg, height_cm)
        cat = bmi_category_es(bmi)
        maint = calculate_maintenance_kcal(weight_kg, height_cm)
        target_kcal = effective_daily_kcal_target(request)
        active_goals = effective_goals(request)
        if "perder_peso" in active_goals and "ganar_musculo" not in active_goals and target_kcal < maint:
            deficit = maint - target_kcal
            tips.append(
                f"IMC calculado: {bmi} ({cat}). Objetivo en déficit calórico (~{target_kcal} kcal/día, "
                f"-{deficit} kcal respecto a mantenimiento ~{maint} kcal)."
            )
        else:
            tips.append(f"IMC calculado: {bmi} ({cat}). Objetivo calórico estimado: ~{target_kcal} kcal/día.")

    # Country & supermarket-specific loyalty saving tips
    if request.country == "IE":
        dunnes_comp = next((c for c in comparison if c.store_id == "dunnes"), None)
        if selected_store == "dunnes" and estimated_total_eur >= 50.0:
            vouchers = int(estimated_total_eur // 50)
            tips.append(
                f"Tip Dunnes Stores: con €{estimated_total_eur:.2f} puedes aplicar {vouchers} vale(s) de €10 off €50 "
                f"y rebajar tu cesta a ~€{estimated_total_eur - (vouchers * 10):.2f}."
            )
        elif selected_store in STORE_META_SPECS:
            tips.append(f"Tip {selected_store_name}: {STORE_META_SPECS[selected_store].loyalty_tip}")

        if selected_store != "dunnes" and dunnes_comp is not None and dunnes_comp.total_eur >= 50.0:
            effective_dunnes = round(dunnes_comp.total_eur - (int(dunnes_comp.total_eur // 50) * 10), 2)
            if effective_dunnes < estimated_total_eur - 1.0:
                tips.append(
                    f"Dato ahorro Irlanda: con el vale €10 off €50 de Dunnes Stores, esta cesta podría bajar a ~€{effective_dunnes:.2f}."
                )
    else:
        if selected_store in STORE_META_SPECS:
            tips.append(f"Tip {selected_store_name}: {STORE_META_SPECS[selected_store].loyalty_tip}")

    active_goals = effective_goals(request)
    if getattr(request, "daily_kcal_target", None) is not None:
        diet_names = " + ".join(_DIET_LABELS_ES.get(d, d) for d in effective_diet_types(request))
        tips.append(
            f"Recetas y cantidades adaptadas a ~{request.daily_kcal_target} kcal/día dentro de tu dieta {diet_names}."
        )
    elif request.portion_size == "poco":
        tips.append(
            "Porciones ajustadas a raciones ligeras (~22% menos cantidad y calorías por persona)."
        )
    elif request.portion_size == "mucho":
        tips.append(
            "Porciones ajustadas a raciones abundantes (~28% más cantidad y energía por persona)."
        )
    if len(active_goals) >= 2:
        goal_names = " + ".join(_GOAL_LABELS_ES.get(g, g) for g in active_goals)
        avg_kcal = round(sum(_GOAL_DAILY_KCAL.get(g, 2050) for g in active_goals) / len(active_goals))
        tips.append(
            f"Mix saludable ({goal_names}): menú equilibrado a ~{avg_kcal} kcal/día combinando tus objetivos."
        )

    if request.diet_options:
        opt_names = " · ".join(_OPT_LABELS_ES.get(o, o) for o in request.diet_options)
        tips.append(f"Preferencias aplicadas en tu menú: {opt_names}.")

    if request.budget_period == "monthly":
        tips.append(
            f"Plan mensual de 28 días: equivale a ~{sym}{weekly_equivalent_eur:.2f}/semana; compra frescos cada semana y secos en formato ahorro."
        )

    if nutrition_summary is not None and "keto" not in effective_diet_types(request) and "bajo_carbohidratos" not in request.diet_options:
        pp, cp, fp = macro_percentages(
            nutrition_summary.avg_protein_g,
            nutrition_summary.avg_carbs_g,
            nutrition_summary.avg_fat_g,
        )
        tips.append(
            f"Balance OMS/WHO: ~{round(pp * 100)}% proteína, ~{round(cp * 100)}% hidratos y ~{round(fp * 100)}% grasas "
            f"(referencia OMS: 10-15% proteína, 45-65% hidratos, ≤30% grasas)."
        )

    return tips


_STORE_LOYALTY_TIPS_EN: dict[str, str] = {
    # IE
    "tesco": "With Tesco Clubcard you save up to 25% on meat, dairy, and pantry staples.",
    "dunnes": "Apply Dunnes Stores €10 off €50 vouchers to cut your grocery basket by up to 20%.",
    "supervalu": "Scan Real Rewards to unlock weekly vouchers and Irish fresh-produce deals.",
    "aldi": "Weekly Aldi Super 6 deals on fresh fruit, vegetables, and meat trim €3–€5 extra.",
    "lidl": "Activate Lidl Plus app coupons and weekly Super Savers on fresh produce.",
    "marks_spencer_ie": "Activate personalized offers in the M&S Sparks app to save on fresh meals and fruit.",
    "eurospar_ie": "Use your SuperEasy Rewards card at Eurospar for exclusive weekly member prices.",
    # ES
    "mercadona": "Mercadona keeps stable everyday low prices without coupons: prioritize Hacendado own-brand staples, dairy, and legumes.",
    "carrefour_es": "Earn 1% back in your El Club Carrefour ChequeAhorro and stack 3-for-2 and 50%-off-second-item promos.",
    "lidl_es": "Activate weekly coupons in the Lidl Plus app before checkout to save up to 20% on fresh produce and Milbona dairy.",
    "aldi_es": "Take advantage of ALDI weekend Superprecios on fruit, vegetables, and GutBio organic staples.",
    "consum": "Redeem your monthly Mundo Consum gift vouchers and activate 'My 9 Favorites' for direct discounts.",
    "dia": "Scan your ClubDIA card in the app to apply personalized 15%–25% coupons on DIA own-brand items.",
    "alcampo": "Auchan value packs at Alcampo offer some of Spain's lowest per-kilo prices on rice, pasta, and meat.",
    "eroski": "Activate Eroski Club app vouchers to build direct cashback in your wallet on local fresh produce.",
    "el_corte_ingles": "Use Supermercado El Corte Inglés 50% and 70% second-unit deals on canned goods and dairy.",
    # GB
    "tesco_uk": "Scan Tesco Clubcard to unlock Clubcard Prices and Aldi Price Match across hundreds of staples.",
    "sainsburys": "Link your Nectar account at Sainsbury's to unlock personalized Nectar Prices and redeemable points.",
    "asda": "Complete Asda Rewards app missions to grow your pound Cashpot and pair it with Just Essentials staples.",
    "morrisons": "With Morrisons More Card you earn points on promoted items toward £5 'Morrisons Fiver' vouchers.",
    "aldi_uk": "Weekly Aldi Super 6 offers on British fruit, vegetables, and meat trim £3–£5 off your basket each week.",
    "lidl_uk": "Activate Lidl Plus GB coupons and hit monthly spend milestones to earn a 10%-off shopping voucher.",
    "waitrose": "Use your personalized weekly myWaitrose vouchers and pick Essential Waitrose staples to keep costs down.",
    "marks_spencer_uk": "Look for M&S Food 'Remarksable Value' staples like milk, eggs, bread, and fruit alongside Sparks offers.",
    # PT
    "continente": "Activate 10% and 15% full-basket coupons in the Cartão Continente app to earn instant balance.",
    "pingo_doce": "Link the O Meu Pingo Doce app to catch 20%-off weekend promotions and fuel discounts.",
    "mercadona_pt": "Hacendado own-brand items at Mercadona Portugal deliver stable prices all month without flyers.",
    "lidl_pt": "Activate weekly Lidl Plus Portugal coupons before checkout to save on fruit, meat, and Milbona dairy.",
    "aldi_pt": "Wednesday and weekend ALDI freshness deals cut costs on vegetables, fruit, and fresh protein.",
    "auchan_pt": "Auchan Portugal's value range keeps pantry staples and legumes at minimum everyday prices.",
    "intermarche_pt": "Use your Cartão Poupança at Intermarché Portugal and pick PorSi own-brand pantry and dairy staples.",
    # FR
    "leclerc": "Earn up to 34% back in Ticket E.Leclerc credit on Marque Repère products to redeem on your next shop.",
    "carrefour_fr": "With Le Club Carrefour you earn 10% back daily on fruit, vegetables, and Carrefour Bio in your loyalty wallet.",
    "intermarche_fr": "Activate the 10% loyalty advantage on Intermarché own brands Pâturages, Chabrior, and Monique Ranou.",
    "auchan_fr": "With Auchan's Waaoh! card you build euro cashback across hundreds of Auchan staples and family packs.",
    "systeme_u": "On Tuesdays and Thursdays with Carte U you earn extra Carte U euros on U and U Bio brand products.",
    "lidl_fr": "Scan Lidl Plus France at checkout to trigger instant coupons and digital scratch-card rewards.",
    "aldi_fr": "Aldi France's Pays Gourmand and Simplement Bon ranges keep everyday discount prices stable all week.",
    # DE
    "rewe": "Activate REWE Bonus in the app for weekly euro cashback and choose ja! own-brand items for discount-level prices.",
    "edeka": "Combine EDEKA App coupons with PAYBACK points and prioritize GUT & GÜNSTIG own-brand daily staples.",
    "aldi_de": "Monday and Friday Aktionstage at ALDI Germany cut prices on fruit, vegetables, and Meine Metzgerei meats.",
    "lidl_de": "Activate Rabattsammler milestones and coupons in Lidl Plus Deutschland to save on Milbona, meat, and produce.",
    "kaufland": "Scan Kaufland Card for member-only prices and buy K-Classic staples in weekly value packs.",
    "penny": "Activate PENNY App Vorteils-Coupons alongside PAYBACK points to save on Naturgut produce and meats.",
    "netto": "Use weekly Netto-App coupons on BioBio and Gutes Land ranges to keep your grocery spend low.",
    # IT
    "conad": "Show Carta Insieme at Conad for 'Bassi e Fissi' locked-low prices on pasta, dairy, olive oil, and produce.",
    "coop_it": "With a SocioCoop card you unlock permanent discounts across Coop, ViviVerde, and Origine own-brand lines.",
    "esselunga": "With Carta Fìdaty at Esselunga you unlock 30%–40% Fìdaty discounts plus the budget-friendly Esselunga Smart line.",
    "eurospin": "Eurospin leads Italy's smart-value grocery shopping: own brands Tre Mulini, Land, and Delizie dal Sole maximize savings.",
    "carrefour_it": "Use your SpesAmica PAYBACK card at Carrefour Italia to earn points and save on Simpl and Carrefour Classic lines.",
    "lidl_it": "Activate digital coupons in Lidl Plus Italia to save on Italiamo, Milbona, fresh vegetables, and proteins.",
    "aldi_it": "ALDI Italia's 'Regione che Vai' range and weekly specials lower the cost of fresh produce and cheeses.",
}


def _store_loyalty_tip_en(store_id: StoreId) -> str:
    if store_id in _STORE_LOYALTY_TIPS_EN:
        return _STORE_LOYALTY_TIPS_EN[store_id]
    spec = STORE_META_SPECS.get(store_id)
    if spec and spec.loyalty_program:
        return f"Use {spec.loyalty_program} deals and own-brand staples to save extra on your weekly shop."
    return "Choose own-brand staples and weekly fresh-produce offers to maximize savings."


def _generate_tips_en(
    request: PlanRequest,
    selected_store: StoreId,
    selected_store_name: str,
    estimated_total_eur: float,
    weekly_equivalent_eur: float,
    pantry_savings_eur: float,
    comparison: list[StoreComparisonItem],
    shopping_items_reused_en: list[str],
    nutrition_summary: NutritionSummary | None = None,
) -> list[str]:
    """Generate natural English equivalents matching _generate_tips in exact count and order."""
    tips_en: list[str] = []
    cspec = COUNTRIES_META[request.country]
    sym = cspec.currency_symbol
    country_en = _COUNTRY_NAMES_EN.get(request.country, cspec.name)

    selected_comp = next((c for c in comparison if c.store_id == selected_store), comparison[0])
    cheapest_comp = comparison[0]
    most_expensive = max(comparison, key=lambda c: c.total_eur)

    if selected_comp.savings_vs_most_expensive_eur >= 0.50:
        tips_en.append(
            f"Shopping at {selected_store_name} saves {sym}{selected_comp.savings_vs_most_expensive_eur:.2f} "
            f"compared to {most_expensive.store_name} for this exact menu in {country_en}."
        )
    elif cheapest_comp.store_id != selected_store:
        diff = round(selected_comp.total_eur - cheapest_comp.total_eur, 2)
        if diff >= 0.50:
            tips_en.append(
                f"Switching your shopping list to {cheapest_comp.store_name} would save an additional {sym}{diff:.2f}."
            )

    if estimated_total_eur <= request.budget_eur + 1e-6:
        margin = round(request.budget_eur - estimated_total_eur, 2)
        if margin >= 1.0:
            tips_en.append(
                f"Menu within budget with {sym}{margin:.2f} to spare under your {sym}{request.budget_eur:.2f} limit."
            )
    elif estimated_total_eur <= (request.budget_eur * 1.02) + 1e-6:
        diff = round(estimated_total_eur - request.budget_eur, 2)
        tips_en.append(
            f"Menu fitted within the 2% margin above your budget (+{sym}{diff:.2f})."
        )
    else:
        over = round(estimated_total_eur - request.budget_eur, 2)
        tips_en.append(
            f"Your budget is very tight ({sym}{over:.2f} over target): mark staples you already have in your pantry "
            f"or select the 'Savings' goal to reduce packs."
        )

    if shopping_items_reused_en:
        sample = ", ".join(shopping_items_reused_en[:4])
        tips_en.append(
            f"Key ingredients ({sample}) are reused across multiple recipes to make the most of every pack."
        )

    if pantry_savings_eur >= 0.50:
        tips_en.append(
            f"You saved {sym}{pantry_savings_eur:.2f} thanks to the ingredients marked in your pantry."
        )

    utensils = getattr(request, "kitchen_utensils", None) or []
    if utensils:
        names = ", ".join(_UTENSIL_LABELS_EN.get(u, u) for u in utensils)
        tips_en.append(f"Recipes and cooking steps adapted to your utensils: {names}.")

    bp = getattr(request, "breakfast_people", None)
    if bp is not None and 0 < int(bp) < request.people:
        tips_en.append(
            f"Breakfasts calculated for {int(bp)} person(s) and lunches/dinners for {request.people} people."
        )

    weight_kg = getattr(request, "weight_kg", None)
    height_cm = getattr(request, "height_cm", None)
    if weight_kg is not None and height_cm is not None:
        bmi = calculate_bmi(weight_kg, height_cm)
        cat_en = bmi_category_en(bmi)
        maint = calculate_maintenance_kcal(weight_kg, height_cm)
        target_kcal = effective_daily_kcal_target(request)
        active_goals = effective_goals(request)
        if "perder_peso" in active_goals and "ganar_musculo" not in active_goals and target_kcal < maint:
            deficit = maint - target_kcal
            tips_en.append(
                f"Calculated BMI: {bmi} ({cat_en}). Calorie deficit target (~{target_kcal} kcal/day, "
                f"-{deficit} kcal vs maintenance ~{maint} kcal)."
            )
        else:
            tips_en.append(
                f"Calculated BMI: {bmi} ({cat_en}). Estimated calorie target: ~{target_kcal} kcal/day."
            )

    if request.country == "IE":
        dunnes_comp = next((c for c in comparison if c.store_id == "dunnes"), None)
        if selected_store == "dunnes" and estimated_total_eur >= 50.0:
            vouchers = int(estimated_total_eur // 50)
            tips_en.append(
                f"Dunnes Stores tip: at €{estimated_total_eur:.2f} you can apply {vouchers} €10 off €50 voucher(s) "
                f"and bring your basket down to ~€{estimated_total_eur - (vouchers * 10):.2f}."
            )
        elif selected_store in STORE_META_SPECS:
            tips_en.append(f"{selected_store_name} tip: {_store_loyalty_tip_en(selected_store)}")

        if selected_store != "dunnes" and dunnes_comp is not None and dunnes_comp.total_eur >= 50.0:
            effective_dunnes = round(dunnes_comp.total_eur - (int(dunnes_comp.total_eur // 50) * 10), 2)
            if effective_dunnes < estimated_total_eur - 1.0:
                tips_en.append(
                    f"Ireland savings note: with Dunnes Stores' €10 off €50 voucher, this basket could drop to ~€{effective_dunnes:.2f}."
                )
    else:
        if selected_store in STORE_META_SPECS:
            tips_en.append(f"{selected_store_name} tip: {_store_loyalty_tip_en(selected_store)}")

    active_goals = effective_goals(request)
    if getattr(request, "daily_kcal_target", None) is not None:
        diet_names = " + ".join(_DIET_LABELS_EN.get(d, d) for d in effective_diet_types(request))
        tips_en.append(
            f"Recipes and quantities adapted to ~{request.daily_kcal_target} kcal/day within your {diet_names} diet."
        )
    elif request.portion_size == "poco":
        tips_en.append(
            "Portions adjusted to light servings (~22% smaller quantities and calories per person)."
        )
    elif request.portion_size == "mucho":
        tips_en.append(
            "Portions adjusted to generous servings (~28% larger quantities and energy per person)."
        )
    if len(active_goals) >= 2:
        goal_names = " + ".join(_GOAL_LABELS_EN.get(g, g) for g in active_goals)
        avg_kcal = round(sum(_GOAL_DAILY_KCAL.get(g, 2050) for g in active_goals) / len(active_goals))
        tips_en.append(
            f"Healthy mix ({goal_names}): balanced menu at ~{avg_kcal} kcal/day combining your goals."
        )

    if request.diet_options:
        opt_names = " · ".join(_OPT_LABELS_EN.get(o, o) for o in request.diet_options)
        tips_en.append(f"Preferences applied to your menu: {opt_names}.")

    if request.budget_period == "monthly":
        tips_en.append(
            f"28-day monthly plan: equivalent to ~{sym}{weekly_equivalent_eur:.2f}/week; buy fresh produce weekly and dry staples in value packs."
        )

    if nutrition_summary is not None and "keto" not in effective_diet_types(request) and "bajo_carbohidratos" not in request.diet_options:
        pp, cp, fp = macro_percentages(
            nutrition_summary.avg_protein_g,
            nutrition_summary.avg_carbs_g,
            nutrition_summary.avg_fat_g,
        )
        tips_en.append(
            f"WHO balance: ~{round(pp * 100)}% protein, ~{round(cp * 100)}% carbs, and ~{round(fp * 100)}% fat "
            f"(WHO reference: 10-15% protein, 45-65% carbs, ≤30% fat)."
        )

    return tips_en


def _refresh_plan_recipe_descriptions(plan: PlanResponse) -> tuple[PlanResponse, bool]:
    """Ensure saved plans reflect the latest detailed recipe steps from the catalog."""
    utensils = set(getattr(plan.request, "kitchen_utensils", []) or [])
    changed = False
    for day in plan.days:
        for meal in day.meals:
            recipe = RECIPES_BY_ID.get(meal.recipe_id)
            if recipe is None:
                continue
            # Preserve custom steps if an ingredient was substituted on this meal
            meal_ing_ids = {ing.ingredient_id for ing in meal.ingredients}
            recipe_ing_ids = {ing.ingredient_id for ing in recipe.ingredients}
            if meal_ing_ids != recipe_ing_ids:
                continue
            new_steps = _adapt_steps_for_utensils(recipe.steps, utensils)
            new_steps_en = translate_steps_en(tuple(new_steps))
            if meal.steps != new_steps or meal.steps_en != new_steps_en:
                meal.steps = new_steps
                meal.steps_en = new_steps_en
                changed = True
    return plan, changed


class PlanStore:
    """SQLite + in-memory + optional Vercel Blob store for generated plans and checklists."""

    def __init__(
        self,
        db_path: Path | None = None,
        blob_store: VercelBlobStore | None = None,
    ) -> None:
        if db_path is None:
            custom_dir = os.environ.get("CHEFMENU_DATA_DIR")
            if custom_dir:
                db_path = Path(custom_dir) / "plans.db"
            elif os.environ.get("VERCEL"):
                db_path = Path("/tmp/chefmenu/plans.db")
            else:
                backend_dir = Path(__file__).resolve().parents[2]
                db_path = backend_dir / "data" / "plans.db"
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.blob_store = blob_store if blob_store is not None else VercelBlobStore()
        self._mem_plans: dict[str, PlanResponse] = {}
        self._mem_checklists: dict[str, dict[str, Any]] = {}
        self._swap_history: dict[tuple[str, int, str], list[str]] = {}
        self._init_db()

    @staticmethod
    def _plan_blob_path(plan_id: str) -> str:
        return f"chefmenu/plans/{plan_id}.json"

    @staticmethod
    def _checklist_blob_path(plan_id: str) -> str:
        return f"chefmenu/checklists/{plan_id}.json"

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(str(self.db_path))

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS plans (
                    plan_id TEXT PRIMARY KEY,
                    payload_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS plan_checklists (
                    plan_id TEXT PRIMARY KEY,
                    checked_json TEXT NOT NULL,
                    pantry_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS planner_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                )
                """
            )
            conn.commit()

    def _save_plan_local(self, plan: PlanResponse) -> None:
        self._mem_plans[plan.plan_id] = plan
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO plans (plan_id, payload_json, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(plan_id) DO UPDATE SET
                    payload_json = excluded.payload_json,
                    updated_at = excluded.updated_at
                """,
                (plan.plan_id, plan.model_dump_json(), now),
            )
            conn.commit()

    def save_plan(self, plan: PlanResponse) -> None:
        self._save_plan_local(plan)
        if self.blob_store.enabled:
            self.blob_store.put_json(
                self._plan_blob_path(plan.plan_id),
                plan.model_dump(mode="json"),
            )

    def get_plan(self, plan_id: str) -> PlanResponse | None:
        cached = self._mem_plans.get(plan_id)
        if cached is not None:
            cached, changed = _refresh_plan_recipe_descriptions(cached)
            if changed:
                self._save_plan_local(cached)
            return cached
        with self._connect() as conn:
            row = conn.execute(
                "SELECT payload_json FROM plans WHERE plan_id = ?",
                (plan_id,),
            ).fetchone()
        if row is not None:
            plan = PlanResponse.model_validate_json(row[0])
            plan, changed = _refresh_plan_recipe_descriptions(plan)
            if changed:
                self._save_plan_local(plan)
            else:
                self._mem_plans[plan_id] = plan
            return plan
        if self.blob_store.enabled:
            remote = self.blob_store.get_json(self._plan_blob_path(plan_id))
            if isinstance(remote, dict):
                try:
                    plan = PlanResponse.model_validate(remote)
                    plan, _ = _refresh_plan_recipe_descriptions(plan)
                    self._save_plan_local(plan)
                    return plan
                except Exception:
                    return None
        return None

    def _save_checklist_local(self, plan_id: str, state: dict[str, Any]) -> None:
        self._mem_checklists[plan_id] = state
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO plan_checklists (plan_id, checked_json, pantry_json, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(plan_id) DO UPDATE SET
                    checked_json = excluded.checked_json,
                    pantry_json = excluded.pantry_json,
                    updated_at = excluded.updated_at
                """,
                (
                    plan_id,
                    json.dumps(state["checked_ids"]),
                    json.dumps(state["pantry_override_ids"]),
                    state["updated_at"] or datetime.now(timezone.utc).isoformat(),
                ),
            )
            conn.commit()

    def get_checklist(self, plan_id: str) -> dict[str, Any]:
        local_state: dict[str, Any] | None = self._mem_checklists.get(plan_id)
        if local_state is None:
            with self._connect() as conn:
                row = conn.execute(
                    "SELECT checked_json, pantry_json, updated_at FROM plan_checklists WHERE plan_id = ?",
                    (plan_id,),
                ).fetchone()
            if row is not None:
                local_state = {
                    "checked_ids": json.loads(row[0]),
                    "pantry_override_ids": json.loads(row[1]),
                    "updated_at": row[2],
                }
                self._mem_checklists[plan_id] = local_state

        if self.blob_store.enabled:
            remote = self.blob_store.get_json(self._checklist_blob_path(plan_id))
            if isinstance(remote, dict):
                remote_checked = remote.get("checked_ids")
                remote_pantry = remote.get("pantry_override_ids")
                if isinstance(remote_checked, list) and isinstance(remote_pantry, list):
                    remote_state = {
                        "checked_ids": list(dict.fromkeys(str(x) for x in remote_checked)),
                        "pantry_override_ids": list(dict.fromkeys(str(x) for x in remote_pantry)),
                        "updated_at": remote.get("updated_at"),
                    }
                    local_ts = str((local_state or {}).get("updated_at") or "")
                    remote_ts = str(remote_state.get("updated_at") or "")
                    if local_state is None or remote_ts >= local_ts:
                        self._save_checklist_local(plan_id, remote_state)
                        return remote_state

        if local_state is not None:
            return local_state
        return {"checked_ids": [], "pantry_override_ids": [], "updated_at": None}

    def save_checklist(
        self,
        plan_id: str,
        checked_ids: list[str],
        pantry_override_ids: list[str],
    ) -> dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        clean_checked = list(dict.fromkeys(checked_ids))
        clean_pantry = list(dict.fromkeys(pantry_override_ids))
        state = {
            "checked_ids": clean_checked,
            "pantry_override_ids": clean_pantry,
            "updated_at": now,
        }
        self._save_checklist_local(plan_id, state)
        if self.blob_store.enabled:
            self.blob_store.put_json(self._checklist_blob_path(plan_id), state)
        return state

    def record_swap(self, plan_id: str, day_number: int, slot: str, recipe_id: str) -> list[str]:
        key = (plan_id, day_number, slot)
        history = self._swap_history.setdefault(key, [])
        if recipe_id not in history:
            history.append(recipe_id)
        return history

    def get_llm_settings(self) -> dict[str, str]:
        with self._connect() as conn:
            rows = conn.execute("SELECT key, value FROM planner_settings").fetchall()
        data = dict(rows)
        return {
            "llm_provider": data.get("llm_provider", "none"),
            "llm_api_key": data.get("llm_api_key", ""),
        }

    def update_llm_settings(
        self,
        llm_provider: str | None = None,
        llm_api_key: str | None = None,
    ) -> dict[str, str]:
        updates: dict[str, str] = {}
        if llm_provider is not None:
            updates["llm_provider"] = llm_provider
        if llm_api_key is not None:
            updates["llm_api_key"] = llm_api_key.strip()
        if updates:
            with self._connect() as conn:
                for k, v in updates.items():
                    conn.execute(
                        """
                        INSERT INTO planner_settings (key, value)
                        VALUES (?, ?)
                        ON CONFLICT(key) DO UPDATE SET value = excluded.value
                        """,
                        (k, v),
                    )
                conn.commit()
        return self.get_llm_settings()

    @staticmethod
    def _access_blob_path() -> str:
        return "chefmenu/app_access.json"

    def get_app_access_config(self) -> dict[str, Any]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT key, value FROM planner_settings WHERE key IN ('play_store_only', 'allowed_device_ids', 'unlock_passcode')"
            ).fetchall()
        data = dict(rows)
        env_passcode = os.environ.get("APP_ACCESS_PASSCODE", "").strip() or None
        local_cfg = {
            "play_store_only": data.get("play_store_only", "1") != "0",
            "allowed_device_ids": json.loads(data["allowed_device_ids"])
            if "allowed_device_ids" in data
            else [],
            "unlock_passcode": data.get("unlock_passcode") or env_passcode,
        }
        if self.blob_store.enabled:
            remote = self.blob_store.get_json(self._access_blob_path())
            if isinstance(remote, dict) and "play_store_only" in remote:
                merged = {
                    "play_store_only": bool(remote.get("play_store_only", True)),
                    "allowed_device_ids": list(
                        dict.fromkeys(str(x) for x in (remote.get("allowed_device_ids") or []))
                    ),
                    "unlock_passcode": remote.get("unlock_passcode") or env_passcode,
                }
                self._save_app_access_local(merged)
                return merged
        return local_cfg

    def _save_app_access_local(self, cfg: dict[str, Any]) -> None:
        pairs = {
            "play_store_only": "1" if cfg["play_store_only"] else "0",
            "allowed_device_ids": json.dumps(cfg["allowed_device_ids"]),
            "unlock_passcode": cfg["unlock_passcode"] or "",
        }
        with self._connect() as conn:
            for k, v in pairs.items():
                conn.execute(
                    """
                    INSERT INTO planner_settings (key, value)
                    VALUES (?, ?)
                    ON CONFLICT(key) DO UPDATE SET value = excluded.value
                    """,
                    (k, v),
                )
            conn.commit()

    def update_app_access_config(
        self,
        play_store_only: bool | None = None,
        add_device_id: str | None = None,
        remove_device_id: str | None = None,
        unlock_passcode: str | None = None,
    ) -> dict[str, Any]:
        cfg = self.get_app_access_config()
        if play_store_only is not None:
            cfg["play_store_only"] = bool(play_store_only)
        devices: list[str] = list(cfg.get("allowed_device_ids") or [])
        if add_device_id is not None:
            clean_add = add_device_id.strip().upper()
            if clean_add and clean_add not in devices:
                devices.append(clean_add)
        if remove_device_id is not None:
            clean_rem = remove_device_id.strip().upper()
            devices = [d for d in devices if d != clean_rem]
        cfg["allowed_device_ids"] = devices
        if unlock_passcode is not None:
            cfg["unlock_passcode"] = unlock_passcode.strip() or None

        self._save_app_access_local(cfg)
        if self.blob_store.enabled:
            self.blob_store.put_json(self._access_blob_path(), cfg)
        return cfg

    def verify_app_access(
        self,
        device_id: str,
        installer_package: str | None = None,
        platform: str = "android",
        passcode: str | None = None,
    ) -> dict[str, Any]:
        cfg = self.get_app_access_config()
        play_store_only = bool(cfg.get("play_store_only", True))
        if installer_package == "com.android.vending":
            return {"allowed": True, "reason": "google_play", "play_store_only": play_store_only}
        if not play_store_only:
            return {"allowed": True, "reason": "gate_disabled", "play_store_only": False}

        clean_device = device_id.strip().upper()
        if clean_device and clean_device in (cfg.get("allowed_device_ids") or []):
            return {"allowed": True, "reason": "device_authorized", "play_store_only": True}

        candidate = (passcode or "").strip()
        configured_pass = (
            cfg.get("unlock_passcode") or os.environ.get("APP_ACCESS_PASSCODE") or ""
        ).strip()
        admin_secret = os.environ.get("ADMIN_SECRET", "").strip()
        if candidate and (
            (configured_pass and hmac.compare_digest(candidate, configured_pass))
            or (admin_secret and hmac.compare_digest(candidate, admin_secret))
        ):
            if clean_device:
                self.update_app_access_config(add_device_id=clean_device)
            return {"allowed": True, "reason": "passcode_authorized", "play_store_only": True}

        return {"allowed": False, "reason": "play_store_required", "play_store_only": True}


class DietPlannerService:
    """Generates, optimizes, stores, and updates meal plans using live Ireland prices."""

    def __init__(self, price_service: Any, store: PlanStore | None = None) -> None:
        self.price_service = price_service
        self.store = store or PlanStore()

    def _choose_working_store(self, request: PlanRequest) -> StoreId:
        country_stores = get_country_store_ids(request.country)
        if request.preferred_store != "auto" and request.preferred_store in country_stores:
            return request.preferred_store
        # Pick the store in request.country with lowest average base catalog price
        best_store: StoreId = country_stores[0]
        best_avg = float("inf")
        for sid in country_stores:
            pmap = self.price_service.get_store_prices_map(sid)
            if not pmap:
                continue
            avg_price = sum(effective_pack_price(p) for p in pmap.values()) / len(pmap)
            if avg_price < best_avg:
                best_avg = avg_price
                best_store = sid
        return best_store

    def _assemble_plan_response(
        self,
        plan_id: str,
        created_at: str,
        request: PlanRequest,
        days: list[PlannedDay],
        forced_store: StoreId | None = None,
        ai_enhanced: bool = False,
    ) -> PlanResponse:
        period_days = len(days)
        cspec = COUNTRIES_META[request.country]
        comparison, lists_by_store = build_store_comparison(
            days=days,
            price_service=self.price_service,
            pantry_items=request.pantry_items,
            budget_eur=request.budget_eur,
            country=request.country,
        )

        if forced_store is not None:
            if forced_store not in lists_by_store:
                raise ValueError(
                    f"El supermercado '{forced_store}' no pertenece al país del plan ({cspec.name})."
                )
            selected_store: StoreId = forced_store
        elif request.preferred_store != "auto" and request.preferred_store in lists_by_store:
            selected_store = request.preferred_store
        else:
            selected_store = comparison[0].store_id

        selected_prices = self.price_service.get_store_prices_map(selected_store)
        priced_days = _reprice_days(days, selected_prices)
        shopping_list = lists_by_store[selected_store]

        estimated_total = shopping_list.total_eur
        weeks = max(1.0, period_days / 7.0)
        weekly_equiv = round(estimated_total / weeks, 2)
        cost_per_person_day = round(estimated_total / max(1, period_days * request.people), 2)
        within_budget = estimated_total <= (request.budget_eur * 1.02) + 1e-6
        utilization_pct = round((estimated_total / request.budget_eur) * 100.0, 1)

        reused_items = [
            item.name
            for aisle in shopping_list.aisles
            for item in aisle.items
            if not item.in_pantry and len(item.used_in_meals) >= 2
        ]
        reused_items_en = [
            item.name_en
            or (
                INGREDIENTS_BY_ID[item.ingredient_id].name_en
                if item.ingredient_id in INGREDIENTS_BY_ID
                else item.name
            )
            for aisle in shopping_list.aisles
            for item in aisle.items
            if not item.in_pantry and len(item.used_in_meals) >= 2
        ]

        nutrition_summary = _compute_nutrition_summary(priced_days)
        tips = _generate_tips(
            request=request,
            selected_store=selected_store,
            selected_store_name=shopping_list.store_name,
            estimated_total_eur=estimated_total,
            weekly_equivalent_eur=weekly_equiv,
            pantry_savings_eur=shopping_list.pantry_savings_eur,
            comparison=comparison,
            shopping_items_reused=reused_items,
            nutrition_summary=nutrition_summary,
        )
        tips_en = _generate_tips_en(
            request=request,
            selected_store=selected_store,
            selected_store_name=shopping_list.store_name,
            estimated_total_eur=estimated_total,
            weekly_equivalent_eur=weekly_equiv,
            pantry_savings_eur=shopping_list.pantry_savings_eur,
            comparison=comparison,
            shopping_items_reused_en=reused_items_en,
            nutrition_summary=nutrition_summary,
        )

        return PlanResponse(
            plan_id=plan_id,
            created_at=created_at,
            request=request,
            country=cspec.country_code,
            country_name=cspec.name,
            currency_code=cspec.currency_code,
            currency_symbol=cspec.currency_symbol,
            selected_store=selected_store,
            selected_store_name=shopping_list.store_name,
            period_days=period_days,
            budget_eur=request.budget_eur,
            estimated_total_eur=estimated_total,
            weekly_equivalent_eur=weekly_equiv,
            cost_per_person_day_eur=cost_per_person_day,
            within_budget=within_budget,
            budget_utilization_pct=utilization_pct,
            nutrition_summary=nutrition_summary,
            days=priced_days,
            shopping_list=shopping_list,
            store_comparison=comparison,
            tips=tips,
            tips_en=tips_en,
            ai_enhanced=ai_enhanced,
        )

    def generate_plan(self, request: PlanRequest) -> PlanResponse:
        """Generate a deterministic, budget- & preference-optimized custom-days, weekly, or monthly plan."""
        if request.budget_period == "days":
            period_days = max(1, min(28, int(request.custom_days or 3)))
        elif request.budget_period == "weekly":
            period_days = 7
        else:
            period_days = 28
        slots = active_slots_for_request(request)
        excluded_ing_ids = resolve_ingredient_ids(request.disliked_ingredients)
        excluded_allergens, extra_allergy_ings = resolve_allergies(request.allergies)
        excluded_ing_ids = excluded_ing_ids | extra_allergy_ings
        pantry_ids = resolve_ingredient_ids(request.pantry_items)

        candidates_by_slot: dict[MealSlot, list[RecipeDef]] = {}
        for slot in slots:
            cands = filter_recipes_for_slot(slot, request, excluded_ing_ids, excluded_allergens)
            if not cands:
                raise ValueError(
                    f"No hay recetas disponibles para '{SLOT_LABELS[slot]}' con tus filtros actuales. "
                    "Prueba a reducir el número de ingredientes excluidos."
                )
            candidates_by_slot[slot] = cands

        working_store = self._choose_working_store(request)
        store_prices = self.price_service.get_store_prices_map(working_store)

        portion_mult = (
            max(0.55, min(1.85, float(request.daily_kcal_target) / 2000.0))
            if getattr(request, "daily_kcal_target", None) is not None
            else portion_multiplier_for_request(request)
        )
        effective_servings = request.people * portion_mult

        # Precompute per-recipe proportional costs, non-pantry ingredient sets & culinary families
        recipe_cost: dict[str, float] = {}
        recipe_ings: dict[str, set[str]] = {}
        recipe_families: dict[str, frozenset[str]] = {}
        for slot in slots:
            slot_ppl = _slot_people(slot, request)
            slot_servings = slot_ppl * portion_mult
            for r in candidates_by_slot[slot]:
                recipe_cost[r.recipe_id] = compute_recipe_cost_eur(r, slot_servings, store_prices)
                recipe_ings[r.recipe_id] = {
                    i.ingredient_id for i in r.ingredients if i.ingredient_id not in pantry_ids
                }
                recipe_families[r.recipe_id] = _recipe_culinary_families(r)

        # Normalize slot target kcal across all selected nutrition goals & diets
        active_goals = effective_goals(request)
        total_share = sum(_SLOT_KCAL_SHARE[s] for s in slots)
        daily_kcal_target = effective_daily_kcal_target(request)
        slot_kcal_target = {
            s: daily_kcal_target * (_SLOT_KCAL_SHARE[s] / total_share) for s in slots
        }

        active_diets = effective_diet_types(request)
        diet_opts = set(request.diet_options)
        user_utensils = set(getattr(request, "kitchen_utensils", []) or [])
        prefer_airfryer = "airfryer" in user_utensils
        recipe_utensils = {
            r.recipe_id: _infer_recipe_utensils(r)
            for slot in slots
            for r in candidates_by_slot[slot]
        }
        exclude_recipe_ids = set(request.exclude_recipe_ids)
        variation_seed = request.variation_seed or 0

        budget_per_person_day = request.budget_eur / (period_days * request.people)
        tight_budget = budget_per_person_day < 6.5 or ("ahorro" in active_goals)
        very_tight = budget_per_person_day < 4.5
        cost_weight = 4.2 if very_tight else (2.6 if tight_budget else 1.1)
        overlap_weight = 2.2 if very_tight else (1.1 if tight_budget else 1.05)

        grid: list[list[RecipeDef]] = []
        used_ingredients: Counter[str] = Counter()
        total_recipe_usage: Counter[str] = Counter()

        for day_idx in range(period_days):
            week_idx = day_idx // 7
            week_start = week_idx * 7
            week_usage: Counter[str] = Counter(
                r.recipe_id for prev_day in grid[week_start:] for r in prev_day
            )
            week_family_usage: Counter[str] = Counter(
                fam
                for prev_day in grid[week_start:]
                for r in prev_day
                for fam in recipe_families[r.recipe_id]
            )
            prev_day_recipes = {r.slot: r.recipe_id for r in grid[-1]} if grid else {}
            prev2_day_recipes = {r.slot: r.recipe_id for r in grid[-2]} if len(grid) >= 2 else {}
            prev_day_has_eggs = bool(
                grid and any("huevos" in recipe_families[r.recipe_id] for r in grid[-1])
            )
            prev2_day_has_eggs = bool(
                len(grid) >= 2 and any("huevos" in recipe_families[r.recipe_id] for r in grid[-2])
            )
            day_families_used: set[str] = set()

            day_selected: list[RecipeDef] = []
            for slot in slots:
                cands = candidates_by_slot[slot]
                max_slot_cost = max((recipe_cost[r.recipe_id] for r in cands), default=1.0) or 1.0
                target_kcal = slot_kcal_target[slot]
                has_unused_in_week = any(week_usage[r.recipe_id] == 0 for r in cands)
                has_non_egg_slot = any("huevos" not in recipe_families[r.recipe_id] for r in cands)
                has_airfryer_slot = prefer_airfryer and any(
                    "airfryer" in recipe_utensils.get(r.recipe_id, set()) for r in cands
                )
                prev_slot_rid = prev_day_recipes.get(slot)
                prev_slot_fams = recipe_families.get(prev_slot_rid, frozenset()) if prev_slot_rid else frozenset()

                best_recipe = cands[0]
                best_score = -1e9

                for cand in cands:
                    rid = cand.recipe_id
                    cost_norm = recipe_cost[rid] / max_slot_cost
                    score = -cost_weight * cost_norm

                    # Goal nutrition fit
                    kcal_diff = abs(cand.kcal_per_serving - target_kcal) / max(150.0, target_kcal)
                    score -= 0.75 * kcal_diff

                    # WHO/OMS macro balance fit for non-keto diets (yields to cost on tight ahorro/very-tight budgets)
                    macro_weight = (
                        0.0
                        if (very_tight or (tight_budget and "ahorro" in active_goals))
                        else (0.65 if tight_budget else 1.35)
                    )
                    macro_pen = _who_macro_penalty(
                        day_selected + [cand],
                        active_diets,
                        diet_opts,
                        active_goals,
                    )
                    score -= macro_weight * macro_pen

                    # Healthy multi-goal nutrition mix scoring
                    n_goals = max(1, len(active_goals))
                    goal_bonus = 0.0
                    if "ganar_musculo" in active_goals:
                        goal_bonus += 0.03 * cand.protein_g
                    if "perder_peso" in active_goals:
                        goal_bonus += 0.02 * cand.protein_g - 0.0015 * cand.kcal_per_serving
                    if "ahorro" in active_goals and "economico" in cand.tags:
                        goal_bonus += 0.65
                    if "equilibrada" in active_goals and (
                        "equilibrado" in cand.tags or "fibra" in cand.tags or "mediterranea" in cand.diets
                    ):
                        goal_bonus += 0.30
                    score += goal_bonus / n_goals

                    if "alta_proteina" in active_diets and "ganar_musculo" not in active_goals:
                        score += 0.025 * cand.protein_g

                    if request.portion_size == "mucho" and "saciante" in cand.tags:
                        score += 0.35
                    elif request.portion_size == "poco" and cand.kcal_per_serving <= 420:
                        score += 0.25

                    # Diet-options scoring (strong preference even if fallback pool was needed)
                    if "rapido" in diet_opts:
                        if cand.prep_minutes <= 15 or "rapido" in cand.tags:
                            score += 3.2
                        elif cand.prep_minutes <= 20:
                            score += 1.4
                        else:
                            score -= 2.2
                    if "economico" in diet_opts and "economico" in cand.tags:
                        score += 2.2
                    if "batch_cooking" in diet_opts and any(
                        t in cand.tags for t in ("meal_prep", "para_llevar", "batch_cooking", "saciante")
                    ):
                        score += 2.4
                    if "alta_proteina" in active_diets or "alta_proteina" in diet_opts:
                        score += 0.9 * (cand.protein_g / 35.0)
                    if "bajo_carbohidratos" in diet_opts:
                        if "keto" in cand.diets or cand.carbs_g <= 28:
                            score += 2.4
                        else:
                            score -= 1.2 * (cand.carbs_g / 50.0)

                    # Utensil scoring: strongly prioritize airfryer when user has it; penalize missing utensils otherwise
                    r_uts = recipe_utensils.get(rid, set())
                    if prefer_airfryer:
                        if "airfryer" in r_uts:
                            score += 18.0
                        elif "horno" in r_uts and "horno" not in user_utensils:
                            score += 6.0
                        elif has_airfryer_slot:
                            score -= 4.0
                    elif user_utensils:
                        missing_uts, _, direct_uts = _utensil_compatibility_score(cand, user_utensils)
                        if missing_uts > 0:
                            score -= 10.0 * missing_uts
                        else:
                            score += 0.35 * direct_uts
                    elif "airfryer" in r_uts:
                        score -= 12.0

                    # Exclude recipes from previous week(s) when regenerating
                    if rid in exclude_recipe_ids:
                        score -= 4.5

                    # Deterministic variation jitter when variation_seed > 0
                    if variation_seed > 0:
                        jitter = ((zlib.crc32(f"{rid}:{variation_seed}".encode("utf-8")) % 100) / 100.0) * 1.15
                        score += jitter

                    w_count = week_usage[rid]

                    # Ingredient overlap bonus (strongly rewards distinct new recipes sharing packs already in basket)
                    ings = recipe_ings[rid]
                    if ings:
                        shared = sum(1 for ing_id in ings if used_ingredients[ing_id] > 0)
                        new_ings = len(ings) - shared
                        shared_ratio = shared / len(ings)
                        distinct_reuse_bonus = (
                            1.25 * shared_ratio + (0.30 if shared >= 2 else 0.0)
                            if (w_count == 0 and shared > 0 and not tight_budget)
                            else 0.0
                        )
                        score += (
                            overlap_weight * shared_ratio
                            + distinct_reuse_bonus
                            - (0.22 * new_ings if tight_budget else 0.09 * new_ings)
                        )

                    # Strict 2-day recency diversity penalty
                    if prev_day_recipes.get(slot) == rid and len(cands) > 1:
                        score -= 35.0
                    elif prev2_day_recipes.get(slot) == rid and len(cands) > 2:
                        score -= 12.0

                    # Strong weekly & overall variety penalties across ALL 4 slots so 7-day menus get 7 distinct recipes per slot
                    if w_count > 0:
                        if has_unused_in_week and len(cands) >= 7:
                            weekly_pen = 5.0 if very_tight else (8.0 if tight_budget else 28.0)
                        elif has_unused_in_week:
                            weekly_pen = 5.0 if very_tight else (8.0 if tight_budget else 22.0)
                        else:
                            weekly_pen = 2.8 if very_tight else 9.0
                        score -= weekly_pen * w_count
                    score -= (0.75 if very_tight else 1.25) * total_recipe_usage[rid]

                    # Culinary base/protein diversity (avoid back-to-back pasta/eggs/porridge or egg overload)
                    fams = recipe_families[rid]
                    if prev_slot_fams and fams:
                        shared_prev = fams & prev_slot_fams
                        if shared_prev:
                            score -= 2.6 * len(shared_prev)
                    # Strict same-day egg limit & consecutive-day egg avoidance
                    if "huevos" in fams and has_non_egg_slot:
                        if "huevos" in day_families_used:
                            score -= 40.0
                        if prev_day_has_eggs:
                            score -= 36.0 if prev2_day_has_eggs else 28.0
                    same_day_clash = fams & day_families_used & {"pasta", "arroz"}
                    if same_day_clash:
                        score -= 2.4 * len(same_day_clash)
                    egg_soft_cap = 4 if ("keto" in active_diets or "vegetariana" in active_diets) else 3
                    if "huevos" in fams and week_family_usage["huevos"] >= egg_soft_cap:
                        score -= 3.5 * (week_family_usage["huevos"] - egg_soft_cap + 1)
                    if "pasta" in fams and week_family_usage["pasta"] >= 2:
                        score -= 1.8 * (week_family_usage["pasta"] - 1)
                    if not very_tight and "pavo" in fams and week_family_usage["pavo"] == 0:
                        score += 1.25 if not tight_budget else 0.75

                    # Deterministic subtle tie-breaker based on day + recipe_id
                    if score > best_score + 1e-9 or (
                        abs(score - best_score) <= 1e-9 and rid < best_recipe.recipe_id
                    ):
                        best_score = score
                        best_recipe = cand

                day_selected.append(best_recipe)
                total_recipe_usage[best_recipe.recipe_id] += 1
                day_families_used.update(recipe_families[best_recipe.recipe_id])
                week_family_usage.update(recipe_families[best_recipe.recipe_id])
                for ing_id in recipe_ings[best_recipe.recipe_id]:
                    used_ingredients[ing_id] += 1

            grid.append(day_selected)

        budget_cap = round(request.budget_eur * 1.02, 2)

        def _grid_usage_counts(s_idx: int, week_idx_filter: int | None = None) -> Counter[str]:
            if week_idx_filter is None:
                return Counter(grid[d][s_idx].recipe_id for d in range(period_days))
            w_start = week_idx_filter * 7
            w_end = min(period_days, w_start + 7)
            return Counter(grid[d][s_idx].recipe_id for d in range(w_start, w_end))

        def _run_local_search_pass(
            min_unique_per_week: int,
            allow_adjacent_repeat: bool,
            max_iters: int,
            cand_limit: int,
            target_threshold: float,
            current_total_val: float,
        ) -> float:
            if current_total_val <= target_threshold + 1e-6:
                return current_total_val
            for _ in range(max_iters):
                if current_total_val <= target_threshold + 1e-6:
                    break
                best_swap: tuple[int, int, RecipeDef, float] | None = None
                best_swap_obj = float("inf")

                basket_ings_now = {
                    iid
                    for d_row in grid
                    for rec in d_row
                    for iid in recipe_ings[rec.recipe_id]
                }

                # Inspect slots ordered by highest proportional cost first
                slot_positions = [
                    (d_idx, s_idx, recipe_cost[grid[d_idx][s_idx].recipe_id])
                    for d_idx in range(period_days)
                    for s_idx in range(len(slots))
                ]
                slot_positions.sort(key=lambda t: (-t[2], t[0], t[1]))

                for d_idx, s_idx, _ in slot_positions[: max(28, period_days * 2)]:
                    slot = slots[s_idx]
                    cands = candidates_by_slot[slot]
                    if len(cands) <= 1:
                        continue
                    orig = grid[d_idx][s_idx]
                    prev_rid = grid[d_idx - 1][s_idx].recipe_id if d_idx > 0 else None
                    next_rid = grid[d_idx + 1][s_idx].recipe_id if d_idx + 1 < period_days else None
                    adj_fams = (
                        recipe_families.get(prev_rid, frozenset())
                        | recipe_families.get(next_rid, frozenset())
                    )
                    w_idx = d_idx // 7
                    w_start = w_idx * 7
                    w_len = min(7, period_days - w_start)
                    w_counts = _grid_usage_counts(s_idx, w_idx)
                    cur_unique = len(w_counts)
                    req_unique = min(min_unique_per_week, len(cands), w_len)
                    t_counts = _grid_usage_counts(s_idx, None)
                    other_day_has_eggs = any(
                        "huevos" in recipe_families[grid[d_idx][other_s].recipe_id]
                        for other_s in range(len(slots))
                        if other_s != s_idx
                    )
                    adj_day_has_eggs = (
                        d_idx > 0
                        and any("huevos" in recipe_families[r.recipe_id] for r in grid[d_idx - 1])
                    ) or (
                        d_idx + 1 < period_days
                        and any("huevos" in recipe_families[r.recipe_id] for r in grid[d_idx + 1])
                    )
                    has_non_egg_cand = any(
                        "huevos" not in recipe_families[r.recipe_id] for r in cands
                    )

                    def _cand_af_rank(r: RecipeDef) -> int:
                        if not prefer_airfryer:
                            return 0
                        r_uts = recipe_utensils.get(r.recipe_id, set())
                        if "airfryer" in r_uts:
                            return 0
                        if "horno" in r_uts and "horno" not in user_utensils:
                            return 1
                        return 2

                    def _new_pack_eur(r: RecipeDef) -> float:
                        return round(
                            sum(
                                effective_pack_price(store_prices[iid])
                                for iid in recipe_ings[r.recipe_id]
                                if iid not in basket_ings_now and iid in store_prices
                            ),
                            2,
                        )

                    cheaper_cands = sorted(
                        cands,
                        key=lambda r: (
                            _cand_af_rank(r),
                            _new_pack_eur(r),
                            recipe_cost[r.recipe_id],
                            w_counts[r.recipe_id],
                            r.recipe_id,
                        ),
                    )[:cand_limit]
                    for cand in cheaper_cands:
                        if cand.recipe_id == orig.recipe_id:
                            continue
                        new_unique = (
                            cur_unique
                            - (1 if w_counts[orig.recipe_id] == 1 else 0)
                            + (1 if w_counts[cand.recipe_id] == 0 else 0)
                        )
                        if new_unique < req_unique:
                            continue
                        if (
                            other_day_has_eggs
                            and has_non_egg_cand
                            and "huevos" in recipe_families[cand.recipe_id]
                        ):
                            continue
                        if (
                            adj_day_has_eggs
                            and has_non_egg_cand
                            and "huevos" in recipe_families[cand.recipe_id]
                            and "huevos" not in recipe_families[orig.recipe_id]
                        ):
                            continue
                        if (
                            not allow_adjacent_repeat
                            and len(cands) > 2
                            and cand.recipe_id in (prev_rid, next_rid)
                        ):
                            continue
                        if not allow_adjacent_repeat and len(cands) >= 4 and w_counts[cand.recipe_id] >= 2:
                            continue
                        if len(cands) >= 4 and w_counts[cand.recipe_id] >= 4:
                            continue
                        if (
                            prefer_airfryer
                            and not tight_budget
                            and not allow_adjacent_repeat
                            and "airfryer" in recipe_utensils.get(orig.recipe_id, set())
                            and "airfryer" not in recipe_utensils.get(cand.recipe_id, set())
                            and not (
                                "horno" in recipe_utensils.get(cand.recipe_id, set())
                                and "horno" not in user_utensils
                            )
                        ):
                            continue
                        grid[d_idx][s_idx] = cand
                        cand_total, _ = _fast_basket_total(
                            grid, effective_servings, store_prices, pantry_ids, request=request
                        )
                        if cand_total < current_total_val - 0.01:
                            # Prefer swaps that reduce cost while preserving recipe & culinary variety
                            fam_clash = len(recipe_families[cand.recipe_id] & adj_fams)
                            adj_repeat_pen = (
                                10.0 if (allow_adjacent_repeat and cand.recipe_id in (prev_rid, next_rid)) else 0.0
                            )
                            airfryer_pen = 0.0
                            if prefer_airfryer:
                                c_uts = recipe_utensils.get(cand.recipe_id, set())
                                if "airfryer" not in c_uts and not ("horno" in c_uts and "horno" not in user_utensils):
                                    airfryer_pen = 12.0
                            adj_egg_pen = (
                                1.5
                                if (
                                    adj_day_has_eggs
                                    and "huevos" in recipe_families[cand.recipe_id]
                                    and "huevos" not in recipe_families[orig.recipe_id]
                                )
                                else 0.0
                            )
                            repeat_pen = (
                                (0.35 if tight_budget else 2.2) * w_counts[cand.recipe_id]
                                + 0.15 * t_counts[cand.recipe_id]
                                + adj_repeat_pen
                                + adj_egg_pen
                                + airfryer_pen
                                + (0.20 * fam_clash if not allow_adjacent_repeat else 0.0)
                            )
                            swap_obj = cand_total + repeat_pen
                            if swap_obj < best_swap_obj - 1e-6:
                                best_swap_obj = swap_obj
                                best_swap = (d_idx, s_idx, cand, cand_total)
                    grid[d_idx][s_idx] = orig

                if best_swap is None:
                    break
                d_idx, s_idx, chosen, new_total = best_swap
                grid[d_idx][s_idx] = chosen
                current_total_val = new_total
            return current_total_val

        # Pack-aware, variety-preserving local search refinement if real basket exceeds budget
        current_total, _ = _fast_basket_total(
            grid, effective_servings, store_prices, pantry_ids, request=request
        )
        n_iters = 36 if period_days <= 7 else 48
        # Pass 1: preserve full 7/7 weekly uniqueness per slot by swapping to shared-ingredient distinct recipes
        if not tight_budget or budget_per_person_day > 5.5:
            current_total = _run_local_search_pass(
                7, False, n_iters, 18 if tight_budget else 45, request.budget_eur, current_total
            )
        pass2_target = request.budget_eur if (tight_budget or "ahorro" in active_goals) else budget_cap
        # Pass 2a & 2b: step down gently while forbidding adjacent repeats
        if tight_budget:
            current_total = _run_local_search_pass(
                0, False, n_iters, 60, pass2_target, current_total
            )
        else:
            current_total = _run_local_search_pass(
                6, False, n_iters, 60, pass2_target, current_total
            )
            current_total = _run_local_search_pass(
                5, False, n_iters, 60, pass2_target, current_total
            )

        # If still over budget due to multi-meal pack lock-in (e.g. 2 meals sharing an
        # expensive ingredient so 1-slot swaps don't drop the pack), try replacing all
        # occurrences of a costly ingredient's recipes BEFORE allowing adjacent repeats.
        if current_total > pass2_target + 1e-6:
            for _ in range(4):
                if current_total <= pass2_target + 1e-6:
                    break
                ing_meals: dict[str, list[tuple[int, int]]] = {}
                for d_idx in range(period_days):
                    for s_idx in range(len(slots)):
                        for ing_id in recipe_ings[grid[d_idx][s_idx].recipe_id]:
                            if ing_id not in pantry_ids:
                                ing_meals.setdefault(ing_id, []).append((d_idx, s_idx))
                # Focus on ingredients appearing in 2-6 slots (pack-locked)
                locked_ings = [
                    (ing_id, positions)
                    for ing_id, positions in ing_meals.items()
                    if 2 <= len(positions) <= 6
                ]
                locked_ings.sort(
                    key=lambda kv: -(
                        effective_pack_price(store_prices[kv[0]])
                        if kv[0] in store_prices
                        else 0.0
                    )
                )
                improved_pack = False
                basket_ings = set(ing_meals.keys())
                for ing_id, positions in locked_ings[:8]:
                    saved_slots = [(d_idx, s_idx, grid[d_idx][s_idx]) for d_idx, s_idx in positions]
                    picked_in_batch: Counter[str] = Counter()
                    for d_idx, s_idx, _ in saved_slots:
                        slot = slots[s_idx]
                        cands = [
                            r for r in candidates_by_slot[slot]
                            if ing_id not in recipe_ings[r.recipe_id]
                        ]
                        if cands:
                            other_day_has_eggs = any(
                                "huevos" in recipe_families[grid[d_idx][other_s].recipe_id]
                                for other_s in range(len(slots))
                                if other_s != s_idx
                            )
                            adj_day_has_eggs = (
                                d_idx > 0
                                and any("huevos" in recipe_families[r.recipe_id] for r in grid[d_idx - 1])
                            ) or (
                                d_idx + 1 < period_days
                                and any("huevos" in recipe_families[r.recipe_id] for r in grid[d_idx + 1])
                            )
                            non_egg_cands = [
                                r for r in cands if "huevos" not in recipe_families[r.recipe_id]
                            ]
                            if (other_day_has_eggs or adj_day_has_eggs) and non_egg_cands:
                                cands = non_egg_cands
                            w_counts = _grid_usage_counts(s_idx, d_idx // 7)
                            prev_rid = grid[d_idx - 1][s_idx].recipe_id if d_idx > 0 else None
                            next_rid = grid[d_idx + 1][s_idx].recipe_id if d_idx + 1 < period_days else None
                            varied_cands = (
                                [
                                    r for r in cands
                                    if w_counts[r.recipe_id] + picked_in_batch[r.recipe_id] == 0
                                    and r.recipe_id not in (prev_rid, next_rid)
                                ]
                                if not tight_budget
                                else []
                            ) or [
                                r for r in cands
                                if w_counts[r.recipe_id] + picked_in_batch[r.recipe_id] < 2
                                and r.recipe_id not in (prev_rid, next_rid)
                            ] or (
                                [
                                    r for r in cands
                                    if w_counts[r.recipe_id] + picked_in_batch[r.recipe_id] < 4
                                ]
                                if tight_budget
                                else []
                            ) or [
                                r for r in cands
                                if w_counts[r.recipe_id] + picked_in_batch[r.recipe_id] < 4
                            ] or cands
                            chosen_alt = min(
                                varied_cands,
                                key=lambda r: (
                                    0
                                    if (
                                        not prefer_airfryer
                                        or "airfryer" in recipe_utensils.get(r.recipe_id, set())
                                        or (
                                            "horno" in recipe_utensils.get(r.recipe_id, set())
                                            and "horno" not in user_utensils
                                        )
                                    )
                                    else 1,
                                    sum(
                                        effective_pack_price(store_prices[new_i])
                                        for new_i in recipe_ings[r.recipe_id]
                                        if new_i not in basket_ings and new_i in store_prices
                                    ),
                                    w_counts[r.recipe_id] + picked_in_batch[r.recipe_id],
                                    recipe_cost[r.recipe_id],
                                    r.recipe_id,
                                ),
                            )
                            grid[d_idx][s_idx] = chosen_alt
                            picked_in_batch[chosen_alt.recipe_id] += 1
                    cand_total, _ = _fast_basket_total(
                        grid, effective_servings, store_prices, pantry_ids, request=request
                    )
                    if cand_total < current_total - 0.05:
                        current_total = cand_total
                        improved_pack = True
                        break
                    for d_idx, s_idx, orig_r in saved_slots:
                        grid[d_idx][s_idx] = orig_r
                if not improved_pack:
                    break

        # Pass 3: last-resort fallback only when ultra-tight budget cannot be met with >= 5 unique/week
        if current_total > pass2_target + 1e-6:
            current_total = _run_local_search_pass(
                4, False, 24 if period_days <= 7 else 32, 60, pass2_target, current_total
            )
        if current_total > pass2_target + 1e-6:
            current_total = _run_local_search_pass(
                0 if tight_budget else 2, True, 32 if period_days <= 7 else 40, 60, pass2_target, current_total
            )

        days = _build_days_from_grid(
            grid,
            request.people,
            store_prices,
            portion_multiplier=portion_mult,
            request=request,
        )

        # Stage 3: if still above 2% budget margin, substitute pricey ingredients
        # with cheaper culinary-similar alternatives, then trim pack-crossing portions.
        # Structural/defining ingredients are excluded from automatic budget swaps
        # so recipes never lose their culinary identity (e.g. scrambled eggs -> milk/tofu).
        _AUTO_BUDGET_EXCLUDED_IDS = frozenset({
            "huevos",
            "avena",
            "pan_integral",
            "pan_sin_gluten",
            "tortillas_trigo",
            "aceite_oliva",
            "mantequilla",
            "limon",
            "ajo",
            "cebolla",
            "miel",
            "salsa_soja",
            "caldo_verduras",
            "especias_curry",
            "pesto",
            "tomate_triturado",
            "leche_coco",
            "aceitunas",
            "semillas_chia",
        })
        slist = build_shopping_list(
            days=days,
            store_id=working_store,
            price_service=self.price_service,
            pantry_items=request.pantry_items,
        )
        if slist.total_eur > budget_cap + 1e-6:
            for _ in range(6):
                if slist.total_eur <= budget_cap + 1e-6:
                    break
                costly_items = sorted(
                    (
                        item
                        for aisle in slist.aisles
                        for item in aisle.items
                        if not item.in_pantry
                        and item.ingredient_id not in _AUTO_BUDGET_EXCLUDED_IDS
                    ),
                    key=lambda i: -i.line_total_eur,
                )
                improved = False
                for item in costly_items:
                    subs = get_safe_substitutes(
                        ingredient_id=item.ingredient_id,
                        active_diets=active_diets,
                        excluded_allergens=excluded_allergens,
                        excluded_ing_ids=excluded_ing_ids,
                    )
                    for sub in subs:
                        # Avoid creating duplicate ingredients inside the same meal
                        if any(
                            any(i.ingredient_id == item.ingredient_id for i in m.ingredients)
                            and any(i.ingredient_id == sub.ingredient_id for i in m.ingredients)
                            for d in days
                            for m in d.meals
                        ):
                            continue
                        cand_days = substitute_ingredient_in_days(
                            days=days,
                            from_id=item.ingredient_id,
                            to_id=sub.ingredient_id,
                            store_prices=store_prices,
                        )
                        cand_slist = build_shopping_list(
                            days=cand_days,
                            store_id=working_store,
                            price_service=self.price_service,
                            pantry_items=request.pantry_items,
                        )
                        if cand_slist.total_eur < slist.total_eur - 0.05:
                            days = cand_days
                            slist = cand_slist
                            improved = True
                            break
                    if improved:
                        break
                if not improved:
                    break

        cumulative_trim = 1.0
        for _ in range(3):
            if slist.total_eur <= budget_cap + 1e-6 or cumulative_trim <= 0.76:
                break
            trim_ratio = max(0.75 / cumulative_trim, min(0.96, (budget_cap / slist.total_eur) * 0.99))
            if trim_ratio >= 0.995:
                break
            cumulative_trim *= trim_ratio
            trimmed_days: list[PlannedDay] = []
            for d in days:
                new_meals: list[PlannedMeal] = []
                for m in d.meals:
                    new_ings: list[MealIngredient] = []
                    for ing in m.ingredients:
                        if ing.unit == "ud":
                            amt = max(0.5, round(ing.amount * trim_ratio * 4) / 4.0)
                        else:
                            amt = max(1.0, round(ing.amount * trim_ratio, 2))
                        new_ings.append(
                            ing.model_copy(
                                update={
                                    "amount": amt,
                                    "display_measure": format_meal_measure(amt, ing.unit),
                                }
                            )
                        )
                    new_meals.append(
                        m.model_copy(
                            update={
                                "ingredients": new_ings,
                                "kcal_per_serving": round(m.kcal_per_serving * trim_ratio),
                                "protein_g": round(m.protein_g * trim_ratio),
                                "carbs_g": round(m.carbs_g * trim_ratio),
                                "fat_g": round(m.fat_g * trim_ratio),
                                "estimated_cost_eur": compute_meal_ingredients_cost_eur(
                                    new_ings, store_prices
                                ),
                            }
                        )
                    )
                trimmed_days.append(
                    d.model_copy(
                        update={
                            "meals": new_meals,
                            "total_cost_eur": round(sum(m.estimated_cost_eur for m in new_meals), 2),
                            "kcal_per_person": sum(m.kcal_per_serving for m in new_meals),
                        }
                    )
                )
            days = trimmed_days
            slist = build_shopping_list(
                days=days,
                store_id=working_store,
                price_service=self.price_service,
                pantry_items=request.pantry_items,
            )
        plan_id = str(uuid.uuid4())
        created_at = datetime.now(timezone.utc).isoformat()
        plan = self._assemble_plan_response(
            plan_id=plan_id,
            created_at=created_at,
            request=request,
            days=days,
            forced_store=None,
            ai_enhanced=False,
        )
        self.store.save_plan(plan)
        return plan

    def switch_store(self, plan_id: str, store_id: StoreId) -> PlanResponse:
        """Recalculate all shopping list costs & meal costs for another Irish supermarket."""
        existing = self.store.get_plan(plan_id)
        if existing is None:
            raise KeyError(f"Plan '{plan_id}' no encontrado")

        updated = self._assemble_plan_response(
            plan_id=existing.plan_id,
            created_at=existing.created_at,
            request=existing.request,
            days=existing.days,
            forced_store=store_id,
            ai_enhanced=existing.ai_enhanced,
        )
        self.store.save_plan(updated)
        return updated

    def swap_meal(self, plan_id: str, day_number: int, slot: MealSlot) -> PlanResponse:
        """Replace one meal slot with another valid recipe and recalculate everything."""
        existing = self.store.get_plan(plan_id)
        if existing is None:
            raise KeyError(f"Plan '{plan_id}' no encontrado")

        day_idx = day_number - 1
        if day_idx < 0 or day_idx >= len(existing.days):
            raise ValueError(f"Día {day_number} fuera de rango para este plan ({len(existing.days)} días)")

        target_day = existing.days[day_idx]
        meal_idx = next((i for i, m in enumerate(target_day.meals) if m.slot == slot), None)
        if meal_idx is None:
            raise ValueError(f"El plan no incluye el turno '{slot}' en el día {day_number}")

        current_meal = target_day.meals[meal_idx]
        excluded_ing_ids = resolve_ingredient_ids(existing.request.disliked_ingredients)
        excluded_allergens, extra_allergy_ings = resolve_allergies(existing.request.allergies)
        excluded_ing_ids = excluded_ing_ids | extra_allergy_ings

        candidates = filter_recipes_for_slot(slot, existing.request, excluded_ing_ids, excluded_allergens)
        alternatives = [r for r in candidates if r.recipe_id != current_meal.recipe_id]
        if not alternatives:
            raise ValueError(
                f"No hay otra receta alternativa disponible para '{SLOT_LABELS[slot]}' con tus restricciones actuales."
            )

        history = self.store.record_swap(plan_id, day_number, slot, current_meal.recipe_id)
        fresh_alts = [r for r in alternatives if r.recipe_id not in history]
        pool = fresh_alts if fresh_alts else alternatives

        # Prefer alternatives not used on adjacent days and sharing current basket ingredients
        adjacent_ids: set[str] = set()
        if day_idx > 0:
            for m in existing.days[day_idx - 1].meals:
                if m.slot == slot:
                    adjacent_ids.add(m.recipe_id)
        if day_idx + 1 < len(existing.days):
            for m in existing.days[day_idx + 1].meals:
                if m.slot == slot:
                    adjacent_ids.add(m.recipe_id)

        store_prices = self.price_service.get_store_prices_map(existing.selected_store)
        existing_ings = {
            ing.ingredient_id
            for d in existing.days
            for m in d.meals
            for ing in m.ingredients
        }

        swap_utensils = set(getattr(existing.request, "kitchen_utensils", []) or [])
        swap_prefer_airfryer = "airfryer" in swap_utensils
        same_day_has_eggs = any(
            m.slot != slot and any("huevos" in i.ingredient_id for i in m.ingredients)
            for m in target_day.meals
        )
        adj_day_has_eggs = (
            day_idx > 0
            and any(
                any("huevos" in i.ingredient_id for i in m.ingredients)
                for m in existing.days[day_idx - 1].meals
            )
        ) or (
            day_idx + 1 < len(existing.days)
            and any(
                any("huevos" in i.ingredient_id for i in m.ingredients)
                for m in existing.days[day_idx + 1].meals
            )
        )

        def _alt_rank(r: RecipeDef) -> tuple[int, int, int, float, str]:
            adj_pen = 1 if r.recipe_id in adjacent_ids else 0
            has_eggs = "huevos" in _recipe_culinary_families(r)
            egg_pen = 2 if (has_eggs and same_day_has_eggs) else (1 if (has_eggs and adj_day_has_eggs) else 0)
            af_pen = 0
            if swap_prefer_airfryer:
                r_uts = _infer_recipe_utensils(r)
                if "airfryer" not in r_uts and not ("horno" in r_uts and "horno" not in swap_utensils):
                    af_pen = 1
            cost = compute_recipe_cost_eur(r, existing.request.people, store_prices)
            overlap = sum(1 for i in r.ingredients if i.ingredient_id in existing_ings)
            return (egg_pen, adj_pen, af_pen, cost - (0.15 * overlap), r.recipe_id)

        pool.sort(key=_alt_rank)
        chosen = pool[0]
        self.store.record_swap(plan_id, day_number, slot, chosen.recipe_id)

        has_explicit = getattr(existing.request, "daily_kcal_target", None) is not None
        has_metrics = (
            getattr(existing.request, "weight_kg", None) is not None
            and getattr(existing.request, "height_cm", None) is not None
        )
        if has_explicit or has_metrics:
            other_kcal = sum(m.kcal_per_serving for m in target_day.meals if m.slot != slot)
            desired_slot = max(180.0, float(effective_daily_kcal_target(existing.request)) - other_kcal)
            swap_mult = max(0.55, min(2.5, desired_slot / max(1.0, float(chosen.kcal_per_serving))))
        else:
            swap_mult = portion_multiplier_for_request(existing.request)

        new_meal = _build_planned_meal(
            chosen,
            _slot_people(slot, existing.request),
            store_prices,
            portion_multiplier=swap_mult,
            kitchen_utensils=list(getattr(existing.request, "kitchen_utensils", []) or []),
        )
        new_days = list(existing.days)
        new_meals = list(target_day.meals)
        new_meals[meal_idx] = new_meal
        new_days[day_idx] = target_day.model_copy(
            update={
                "meals": new_meals,
                "total_cost_eur": round(sum(m.estimated_cost_eur for m in new_meals), 2),
                "kcal_per_person": sum(m.kcal_per_serving for m in new_meals),
            }
        )

        updated = self._assemble_plan_response(
            plan_id=existing.plan_id,
            created_at=existing.created_at,
            request=existing.request,
            days=new_days,
            forced_store=existing.selected_store,
            ai_enhanced=existing.ai_enhanced,
        )
        self.store.save_plan(updated)
        return updated

    def swap_meals_between_days(
        self,
        plan_id: str,
        day_a: int,
        slot_a: MealSlot,
        day_b: int,
        slot_b: MealSlot,
    ) -> PlanResponse:
        """Swap two meals between two days of an existing plan and recompute totals."""
        existing = self.store.get_plan(plan_id)
        if existing is None:
            raise KeyError(f"Plan '{plan_id}' no encontrado")

        day_map = {d.day_number: d for d in existing.days}
        if day_a not in day_map or day_b not in day_map:
            raise ValueError("Día no encontrado en el plan")

        da = day_map[day_a]
        db = day_map[day_b]
        idx_a = next((i for i, m in enumerate(da.meals) if m.slot == slot_a), None)
        idx_b = next((i for i, m in enumerate(db.meals) if m.slot == slot_b), None)
        if idx_a is None or idx_b is None:
            raise ValueError("Turno de comida no encontrado")

        meal_a = da.meals[idx_a]
        meal_b = db.meals[idx_b]

        new_days: list[PlannedDay] = []
        for d in existing.days:
            if d.day_number == day_a and d.day_number == day_b:
                meals_copy = list(d.meals)
                meals_copy[idx_a] = meal_b.model_copy(
                    update={"slot": slot_a, "slot_label": SLOT_LABELS[slot_a]}
                )
                meals_copy[idx_b] = meal_a.model_copy(
                    update={"slot": slot_b, "slot_label": SLOT_LABELS[slot_b]}
                )
                new_days.append(
                    d.model_copy(
                        update={
                            "meals": meals_copy,
                            "kcal_per_person": sum(m.kcal_per_serving for m in meals_copy),
                            "total_cost_eur": round(sum(m.estimated_cost_eur for m in meals_copy), 2),
                        }
                    )
                )
            elif d.day_number == day_a:
                meals_copy = list(d.meals)
                meals_copy[idx_a] = meal_b.model_copy(
                    update={"slot": slot_a, "slot_label": SLOT_LABELS[slot_a]}
                )
                new_days.append(
                    d.model_copy(
                        update={
                            "meals": meals_copy,
                            "kcal_per_person": sum(m.kcal_per_serving for m in meals_copy),
                            "total_cost_eur": round(sum(m.estimated_cost_eur for m in meals_copy), 2),
                        }
                    )
                )
            elif d.day_number == day_b:
                meals_copy = list(d.meals)
                meals_copy[idx_b] = meal_a.model_copy(
                    update={"slot": slot_b, "slot_label": SLOT_LABELS[slot_b]}
                )
                new_days.append(
                    d.model_copy(
                        update={
                            "meals": meals_copy,
                            "kcal_per_person": sum(m.kcal_per_serving for m in meals_copy),
                            "total_cost_eur": round(sum(m.estimated_cost_eur for m in meals_copy), 2),
                        }
                    )
                )
            else:
                new_days.append(d)

        updated = self._assemble_plan_response(
            plan_id=existing.plan_id,
            created_at=existing.created_at,
            request=existing.request,
            days=new_days,
            forced_store=existing.selected_store,
            ai_enhanced=existing.ai_enhanced,
        )
        self.store.save_plan(updated)
        return updated

    def generate_new_week(
        self, plan_id: str, pantry_items: list[str] | None = None
    ) -> PlanResponse:
        """Generate a fresh week plan avoiding recipes from the existing plan and reusing leftovers."""
        existing = self.store.get_plan(plan_id)
        if existing is None:
            raise KeyError(f"Plan '{plan_id}' no encontrado")

        prev_recipes = list({m.recipe_id for d in existing.days for m in d.meals})
        if pantry_items is not None:
            merged_pantry = list(dict.fromkeys(pantry_items))
            leftover_ids = [
                iid
                for iid in merged_pantry
                if iid not in set(existing.request.pantry_items)
            ]
        else:
            leftover_ids = [
                item.ingredient_id
                for aisle in existing.shopping_list.aisles
                for item in aisle.items
                if not item.in_pantry
                and item.leftover_note
                and "sobra" in item.leftover_note.lower()
            ]
            merged_pantry = list(
                dict.fromkeys(list(existing.request.pantry_items) + leftover_ids)
            )
        new_req = existing.request.model_copy(
            update={
                "exclude_recipe_ids": prev_recipes,
                "pantry_items": merged_pantry,
                "variation_seed": (existing.request.variation_seed or 0) + 1,
            }
        )
        next_plan = self.generate_plan(new_req)
        if leftover_ids:
            names_es = [
                INGREDIENTS_BY_ID[iid].name_es
                for iid in leftover_ids
                if iid in INGREDIENTS_BY_ID
            ][:5]
            names_en = [
                INGREDIENTS_BY_ID[iid].name_en
                for iid in leftover_ids
                if iid in INGREDIENTS_BY_ID
            ][:5]
            suffix_es = f" (+{len(leftover_ids) - 5} más)" if len(leftover_ids) > 5 else ""
            suffix_en = f" (+{len(leftover_ids) - 5} more)" if len(leftover_ids) > 5 else ""
            tip_es = f"Sobras aprovechadas de la semana anterior ({len(leftover_ids)}): {', '.join(names_es)}{suffix_es}."
            tip_en = f"Leftovers reused from previous week ({len(leftover_ids)}): {', '.join(names_en)}{suffix_en}."
            next_plan = next_plan.model_copy(
                update={
                    "tips": [tip_es] + list(next_plan.tips),
                    "tips_en": [tip_en] + list(next_plan.tips_en),
                }
            )
            self.store.save_plan(next_plan)
        return next_plan

    def get_ingredient_substitutes(
        self, plan_id: str, ingredient_id: str
    ) -> list[SubstituteOption]:
        """Return safe, culinary-similar substitutes for an ingredient in `plan_id`."""
        existing = self.store.get_plan(plan_id)
        if existing is None:
            raise KeyError(f"Plan '{plan_id}' no encontrado")
        if ingredient_id not in INGREDIENTS_BY_ID:
            raise ValueError(f"Ingrediente '{ingredient_id}' no reconocido")

        excluded_ing_ids = resolve_ingredient_ids(existing.request.disliked_ingredients)
        excluded_allergens, extra_allergy_ings = resolve_allergies(existing.request.allergies)
        excluded_ing_ids = excluded_ing_ids | extra_allergy_ings
        active_diets = effective_diet_types(existing.request)
        return get_safe_substitutes(
            ingredient_id=ingredient_id,
            active_diets=active_diets,
            excluded_allergens=excluded_allergens,
            excluded_ing_ids=excluded_ing_ids,
        )

    def substitute_ingredient(
        self, plan_id: str, from_ingredient_id: str, to_ingredient_id: str
    ) -> PlanResponse:
        """Substitute an ingredient across the shopping list, recipes, and dish titles."""
        existing = self.store.get_plan(plan_id)
        if existing is None:
            raise KeyError(f"Plan '{plan_id}' no encontrado")
        if from_ingredient_id not in INGREDIENTS_BY_ID:
            raise ValueError(f"Ingrediente origen '{from_ingredient_id}' no reconocido")
        if to_ingredient_id not in INGREDIENTS_BY_ID:
            raise ValueError(f"Ingrediente sustituto '{to_ingredient_id}' no reconocido")
        if from_ingredient_id == to_ingredient_id:
            return existing

        store_prices = self.price_service.get_store_prices_map(existing.selected_store)
        new_days = substitute_ingredient_in_days(
            days=existing.days,
            from_id=from_ingredient_id,
            to_id=to_ingredient_id,
            store_prices=store_prices,
        )
        updated = self._assemble_plan_response(
            plan_id=existing.plan_id,
            created_at=existing.created_at,
            request=existing.request,
            days=new_days,
            forced_store=existing.selected_store,
            ai_enhanced=existing.ai_enhanced,
        )
        self.store.save_plan(updated)
        return updated


_planner_singleton: DietPlannerService | None = None


def get_planner_service(price_service: Any) -> DietPlannerService:
    global _planner_singleton
    if _planner_singleton is None:
        _planner_singleton = DietPlannerService(price_service=price_service)
    return _planner_singleton
