import {
  CountryCode,
  CountryInfo,
  DietType,
  NutritionGoal,
  PortionSize,
  PreferredStoreId,
  StoreInfo,
} from '../types/api';
import { getStoreTheme } from '../theme/tokens';

export interface DietOption {
  id: DietType;
  label: string;
  labelEn: string;
  description: string;
  descriptionEn: string;
  icon: string;
  badge?: string;
  badgeEn?: string;
}

export const DIET_OPTIONS: DietOption[] = [
  {
    id: 'mediterranea',
    label: 'Mediterránea',
    labelEn: 'Mediterranean',
    description: 'Aceite de oliva, legumbres, verduras, pescado y granos integrales.',
    descriptionEn: 'Olive oil, pulses, vegetables, fish and whole grains.',
    icon: 'leaf-outline',
    badge: 'Popular',
  },
  {
    id: 'omnivora',
    label: 'Omnívora equilibrada',
    labelEn: 'Balanced omnivore',
    description: 'Menú variado con carnes magras, pescado, huevos, lácteos y vegetales.',
    descriptionEn: 'Varied menu with lean meats, fish, eggs, dairy and vegetables.',
    icon: 'restaurant-outline',
  },
  {
    id: 'alta_proteina',
    label: 'Alta en proteína',
    labelEn: 'High protein',
    description: 'Enfocada en saciedad y músculo con pollo, huevos, yogur griego y legumbres.',
    descriptionEn: 'Focused on satiety and muscle with chicken, eggs, Greek yogurt and pulses.',
    icon: 'barbell-outline',
    badge: 'Deportiva',
    badgeEn: 'Fitness',
  },
  {
    id: 'vegetariana',
    label: 'Vegetariana',
    labelEn: 'Vegetarian',
    description: 'Sin carne ni pescado. Rica en huevos, lácteos, tofu, legumbres y verduras.',
    descriptionEn: 'No meat or fish. Rich in eggs, dairy, tofu, pulses and vegetables.',
    icon: 'nutrition-outline',
  },
  {
    id: 'vegana',
    label: 'Vegana 100%',
    labelEn: '100% Vegan',
    description: 'Solo ingredientes vegetales: tofu, lentejas, garbanzos, avena y bebida vegetal.',
    descriptionEn: 'Plant-based only: tofu, lentils, chickpeas, oats and oat drink.',
    icon: 'flower-outline',
  },
  {
    id: 'keto',
    label: 'Keto / Bajo en carbos',
    labelEn: 'Keto / Low-Carb',
    description: 'Baja en hidratos, rica en grasas saludables, aguacate, huevo y proteína.',
    descriptionEn: 'Low carb, rich in healthy fats, avocado, eggs and protein.',
    icon: 'flame-outline',
  },
  {
    id: 'sin_gluten',
    label: 'Sin gluten',
    labelEn: 'Gluten-free',
    description: 'Apta para celíacos: arroz, patata, quinoa, pasta y pan sin gluten.',
    descriptionEn: 'Coeliac-friendly: rice, potatoes, quinoa, gluten-free pasta and bread.',
    icon: 'shield-checkmark-outline',
  },
  {
    id: 'sin_lactosa',
    label: 'Sin lactosa',
    labelEn: 'Lactose-free',
    description: 'Sin leche ni quesos tradicionales; usa bebida de avena y alternativas vegetales.',
    descriptionEn: 'No dairy milk or cheese; uses oat drink and plant alternatives.',
    icon: 'water-outline',
  },
];

export interface DietExtraOption {
  id: string;
  label: string;
  labelEn: string;
  icon: string;
}

export const DIET_EXTRA_OPTIONS: DietExtraOption[] = [
  { id: 'sin_gluten', label: 'Sin gluten', labelEn: 'Gluten-free', icon: 'ban-outline' },
  { id: 'sin_lactosa', label: 'Sin lactosa', labelEn: 'Lactose-free', icon: 'water-outline' },
  { id: 'alta_proteina', label: 'Extra proteína', labelEn: 'Extra protein', icon: 'barbell-outline' },
  { id: 'rapido', label: 'Recetas rápidas (≤15 min)', labelEn: 'Quick recipes (≤15 min)', icon: 'flash-outline' },
  { id: 'economico', label: 'Máximo ahorro', labelEn: 'Max savings', icon: 'wallet-outline' },
  { id: 'bajo_carbohidratos', label: 'Bajo en carbohidratos', labelEn: 'Low carb', icon: 'flame-outline' },
  { id: 'batch_cooking', label: 'Ideal para táper', labelEn: 'Meal prep friendly', icon: 'cube-outline' },
];

export interface PortionOption {
  id: PortionSize;
  label: string;
  labelEn: string;
  subtitle: string;
  subtitleEn: string;
  icon: string;
}

