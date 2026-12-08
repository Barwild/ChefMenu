"""Culinary-similar ingredient substitution and recipe/title rewriting."""
from __future__ import annotations

import re
from typing import Iterable

from app.catalog_ids import INGREDIENTS_BY_ID
from app.planner.recipes_en import translate_culinary_text_en, translate_steps_en
from app.planner.shopping import (
    _convert_amount,
    compute_meal_ingredients_cost_eur,
    format_meal_measure,
)
from app.schemas import (
    MealIngredient,
    PlannedDay,
    PlannedMeal,
    StoreProductPrice,
    SubstituteOption,
)

# Ordered by closest culinary & nutritional similarity so recipes stay faithful.
SIMILAR_SUBSTITUTES: dict[str, tuple[str, ...]] = {
    # Frutas y Verduras
    "platano": ("manzana", "fresas", "arandanos"),
    "manzana": ("platano", "fresas", "arandanos"),
    "arandanos": ("fresas", "frutos_rojos_congelados", "manzana"),
    "fresas": ("arandanos", "frutos_rojos_congelados", "platano"),
    "limon": (),
    "aguacate": ("hummus", "queso_cottage"),
    "tomate": ("tomate_cherry", "pimiento"),
    "tomate_cherry": ("tomate", "pimiento"),
    "cebolla": ("pimiento", "ajo", "calabacin"),
    "ajo": ("cebolla",),
    "patata": ("boniato",),
    "boniato": ("patata", "zanahoria"),
    "zanahoria": ("calabacin", "pimiento", "boniato"),
    "espinacas": ("brocoli", "judias_verdes", "calabacin"),
    "brocoli": ("coliflor", "judias_verdes", "calabacin", "espinacas"),
    "calabacin": ("pimiento", "champinones", "brocoli", "judias_verdes"),
    "pimiento": ("calabacin", "tomate", "cebolla"),
    "pepino": ("lechuga", "tomate"),
    "lechuga": ("espinacas", "pepino", "tomate_cherry"),
    "champinones": ("calabacin", "pimiento", "espinacas"),
    "coliflor": ("brocoli", "calabacin", "judias_verdes"),
    "judias_verdes": ("brocoli", "guisantes_congelados", "calabacin"),
    # Carnes y Pescados
    "pechuga_pollo": ("muslo_pollo", "pavo_picado", "lomo_cerdo", "tofu"),
    "muslo_pollo": ("pechuga_pollo", "pavo_picado", "lomo_cerdo"),
    "pavo_picado": ("ternera_picada", "pechuga_pollo", "lomo_cerdo"),
    "ternera_picada": ("pavo_picado", "lomo_cerdo", "alubias_negras", "lentejas"),
    "lomo_cerdo": ("pechuga_pollo", "muslo_pollo", "pavo_picado"),
    "salmon": ("bacalao", "atun_lata", "pechuga_pollo"),
    "bacalao": ("salmon", "atun_lata", "gambas", "pechuga_pollo"),
    "atun_lata": ("salmon", "bacalao"),
    "gambas": ("bacalao", "salmon", "pechuga_pollo"),
    # Proteína Vegetal
    "tofu": ("garbanzos", "edamame", "queso_feta", "pechuga_pollo"),
    "garbanzos": ("alubias_negras", "lentejas", "edamame", "tofu"),
    "lentejas": ("garbanzos", "alubias_negras", "edamame"),
    "alubias_negras": ("garbanzos", "lentejas", "edamame"),
    "hummus": ("aguacate", "queso_cottage"),
    # Lácteos y Huevos
    "huevos": ("tofu",),
    "leche": ("bebida_avena", "leche_coco"),
    "bebida_avena": ("leche", "leche_coco"),
    "yogur_griego": ("yogur_soja", "queso_cottage"),
    "yogur_soja": ("yogur_griego",),
    "queso_feta": ("queso_cottage", "queso_cheddar", "tofu"),
    "queso_cheddar": ("queso_feta", "queso_cottage"),
    "queso_cottage": ("queso_feta", "yogur_griego", "queso_cheddar"),
    "mantequilla": ("aceite_oliva",),
    # Granos, Pasta y Legumbres
    "arroz_basmati": ("arroz_integral", "quinoa", "cuscus"),
    "arroz_integral": ("arroz_basmati", "quinoa", "cuscus"),
    "pasta_integral": ("pasta_sin_gluten", "quinoa"),
    "pasta_sin_gluten": ("pasta_integral", "quinoa"),
    "quinoa": ("arroz_basmati", "arroz_integral", "cuscus"),
    "cuscus": ("quinoa", "arroz_basmati", "pasta_integral"),
    # Panadería y Cereales
    "avena": ("quinoa",),
    "pan_integral": ("pan_sin_gluten", "tortillas_trigo"),
    "pan_sin_gluten": ("pan_integral",),
    "tortillas_trigo": ("pan_integral", "pan_sin_gluten"),
    # Despensa, Aceites y Salsas
    "aceite_oliva": ("mantequilla",),
    "tomate_triturado": ("tomate", "tomate_cherry"),
    "leche_coco": ("bebida_avena", "leche"),
    "salsa_soja": (),
    "caldo_verduras": (),
    "miel": (),
    "especias_curry": (),
    "aceitunas": ("pepino", "tomate_cherry"),
    "pesto": ("tomate_triturado", "aceite_oliva"),
    # Frutos Secos y Semillas
    "almendras": ("nueces", "semillas_calabaza", "crema_cacahuete"),
    "nueces": ("almendras", "semillas_calabaza", "crema_cacahuete"),
    "crema_cacahuete": ("almendras", "nueces"),
    "semillas_chia": (),
    "semillas_calabaza": ("semillas_chia", "almendras", "nueces"),
    # Congelados
    "guisantes_congelados": ("edamame", "judias_verdes", "brocoli"),
    "frutos_rojos_congelados": ("arandanos", "fresas", "platano"),
    "edamame": ("guisantes_congelados", "garbanzos", "tofu"),
}

