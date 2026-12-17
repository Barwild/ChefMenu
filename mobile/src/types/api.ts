export type CountryCode = 'IE' | 'ES' | 'GB' | 'PT' | 'FR' | 'DE' | 'IT';

export type StoreId = string;

export type PreferredStoreId = 'auto' | StoreId;

export type DietType =
  | 'omnivora'
  | 'mediterranea'
  | 'vegetariana'
  | 'vegana'
  | 'alta_proteina'
  | 'keto'
  | 'sin_gluten'
  | 'sin_lactosa';

export type BudgetPeriod = 'days' | 'weekly' | 'monthly';

export type PortionSize = 'poco' | 'normal' | 'mucho';

export type NutritionGoal =
  | 'ahorro'
  | 'equilibrada'
  | 'perder_peso'
  | 'ganar_musculo';

export type MealSlot = 'desayuno' | 'comida' | 'cena' | 'snack';

export type PriceSource = 'live' | 'cached' | 'reference';

export type UnitType = 'g' | 'ml' | 'ud';

export type LlmProvider = 'none' | 'gemini' | 'openai';

export interface IngredientMeta {
  ingredient_id: string;
  name_es: string;
  name_en: string;
  aisle_id: string;
  aisle_name: string;
  default_unit: UnitType;
  allergens: string[];
  diet_exclusions: string[];
  pantry_staple: boolean;
}

export interface StoreInfo {
  store_id: StoreId;
  country_code?: CountryCode;
  currency_code?: string;
  currency_symbol?: string;
  name: string;
  short_name: string;
  brand_color: string;
  accent_color: string;
  loyalty_program: string;
  loyalty_tip: string;
  website: string;
  item_count: number;
  price_freshness: PriceSource;
  last_updated?: string | null;
}

export interface CountryInfo {
  country_code: CountryCode;
  name: string;
  flag: string;
  currency_code: string;
  currency_symbol: string;
  default_weekly_budget: number;
  stores: StoreInfo[];
}

export interface StoreProductPrice {
  ingredient_id: string;
  store_id: StoreId;
  country_code?: CountryCode;
  currency_symbol?: string;
  product_name: string;
  brand: string;
  pack_size: number;
  pack_unit: UnitType;
  price_eur: number;
  promo_price_eur?: number | null;
  loyalty_label?: string | null;
  unit_price_eur: number;
  unit_price_label: string;
  source: PriceSource;
  product_url?: string | null;
  updated_at: string;
}

export interface RefreshStoreResult {
  store_id: StoreId;
  status: PriceSource;
  items_updated: number;
  live_matches: number;
  message: string;
  /** English version of message (backend i18n). Fall back to `message` when absent. */
  message_en?: string | null;
}

export interface RefreshReport {
  refreshed_at: string;
  results: Record<string, RefreshStoreResult>;
}

export interface RefreshRequest {
  country?: CountryCode | null;
  stores?: StoreId[] | null;
  force?: boolean;
}

export interface MealIngredient {
  ingredient_id: string;
  name: string;
  name_en?: string | null;
  amount: number;
  unit: UnitType;
  display_measure: string;
}

export interface PlannedMeal {
  slot: MealSlot;
  slot_label: string;
  recipe_id: string;
  title: string;
  title_en?: string | null;
  prep_minutes: number;
  servings: number;
  estimated_cost_eur: number;
  kcal_per_serving: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  tags: string[];
  cooking_methods?: string[];
  ingredients: MealIngredient[];
  steps: string[];
  steps_en?: string[] | null;
}

export interface PlannedDay {
  day_number: number;
  day_name: string;
  week_number: number;
  total_cost_eur: number;
  kcal_per_person: number;
  meals: PlannedMeal[];
}

export interface ShoppingItem {
  ingredient_id: string;
  name: string;
  name_en?: string | null;
  needed_amount: number;
  needed_unit: UnitType;
  needed_display: string;
  pack_name: string;
  pack_size: number;
  pack_unit: UnitType;
  packs_to_buy: number;
  pack_price_eur: number;
  line_total_eur: number;
  unit_price_label: string;
  leftover_note?: string | null;
  in_pantry: boolean;
  price_source: PriceSource;
  loyalty_note?: string | null;
  used_in_meals: string[];
}

export interface ShoppingAisle {
  aisle_id: string;
  aisle_name: string;
  subtotal_eur: number;
  items: ShoppingItem[];
}