export const PORTION_OPTIONS: PortionOption[] = [
  {
    id: 'poco',
    label: 'Como poco',
    labelEn: 'Light eater',
    subtitle: 'Raciones ligeras (-22% cantidad)',
    subtitleEn: 'Lighter portions (-22% amount)',
    icon: 'cafe-outline',
  },
  {
    id: 'normal',
    label: 'Normal',
    labelEn: 'Regular',
    subtitle: 'Ración estándar equilibrada',
    subtitleEn: 'Standard balanced portion',
    icon: 'restaurant-outline',
  },
  {
    id: 'mucho',
    label: 'Como mucho',
    labelEn: 'Big appetite',
    subtitle: 'Raciones abundantes (+28% cantidad)',
    subtitleEn: 'Hearty portions (+28% amount)',
    icon: 'flame-outline',
  },
];

export interface CalorieOption {
  kcal: number | null;
  label: string;
  labelEn: string;
  subtitle: string;
  subtitleEn: string;
}

export const CALORIE_OPTIONS: CalorieOption[] = [
  {
    kcal: null,
    label: 'Automático',
    labelEn: 'Automatic',
    subtitle: 'Según tu dieta y cantidad',
    subtitleEn: 'Based on diet & appetite',
  },
  {
    kcal: 1200,
    label: '1.200 kcal',
    labelEn: '1,200 kcal',
    subtitle: 'Déficit intenso',
    subtitleEn: 'Intense deficit',
  },
  {
    kcal: 1400,
    label: '1.400 kcal',
    labelEn: '1,400 kcal',
    subtitle: 'Déficit moderado',
    subtitleEn: 'Moderate deficit',
  },
  {
    kcal: 1600,
    label: '1.600 kcal',
    labelEn: '1,600 kcal',
    subtitle: 'Control ligero',
    subtitleEn: 'Light control',
  },
  {
    kcal: 1800,
    label: '1.800 kcal',
    labelEn: '1,800 kcal',
    subtitle: 'Mantenimiento ligero',
    subtitleEn: 'Light maintenance',
  },
  {
    kcal: 2100,
    label: '2.100 kcal',
    labelEn: '2,100 kcal',
    subtitle: 'Equilibrado',
    subtitleEn: 'Balanced',
  },
  {
    kcal: 2500,
    label: '2.500 kcal',
    labelEn: '2,500 kcal',
    subtitle: 'Activo / músculo',
    subtitleEn: 'Active / muscle',
  },
  {
    kcal: 2900,
    label: '2.900 kcal',
    labelEn: '2,900 kcal',
    subtitle: 'Alta energía',
    subtitleEn: 'High energy',
  },
];

const DIET_BASE_KCAL: Record<DietType, number> = {
  omnivora: 2050,
  mediterranea: 2050,
  vegetariana: 1950,
  vegana: 1900,
  alta_proteina: 2300,
  keto: 2000,
  sin_gluten: 2000,
  sin_lactosa: 2000,
};

const GOAL_BASE_KCAL: Record<NutritionGoal, number> = {
  ahorro: 1950,
  equilibrada: 2050,
  perder_peso: 1620,
  ganar_musculo: 2480,
};

const PORTION_MULT: Record<PortionSize, number> = {
  poco: 0.78,
  normal: 1.0,
  mucho: 1.28,
};

export function getRecommendedKcalForDiet(
  dietTypes: DietType[],
  goals: NutritionGoal[],
  portionSize: PortionSize
): number {
  const diets = dietTypes.length ? dietTypes : (['mediterranea'] as DietType[]);
  const gList = goals.length ? goals : (['equilibrada'] as NutritionGoal[]);
  const dietAvg =
    diets.reduce((acc, d) => acc + (DIET_BASE_KCAL[d] ?? 2050), 0) / diets.length;
  const goalAvg =
    gList.reduce((acc, g) => acc + (GOAL_BASE_KCAL[g] ?? 2050), 0) / gList.length;
  const mult = PORTION_MULT[portionSize] ?? 1.0;
  return Math.round(((0.6 * goalAvg + 0.4 * dietAvg) * mult) / 50) * 50;
}

export type BmiCategory = 'bajo_peso' | 'normopeso' | 'sobrepeso' | 'obesidad';

export function calculateBmi(weightKg: number, heightCm: number): number {
  const heightM = Math.max(0.5, heightCm / 100);
  return Math.round((weightKg / (heightM * heightM)) * 10) / 10;
}