_SHORT_NAME_ES: dict[str, str] = {
    "platano": "plátano",
    "manzana": "manzana",
    "arandanos": "arándanos",
    "fresas": "fresas",
    "limon": "limón",
    "aguacate": "aguacate",
    "tomate": "tomate",
    "tomate_cherry": "tomates cherry",
    "cebolla": "cebolla",
    "ajo": "ajo",
    "patata": "patata",
    "boniato": "boniato",
    "zanahoria": "zanahoria",
    "espinacas": "espinacas",
    "brocoli": "brócoli",
    "calabacin": "calabacín",
    "pimiento": "pimiento rojo",
    "pepino": "pepino",
    "lechuga": "lechuga",
    "champinones": "champiñones",
    "coliflor": "coliflor",
    "judias_verdes": "judías verdes",
    "pechuga_pollo": "pollo",
    "muslo_pollo": "muslo de pollo",
    "pavo_picado": "pavo picado",
    "ternera_picada": "ternera picada",
    "lomo_cerdo": "lomo de cerdo",
    "salmon": "salmón",
    "bacalao": "bacalao",
    "atun_lata": "atún",
    "gambas": "gambas",
    "tofu": "tofu",
    "garbanzos": "garbanzos",
    "lentejas": "lentejas",
    "alubias_negras": "alubias negras",
    "hummus": "hummus",
    "huevos": "huevo",
    "leche": "leche",
    "bebida_avena": "bebida de avena",
    "yogur_griego": "yogur griego",
    "yogur_soja": "yogur de soja",
    "queso_feta": "queso feta",
    "queso_cheddar": "queso cheddar",
    "queso_cottage": "queso cottage",
    "mantequilla": "mantequilla",
    "arroz_basmati": "arroz basmati",
    "arroz_integral": "arroz integral",
    "pasta_integral": "pasta integral",
    "pasta_sin_gluten": "pasta sin gluten",
    "quinoa": "quinoa",
    "cuscus": "cuscús",
    "avena": "avena",
    "pan_integral": "pan integral",
    "pan_sin_gluten": "pan sin gluten",
    "tortillas_trigo": "tortillas wrap",
    "aceite_oliva": "aceite de oliva",
    "tomate_triturado": "tomate triturado",
    "leche_coco": "leche de coco",
    "salsa_soja": "salsa de soja",
    "caldo_verduras": "caldo de verduras",
    "miel": "miel",
    "especias_curry": "curry",
    "aceitunas": "aceitunas",
    "pesto": "pesto",
    "almendras": "almendras",
    "nueces": "nueces",
    "crema_cacahuete": "crema de cacahuete",
    "semillas_chia": "semillas de chía",
    "semillas_calabaza": "semillas de calabaza",
    "guisantes_congelados": "guisantes",
    "frutos_rojos_congelados": "frutos rojos",
    "edamame": "edamame",
}

