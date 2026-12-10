"""Shopping list aggregator and multi-supermarket basket comparator across Europe."""
from __future__ import annotations

import math
import re
import unicodedata
from typing import Any, Literal

from app.catalog_ids import AISLES, CANONICAL_INGREDIENTS, INGREDIENTS_BY_ID
from app.planner.recipes import RecipeDef
from app.prices.catalog_data import COUNTRIES_META, STORE_META_SPECS
from app.schemas import (
    CountryCode,
    MealIngredient,
    PlannedDay,
    PriceSource,
    ShoppingAisle,
    ShoppingItem,
    ShoppingList,
    StoreComparisonItem,
    StoreId,
    StoreInfo,
    StoreProductPrice,
)

ALL_STORE_IDS: tuple[StoreId, ...] = COUNTRIES_META["IE"].store_ids


def get_country_store_ids(country: CountryCode = "IE") -> tuple[StoreId, ...]:
    """Return canonical supermarket IDs belonging to the given country."""
    return COUNTRIES_META[country].store_ids

# Common Spanish & English umbrella keywords -> canonical ingredient IDs
_TERM_SYNONYMS: dict[str, tuple[str, ...]] = {
    "pollo": ("pechuga_pollo", "muslo_pollo"),
    "chicken": ("pechuga_pollo", "muslo_pollo"),
    "pavo": ("pavo_picado", "pavo_lonchas"),
    "turkey": ("pavo_picado", "pavo_lonchas"),
    "ternera": ("ternera_picada",),
    "carne picada": ("ternera_picada", "pavo_picado"),
    "beef": ("ternera_picada",),
    "cerdo": ("lomo_cerdo",),
    "pork": ("lomo_cerdo",),
    "carne": ("pechuga_pollo", "muslo_pollo", "pavo_picado", "ternera_picada", "lomo_cerdo"),
    "meat": ("pechuga_pollo", "muslo_pollo", "pavo_picado", "ternera_picada", "lomo_cerdo"),
    "pescado": ("salmon", "bacalao", "atun_lata"),
    "fish": ("salmon", "bacalao", "atun_lata"),
    "marisco": ("gambas",),
    "shellfish": ("gambas",),
    "prawns": ("gambas",),
    "shrimp": ("gambas",),
    "atun": ("atun_lata",),
    "tuna": ("atun_lata",),
    "queso": ("queso_feta", "queso_cheddar", "queso_cottage"),
    "cheese": ("queso_feta", "queso_cheddar", "queso_cottage"),
    "feta": ("queso_feta",),
    "cheddar": ("queso_cheddar",),
    "cottage": ("queso_cottage",),
    "yogur": ("yogur_griego", "yogur_soja"),
    "yogurt": ("yogur_griego", "yogur_soja"),
    "huevo": ("huevos",),
    "egg": ("huevos",),
    "eggs": ("huevos",),
    "arroz": ("arroz_basmati", "arroz_integral"),
    "rice": ("arroz_basmati", "arroz_integral"),
    "pasta": ("pasta_integral", "pasta_sin_gluten"),
    "pan": ("pan_integral", "pan_sin_gluten"),
    "bread": ("pan_integral", "pan_sin_gluten"),
    "tomate": ("tomate", "tomate_cherry", "tomate_triturado"),
    "tomato": ("tomate", "tomate_cherry", "tomate_triturado"),
    "tomatoes": ("tomate", "tomate_cherry", "tomate_triturado"),
    "frutos secos": ("almendras", "nueces", "crema_cacahuete", "pesto"),
    "nuts": ("almendras", "nueces", "crema_cacahuete", "pesto"),
    "cacahuete": ("crema_cacahuete",),
    "peanut": ("crema_cacahuete",),
    "peanuts": ("crema_cacahuete",),
    "soja": ("tofu", "yogur_soja", "salsa_soja", "edamame"),
    "soy": ("tofu", "yogur_soja", "salsa_soja", "edamame"),
    "lacteos": ("leche", "yogur_griego", "queso_feta", "queso_cheddar", "queso_cottage", "mantequilla", "pesto"),
    "dairy": ("leche", "yogur_griego", "queso_feta", "queso_cheddar", "queso_cottage", "mantequilla", "pesto"),
    "champinon": ("champinones",),
    "setas": ("champinones",),
    "mushroom": ("champinones",),
    "mushrooms": ("champinones",),
    "guisantes": ("guisantes_congelados",),
    "peas": ("guisantes_congelados",),
    "frutos rojos": ("frutos_rojos_congelados", "arandanos", "fresas"),
    "berries": ("frutos_rojos_congelados", "arandanos", "fresas"),
    "aceite": ("aceite_oliva",),
    "olive oil": ("aceite_oliva",),
    "sal": (),
    "pimienta": (),
    "agua": (),
}