export function getBmiCategory(
  bmi: number,
  isEn: boolean
): { id: BmiCategory; label: string } {
  if (bmi < 18.5) {
    return { id: 'bajo_peso', label: isEn ? 'Underweight' : 'Bajo peso' };
  }
  if (bmi < 25) {
    return { id: 'normopeso', label: isEn ? 'Normal weight' : 'Normopeso' };
  }
  if (bmi < 30) {
    return { id: 'sobrepeso', label: isEn ? 'Overweight' : 'Sobrepeso' };
  }
  return { id: 'obesidad', label: isEn ? 'Obesity' : 'Obesidad' };
}

export function calculateMaintenanceKcal(
  weightKg: number,
  heightCm: number
): number {
  const bmr = 10 * weightKg + 6.25 * heightCm - 5 * 30 - 78;
  const tdee = bmr * 1.45;
  return Math.max(1200, Math.min(4000, Math.round(tdee / 50) * 50));
}

export function calculateEstablishedKcal(
  weightKg: number,
  heightCm: number,
  goals: NutritionGoal[],
  portionSize: PortionSize
): number {
  const bmr = 10 * weightKg + 6.25 * heightCm - 5 * 30 - 78;
  let tdee = bmr * 1.45;
  const bmi = calculateBmi(weightKg, heightCm);
  const isWeightLoss =
    goals.includes('perder_peso') && !goals.includes('ganar_musculo');
  const isMuscleGain =
    goals.includes('ganar_musculo') && !goals.includes('perder_peso');

  if (isWeightLoss) {
    if (bmi < 18.5) {
      tdee = Math.max(1400, tdee);
    } else if (bmi < 25) {
      tdee -= Math.max(350, tdee * 0.18);
    } else if (bmi < 30) {
      tdee -= Math.max(450, tdee * 0.2);
    } else {
      tdee -= Math.min(700, Math.max(500, tdee * 0.22));
    }
    const portionAdj =
      portionSize === 'poco' ? 0.93 : portionSize === 'mucho' ? 1.04 : 1.0;
    const rounded = Math.round((tdee * portionAdj) / 50) * 50;
    return Math.max(1200, Math.min(3800, rounded));
  }

  if (isMuscleGain) {
    tdee += 300;
  }
  const portionAdj =
    portionSize === 'poco' ? 0.9 : portionSize === 'mucho' ? 1.12 : 1.0;
  const rounded = Math.round((tdee * portionAdj) / 50) * 50;
  return Math.max(1200, Math.min(3800, rounded));
}

export interface KitchenUtensilOption {
  id: string;
  label: string;
  labelEn: string;
  icon: string;
}

export const KITCHEN_UTENSIL_OPTIONS: KitchenUtensilOption[] = [
  { id: 'sarten', label: 'Sartén', labelEn: 'Skillet / Pan', icon: 'flame-outline' },
  { id: 'olla', label: 'Olla / Cazo', labelEn: 'Pot / Saucepan', icon: 'cafe-outline' },
  { id: 'horno', label: 'Horno', labelEn: 'Oven', icon: 'cube-outline' },
  { id: 'airfryer', label: 'Freidora de aire', labelEn: 'Airfryer', icon: 'flash-outline' },
  { id: 'plancha', label: 'Plancha', labelEn: 'Grill / Griddle', icon: 'grid-outline' },
  { id: 'microondas', label: 'Microondas', labelEn: 'Microwave', icon: 'timer-outline' },
  { id: 'batidora', label: 'Batidora', labelEn: 'Blender', icon: 'sync-outline' },
];

export interface CookingMethodBadge {
  id: string;
  label: string;
  icon: string;
  isAirfryer: boolean;
}

export function getCookingMethodBadges(
  methods: string[] | undefined,
  isEn: boolean
): CookingMethodBadge[] {
  if (!methods || methods.length === 0) {
    return [
      {
        id: 'sin_coccion',
        label: isEn ? 'No-cook' : 'Sin cocción',
        icon: 'leaf-outline',
        isAirfryer: false,
      },
    ];
  }
  return methods.map((id) => {
    const found = KITCHEN_UTENSIL_OPTIONS.find((u) => u.id === id);
    return {
      id,
      label: found ? (isEn ? found.labelEn : found.label) : id,
      icon: found ? found.icon : 'restaurant-outline',
      isAirfryer: id === 'airfryer',
    };
  });
}

export interface GoalOption {
  id: NutritionGoal;
  label: string;
  labelEn: string;
  subtitle: string;
  subtitleEn: string;
  icon: string;
}