_EXTRA_ALIASES: dict[str, tuple[str, ...]] = {
    "platano": ("plátanos", "plátano", "platanos", "platano"),
    "manzana": ("manzanas", "manzana"),
    "limon": ("limones", "limón", "limon"),
    "tomate": ("tomates", "tomate"),
    "tomate_cherry": ("tomates cherry", "tomate cherry"),
    "patata": ("patatas irlandesas", "patatas", "patata"),
    "zanahoria": ("zanahorias", "zanahoria"),
    "espinacas": ("espinacas frescas", "espinacas"),
    "brocoli": ("brócoli", "brocoli"),
    "calabacin": ("calabacín", "calabacin"),
    "pimiento": ("pimiento rojo", "pimientos", "pimiento"),
    "lechuga": ("mezclum de lechugas", "lechugas", "lechuga"),
    "champinones": ("champiñones", "champinones"),
    "pechuga_pollo": ("pechuga de pollo", "pechugas de pollo", "pollo"),
    "muslo_pollo": ("muslos de pollo", "muslo de pollo"),
    "pavo_picado": ("pavo picado magro", "pavo picado", "pavo"),
    "ternera_picada": ("carne picada de ternera 5%", "carne picada de ternera", "ternera picada", "ternera"),
    "lomo_cerdo": ("lomo de cerdo", "cerdo"),
    "salmon": ("salmón fresco", "salmón", "salmon"),
    "bacalao": ("filetes de bacalao", "bacalao"),
    "atun_lata": ("atún en conserva", "atún", "atun"),
    "gambas": ("gambas peladas", "gambas"),
    "tofu": ("tofu firme", "tofu"),
    "garbanzos": ("garbanzos cocidos", "garbanzos"),
    "lentejas": ("lentejas rojas/pardinas", "lentejas rojas", "lentejas"),
    "hummus": ("hummus clásico", "hummus"),
    "huevos": ("huevos camperos", "huevos", "huevo"),
    "leche": ("leche fresca irlandesa", "leche fresca", "leche"),
    "yogur_griego": ("yogur griego natural", "yogur griego"),
    "yogur_soja": ("yogur vegetal de soja", "yogur de soja"),
    "queso_cheddar": ("queso cheddar irlandés", "queso cheddar", "cheddar"),
    "mantequilla": ("mantequilla irlandesa", "mantequilla"),
    "cuscus": ("cuscús", "cuscus"),
    "avena": ("copos de avena irlandesa", "copos de avena", "avena"),
    "pan_integral": ("pan integral de molde", "pan integral", "tostadas integrales"),
    "tortillas_trigo": ("tortillas wrap integrales", "tortillas wrap", "tortillas", "wrap"),
    "aceite_oliva": ("aceite de oliva virgen extra", "aceite de oliva"),
    "tomate_triturado": ("tomate triturado en lata", "tomate triturado"),
    "leche_coco": ("leche de coco en lata", "leche de coco"),
    "miel": ("miel natural", "miel"),
    "especias_curry": ("curry y especias", "curry"),
    "aceitunas": ("aceitunas sin hueso", "aceitunas"),
    "pesto": ("salsa pesto verde", "salsa pesto", "pesto"),
    "almendras": ("almendras naturales", "almendras"),
    "nueces": ("nueces peladas", "nueces"),
    "crema_cacahuete": ("crema de cacahuete 100%", "crema de cacahuete"),
    "guisantes_congelados": ("guisantes congelados", "guisantes"),
    "frutos_rojos_congelados": ("frutos rojos congelados", "frutos rojos"),
    "edamame": ("edamame congelado", "edamame"),
}