# Approximate grams per single unit for safe cross-unit fallback
_APPROX_GRAMS_PER_UD: dict[str, float] = {
    "platano": 120.0,
    "manzana": 160.0,
    "limon": 90.0,
    "aguacate": 170.0,
    "ajo": 50.0,
    "pepino": 300.0,
    "huevos": 60.0,
    "tortillas_trigo": 60.0,
    "caldo_verduras": 10.0,
}


def normalize_text(value: str) -> str:
    """Lowercase, strip Spanish accents, and collapse whitespace."""
    if not value:
        return ""
    decomposed = unicodedata.normalize("NFKD", value)
    ascii_only = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    cleaned = re.sub(r"[^a-z0-9\s_]+", " ", ascii_only.lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def _singularize(word: str) -> str:
    if len(word) > 4 and word.endswith("es"):
        return word[:-2]
    if len(word) > 3 and word.endswith("s"):
        return word[:-1]
    return word


def resolve_ingredient_ids(terms: list[str]) -> set[str]:
    """Resolve user-supplied ingredient IDs or ES/EN names to canonical ingredient_ids."""
    matched: set[str] = set()
    for raw in terms:
        norm = normalize_text(raw)
        if not norm:
            continue
        underscored = norm.replace(" ", "_")

        # 1. Exact canonical ingredient_id match (e.g. "leche" stays "leche", not "leche_coco")
        if underscored in INGREDIENTS_BY_ID:
            matched.add(underscored)
            continue

        # 2. Synonym table match (space-normalized or singularized)
        space_norm = norm.replace("_", " ")
        if space_norm in _TERM_SYNONYMS:
            matched.update(_TERM_SYNONYMS[space_norm])
            continue
        sing = _singularize(space_norm)
        if sing in _TERM_SYNONYMS:
            matched.update(_TERM_SYNONYMS[sing])
            continue

        # 3. Exact or word-boundary match against Spanish/English catalog names
        for meta in CANONICAL_INGREDIENTS:
            es_norm = normalize_text(meta.name_es)
            en_norm = normalize_text(meta.name_en)
            id_words = meta.ingredient_id.replace("_", " ")
            if space_norm in (es_norm, en_norm, id_words):
                matched.add(meta.ingredient_id)
                continue
            es_tokens = {_singularize(t) for t in es_norm.split()}
            en_tokens = {_singularize(t) for t in en_norm.split()}
            query_tokens = {_singularize(t) for t in space_norm.split()}
            if query_tokens and (
                query_tokens.issubset(es_tokens) or query_tokens.issubset(en_tokens)
            ):
                matched.add(meta.ingredient_id)

    return matched


def _trim_float(value: float, decimals: int = 2) -> str:
    text = f"{value:.{decimals}f}"
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return text


def format_meal_measure(amount: float, unit: Literal["g", "ml", "ud"]) -> str:
    """Concise Spanish measure for recipe ingredients & leftover notes."""
    if unit == "g":
        if amount >= 1000:
            return f"{_trim_float(amount / 1000.0, 2)} kg"
        return f"{max(1, round(amount))} g"
    if unit == "ml":
        if amount >= 1000:
            return f"{_trim_float(amount / 1000.0, 2)} L"
        return f"{max(1, round(amount))} ml"
    # unit == "ud"
    rounded = round(amount * 4) / 4.0
    if abs(rounded - round(rounded)) < 1e-6:
        count = int(round(rounded))
        return "1 ud" if count == 1 else f"{count} uds"
    return f"{_trim_float(rounded, 2)} ud" if rounded < 1.5 else f"{_trim_float(rounded, 2)} uds"


def format_shopping_measure(
    amount: float,
    unit: Literal["g", "ml", "ud"],
    ingredient_id: str,
) -> str:
    """Friendly Spanish quantity display for shopping list rows."""
    base = format_meal_measure(amount, unit)
    if unit == "g" and ingredient_id in ("platano", "manzana"):
        approx_ud = max(1, round(amount / _APPROX_GRAMS_PER_UD[ingredient_id]))
        suffix = "ud" if approx_ud == 1 else "uds"
        return f"{base} (aprox. {approx_ud} {suffix})"
    return base


def effective_pack_price(price: StoreProductPrice) -> float:
    """Return active pack price (promo/loyalty price if lower than base price)."""
    if price.promo_price_eur is not None and 0 < price.promo_price_eur < price.price_eur:
        return float(price.promo_price_eur)
    return float(price.price_eur)


def _convert_amount(
    amount: float,
    from_unit: Literal["g", "ml", "ud"],
    to_unit: Literal["g", "ml", "ud"],
    ingredient_id: str,
) -> float:
    if from_unit == to_unit:
        return amount
    if {from_unit, to_unit} == {"g", "ml"}:
        return amount
    grams_per_ud = _APPROX_GRAMS_PER_UD.get(ingredient_id, 100.0)
    if from_unit == "g" and to_unit == "ud":
        return amount / grams_per_ud
    if from_unit == "ud" and to_unit == "g":
        return amount * grams_per_ud
    if from_unit == "ml" and to_unit == "ud":
        return amount / grams_per_ud
    if from_unit == "ud" and to_unit == "ml":
        return amount * grams_per_ud
    return amount


def compute_recipe_cost_eur(
    recipe: RecipeDef,
    servings: float,
    store_prices: dict[str, StoreProductPrice],
) -> float:
    """Proportional recipe ingredient cost for `servings` at the given supermarket."""
    total = 0.0
    for ing in recipe.ingredients:
        price = store_prices.get(ing.ingredient_id)
        if price is None or price.pack_size <= 0:
            continue
        needed = _convert_amount(ing.amount * servings, ing.unit, price.pack_unit, ing.ingredient_id)
        unit_cost = effective_pack_price(price) / price.pack_size
        total += needed * unit_cost
    return round(total, 2)


def compute_meal_ingredients_cost_eur(
    ingredients: list[MealIngredient],
    store_prices: dict[str, StoreProductPrice],
) -> float:
    """Proportional cost of already-scaled MealIngredient items at the given supermarket."""
    total = 0.0
    for ing in ingredients:
        price = store_prices.get(ing.ingredient_id)
        if price is None or price.pack_size <= 0:
            continue
        needed = _convert_amount(ing.amount, ing.unit, price.pack_unit, ing.ingredient_id)
        unit_cost = effective_pack_price(price) / price.pack_size
        total += needed * unit_cost
    return round(total, 2)


def aggregate_plan_ingredients(days: list[PlannedDay]) -> dict[str, dict[str, Any]]:
    """Aggregate exact ingredient amounts and meal references across the whole plan."""
    totals: dict[str, dict[str, Any]] = {}
    for day in days:
        for meal in day.meals:
            for ing in meal.ingredients:
                entry = totals.get(ing.ingredient_id)
                if entry is None:
                    totals[ing.ingredient_id] = {
                        "ingredient_id": ing.ingredient_id,
                        "amount": float(ing.amount),
                        "unit": ing.unit,
                        "used_in_meals": [meal.title],
                    }
                else:
                    entry["amount"] += float(ing.amount)
                    if meal.title not in entry["used_in_meals"]:
                        entry["used_in_meals"].append(meal.title)
    return totals


def _aggregate_freshness(sources: list[PriceSource]) -> PriceSource:
    if any(s == "live" for s in sources):
        return "live"
    if any(s == "cached" for s in sources):
        return "cached"
    return "reference"


def build_shopping_list(
    days: list[PlannedDay],
    store_id: StoreId,
    price_service: Any,
    pantry_items: list[str] | None = None,
    store_info_map: dict[StoreId, StoreInfo] | None = None,
) -> ShoppingList:
    """Build an aisle-grouped, pack-rounded shopping list for one European supermarket."""
    if store_info_map is None or store_id not in store_info_map:
        store_cc = STORE_META_SPECS[store_id].country_code if store_id in STORE_META_SPECS else "IE"
        fetched = {s.store_id: s for s in price_service.get_stores(country=store_cc)}
        store_info_map = {**(store_info_map or {}), **fetched}
    store_info = store_info_map[store_id]
    store_prices: dict[str, StoreProductPrice] = price_service.get_store_prices_map(store_id)
    pantry_ids = resolve_ingredient_ids(pantry_items or [])
    aggregated = aggregate_plan_ingredients(days)

    aisle_buckets: dict[str, list[ShoppingItem]] = {aisle_id: [] for aisle_id in AISLES}
    sources: list[PriceSource] = []

    for ing_id, agg in aggregated.items():
        meta = INGREDIENTS_BY_ID[ing_id]
        price = store_prices.get(ing_id) or price_service.get_price(ing_id, store_id)
        sources.append(price.source)

        needed_raw = float(agg["amount"])
        needed_unit: Literal["g", "ml", "ud"] = agg["unit"]
        needed_in_pack_unit = _convert_amount(needed_raw, needed_unit, price.pack_unit, ing_id)
        pack_size = max(price.pack_size, 0.01)
        packs_to_buy = max(1, math.ceil((needed_in_pack_unit - 1e-9) / pack_size))

        pack_price = round(effective_pack_price(price), 2)
        line_total = round(packs_to_buy * pack_price, 2)

        bought_amount = packs_to_buy * pack_size
        utilization_pct = min(100, max(1, round((needed_in_pack_unit / bought_amount) * 100)))
        leftover_amount = max(0.0, bought_amount - needed_in_pack_unit)
        if leftover_amount <= 0.01 * bought_amount:
            leftover_note = "Aprovechamiento 100% · envase exacto"
        else:
            leftover_str = format_meal_measure(leftover_amount, price.pack_unit)
            leftover_note = f"Aprovechamiento {utilization_pct}% · sobra ~{leftover_str}"

        in_pantry = ing_id in pantry_ids
        item = ShoppingItem(
            ingredient_id=ing_id,
            name=meta.name_es,
            name_en=meta.name_en,
            needed_amount=round(needed_raw, 2),
            needed_unit=needed_unit,
            needed_display=format_shopping_measure(needed_raw, needed_unit, ing_id),
            pack_name=price.product_name,
            pack_size=price.pack_size,
            pack_unit=price.pack_unit,
            packs_to_buy=packs_to_buy,
            pack_price_eur=pack_price,
            line_total_eur=line_total,
            unit_price_label=price.unit_price_label,
            leftover_note=leftover_note,
            in_pantry=in_pantry,
            price_source=price.source,
            loyalty_note=price.loyalty_label,
            used_in_meals=agg["used_in_meals"],
        )
        aisle_buckets.setdefault(meta.aisle_id, []).append(item)

    aisles: list[ShoppingAisle] = []
    total_eur = 0.0
    pantry_savings_eur = 0.0
    total_items = 0

    for aisle_id, aisle_name in AISLES.items():
        items = aisle_buckets.get(aisle_id, [])
        if not items:
            continue
        items.sort(key=lambda x: (x.in_pantry, x.name))
        subtotal = round(sum(i.line_total_eur for i in items if not i.in_pantry), 2)
        pantry_savings_eur += sum(i.line_total_eur for i in items if i.in_pantry)
        total_eur += subtotal
        total_items += len(items)
        aisles.append(
            ShoppingAisle(
                aisle_id=aisle_id,
                aisle_name=aisle_name,
                subtotal_eur=subtotal,
                items=items,
            )
        )

    return ShoppingList(
        store_id=store_id,
        store_name=store_info.name,
        country_code=store_info.country_code,
        currency_symbol=store_info.currency_symbol,
        total_eur=round(total_eur, 2),
        pantry_savings_eur=round(pantry_savings_eur, 2),
        total_items=total_items,
        price_freshness=_aggregate_freshness(sources),
        aisles=aisles,
    )


def build_store_comparison(
    days: list[PlannedDay],
    price_service: Any,
    pantry_items: list[str] | None,
    budget_eur: float,
    country: CountryCode = "IE",
) -> tuple[list[StoreComparisonItem], dict[StoreId, ShoppingList]]:
    """Compute and rank shopping basket costs across all supermarkets of `country`."""
    store_infos = price_service.get_stores(country=country)
    store_info_map: dict[StoreId, StoreInfo] = {s.store_id: s for s in store_infos}
    country_store_ids = [s.store_id for s in store_infos]

    lists_by_store: dict[StoreId, ShoppingList] = {}
    for sid in country_store_ids:
        lists_by_store[sid] = build_shopping_list(
            days=days,
            store_id=sid,
            price_service=price_service,
            pantry_items=pantry_items,
            store_info_map=store_info_map,
        )

    ordered_stores = sorted(
        country_store_ids,
        key=lambda sid: (lists_by_store[sid].total_eur, sid),
    )
    max_total = max(lists_by_store[sid].total_eur for sid in ordered_stores)

    comparison: list[StoreComparisonItem] = []
    for idx, sid in enumerate(ordered_stores):
        slist = lists_by_store[sid]
        info = store_info_map[sid]
        comparison.append(
            StoreComparisonItem(
                store_id=sid,
                store_name=info.name,
                brand_color=info.brand_color,
                total_eur=slist.total_eur,
                savings_vs_most_expensive_eur=round(max_total - slist.total_eur, 2),
                within_budget=slist.total_eur <= budget_eur + 1e-6,
                is_cheapest=(idx == 0),
                matched_items=slist.total_items,
                total_items=slist.total_items,
                price_freshness=slist.price_freshness,
                loyalty_tip=info.loyalty_tip,
            )
        )

    return comparison, lists_by_store