export const GOAL_OPTIONS: GoalOption[] = [
  {
    id: 'ahorro',
    label: 'Máximo ahorro',
    labelEn: 'Max savings',
    subtitle: 'Prioriza ingredientes económicos y cero desperdicio',
    subtitleEn: 'Prioritises budget-friendly ingredients & zero waste',
    icon: 'wallet-outline',
  },
  {
    id: 'equilibrada',
    label: 'Equilibrada',
    labelEn: 'Balanced',
    subtitle: 'Balance ideal entre sabor, nutrición y precio',
    subtitleEn: 'Ideal balance of flavour, nutrition and price',
    icon: 'heart-outline',
  },
  {
    id: 'perder_peso',
    label: 'Perder peso',
    labelEn: 'Lose weight',
    subtitle: 'Déficit calórico ligero y alta saciedad',
    subtitleEn: 'Mild calorie deficit and high satiety',
    icon: 'trending-down-outline',
  },
  {
    id: 'ganar_musculo',
    label: 'Ganar músculo',
    labelEn: 'Build muscle',
    subtitle: 'Más proteína y energía para entrenar',
    subtitleEn: 'More protein and energy for training',
    icon: 'fitness-outline',
  },
];

export interface ChipItem {
  id: string;
  label: string;
  labelEn?: string;
}

export const COMMON_DISLIKES: ChipItem[] = [
  { id: 'brocoli', label: 'Brócoli', labelEn: 'Broccoli' },
  { id: 'coliflor', label: 'Coliflor', labelEn: 'Cauliflower' },
  { id: 'champinones', label: 'Champiñones', labelEn: 'Mushrooms' },
  { id: 'espinacas', label: 'Espinacas', labelEn: 'Spinach' },
  { id: 'tofu', label: 'Tofu', labelEn: 'Tofu' },
  { id: 'atun_lata', label: 'Atún', labelEn: 'Tuna' },
  { id: 'salmon', label: 'Salmón', labelEn: 'Salmon' },
  { id: 'gambas', label: 'Gambas', labelEn: 'Prawns' },
  { id: 'aceitunas', label: 'Aceitunas', labelEn: 'Olives' },
  { id: 'aguacate', label: 'Aguacate', labelEn: 'Avocado' },
  { id: 'queso_cottage', label: 'Queso cottage', labelEn: 'Cottage cheese' },
  { id: 'cebolla', label: 'Cebolla', labelEn: 'Onion' },
];

export const ALLERGY_OPTIONS: ChipItem[] = [
  { id: 'gluten', label: 'Gluten', labelEn: 'Gluten' },
  { id: 'lactosa', label: 'Lactosa', labelEn: 'Lactose / Dairy' },
  { id: 'frutos_secos', label: 'Frutos secos', labelEn: 'Tree nuts' },
  { id: 'cacahuete', label: 'Cacahuete', labelEn: 'Peanuts' },
  { id: 'huevo', label: 'Huevo', labelEn: 'Egg' },
  { id: 'pescado', label: 'Pescado', labelEn: 'Fish' },
  { id: 'marisco', label: 'Marisco', labelEn: 'Shellfish' },
  { id: 'soja', label: 'Soja', labelEn: 'Soy' },
  { id: 'sesamo', label: 'Sésamo', labelEn: 'Sesame' },
];

export const DEFAULT_PANTRY_OPTIONS: ChipItem[] = [
  { id: 'aceite_oliva', label: 'Aceite de oliva', labelEn: 'Olive oil' },
  { id: 'ajo', label: 'Ajo', labelEn: 'Garlic' },
  { id: 'especias_curry', label: 'Especias / Curry', labelEn: 'Spices / Curry' },
  { id: 'salsa_soja', label: 'Salsa de soja', labelEn: 'Soy sauce' },
  { id: 'caldo_verduras', label: 'Caldo de verduras', labelEn: 'Vegetable stock' },
  { id: 'miel', label: 'Miel', labelEn: 'Honey' },
  { id: 'arroz_basmati', label: 'Arroz basmati', labelEn: 'Basmati rice' },
  { id: 'arroz_integral', label: 'Arroz integral', labelEn: 'Brown rice' },
  { id: 'avena', label: 'Avena', labelEn: 'Oats' },
  { id: 'pasta_integral', label: 'Pasta integral', labelEn: 'Wholewheat pasta' },
  { id: 'pasta_sin_gluten', label: 'Pasta sin gluten', labelEn: 'Gluten-free pasta' },
  { id: 'quinoa', label: 'Quinoa', labelEn: 'Quinoa' },
  { id: 'cuscus', label: 'Cuscús', labelEn: 'Couscous' },
  { id: 'lentejas', label: 'Lentejas', labelEn: 'Lentils' },
  { id: 'garbanzos', label: 'Garbanzos', labelEn: 'Chickpeas' },
  { id: 'alubias_negras', label: 'Alubias negras', labelEn: 'Black beans' },
  { id: 'alubias_rojas', label: 'Alubias rojas', labelEn: 'Kidney beans' },
  { id: 'tomate_triturado', label: 'Tomate triturado', labelEn: 'Chopped tomatoes' },
  { id: 'leche_coco', label: 'Leche de coco', labelEn: 'Coconut milk' },
  { id: 'crema_cacahuete', label: 'Crema de cacahuete', labelEn: 'Peanut butter' },
  { id: 'semillas_chia', label: 'Semillas de chía', labelEn: 'Chia seeds' },
  { id: 'semillas_calabaza', label: 'Semillas de calabaza', labelEn: 'Pumpkin seeds' },
  { id: 'nueces', label: 'Nueces', labelEn: 'Walnuts' },
  { id: 'almendras', label: 'Almendras', labelEn: 'Almonds' },
  { id: 'aceitunas', label: 'Aceitunas', labelEn: 'Olives' },
  { id: 'pesto', label: 'Salsa pesto', labelEn: 'Green pesto' },
  { id: 'mantequilla', label: 'Mantequilla', labelEn: 'Butter' },
  { id: 'huevos', label: 'Huevos', labelEn: 'Eggs' },
  { id: 'cebolla', label: 'Cebolla', labelEn: 'Onion' },
  { id: 'patata', label: 'Patatas', labelEn: 'Potatoes' },
];