def _short_name(ingredient_id: str) -> str:
    if ingredient_id in _SHORT_NAME_ES:
        return _SHORT_NAME_ES[ingredient_id]
    meta = INGREDIENTS_BY_ID.get(ingredient_id)
    return meta.name_es.lower() if meta else ingredient_id.replace("_", " ")


def _aliases_for(ingredient_id: str) -> list[str]:
    aliases: list[str] = list(_EXTRA_ALIASES.get(ingredient_id, ()))
    meta = INGREDIENTS_BY_ID.get(ingredient_id)
    if meta:
        aliases.append(meta.name_es.lower())
    aliases.append(_short_name(ingredient_id))
    # Longest first so e.g. "tomate triturado" matches before "tomate"
    unique = list(dict.fromkeys(a.strip() for a in aliases if a.strip()))
    unique.sort(key=len, reverse=True)
    return unique


_GRAMMAR: dict[str, tuple[str, str]] = {
    # (gender: "m"|"f", number: "s"|"p") for Spanish article agreement
    "platano": ("m", "s"),
    "manzana": ("f", "s"),
    "arandanos": ("m", "p"),
    "fresas": ("f", "p"),
    "limon": ("m", "s"),
    "aguacate": ("m", "s"),
    "tomate": ("m", "s"),
    "tomate_cherry": ("m", "p"),
    "cebolla": ("f", "s"),
    "ajo": ("m", "s"),
    "patata": ("f", "s"),
    "boniato": ("m", "s"),
    "zanahoria": ("f", "s"),
    "espinacas": ("f", "p"),
    "brocoli": ("m", "s"),
    "calabacin": ("m", "s"),
    "pimiento": ("m", "s"),
    "pepino": ("m", "s"),
    "lechuga": ("f", "s"),
    "champinones": ("m", "p"),
    "coliflor": ("f", "s"),
    "judias_verdes": ("f", "p"),
    "pechuga_pollo": ("m", "s"),
    "muslo_pollo": ("m", "s"),
    "pavo_picado": ("m", "s"),
    "ternera_picada": ("f", "s"),
    "lomo_cerdo": ("m", "s"),
    "salmon": ("m", "s"),
    "bacalao": ("m", "s"),
    "atun_lata": ("m", "s"),
    "gambas": ("f", "p"),
    "tofu": ("m", "s"),
    "garbanzos": ("m", "p"),
    "lentejas": ("f", "p"),
    "alubias_negras": ("f", "p"),
    "hummus": ("m", "s"),
    "huevos": ("m", "s"),
    "leche": ("f", "s"),
    "bebida_avena": ("f", "s"),
    "yogur_griego": ("m", "s"),
    "yogur_soja": ("m", "s"),
    "queso_feta": ("m", "s"),
    "queso_cheddar": ("m", "s"),
    "queso_cottage": ("m", "s"),
    "mantequilla": ("f", "s"),
    "arroz_basmati": ("m", "s"),
    "arroz_integral": ("m", "s"),
    "pasta_integral": ("f", "s"),
    "pasta_sin_gluten": ("f", "s"),
    "quinoa": ("f", "s"),
    "cuscus": ("m", "s"),
    "avena": ("f", "s"),
    "pan_integral": ("m", "s"),
    "pan_sin_gluten": ("m", "s"),
    "tortillas_trigo": ("f", "p"),
    "aceite_oliva": ("m", "s"),
    "tomate_triturado": ("m", "s"),
    "leche_coco": ("f", "s"),
    "salsa_soja": ("f", "s"),
    "caldo_verduras": ("m", "s"),
    "miel": ("f", "s"),
    "especias_curry": ("m", "s"),
    "aceitunas": ("f", "p"),
    "pesto": ("m", "s"),
    "almendras": ("f", "p"),
    "nueces": ("f", "p"),
    "crema_cacahuete": ("f", "s"),
    "semillas_chia": ("f", "p"),
    "semillas_calabaza": ("f", "p"),
    "guisantes_congelados": ("m", "p"),
    "frutos_rojos_congelados": ("m", "p"),
    "edamame": ("m", "s"),
}