export interface ShoppingList {
  store_id: StoreId;
  store_name: string;
  country_code?: CountryCode;
  currency_symbol?: string;
  total_eur: number;
  pantry_savings_eur: number;
  total_items: number;
  price_freshness: PriceSource | string;
  aisles: ShoppingAisle[];
}

export interface StoreComparisonItem {
  store_id: StoreId;
  store_name: string;
  brand_color: string;
  total_eur: number;
  savings_vs_most_expensive_eur: number;
  within_budget: boolean;
  is_cheapest: boolean;
  matched_items: number;
  total_items: number;
  price_freshness: PriceSource;
  loyalty_tip: string;
}

export interface NutritionSummary {
  avg_kcal_per_person_day: number;
  avg_protein_g: number;
  avg_carbs_g: number;
  avg_fat_g: number;
}

export interface PlanRequest {
  country?: CountryCode;
  people: number;
  diet_type: DietType;
  diet_types?: DietType[];
  diet_options?: string[];
  portion_size?: PortionSize;
  daily_kcal_target?: number | null;
  weight_kg?: number | null;
  height_cm?: number | null;
  kitchen_utensils?: string[];
  goal: NutritionGoal;
  goals?: NutritionGoal[];
  disliked_ingredients: string[];
  allergies: string[];
  budget_eur: number;
  budget_period: BudgetPeriod;
  custom_days?: number;
  preferred_store: PreferredStoreId;
  meals_per_day: number;
  include_snacks: boolean;
  breakfast_people?: number | null;
  pantry_items: string[];
  use_ai_recipes: boolean;
  exclude_recipe_ids?: string[];
  variation_seed?: number;
}

export interface PlanResponse {
  plan_id: string;
  created_at: string;
  request: PlanRequest;
  country?: CountryCode;
  country_name?: string;
  currency_code?: string;
  currency_symbol?: string;
  selected_store: StoreId;
  selected_store_name: string;
  period_days: number;
  budget_eur: number;
  estimated_total_eur: number;
  weekly_equivalent_eur: number;
  cost_per_person_day_eur: number;
  within_budget: boolean;
  budget_utilization_pct: number;
  nutrition_summary: NutritionSummary;
  days: PlannedDay[];
  shopping_list: ShoppingList;
  store_comparison: StoreComparisonItem[];
  tips: string[];
  /** English versions of tips, same order as `tips`. Fall back to `tips` when absent. */
  tips_en?: string[] | null;
  ai_enhanced: boolean;
}

export interface SwitchStoreRequest {
  store_id: StoreId;
}

export interface SwapMealRequest {
  day_number: number;
  slot: MealSlot;
}

export interface SubstituteOption {
  ingredient_id: string;
  name: string;
  aisle_name: string;
  default_unit: UnitType;
}

export interface SubstituteIngredientRequest {
  from_ingredient_id: string;
  to_ingredient_id: string;
}

export interface ChecklistState {
  checked_ids: string[];
  pantry_override_ids: string[];
  updated_at?: string | null;
}

export interface RuntimeSettings {
  live_scraping_enabled: boolean;
  apify_token_configured: boolean;
  basketwatch_key_configured: boolean;
  llm_provider: LlmProvider;
  llm_key_configured: boolean;
}

export interface UpdateSettingsRequest {
  live_scraping_enabled?: boolean;
  apify_token?: string;
  basketwatch_api_key?: string;
  llm_provider?: LlmProvider;
  llm_api_key?: string;
}

export interface HealthResponse {
  status: string;
  version: string;
  stores: StoreId[];
  price_source_mode: string;
  ai_enhancer_enabled: boolean;
  last_price_refresh?: string | null;
}

export interface AppAccessVerifyRequest {
  device_id: string;
  installer_package?: string | null;
  platform?: string;
  passcode?: string | null;
}

export interface AppAccessVerifyResponse {
  allowed: boolean;
  reason: string;
  play_store_only: boolean;
}

export interface AppAccessAdminConfig {
  play_store_only: boolean;
  allowed_device_ids: string[];
  unlock_passcode?: string | null;
}

export interface AppAccessAdminUpdate {
  play_store_only?: boolean;
  add_device_id?: string;
  remove_device_id?: string;
  unlock_passcode?: string;
}

export type AppTab = 'plan' | 'comparator' | 'shopping' | 'prices';
