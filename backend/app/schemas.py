from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, Field

CountryCode = Literal["IE", "ES", "GB", "PT", "FR", "DE", "IT"]
StoreId = str
PreferredStoreId = str
DietType = Literal[
    "omnivora",
    "mediterranea",
    "vegetariana",
    "vegana",
    "alta_proteina",
    "keto",
    "sin_gluten",
    "sin_lactosa",
]
BudgetPeriod = Literal["days", "weekly", "monthly"]
PortionSize = Literal["poco", "normal", "mucho"]
NutritionGoal = Literal["ahorro", "equilibrada", "perder_peso", "ganar_musculo"]
MealSlot = Literal["desayuno", "comida", "cena", "snack"]
PriceSource = Literal["live", "cached", "reference"]


class IngredientMeta(BaseModel):
    ingredient_id: str
    name_es: str
    name_en: str
    aisle_id: str
    aisle_name: str
    default_unit: Literal["g", "ml", "ud"]
    allergens: list[str] = Field(default_factory=list)
    diet_exclusions: list[str] = Field(default_factory=list)
    # e.g. ["vegana", "vegetariana"] if meat/fish
    pantry_staple: bool = False


class StoreInfo(BaseModel):
    store_id: StoreId
    country_code: CountryCode = "IE"
    currency_code: str = "EUR"
    currency_symbol: str = "€"
    name: str
    short_name: str
    brand_color: str
    accent_color: str
    loyalty_program: str
    loyalty_tip: str
    website: str
    item_count: int
    price_freshness: PriceSource
    last_updated: Optional[str] = None


class CountryInfo(BaseModel):
    country_code: CountryCode
    name: str
    flag: str
    currency_code: str = "EUR"
    currency_symbol: str = "€"
    default_weekly_budget: float = 80.0
    stores: list[StoreInfo] = Field(default_factory=list)


class StoreProductPrice(BaseModel):
    ingredient_id: str
    store_id: StoreId
    country_code: CountryCode = "IE"
    currency_symbol: str = "€"
    product_name: str
    brand: str
    pack_size: float
    pack_unit: Literal["g", "ml", "ud"]
    price_eur: float
    promo_price_eur: Optional[float] = None
    loyalty_label: Optional[str] = None
    unit_price_eur: float
    unit_price_label: str
    source: PriceSource = "reference"
    product_url: Optional[str] = None
    updated_at: str


class RefreshStoreResult(BaseModel):
    store_id: StoreId
    status: PriceSource
    items_updated: int
    live_matches: int = 0
    message: str
    message_en: Optional[str] = None


class RefreshReport(BaseModel):
    refreshed_at: str
    results: dict[str, RefreshStoreResult]


class RefreshRequest(BaseModel):
    country: Optional[CountryCode] = None
    stores: Optional[list[StoreId]] = None
    force: bool = True


class MealIngredient(BaseModel):
    ingredient_id: str
    name: str
    name_en: Optional[str] = None
    amount: float
    unit: Literal["g", "ml", "ud"]
    display_measure: str


class PlannedMeal(BaseModel):
    slot: MealSlot
    slot_label: str
    recipe_id: str
    title: str
    title_en: Optional[str] = None
    prep_minutes: int
    servings: int
    estimated_cost_eur: float
    kcal_per_serving: int
    protein_g: int
    carbs_g: int
    fat_g: int
    tags: list[str] = Field(default_factory=list)
    cooking_methods: list[str] = Field(default_factory=list)
    ingredients: list[MealIngredient]
    steps: list[str]
    steps_en: Optional[list[str]] = None


class PlannedDay(BaseModel):
    day_number: int
    day_name: str
    week_number: int = 1
    total_cost_eur: float
    kcal_per_person: int
    meals: list[PlannedMeal]


class ShoppingItem(BaseModel):
    ingredient_id: str
    name: str
    name_en: Optional[str] = None
    needed_amount: float
    needed_unit: Literal["g", "ml", "ud"]
    needed_display: str
    pack_name: str
    pack_size: float
    pack_unit: Literal["g", "ml", "ud"]
    packs_to_buy: int
    pack_price_eur: float
    line_total_eur: float
    unit_price_label: str
    leftover_note: Optional[str] = None
    in_pantry: bool = False
    price_source: PriceSource = "reference"
    loyalty_note: Optional[str] = None
    used_in_meals: list[str] = Field(default_factory=list)


class ShoppingAisle(BaseModel):
    aisle_id: str
    aisle_name: str
    subtotal_eur: float
    items: list[ShoppingItem]


class ShoppingList(BaseModel):
    store_id: StoreId
    store_name: str
    country_code: CountryCode = "IE"
    currency_symbol: str = "€"
    total_eur: float
    pantry_savings_eur: float = 0.0
    total_items: int
    price_freshness: PriceSource = "reference"
    aisles: list[ShoppingAisle]


class StoreComparisonItem(BaseModel):
    store_id: StoreId
    store_name: str
    brand_color: str
    total_eur: float
    savings_vs_most_expensive_eur: float
    within_budget: bool
    is_cheapest: bool
    matched_items: int
    total_items: int
    price_freshness: PriceSource
    loyalty_tip: str