_ARTICLE_MAP: dict[str, dict[tuple[str, str], str]] = {
    "el": {("m", "s"): "el", ("f", "s"): "la", ("m", "p"): "los", ("f", "p"): "las"},
    "la": {("m", "s"): "el", ("f", "s"): "la", ("m", "p"): "los", ("f", "p"): "las"},
    "los": {("m", "s"): "el", ("f", "s"): "la", ("m", "p"): "los", ("f", "p"): "las"},
    "las": {("m", "s"): "el", ("f", "s"): "la", ("m", "p"): "los", ("f", "p"): "las"},
    "un": {("m", "s"): "un", ("f", "s"): "una", ("m", "p"): "unos", ("f", "p"): "unas"},
    "una": {("m", "s"): "un", ("f", "s"): "una", ("m", "p"): "unos", ("f", "p"): "unas"},
    "unos": {("m", "s"): "un", ("f", "s"): "una", ("m", "p"): "unos", ("f", "p"): "unas"},
    "unas": {("m", "s"): "un", ("f", "s"): "una", ("m", "p"): "unos", ("f", "p"): "unas"},
    "del": {("m", "s"): "del", ("f", "s"): "de la", ("m", "p"): "de los", ("f", "p"): "de las"},
    "al": {("m", "s"): "al", ("f", "s"): "a la", ("m", "p"): "a los", ("f", "p"): "a las"},
}


def _agree_article(article: str | None, to_id: str) -> str:
    if not article:
        return ""
    gn = _GRAMMAR.get(to_id)
    if not gn:
        return article
    mapped = _ARTICLE_MAP.get(article.lower(), {}).get(gn)
    if not mapped:
        return article
    if article[0].isupper():
        return mapped[0].upper() + mapped[1:]
    return mapped


def replace_ingredient_in_text(text: str, from_id: str, to_id: str) -> tuple[str, bool]:
    """Replace occurrences of `from_id` aliases in `text` with `to_id`'s short Spanish name."""
    target_name = _short_name(to_id)
    aliases = _aliases_for(from_id)
    if not aliases or not text:
        return text, False

    pattern = re.compile(
        r"(?:(?<!\w)(?P<art>el|la|los|las|un|una|unos|unas|del|al)\s+)?(?<!\w)(?P<ing>"
        + "|".join(re.escape(a) for a in aliases)
        + r")(?!\w)",
        flags=re.IGNORECASE,
    )
    matched = False

    def _repl(m: re.Match[str]) -> str:
        nonlocal matched
        matched = True
        art = m.group("art")
        orig = m.group("ing")
        rep_ing = target_name
        if orig and orig[0].isupper() and not art:
            rep_ing = target_name[0].upper() + target_name[1:]
        if art:
            return f"{_agree_article(art, to_id)} {rep_ing}"
        return rep_ing

    updated = pattern.sub(_repl, text)
    return updated, matched


def get_safe_substitutes(
    ingredient_id: str,
    active_diets: Iterable[str],
    excluded_allergens: set[str],
    excluded_ing_ids: set[str],
) -> list[SubstituteOption]:
    """Return culinary-similar substitutes that respect the plan's diet, allergies, and dislikes."""
    if ingredient_id not in INGREDIENTS_BY_ID:
        return []

    diets_list = list(active_diets)

    def _is_safe(cand_id: str) -> bool:
        if cand_id == ingredient_id or cand_id in excluded_ing_ids:
            return False
        meta = INGREDIENTS_BY_ID.get(cand_id)
        if meta is None:
            return False
        if any(d in meta.diet_exclusions for d in diets_list):
            return False
        if excluded_allergens.intersection(meta.allergens):
            return False
        return True

    chosen_ids: list[str] = []
    for cand_id in SIMILAR_SUBSTITUTES.get(ingredient_id, ()):
        if _is_safe(cand_id) and cand_id not in chosen_ids:
            chosen_ids.append(cand_id)

    results: list[SubstituteOption] = []
    for cid in chosen_ids:
        meta = INGREDIENTS_BY_ID[cid]
        results.append(
            SubstituteOption(
                ingredient_id=meta.ingredient_id,
                name=meta.name_es,
                aisle_name=meta.aisle_name,
                default_unit=meta.default_unit,
            )
        )
    return results