function makeFallbackStore(
  storeId: string,
  countryCode: CountryCode,
  currencyCode: string,
  currencySymbol: string,
  loyaltyTip: string,
  website: string
): StoreInfo {
  const theme = getStoreTheme(storeId);
  return {
    store_id: storeId,
    country_code: countryCode,
    currency_code: currencyCode,
    currency_symbol: currencySymbol,
    name: theme.name,
    short_name: theme.shortName,
    brand_color: theme.brandColor,
    accent_color: theme.accentColor,
    loyalty_program: theme.loyaltyLabel,
    loyalty_tip: loyaltyTip,
    website,
    item_count: 72,
    price_freshness: 'reference',
  };
}

export const FALLBACK_COUNTRIES: CountryInfo[] = [
  {
    country_code: 'IE',
    name: 'Irlanda',
    flag: '🇮🇪',
    currency_code: 'EUR',
    currency_symbol: '€',
    default_weekly_budget: 80,
    stores: [
      makeFallbackStore('tesco', 'IE', 'EUR', '€', 'Precios Clubcard en frescos y básicos', 'https://www.tesco.ie'),
      makeFallbackStore('dunnes', 'IE', 'EUR', '€', 'Vales de €10 de descuento por cada €50', 'https://www.dunnesstoresgrocery.com'),
      makeFallbackStore('supervalu', 'IE', 'EUR', '€', 'Producto local irlandés y cupones Real Rewards', 'https://shop.supervalu.ie'),
      makeFallbackStore('aldi', 'IE', 'EUR', '€', 'Ofertas semanales Super 6 en fruta y verdura', 'https://www.aldi.ie'),
      makeFallbackStore('lidl', 'IE', 'EUR', '€', 'Cupones digitales semanales con Lidl Plus', 'https://www.lidl.ie'),
      makeFallbackStore('marks_spencer_ie', 'IE', 'EUR', '€', 'Calidad gourmet M&S Food y ofertas Sparks', 'https://www.marksandspencer.com/ie'),
      makeFallbackStore('eurospar_ie', 'IE', 'EUR', '€', 'Descuentos exclusivos para miembros SuperEasy', 'https://www.eurospar.ie'),
    ],
  },
  {
    country_code: 'ES',
    name: 'España',
    flag: '🇪🇸',
    currency_code: 'EUR',
    currency_symbol: '€',
    default_weekly_budget: 70,
    stores: [
      makeFallbackStore('mercadona', 'ES', 'EUR', '€', 'Marca Hacendado con Siempre Precios Bajos', 'https://tienda.mercadona.es'),
      makeFallbackStore('carrefour_es', 'ES', 'EUR', '€', 'Acumula saldo en tu ChequeAhorro Carrefour', 'https://www.carrefour.es/supermercado'),
      makeFallbackStore('lidl_es', 'ES', 'EUR', '€', 'Cupones descuento semanales en la app Lidl Plus', 'https://www.lidl.es'),
      makeFallbackStore('aldi_es', 'ES', 'EUR', '€', 'Superofertas semanales en frescos y despensa', 'https://www.aldi.es'),
      makeFallbackStore('consum', 'ES', 'EUR', '€', 'Cheques regalo y descuentos personalizados Mundo Consum', 'https://tienda.consum.es'),
      makeFallbackStore('dia', 'ES', 'EUR', '€', 'Cupones ahorro de hasta el 25% con ClubDIA', 'https://www.dia.es'),
      makeFallbackStore('alcampo', 'ES', 'EUR', '€', 'Cesta económica Auchan y promociones Club Alcampo', 'https://www.compraonline.alcampo.es'),
      makeFallbackStore('eroski', 'ES', 'EUR', '€', 'Precios socios y vales ahorro con Eroski Club', 'https://supermercado.eroski.es'),
      makeFallbackStore('el_corte_ingles', 'ES', 'EUR', '€', 'Gran selección de frescos y promociones 3x2', 'https://www.elcorteingles.es/supermercado'),
    ],
  },
  {
    country_code: 'GB',
    name: 'Reino Unido',
    flag: '🇬🇧',
    currency_code: 'GBP',
    currency_symbol: '£',
    default_weekly_budget: 70,
    stores: [
      makeFallbackStore('tesco_uk', 'GB', 'GBP', '£', 'Clubcard Prices y Aldi Price Match en básicos', 'https://www.tesco.com'),
      makeFallbackStore('sainsburys', 'GB', 'GBP', '£', 'Nectar Prices con descuentos inmediatos en caja', 'https://www.sainsburys.co.uk'),
      makeFallbackStore('asda', 'GB', 'GBP', '£', 'Acumula libras en tu Cashpot con Asda Rewards', 'https://groceries.asda.com'),
      makeFallbackStore('morrisons', 'GB', 'GBP', '£', 'Puntos More Card y vales de £5 ("Morrisons Fivers")', 'https://groceries.morrisons.com'),
      makeFallbackStore('aldi_uk', 'GB', 'GBP', '£', 'Super 6 en frutas, verduras y carnes cada semana', 'https://groceries.aldi.co.uk'),
      makeFallbackStore('lidl_uk', 'GB', 'GBP', '£', 'Cupones semanales y recompensas en Lidl Plus', 'https://www.lidl.co.uk'),
      makeFallbackStore('waitrose', 'GB', 'GBP', '£', 'Vouchers personalizados cada semana con myWaitrose', 'https://www.waitrose.com'),
      makeFallbackStore('marks_spencer_uk', 'GB', 'GBP', '£', 'Gama Remarksable Value y ofertas Sparks', 'https://www.marksandspencer.com/food'),
    ],
  },
  {
    country_code: 'PT',
    name: 'Portugal',
    flag: '🇵🇹',
    currency_code: 'EUR',
    currency_symbol: '€',
    default_weekly_budget: 65,
    stores: [
      makeFallbackStore('continente', 'PT', 'EUR', '€', 'Cupones de 10% a 15% en saldo con Cartão Continente', 'https://www.continente.pt'),
      makeFallbackStore('pingo_doce', 'PT', 'EUR', '€', 'Promociones de fin de semana y Poupa Mais', 'https://www.pingodoce.pt'),
      makeFallbackStore('mercadona_pt', 'PT', 'EUR', '€', 'Calidad Hacendado sin necesidad de tarjeta', 'https://www.mercadona.pt'),
      makeFallbackStore('lidl_pt', 'PT', 'EUR', '€', 'Cupones semanales activos en la app Lidl Plus', 'https://www.lidl.pt'),
      makeFallbackStore('aldi_pt', 'PT', 'EUR', '€', 'Frescos y marca propia económica toda la semana', 'https://www.aldi.pt'),
      makeFallbackStore('auchan_pt', 'PT', 'EUR', '€', 'Marca Polegar económica y saldo Clube Auchan', 'https://www.auchan.pt'),
      makeFallbackStore('intermarche_pt', 'PT', 'EUR', '€', 'Ahorro en frescos locales con Cartão Poupança', 'https://www.intermarche.pt'),
    ],
  },
  {
    country_code: 'FR',
    name: 'Francia',
    flag: '🇫🇷',
    currency_code: 'EUR',
    currency_symbol: '€',
    default_weekly_budget: 80,
    stores: [
      makeFallbackStore('leclerc', 'FR', 'EUR', '€', 'Marca Marque Repère y saldo Ticket E.Leclerc', 'https://www.e.leclerc'),
      makeFallbackStore('carrefour_fr', 'FR', 'EUR', '€', 'Gama Simpl económica y ventajas Club Carrefour', 'https://www.carrefour.fr'),
      makeFallbackStore('intermarche_fr', 'FR', 'EUR', '€', 'Productores propios Pâturages/Chabrior y Carte Fidélité', 'https://www.intermarche.com'),
      makeFallbackStore('auchan_fr', 'FR', 'EUR', '€', 'Acumula euros en tu cagnotte con Carte Waaoh!', 'https://www.auchan.fr'),
      makeFallbackStore('systeme_u', 'FR', 'EUR', '€', 'Productos U a buen precio y puntos Carte U', 'https://www.coursesu.com'),
      makeFallbackStore('lidl_fr', 'FR', 'EUR', '€', 'Ofertas semanales y cupones digitales Lidl Plus', 'https://www.lidl.fr'),
      makeFallbackStore('aldi_fr', 'FR', 'EUR', '€', 'Cesta discount diaria en frescos y despensa', 'https://www.aldi.fr'),
    ],
  },
  {
    country_code: 'DE',
    name: 'Alemania',
    flag: '🇩🇪',
    currency_code: 'EUR',
    currency_symbol: '€',
    default_weekly_budget: 75,
    stores: [
      makeFallbackStore('rewe', 'DE', 'EUR', '€', 'Marca económica ja! y saldo semanal con REWE Bonus', 'https://shop.rewe.de'),
      makeFallbackStore('edeka', 'DE', 'EUR', '€', 'Gama Gut & Günstig a precio discount y EDEKA App', 'https://www.edeka.de'),
      makeFallbackStore('aldi_de', 'DE', 'EUR', '€', 'Referencia histórica del mejor precio base en Alemania', 'https://www.aldi-sued.de'),
      makeFallbackStore('lidl_de', 'DE', 'EUR', '€', 'Frescos premiados y cupones ahorro en Lidl Plus', 'https://www.lidl.de'),
      makeFallbackStore('kaufland', 'DE', 'EUR', '€', 'Formato familiar K-Classic y descuentos Kaufland Card', 'https://www.kaufland.de'),
      makeFallbackStore('penny', 'DE', 'EUR', '€', 'Ofertas de barrio y cupones en PENNY App', 'https://www.penny.de'),
      makeFallbackStore('netto', 'DE', 'EUR', '€', 'Promociones semanales y puntos DeutschlandCard / Netto-App', 'https://www.netto-online.de'),
    ],
  },
  {
    country_code: 'IT',
    name: 'Italia',
    flag: '🇮🇹',
    currency_code: 'EUR',
    currency_symbol: '€',
    default_weekly_budget: 75,
    stores: [
      makeFallbackStore('conad', 'IT', 'EUR', '€', 'Básicos Bassi e Fissi y promociones Carta Insieme', 'https://spesaonline.conad.it'),
      makeFallbackStore('coop_it', 'IT', 'EUR', '€', 'Calidad ética Coop y descuentos exclusivos Socio Coop', 'https://www.easycoop.com'),
      makeFallbackStore('esselunga', 'IT', 'EUR', '€', 'Gama Smart y descuentos hasta el 40% con Carta Fìdaty', 'https://spesaonline.esselunga.it'),
      makeFallbackStore('eurospin', 'IT', 'EUR', '€', 'La Spesa Intelligente: máxima economía en toda Italia', 'https://www.eurospin.it'),
      makeFallbackStore('carrefour_it', 'IT', 'EUR', '€', 'Línea Simpl y puntos SpesAmica Payback', 'https://www.carrefour.it'),
      makeFallbackStore('lidl_it', 'IT', 'EUR', '€', 'Gama Italiamo y cupones semanales en Lidl Plus', 'https://www.lidl.it'),
      makeFallbackStore('aldi_it', 'IT', 'EUR', '€', 'Marca Regione Che Vai y Super Offerte semanales', 'https://www.aldi.it'),
    ],
  },
];

