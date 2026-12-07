"""Canonical ingredient registry shared by the Ireland Price Engine and Meal Planner.

Every ingredient_id defined here MUST have prices across all 5 Irish supermarkets
(tesco, dunnes, supervalu, aldi, lidl) in app.prices, and all recipes in app.planner
MUST only reference ingredient_ids listed here.
"""
from __future__ import annotations

from app.schemas import IngredientMeta

AISLES: dict[str, str] = {
    "frutas_verduras": "Frutas y Verduras",
    "carnes_pescados": "Carnes y Pescados",
    "proteina_vegetal": "Proteína Vegetal",
    "lacteos_huevos": "Lácteos y Huevos",
    "granos_pasta": "Arroz, Pasta y Legumbres",
    "panaderia": "Panadería y Cereales",
    "despensa": "Despensa, Aceites y Salsas",
    "frutos_semillas": "Frutos Secos y Semillas",
    "congelados": "Congelados",
}

CANONICAL_INGREDIENTS: list[IngredientMeta] = [
    # Frutas y Verduras
    IngredientMeta(ingredient_id="platano", name_es="Plátanos", name_en="Bananas", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="manzana", name_es="Manzanas", name_en="Apples", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="arandanos", name_es="Arándanos", name_en="Blueberries", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="fresas", name_es="Fresas", name_en="Strawberries", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="limon", name_es="Limones", name_en="Lemons", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="ud"),
    IngredientMeta(ingredient_id="aguacate", name_es="Aguacate", name_en="Avocado", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="ud"),
    IngredientMeta(ingredient_id="tomate", name_es="Tomates", name_en="Tomatoes", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="tomate_cherry", name_es="Tomates cherry", name_en="Cherry tomatoes", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="cebolla", name_es="Cebolla", name_en="Brown onions", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="ajo", name_es="Ajo", name_en="Garlic", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="ud", pantry_staple=True),
    IngredientMeta(ingredient_id="patata", name_es="Patatas irlandesas", name_en="Irish potatoes", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="boniato", name_es="Boniato", name_en="Sweet potatoes", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="zanahoria", name_es="Zanahorias", name_en="Carrots", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="espinacas", name_es="Espinacas frescas", name_en="Baby spinach", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="brocoli", name_es="Brócoli", name_en="Broccoli", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="calabacin", name_es="Calabacín", name_en="Courgette", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="pimiento", name_es="Pimiento rojo", name_en="Red peppers", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="pepino", name_es="Pepino", name_en="Cucumber", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="ud"),
    IngredientMeta(ingredient_id="lechuga", name_es="Mezclum de lechugas", name_en="Mixed salad leaves", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="champinones", name_es="Champiñones", name_en="Chestnut mushrooms", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="coliflor", name_es="Coliflor", name_en="Cauliflower", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),
    IngredientMeta(ingredient_id="judias_verdes", name_es="Judías verdes", name_en="Green beans", aisle_id="frutas_verduras", aisle_name=AISLES["frutas_verduras"], default_unit="g"),

    # Carnes y Pescados
    IngredientMeta(ingredient_id="pechuga_pollo", name_es="Pechuga de pollo", name_en="Irish chicken breast fillets", aisle_id="carnes_pescados", aisle_name=AISLES["carnes_pescados"], default_unit="g", diet_exclusions=["vegetariana", "vegana"]),
    IngredientMeta(ingredient_id="muslo_pollo", name_es="Muslos de pollo", name_en="Irish chicken thighs", aisle_id="carnes_pescados", aisle_name=AISLES["carnes_pescados"], default_unit="g", diet_exclusions=["vegetariana", "vegana"]),
    IngredientMeta(ingredient_id="pavo_picado", name_es="Pavo picado magro", name_en="Lean turkey mince", aisle_id="carnes_pescados", aisle_name=AISLES["carnes_pescados"], default_unit="g", diet_exclusions=["vegetariana", "vegana"]),
    IngredientMeta(ingredient_id="ternera_picada", name_es="Carne picada de ternera 5%", name_en="Irish lean beef mince 5%", aisle_id="carnes_pescados", aisle_name=AISLES["carnes_pescados"], default_unit="g", diet_exclusions=["vegetariana", "vegana"]),
    IngredientMeta(ingredient_id="lomo_cerdo", name_es="Lomo de cerdo", name_en="Irish pork loin steaks", aisle_id="carnes_pescados", aisle_name=AISLES["carnes_pescados"], default_unit="g", diet_exclusions=["vegetariana", "vegana"]),
    IngredientMeta(ingredient_id="salmon", name_es="Salmón fresco", name_en="Irish salmon darnes", aisle_id="carnes_pescados", aisle_name=AISLES["carnes_pescados"], default_unit="g", allergens=["pescado"], diet_exclusions=["vegetariana", "vegana"]),
    IngredientMeta(ingredient_id="bacalao", name_es="Filetes de bacalao", name_en="Cod fillets", aisle_id="carnes_pescados", aisle_name=AISLES["carnes_pescados"], default_unit="g", allergens=["pescado"], diet_exclusions=["vegetariana", "vegana"]),
    IngredientMeta(ingredient_id="atun_lata", name_es="Atún en conserva", name_en="Tuna chunks in brine", aisle_id="carnes_pescados", aisle_name=AISLES["carnes_pescados"], default_unit="g", allergens=["pescado"], diet_exclusions=["vegetariana", "vegana"]),
    IngredientMeta(ingredient_id="gambas", name_es="Gambas peladas", name_en="King prawns", aisle_id="carnes_pescados", aisle_name=AISLES["carnes_pescados"], default_unit="g", allergens=["marisco"], diet_exclusions=["vegetariana", "vegana"]),

    # Proteína Vegetal
    IngredientMeta(ingredient_id="tofu", name_es="Tofu firme", name_en="Firm tofu", aisle_id="proteina_vegetal", aisle_name=AISLES["proteina_vegetal"], default_unit="g", allergens=["soja"]),
    IngredientMeta(ingredient_id="garbanzos", name_es="Garbanzos cocidos", name_en="Chickpeas in water", aisle_id="proteina_vegetal", aisle_name=AISLES["proteina_vegetal"], default_unit="g"),
    IngredientMeta(ingredient_id="lentejas", name_es="Lentejas rojas/pardinas", name_en="Red split lentils", aisle_id="proteina_vegetal", aisle_name=AISLES["proteina_vegetal"], default_unit="g"),
    IngredientMeta(ingredient_id="alubias_negras", name_es="Alubias negras", name_en="Black beans", aisle_id="proteina_vegetal", aisle_name=AISLES["proteina_vegetal"], default_unit="g"),
    IngredientMeta(ingredient_id="hummus", name_es="Hummus clásico", name_en="Classic houmous", aisle_id="proteina_vegetal", aisle_name=AISLES["proteina_vegetal"], default_unit="g", allergens=["sesamo"]),

    # Lácteos y Huevos
    IngredientMeta(ingredient_id="huevos", name_es="Huevos camperos", name_en="Free range eggs", aisle_id="lacteos_huevos", aisle_name=AISLES["lacteos_huevos"], default_unit="ud", allergens=["huevo"], diet_exclusions=["vegana"]),
    IngredientMeta(ingredient_id="leche", name_es="Leche fresca irlandesa", name_en="Fresh Irish semi-skimmed milk", aisle_id="lacteos_huevos", aisle_name=AISLES["lacteos_huevos"], default_unit="ml", allergens=["lactosa"], diet_exclusions=["vegana", "sin_lactosa"]),
    IngredientMeta(ingredient_id="bebida_avena", name_es="Bebida de avena", name_en="Oat drink unsweetened", aisle_id="lacteos_huevos", aisle_name=AISLES["lacteos_huevos"], default_unit="ml"),
    IngredientMeta(ingredient_id="yogur_griego", name_es="Yogur griego natural", name_en="Greek style natural yogurt", aisle_id="lacteos_huevos", aisle_name=AISLES["lacteos_huevos"], default_unit="g", allergens=["lactosa"], diet_exclusions=["vegana", "sin_lactosa"]),
    IngredientMeta(ingredient_id="yogur_soja", name_es="Yogur vegetal de soja", name_en="Soya plain yogurt alternative", aisle_id="lacteos_huevos", aisle_name=AISLES["lacteos_huevos"], default_unit="g", allergens=["soja"]),
    IngredientMeta(ingredient_id="queso_feta", name_es="Queso feta", name_en="Greek feta cheese", aisle_id="lacteos_huevos", aisle_name=AISLES["lacteos_huevos"], default_unit="g", allergens=["lactosa"], diet_exclusions=["vegana", "sin_lactosa"]),
    IngredientMeta(ingredient_id="queso_cheddar", name_es="Queso cheddar irlandés", name_en="Irish mature cheddar", aisle_id="lacteos_huevos", aisle_name=AISLES["lacteos_huevos"], default_unit="g", allergens=["lactosa"], diet_exclusions=["vegana", "sin_lactosa"]),
    IngredientMeta(ingredient_id="queso_cottage", name_es="Queso cottage", name_en="Natural cottage cheese", aisle_id="lacteos_huevos", aisle_name=AISLES["lacteos_huevos"], default_unit="g", allergens=["lactosa"], diet_exclusions=["vegana", "sin_lactosa"]),
    IngredientMeta(ingredient_id="mantequilla", name_es="Mantequilla irlandesa", name_en="Irish creamery butter", aisle_id="lacteos_huevos", aisle_name=AISLES["lacteos_huevos"], default_unit="g", allergens=["lactosa"], diet_exclusions=["vegana", "sin_lactosa"]),

    # Granos, Pasta y Legumbres
    IngredientMeta(ingredient_id="arroz_basmati", name_es="Arroz basmati", name_en="Basmati rice", aisle_id="granos_pasta", aisle_name=AISLES["granos_pasta"], default_unit="g"),
    IngredientMeta(ingredient_id="arroz_integral", name_es="Arroz integral", name_en="Wholegrain brown rice", aisle_id="granos_pasta", aisle_name=AISLES["granos_pasta"], default_unit="g"),
    IngredientMeta(ingredient_id="pasta_integral", name_es="Pasta integral", name_en="Wholewheat penne pasta", aisle_id="granos_pasta", aisle_name=AISLES["granos_pasta"], default_unit="g", allergens=["gluten"], diet_exclusions=["sin_gluten"]),
    IngredientMeta(ingredient_id="pasta_sin_gluten", name_es="Pasta sin gluten", name_en="Gluten free fusilli pasta", aisle_id="granos_pasta", aisle_name=AISLES["granos_pasta"], default_unit="g"),
    IngredientMeta(ingredient_id="quinoa", name_es="Quinoa", name_en="Organic quinoa", aisle_id="granos_pasta", aisle_name=AISLES["granos_pasta"], default_unit="g"),
    IngredientMeta(ingredient_id="cuscus", name_es="Cuscús", name_en="Couscous", aisle_id="granos_pasta", aisle_name=AISLES["granos_pasta"], default_unit="g", allergens=["gluten"], diet_exclusions=["sin_gluten"]),

    # Panadería y Cereales
    IngredientMeta(ingredient_id="avena", name_es="Copos de avena irlandesa", name_en="Irish porridge oats", aisle_id="panaderia", aisle_name=AISLES["panaderia"], default_unit="g"),
    IngredientMeta(ingredient_id="pan_integral", name_es="Pan integral de molde", name_en="Wholemeal sliced pan", aisle_id="panaderia", aisle_name=AISLES["panaderia"], default_unit="g", allergens=["gluten"], diet_exclusions=["sin_gluten"]),
    IngredientMeta(ingredient_id="pan_sin_gluten", name_es="Pan sin gluten", name_en="Gluten free sliced bread", aisle_id="panaderia", aisle_name=AISLES["panaderia"], default_unit="g"),
    IngredientMeta(ingredient_id="tortillas_trigo", name_es="Tortillas wrap integrales", name_en="Wholemeal tortilla wraps", aisle_id="panaderia", aisle_name=AISLES["panaderia"], default_unit="ud", allergens=["gluten"], diet_exclusions=["sin_gluten"]),

    # Despensa, Aceites y Salsas
    IngredientMeta(ingredient_id="aceite_oliva", name_es="Aceite de oliva virgen extra", name_en="Extra virgin olive oil", aisle_id="despensa", aisle_name=AISLES["despensa"], default_unit="ml", pantry_staple=True),
    IngredientMeta(ingredient_id="tomate_triturado", name_es="Tomate triturado en lata", name_en="Chopped tomatoes tin", aisle_id="despensa", aisle_name=AISLES["despensa"], default_unit="g"),
    IngredientMeta(ingredient_id="leche_coco", name_es="Leche de coco en lata", name_en="Coconut milk tin", aisle_id="despensa", aisle_name=AISLES["despensa"], default_unit="ml"),
    IngredientMeta(ingredient_id="salsa_soja", name_es="Salsa de soja", name_en="Soy sauce", aisle_id="despensa", aisle_name=AISLES["despensa"], default_unit="ml", allergens=["soja"], pantry_staple=True),
    IngredientMeta(ingredient_id="caldo_verduras", name_es="Caldo de verduras", name_en="Vegetable stock cubes", aisle_id="despensa", aisle_name=AISLES["despensa"], default_unit="ud", pantry_staple=True),
    IngredientMeta(ingredient_id="miel", name_es="Miel natural", name_en="Clear honey", aisle_id="despensa", aisle_name=AISLES["despensa"], default_unit="g", diet_exclusions=["vegana"], pantry_staple=True),
    IngredientMeta(ingredient_id="especias_curry", name_es="Curry y especias", name_en="Mild curry powder", aisle_id="despensa", aisle_name=AISLES["despensa"], default_unit="g", pantry_staple=True),
    IngredientMeta(ingredient_id="aceitunas", name_es="Aceitunas sin hueso", name_en="Pitted green olives", aisle_id="despensa", aisle_name=AISLES["despensa"], default_unit="g"),
    IngredientMeta(ingredient_id="pesto", name_es="Salsa pesto verde", name_en="Green basil pesto", aisle_id="despensa", aisle_name=AISLES["despensa"], default_unit="g", allergens=["frutos_secos", "lactosa"], diet_exclusions=["vegana", "sin_lactosa"]),

    # Frutos Secos y Semillas
    IngredientMeta(ingredient_id="almendras", name_es="Almendras naturales", name_en="Whole almonds", aisle_id="frutos_semillas", aisle_name=AISLES["frutos_semillas"], default_unit="g", allergens=["frutos_secos"]),
    IngredientMeta(ingredient_id="nueces", name_es="Nueces peladas", name_en="Walnut halves", aisle_id="frutos_semillas", aisle_name=AISLES["frutos_semillas"], default_unit="g", allergens=["frutos_secos"]),
    IngredientMeta(ingredient_id="crema_cacahuete", name_es="Crema de cacahuete 100%", name_en="100% smooth peanut butter", aisle_id="frutos_semillas", aisle_name=AISLES["frutos_semillas"], default_unit="g", allergens=["cacahuete", "frutos_secos"]),
    IngredientMeta(ingredient_id="semillas_chia", name_es="Semillas de chía", name_en="Chia seeds", aisle_id="frutos_semillas", aisle_name=AISLES["frutos_semillas"], default_unit="g"),
    IngredientMeta(ingredient_id="semillas_calabaza", name_es="Semillas de calabaza", name_en="Pumpkin seeds", aisle_id="frutos_semillas", aisle_name=AISLES["frutos_semillas"], default_unit="g"),

    # Congelados
    IngredientMeta(ingredient_id="guisantes_congelados", name_es="Guisantes congelados", name_en="Garden peas frozen", aisle_id="congelados", aisle_name=AISLES["congelados"], default_unit="g"),
    IngredientMeta(ingredient_id="frutos_rojos_congelados", name_es="Frutos rojos congelados", name_en="Frozen mixed berries", aisle_id="congelados", aisle_name=AISLES["congelados"], default_unit="g"),
    IngredientMeta(ingredient_id="edamame", name_es="Edamame congelado", name_en="Frozen edamame beans", aisle_id="congelados", aisle_name=AISLES["congelados"], default_unit="g", allergens=["soja"]),

    # Nuevos básicos versátiles (Irlanda & Europa)
    IngredientMeta(ingredient_id="pavo_lonchas", name_es="Pavo en lonchas", name_en="Sliced roast turkey breast", aisle_id="carnes_pescados", aisle_name=AISLES["carnes_pescados"], default_unit="g", diet_exclusions=["vegetariana", "vegana"]),
    IngredientMeta(ingredient_id="mozzarella", name_es="Queso mozzarella", name_en="Fresh mozzarella cheese", aisle_id="lacteos_huevos", aisle_name=AISLES["lacteos_huevos"], default_unit="g", allergens=["lactosa"], diet_exclusions=["vegana", "sin_lactosa"]),
    IngredientMeta(ingredient_id="tortitas_maiz", name_es="Tortitas de maíz", name_en="Salted corn cakes", aisle_id="panaderia", aisle_name=AISLES["panaderia"], default_unit="g"),
    IngredientMeta(ingredient_id="alubias_rojas", name_es="Alubias rojas cocidas", name_en="Red kidney beans", aisle_id="granos_pasta", aisle_name=AISLES["granos_pasta"], default_unit="g"),
]

INGREDIENTS_BY_ID: dict[str, IngredientMeta] = {
    item.ingredient_id: item for item in CANONICAL_INGREDIENTS
}