class NutritionSummary(BaseModel):
    avg_kcal_per_person_day: int
    avg_protein_g: int
    avg_carbs_g: int
    avg_fat_g: int


class PlanRequest(BaseModel):
    country: CountryCode = "IE"
    people: int = Field(default=2, ge=1, le=12)
    diet_type: DietType = "mediterranea"
    diet_types: list[DietType] = Field(default_factory=list, max_length=10)
    diet_options: list[str] = Field(default_factory=list, max_length=20)
    portion_size: PortionSize = "normal"
    daily_kcal_target: Optional[int] = Field(default=None, ge=1100, le=4500)
    weight_kg: Optional[float] = Field(default=None, ge=30.0, le=250.0)
    height_cm: Optional[int] = Field(default=None, ge=120, le=230)
    kitchen_utensils: list[str] = Field(default_factory=list, max_length=15)
    goal: NutritionGoal = "equilibrada"
    goals: list[NutritionGoal] = Field(default_factory=list, max_length=10)
    disliked_ingredients: list[str] = Field(default_factory=list, max_length=100)
    allergies: list[str] = Field(default_factory=list, max_length=30)
    budget_eur: float = Field(default=80.0, gt=5.0, le=5000.0)
    budget_period: BudgetPeriod = "weekly"
    custom_days: int = Field(default=3, ge=1, le=28)
    preferred_store: PreferredStoreId = "auto"
    meals_per_day: int = Field(default=3, ge=2, le=4)
    include_snacks: bool = True
    breakfast_people: Optional[int] = Field(default=None, ge=0, le=12)
    pantry_items: list[str] = Field(default_factory=list, max_length=200)
    use_ai_recipes: bool = False
    exclude_recipe_ids: list[str] = Field(default_factory=list, max_length=200)
    variation_seed: int = Field(default=0, ge=0)


class PlanResponse(BaseModel):
    plan_id: str
    created_at: str
    request: PlanRequest
    country: CountryCode = "IE"
    country_name: str = "Irlanda"
    currency_code: str = "EUR"
    currency_symbol: str = "€"
    selected_store: StoreId
    selected_store_name: str
    period_days: int
    budget_eur: float
    estimated_total_eur: float
    weekly_equivalent_eur: float
    cost_per_person_day_eur: float
    within_budget: bool
    budget_utilization_pct: float
    nutrition_summary: NutritionSummary
    days: list[PlannedDay]
    shopping_list: ShoppingList
    store_comparison: list[StoreComparisonItem]
    tips: list[str] = Field(default_factory=list)
    tips_en: Optional[list[str]] = None
    ai_enhanced: bool = False


class SwitchStoreRequest(BaseModel):
    store_id: StoreId


class SwapMealRequest(BaseModel):
    day_number: int = Field(ge=1, le=28)
    slot: MealSlot


class SwapBetweenDaysRequest(BaseModel):
    day_a: int = Field(ge=1, le=28)
    slot_a: MealSlot
    day_b: int = Field(ge=1, le=28)
    slot_b: MealSlot


class SubstituteOption(BaseModel):
    ingredient_id: str
    name: str
    aisle_name: str
    default_unit: Literal["g", "ml", "ud"]


class SubstituteIngredientRequest(BaseModel):
    from_ingredient_id: str
    to_ingredient_id: str


class NewWeekRequest(BaseModel):
    pantry_items: Optional[list[str]] = None


class UpdateAiSettingsRequest(BaseModel):
    llm_provider: Optional[Literal["none", "gemini", "openai"]] = None
    llm_api_key: Optional[str] = None


class ChecklistState(BaseModel):
    checked_ids: list[str] = Field(default_factory=list, max_length=500)
    pantry_override_ids: list[str] = Field(default_factory=list, max_length=500)
    updated_at: Optional[str] = None


class RuntimeSettings(BaseModel):
    live_scraping_enabled: bool = True
    apify_token_configured: bool = False
    basketwatch_key_configured: bool = False
    llm_provider: Literal["none", "gemini", "openai"] = "none"
    llm_key_configured: bool = False


class UpdateSettingsRequest(BaseModel):
    live_scraping_enabled: Optional[bool] = None
    apify_token: Optional[str] = None
    basketwatch_api_key: Optional[str] = None
    llm_provider: Optional[Literal["none", "gemini", "openai"]] = None
    llm_api_key: Optional[str] = None


class HealthResponse(BaseModel):
    status: str
    version: str
    stores: list[StoreId]
    price_source_mode: str
    ai_enhancer_enabled: bool
    last_price_refresh: Optional[str] = None


class AppAccessVerifyRequest(BaseModel):
    device_id: str
    installer_package: Optional[str] = None
    platform: str = "android"
    passcode: Optional[str] = None


class AppAccessVerifyResponse(BaseModel):
    allowed: bool
    reason: str
    play_store_only: bool = True


class AppAccessAdminConfig(BaseModel):
    play_store_only: bool = True
    allowed_device_ids: list[str] = Field(default_factory=list)
    unlock_passcode: Optional[str] = None


class AppAccessAdminUpdate(BaseModel):
    play_store_only: Optional[bool] = None
    add_device_id: Optional[str] = None
    remove_device_id: Optional[str] = None
    unlock_passcode: Optional[str] = None