export function getCountryByCode(
  code?: CountryCode | string | null,
  countriesList: CountryInfo[] = FALLBACK_COUNTRIES
): CountryInfo {
  const normalized = (code || 'IE').toUpperCase();
  return (
    countriesList.find((c) => c.country_code === normalized) ??
    FALLBACK_COUNTRIES.find((c) => c.country_code === normalized) ??
    FALLBACK_COUNTRIES[0]
  );
}

export interface PreferredStoreOption {
  id: PreferredStoreId;
  label: string;
  subtitle: string;
  color: string;
  loyalty?: string;
}

const STORE_LOYALTY_EN: Record<string, string> = {
  tesco: 'Clubcard prices on fresh produce and everyday staples',
  dunnes: '€10 off €50 grocery vouchers',
  supervalu: 'Irish local produce and Real Rewards vouchers',
  aldi: 'Weekly Super 6 deals on fruit and veg',
  lidl: 'Weekly digital coupons with Lidl Plus',
  marks_spencer_ie: 'M&S Food quality and Sparks offers',
  eurospar_ie: 'Exclusive SuperEasy member discounts',
  mercadona: 'Hacendado own brand with Everyday Low Prices',
  carrefour_es: 'Earn cashback in your Carrefour ChequeAhorro',
  lidl_es: 'Weekly discount coupons in the Lidl Plus app',
  aldi_es: 'Weekly Super Deals on fresh food and pantry',
  consum: 'Gift vouchers and personalized Mundo Consum discounts',
  dia: 'Save up to 25% with ClubDIA coupons',
  alcampo: 'Budget Auchan basket and Club Alcampo promos',
  eroski: 'Member prices and vouchers with Eroski Club',
  el_corte_ingles: 'Wide fresh selection and 3-for-2 promos',
  tesco_uk: 'Clubcard Prices and Aldi Price Match on staples',
  sainsburys: 'Nectar Prices with instant checkout discounts',
  asda: 'Earn pounds in your Cashpot with Asda Rewards',
  morrisons: 'More Card points and £5 Morrisons Fivers vouchers',
  aldi_uk: 'Super 6 on fruit, veg and meat every week',
  lidl_uk: 'Weekly coupons and rewards on Lidl Plus',
  waitrose: 'Personalized weekly vouchers with myWaitrose',
  marks_spencer_uk: 'Remarksable Value range and Sparks offers',
  continente: '10%–15% cashback coupons with Cartão Continente',
  pingo_doce: 'Weekend promotions and Poupa Mais',
  mercadona_pt: 'Hacendado quality with no loyalty card needed',
  lidl_pt: 'Active weekly coupons in the Lidl Plus app',
  aldi_pt: 'Fresh produce and budget own brand all week',
  auchan_pt: 'Budget Polegar brand and Clube Auchan cashback',
  intermarche_pt: 'Savings on local fresh food with Cartão Poupança',
  leclerc: 'Marque Repère brand and Ticket E.Leclerc cashback',
  carrefour_fr: 'Budget Simpl range and Club Carrefour perks',
  intermarche_fr: 'Own producers Pâturages/Chabrior & Carte Fidélité',
  auchan_fr: 'Earn euros in your cagnotte with Carte Waaoh!',
  systeme_u: 'Great-value U products and Carte U points',
  lidl_fr: 'Weekly deals and Lidl Plus digital coupons',
  aldi_fr: 'Everyday discount basket on fresh and pantry items',
  rewe: 'Budget ja! brand and weekly REWE Bonus credit',
  edeka: 'Gut & Günstig discount range and EDEKA App',
  aldi_de: 'Germany’s benchmark everyday low base prices',
  lidl_de: 'Award-winning fresh produce and Lidl Plus coupons',
  kaufland: 'Family-size K-Classic and Kaufland Card discounts',
  penny: 'Neighbourhood deals and PENNY App coupons',
  netto: 'Weekly promos and DeutschlandCard / Netto-App points',
  conad: 'Bassi e Fissi staples and Carta Insieme promos',
  coop_it: 'Coop ethical quality and Socio Coop member discounts',
  esselunga: 'Smart range and up to 40% off with Carta Fìdaty',
  eurospin: 'La Spesa Intelligente: maximum savings across Italy',
  carrefour_it: 'Simpl range and SpesAmica Payback points',
  lidl_it: 'Italiamo range and weekly Lidl Plus coupons',
  aldi_it: 'Regione Che Vai brand and weekly Super Offerte',
};

