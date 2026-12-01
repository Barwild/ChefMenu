# ChefMenu Ireland — Shared API & Module Contract

Base URL (local dev): `http://localhost:8000`
API Prefix: `/api/v1`

## Supported Irish Supermarkets (`store_id`)
- `tesco` — Tesco Ireland
- `dunnes` — Dunnes Stores
- `supervalu` — SuperValu
- `aldi` — Aldi Ireland
- `lidl` — Lidl Ireland

## Supported Diet Types (`diet_type`)
- `omnivora` — Omnívora equilibrada
- `mediterranea` — Mediterránea
- `vegetariana` — Vegetariana
- `vegana` — Vegana
- `alta_proteina` — Alta en proteína
- `keto` — Keto / Baja en carbohidratos
- `sin_gluten` — Sin gluten
- `sin_lactosa` — Sin lactosa

## Supported Budget Periods (`budget_period`)
- `weekly` (7 days)
- `monthly` (28 days / 4 weeks; weekly shopping cycles + full 28-day budget tracking)

## Supported Goals (`goal`)
- `ahorro` — Máximo ahorro
- `equilibrada` — Alimentación equilibrada
- `perder_peso` — Déficit calórico ligero
- `ganar_musculo` — Superávit / alta proteína

---

## REST API Endpoints

### 1. `GET /api/v1/health`
Returns service status, active price providers, cache metadata, and whether AI enhancer is configured.
```json
{
  "status": "ok",
  "version": "1.0.0",
  "stores": ["tesco", "dunnes", "supervalu", "aldi", "lidl"],
  "price_source_mode": "hybrid",
  "ai_enhancer_enabled": false,
  "last_price_refresh": "2026-12-01T16:30:00Z"
}
```

### 2. `GET /api/v1/stores`
Returns list of supported Irish supermarkets with branding colors, loyalty program info, catalog item counts, and freshness status (`live` | `cached` | `reference`).

### 3. `GET /api/v1/prices`
Query params:
- `store` (optional: `tesco` | `dunnes` | `supervalu` | `aldi` | `lidl`)
- `q` (optional search string in ES or EN)
- `category` (optional aisle/category key)

Returns list of `StoreProductPrice` items with `ingredient_id`, `store_id`, `product_name`, `brand`, `pack_size`, `pack_unit`, `price_eur`, `promo_price_eur`, `loyalty_label`, `unit_price_eur`, `unit_price_label`, `source` (`live` | `cached` | `reference`), `updated_at`.

### 4. `POST /api/v1/prices/refresh`
Request body (optional):
```json
{
  "stores": ["tesco", "dunnes", "supervalu", "aldi", "lidl"],
  "force": true
}
```
Triggers live fetch across Irish supermarket connectors (and BasketWatch/Apify if configured), updating SQLite cache and falling back gracefully per-store if a site blocks/times out.
Returns per-store refresh report: `{ "refreshed_at": "...", "results": { "tesco": { "status": "live|cached|reference", "items_updated": 65, "message": "..." } } }`.

### 5. `POST /api/v1/plans/generate`
Request body (`PlanRequest`):
```json
{
  "people": 2,
  "diet_type": "mediterranea",
  "goal": "equilibrada",
  "disliked_ingredients": ["brocoli", "higado"],
  "allergies": ["frutos_secos"],
  "budget_eur": 85.0,
  "budget_period": "weekly",
  "preferred_store": "auto",
  "meals_per_day": 3,
  "include_snacks": true,
  "pantry_items": ["aceite_oliva", "sal", "ajo"],
  "use_ai_recipes": false
}
```
Note: `preferred_store` can be `"auto"` (picks cheapest supermarket for the generated menu) or one of `tesco`, `dunnes`, `supervalu`, `aldi`, `lidl`.