def substitute_ingredient_in_days(
    days: list[PlannedDay],
    from_id: str,
    to_id: str,
    store_prices: dict[str, StoreProductPrice],
) -> list[PlannedDay]:
    """Substitute `from_id` -> `to_id` across all meals, updating ingredients, steps, and dish titles."""
    to_meta = INGREDIENTS_BY_ID[to_id]
    to_short = _short_name(to_id)
    updated_days: list[PlannedDay] = []

    for day in days:
        new_meals: list[PlannedMeal] = []
        for meal in day.meals:
            has_from = any(ing.ingredient_id == from_id for ing in meal.ingredients)
            if not has_from:
                new_meals.append(meal)
                continue

            merged_by_id: dict[str, MealIngredient] = {}
            ordered_ids: list[str] = []
            for ing in meal.ingredients:
                if ing.ingredient_id == from_id:
                    conv_id = to_id if (ing.unit != "ud" and to_meta.default_unit == "ud") else from_id
                    converted = _convert_amount(ing.amount, ing.unit, to_meta.default_unit, conv_id)
                    if to_meta.default_unit == "ud":
                        new_amt = max(0.5, round(converted * 4) / 4.0)
                    else:
                        new_amt = max(1.0, round(converted, 2))
                    target_id = to_meta.ingredient_id
                    if target_id in merged_by_id:
                        prev = merged_by_id[target_id]
                        combined = round(prev.amount + new_amt, 2)
                        merged_by_id[target_id] = prev.model_copy(
                            update={
                                "amount": combined,
                                "display_measure": format_meal_measure(combined, to_meta.default_unit),
                            }
                        )
                    else:
                        merged_by_id[target_id] = MealIngredient(
                            ingredient_id=target_id,
                            name=to_meta.name_es,
                            name_en=to_meta.name_en,
                            amount=new_amt,
                            unit=to_meta.default_unit,
                            display_measure=format_meal_measure(new_amt, to_meta.default_unit),
                        )
                        ordered_ids.append(target_id)
                else:
                    if ing.ingredient_id in merged_by_id:
                        prev = merged_by_id[ing.ingredient_id]
                        combined = round(prev.amount + ing.amount, 2)
                        merged_by_id[ing.ingredient_id] = prev.model_copy(
                            update={
                                "amount": combined,
                                "display_measure": format_meal_measure(combined, prev.unit),
                            }
                        )
                    else:
                        merged_by_id[ing.ingredient_id] = ing
                        ordered_ids.append(ing.ingredient_id)

            new_ingredients = [merged_by_id[iid] for iid in ordered_ids]
            new_title, title_matched = replace_ingredient_in_text(meal.title, from_id, to_id)
            if not title_matched:
                new_title = f"{meal.title} (con {to_short})"

            new_steps = [
                replace_ingredient_in_text(step, from_id, to_id)[0] for step in meal.steps
            ]
            new_cost = compute_meal_ingredients_cost_eur(new_ingredients, store_prices)

            new_meals.append(
                meal.model_copy(
                    update={
                        "title": new_title,
                        "title_en": translate_culinary_text_en(new_title),
                        "ingredients": new_ingredients,
                        "steps": new_steps,
                        "steps_en": translate_steps_en(new_steps),
                        "estimated_cost_eur": new_cost,
                    }
                )
            )

        updated_days.append(
            day.model_copy(
                update={
                    "meals": new_meals,
                    "total_cost_eur": round(sum(m.estimated_cost_eur for m in new_meals), 2),
                }
            )
        )

    return updated_days