export function buildPreferredStoreOptions(
  countryInfo: CountryInfo,
  isEn = false
): PreferredStoreOption[] {
  const autoOpt: PreferredStoreOption = {
    id: 'auto',
    label: isEn ? 'Automatic: cheapest basket' : 'Automático: el más barato',
    subtitle: isEn
      ? `Compares ${countryInfo.stores.length} stores and picks the lowest total`
      : `Compara los ${countryInfo.stores.length} súper de ${countryInfo.name} y elige la cesta más económica`,
    color: '#0F766E',
  };

  const storeOpts: PreferredStoreOption[] = countryInfo.stores.map((st) => {
    const theme = getStoreTheme(st.store_id, st.name, st.brand_color);
    const tip = isEn
      ? (STORE_LOYALTY_EN[st.store_id] ?? st.loyalty_tip)
      : st.loyalty_tip;
    return {
      id: st.store_id,
      label: st.name,
      subtitle: tip
        ? `${st.loyalty_program} · ${tip}`
        : st.loyalty_program,
      color: st.brand_color || theme.brandColor,
      loyalty: st.loyalty_program,
    };
  });

  return [autoOpt, ...storeOpts];
}

export const PREFERRED_STORE_OPTIONS: PreferredStoreOption[] = buildPreferredStoreOptions(
  FALLBACK_COUNTRIES[0]
);

export const AISLE_LABELS: Record<string, string> = {
  frutas_verduras: 'Frutas y Verduras',
  carnes_pescados: 'Carnes y Pescados',
  proteina_vegetal: 'Proteína Vegetal',
  lacteos_huevos: 'Lácteos y Huevos',
  granos_pasta: 'Arroz, Pasta y Legumbres',
  panaderia: 'Panadería y Cereales',
  despensa: 'Despensa y Aceites',
  frutos_semillas: 'Frutos Secos y Semillas',
  congelados: 'Congelados',
};