Response (`PlanResponse`):
```json
{
  "plan_id": "uuid",
  "created_at": "...",
  "request": { ... },
  "selected_store": "aldi",
  "selected_store_name": "Aldi Ireland",
  "period_days": 7,
  "budget_eur": 85.0,
  "estimated_total_eur": 64.20,
  "weekly_equivalent_eur": 64.20,
  "cost_per_person_day_eur": 4.59,
  "within_budget": true,
  "budget_utilization_pct": 75.5,
  "nutrition_summary": {
    "avg_kcal_per_person_day": 2050,
    "avg_protein_g": 108,
    "avg_carbs_g": 215,
    "avg_fat_g": 72
  },
  "days": [
    {
      "day_number": 1,
      "day_name": "Lunes",
      "week_number": 1,
      "total_cost_eur": 9.15,
      "kcal_per_person": 2040,
      "meals": [
        {
          "slot": "desayuno",
          "slot_label": "Desayuno",
          "recipe_id": "porridge_avena_platano",
          "title": "Porridge de avena irlandesa con plátano y canela",
          "prep_minutes": 10,
          "servings": 2,
          "estimated_cost_eur": 1.45,
          "kcal_per_serving": 420,
          "protein_g": 15,
          "carbs_g": 68,
          "fat_g": 9,
          "tags": ["economico", "vegetariana", "rapido"],
          "ingredients": [
            {
              "ingredient_id": "avena",
              "name": "Copos de avena",
              "amount": 120,
              "unit": "g",
              "display_measure": "120 g"
            }
          ],
          "steps": ["Calienta la leche...", "..."]
        }
      ]
    }
  ],
  "shopping_list": {
    "store_id": "aldi",
    "store_name": "Aldi Ireland",
    "total_eur": 64.20,
    "pantry_savings_eur": 5.30,
    "total_items": 26,
    "price_freshness": "hybrid",
    "aisles": [
      {
        "aisle_id": "frutas_verduras",
        "aisle_name": "Frutas y Verduras",
        "subtotal_eur": 14.80,
        "items": [
          {
            "ingredient_id": "platano",
            "name": "Plátanos",
            "needed_amount": 700,
            "needed_unit": "g",
            "needed_display": "700 g (aprox. 6 uds)",
            "pack_name": "Aldi Nature's Pick Bananas 5 Pack",
            "pack_size": 750,
            "pack_unit": "g",
            "packs_to_buy": 1,
            "pack_price_eur": 1.19,
            "line_total_eur": 1.19,
            "unit_price_label": "€1.59/kg",
            "leftover_note": "Sobra ~50 g (aprovechamiento 93%)",
            "in_pantry": false,
            "price_source": "reference",
            "loyalty_note": null,
            "used_in_meals": ["Porridge de avena irlandesa...", "Yogur con fruta"]
          }
        ]
      }
    ]
  },
  "store_comparison": [
    {
      "store_id": "aldi",
      "store_name": "Aldi Ireland",
      "brand_color": "#00529B",
      "total_eur": 64.20,
      "savings_vs_most_expensive_eur": 14.30,
      "within_budget": true,
      "is_cheapest": true,
      "matched_items": 26,
      "total_items": 26,
      "price_freshness": "reference",
      "loyalty_tip": "Super 6 semanal en frutas y verduras puede ahorrar €2-€4 extra"
    }
  ],
  "tips": [
    "Elegir Aldi ahorra €14.30 respecto al supermercado más caro para este menú.",
    "Se han reutilizado envases completos (avena, arroz, lentejas) en varias comidas."
  ],
  "ai_enhanced": false
}
```

### 6. `POST /api/v1/plans/{plan_id}/switch-store`
Request body: `{ "store_id": "tesco" }`
Recomputes the exact shopping list and meal costs for the chosen Irish supermarket without changing the meal plan! Returns updated `PlanResponse`.

### 7. `POST /api/v1/plans/{plan_id}/swap-meal`
Request body: `{ "day_number": 1, "slot": "cena" }`
Swaps a single meal for another valid budget/diet/allergy-safe recipe and recalculates shopping list + store comparison! Returns updated `PlanResponse`.

### 8. `GET /api/v1/ingredients`
Returns canonical ingredient list (id, Spanish name, English name, category/aisle, common allergens) so the mobile app can show autocomplete chips for disliked ingredients & pantry items.

### 9. `GET /api/v1/settings` & `PUT /api/v1/settings`
Reads/updates optional runtime integration settings (stored locally in SQLite, never hardcoded):
- `apify_token` / `basketwatch_api_key` (masked on GET)
- `llm_provider` (`none` | `gemini` | `openai`)
- `llm_api_key` (masked on GET)
- `live_scraping_enabled` (boolean, default `true`)

---

## Internal Python Module Contract (`backend/app/prices/`)

`backend/app/prices/service.py` MUST export `PriceService`:
- `get_stores() -> list[StoreInfo]`
- `get_ingredient_catalog() -> list[IngredientMeta]`
- `get_price(ingredient_id: str, store_id: str) -> StoreProductPrice`
- `get_all_prices(store_id: str | None = None, query: str | None = None, category: str | None = None) -> list[StoreProductPrice]`
- `get_store_prices_map(store_id: str) -> dict[str, StoreProductPrice]`
- `refresh_prices(stores: list[str] | None = None, force: bool = False) -> RefreshReport`
- `get_health_meta() -> dict`
- `configure_external_provider(apify_token: str | None = None, basketwatch_api_key: str | None = None, live_scraping_enabled: bool = True) -> None`

Canonical `ingredient_id` keys MUST cover at least 65 core Irish supermarket ingredients across all aisles so every recipe maps 1-to-1 cleanly to all 5 Irish supermarkets!
