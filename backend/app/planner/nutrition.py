"""Canonical nutritional values (kcal, protein_g, carbs_g, fat_g) and WHO/OMS macro helpers."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable


@dataclass(frozen=True)
class IngredientNutrition:
    """Macros per 100 g / 100 ml, or per 1 ud when unit == 'ud'."""

    kcal: float
    protein_g: float
    carbs_g: float
    fat_g: float


# Standard USDA / BEDCA nutritional values per 100g, 100ml, or 1 ud (for unit=='ud')
INGREDIENT_NUTRITION: dict[str, IngredientNutrition] = {
    # Frutas y Verduras
    "platano": IngredientNutrition(89.0, 1.1, 22.8, 0.3),
    "manzana": IngredientNutrition(52.0, 0.3, 13.8, 0.2),
    "arandanos": IngredientNutrition(57.0, 0.7, 14.5, 0.3),
    "fresas": IngredientNutrition(32.0, 0.7, 7.7, 0.3),
    "limon": IngredientNutrition(18.0, 0.7, 5.5, 0.2),  # 1 ud (~60g edible)
    "aguacate": IngredientNutrition(240.0, 3.0, 12.8, 22.0),  # 1 ud (~150g edible)
    "tomate": IngredientNutrition(18.0, 0.9, 3.9, 0.2),
    "tomate_cherry": IngredientNutrition(18.0, 0.9, 3.9, 0.2),
    "cebolla": IngredientNutrition(40.0, 1.1, 9.3, 0.1),
    "ajo": IngredientNutrition(5.0, 0.2, 1.0, 0.0),  # 1 diente/ud
    "patata": IngredientNutrition(77.0, 2.0, 17.5, 0.1),
    "boniato": IngredientNutrition(86.0, 1.6, 20.1, 0.1),
    "zanahoria": IngredientNutrition(41.0, 0.9, 9.6, 0.2),
    "espinacas": IngredientNutrition(23.0, 2.9, 3.6, 0.4),
    "brocoli": IngredientNutrition(34.0, 2.8, 6.6, 0.4),
    "calabacin": IngredientNutrition(17.0, 1.2, 3.1, 0.3),
    "pimiento": IngredientNutrition(31.0, 1.0, 6.0, 0.3),
    "pepino": IngredientNutrition(30.0, 1.3, 7.2, 0.2),  # 1 ud (~200g)
    "lechuga": IngredientNutrition(15.0, 1.4, 2.9, 0.2),
    "champinones": IngredientNutrition(22.0, 3.1, 3.3, 0.3),
    "coliflor": IngredientNutrition(25.0, 1.9, 5.0, 0.3),
    "judias_verdes": IngredientNutrition(31.0, 1.8, 7.0, 0.2),
    # Carnes y Pescados
    "pechuga_pollo": IngredientNutrition(120.0, 22.5, 0.0, 2.6),
    "muslo_pollo": IngredientNutrition(177.0, 19.7, 0.0, 10.2),
    "pavo_picado": IngredientNutrition(115.0, 22.0, 0.0, 2.5),
    "ternera_picada": IngredientNutrition(137.0, 21.4, 0.0, 5.0),
    "lomo_cerdo": IngredientNutrition(143.0, 21.0, 0.0, 6.0),
    "salmon": IngredientNutrition(208.0, 20.4, 0.0, 13.4),
    "bacalao": IngredientNutrition(82.0, 17.8, 0.0, 0.7),
    "atun_lata": IngredientNutrition(116.0, 25.5, 0.0, 0.8),
    "gambas": IngredientNutrition(85.0, 18.0, 0.9, 0.8),
    "pavo_lonchas": IngredientNutrition(104.0, 21.0, 1.5, 1.5),
    # Proteína Vegetal
    "tofu": IngredientNutrition(144.0, 15.8, 2.8, 8.7),
    "garbanzos": IngredientNutrition(139.0, 7.3, 22.5, 2.1),
    "lentejas": IngredientNutrition(116.0, 9.0, 20.1, 0.4),
    "alubias_negras": IngredientNutrition(132.0, 8.9, 23.7, 0.5),
    "alubias_rojas": IngredientNutrition(127.0, 8.7, 22.8, 0.5),
    "hummus": IngredientNutrition(166.0, 7.9, 14.3, 9.6),
    # Lácteos y Huevos
    "huevos": IngredientNutrition(72.0, 6.3, 0.4, 4.8),  # 1 huevo M/L (~50g)
    "leche": IngredientNutrition(47.0, 3.4, 4.8, 1.6),
    "bebida_avena": IngredientNutrition(45.0, 1.0, 7.0, 1.5),
    "yogur_griego": IngredientNutrition(97.0, 9.0, 3.6, 5.0),
    "yogur_soja": IngredientNutrition(50.0, 4.0, 2.5, 2.3),
    "queso_feta": IngredientNutrition(264.0, 14.2, 4.1, 21.3),
    "queso_cheddar": IngredientNutrition(403.0, 24.9, 1.3, 33.1),
    "queso_cottage": IngredientNutrition(98.0, 11.1, 3.4, 4.3),
    "mozzarella": IngredientNutrition(280.0, 22.0, 2.2, 20.0),
    "mantequilla": IngredientNutrition(717.0, 0.9, 0.1, 81.1),
    # Granos, Pasta y Legumbres
    "arroz_basmati": IngredientNutrition(350.0, 7.5, 78.0, 0.6),
    "arroz_integral": IngredientNutrition(362.0, 7.5, 76.0, 2.7),
    "pasta_integral": IngredientNutrition(348.0, 13.0, 71.0, 2.5),
    "pasta_sin_gluten": IngredientNutrition(355.0, 7.5, 78.0, 1.5),
    "quinoa": IngredientNutrition(368.0, 14.1, 64.2, 6.1),
    "cuscus": IngredientNutrition(376.0, 12.8, 77.4, 0.6),
    # Panadería y Cereales
    "avena": IngredientNutrition(379.0, 13.2, 67.7, 6.5),
    "pan_integral": IngredientNutrition(247.0, 10.5, 43.0, 3.4),
    "pan_sin_gluten": IngredientNutrition(240.0, 4.0, 46.0, 4.0),
    "tortillas_trigo": IngredientNutrition(180.0, 5.0, 30.0, 4.0),  # 1 tortilla (~60g)
    "tortitas_maiz": IngredientNutrition(387.0, 7.5, 81.0, 3.0),
    # Despensa, Aceites y Salsas
    "aceite_oliva": IngredientNutrition(884.0, 0.0, 0.0, 100.0),
    "tomate_triturado": IngredientNutrition(24.0, 1.2, 4.5, 0.2),
    "leche_coco": IngredientNutrition(190.0, 2.0, 3.0, 19.0),
    "salsa_soja": IngredientNutrition(53.0, 8.1, 4.9, 0.6),
    "caldo_verduras": IngredientNutrition(12.0, 0.4, 2.0, 0.2),  # 1 pastilla/ud
    "miel": IngredientNutrition(304.0, 0.3, 82.4, 0.0),
    "especias_curry": IngredientNutrition(325.0, 14.0, 56.0, 14.0),
    "aceitunas": IngredientNutrition(115.0, 0.8, 6.3, 10.7),
    "pesto": IngredientNutrition(400.0, 5.0, 6.0, 40.0),
    # Frutos Secos y Semillas
    "almendras": IngredientNutrition(579.0, 21.2, 21.6, 49.9),
    "nueces": IngredientNutrition(654.0, 15.2, 13.7, 65.2),
    "crema_cacahuete": IngredientNutrition(588.0, 25.1, 20.0, 50.4),
    "semillas_chia": IngredientNutrition(486.0, 16.5, 42.1, 30.7),
    "semillas_calabaza": IngredientNutrition(559.0, 30.2, 10.7, 49.1),
    # Congelados
    "guisantes_congelados": IngredientNutrition(81.0, 5.4, 14.5, 0.4),
    "frutos_rojos_congelados": IngredientNutrition(45.0, 0.8, 10.0, 0.3),
    "edamame": IngredientNutrition(121.0, 11.9, 8.9, 5.2),
}

# Realistic per-person maximum discrete egg count per meal slot
MAX_EGGS_PER_PERSON_BY_SLOT: dict[str, int] = {
    "desayuno": 2,
    "comida": 3,
    "cena": 3,
    "snack": 1,
}

# WHO / OMS adult macronutrient energy distribution targets (% of total kcal):
# - Carbohydrates: 45-65% (WHO/FAO 55-75%, target ~55%)
# - Protein: 10-15% (up to ~18% in balanced mixed menus; 18-24% for muscle/high-protein)
# - Total Fat: 15-30% (strictly <=30%, target ~27%)
WHO_MACRO_TARGETS: dict[str, tuple[float, float, float]] = {
    # (protein_pct, carbs_pct, fat_pct)
    "standard": (0.15, 0.56, 0.29),
    "alta_proteina": (0.22, 0.50, 0.28),
}


def compute_ingredients_macros(
    ingredients: Iterable[tuple[str, float, str]],
) -> tuple[int, int, int, int]:
    """Return (kcal, protein_g, carbs_g, fat_g) summed from (ingredient_id, amount, unit)."""
    kcal = 0.0
    protein = 0.0
    carbs = 0.0
    fat = 0.0
    for ing_id, amount, unit in ingredients:
        nut = INGREDIENT_NUTRITION.get(ing_id)
        if nut is None:
            continue
        mult = amount if unit == "ud" else (amount / 100.0)
        kcal += nut.kcal * mult
        protein += nut.protein_g * mult
        carbs += nut.carbs_g * mult
        fat += nut.fat_g * mult
    return (
        max(1, round(kcal)),
        max(0, round(protein)),
        max(0, round(carbs)),
        max(0, round(fat)),
    )


def macro_percentages(protein_g: float, carbs_g: float, fat_g: float) -> tuple[float, float, float]:
    """Return (protein_pct, carbs_pct, fat_pct) as fractions summing to ~1.0."""
    total_kcal = max(1.0, 4.0 * protein_g + 4.0 * carbs_g + 9.0 * fat_g)
    return (
        (4.0 * protein_g) / total_kcal,
        (4.0 * carbs_g) / total_kcal,
        (9.0 * fat_g) / total_kcal,
    )
