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
  description: string;
  icon: string;
  badge?: string;
}

export const DIET_OPTIONS: DietOption[] = [
  {
    id: 'mediterranea',
    label: 'Mediterránea',
    description: 'Aceite de oliva, legumbres, verduras, pescado y granos integrales.',
    icon: 'leaf-outline',
    badge: 'Popular',
  },
  {
    id: 'omnivora',
    label: 'Omnívora equilibrada',
    description: 'Menú variado con carnes magras, pescado, huevos, lácteos y vegetales.',
    icon: 'restaurant-outline',
  },
  {
    id: 'alta_proteina',
    label: 'Alta en proteína',
    description: 'Enfocada en saciedad y músculo con pollo, huevos, yogur griego y legumbres.',
    icon: 'barbell-outline',
    badge: 'Fitness',
  },
  {
    id: 'vegetariana',
    label: 'Vegetariana',
    description: 'Sin carne ni pescado. Rica en huevos, lácteos, tofu, legumbres y verduras.',
    icon: 'nutrition-outline',
  },
  {
    id: 'vegana',
    label: 'Vegana 100%',
    description: 'Solo ingredientes vegetales: tofu, lentejas, garbanzos, avena y bebida vegetal.',
    icon: 'flower-outline',
  },
  {
    id: 'keto',
    label: 'Keto / Low-Carb',
    description: 'Baja en hidratos, rica en grasas saludables, aguacate, huevo y proteína.',
    icon: 'flame-outline',
  },
  {
    id: 'sin_gluten',
    label: 'Sin gluten',
    description: 'Apta para celíacos: arroz, patata, quinoa, pasta y pan sin gluten.',
    icon: 'shield-checkmark-outline',
  },
  {
    id: 'sin_lactosa',
    label: 'Sin lactosa',
    description: 'Sin leche ni quesos tradicionales; usa bebida de avena y alternativas vegetales.',
    icon: 'water-outline',
  },
];

export interface DietExtraOption {
  id: string;
  label: string;
  icon: string;
}

export const DIET_EXTRA_OPTIONS: DietExtraOption[] = [
  { id: 'sin_gluten', label: 'Sin gluten', icon: 'ban-outline' },
  { id: 'sin_lactosa', label: 'Sin lactosa', icon: 'water-outline' },
  { id: 'alta_proteina', label: 'Extra proteína', icon: 'barbell-outline' },
  { id: 'rapido', label: 'Recetas rápidas (≤15 min)', icon: 'flash-outline' },
  { id: 'economico', label: 'Máximo ahorro', icon: 'wallet-outline' },
  { id: 'bajo_carbohidratos', label: 'Bajo en carbohidratos', icon: 'flame-outline' },
  { id: 'batch_cooking', label: 'Ideal para táper', icon: 'cube-outline' },
];

export interface PortionOption {
  id: PortionSize;
  label: string;
  subtitle: string;
  icon: string;
}

export const PORTION_OPTIONS: PortionOption[] = [
  {
    id: 'poco',
    label: 'Como poco',
    subtitle: 'Raciones ligeras (-22% cantidad)',
    icon: 'cafe-outline',
  },
  {
    id: 'normal',
    label: 'Normal',
    subtitle: 'Ración estándar equilibrada',
    icon: 'restaurant-outline',
  },
  {
    id: 'mucho',
    label: 'Como mucho',
    subtitle: 'Raciones abundantes (+28% cantidad)',
    icon: 'flame-outline',
  },
];

export interface CalorieOption {
  kcal: number | null;
  label: string;
  subtitle: string;
}

export const CALORIE_OPTIONS: CalorieOption[] = [
  {
    kcal: null,
    label: 'Automático',
    subtitle: 'Según tu dieta y cantidad',
  },
  {
    kcal: 1200,
    label: '1.200 kcal',
    subtitle: 'Déficit intenso',
  },
  {
    kcal: 1400,
    label: '1.400 kcal',
    subtitle: 'Déficit moderado',
  },
  {
    kcal: 1600,
    label: '1.600 kcal',
    subtitle: 'Control ligero',
  },
  {
    kcal: 1800,
    label: '1.800 kcal',
    subtitle: 'Mantenimiento ligero',
  },
  {
    kcal: 2100,
    label: '2.100 kcal',
    subtitle: 'Equilibrado',
  },
  {
    kcal: 2500,
    label: '2.500 kcal',
    subtitle: 'Activo / músculo',
  },
  {
    kcal: 2900,
    label: '2.900 kcal',
    subtitle: 'Alta energía',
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

export interface GoalOption {
  id: NutritionGoal;
  label: string;
  subtitle: string;
  icon: string;
}

export const GOAL_OPTIONS: GoalOption[] = [
  {
    id: 'ahorro',
    label: 'Máximo ahorro',
    subtitle: 'Prioriza ingredientes económicos y cero desperdicio',
    icon: 'wallet-outline',
  },
  {
    id: 'equilibrada',
    label: 'Equilibrada',
    subtitle: 'Balance ideal entre sabor, nutrición y precio',
    icon: 'heart-outline',
  },
  {
    id: 'perder_peso',
    label: 'Perder peso',
    subtitle: 'Déficit calórico ligero y alta saciedad',
    icon: 'trending-down-outline',
  },
  {
    id: 'ganar_musculo',
    label: 'Ganar músculo',
    subtitle: 'Más proteína y energía para entrenar',
    icon: 'fitness-outline',
  },
];

export interface ChipItem {
  id: string;
  label: string;
}

export const COMMON_DISLIKES: ChipItem[] = [
  { id: 'brocoli', label: 'Brócoli' },
  { id: 'coliflor', label: 'Coliflor' },
  { id: 'champinones', label: 'Champiñones' },
  { id: 'espinacas', label: 'Espinacas' },
  { id: 'tofu', label: 'Tofu' },
  { id: 'atun_lata', label: 'Atún' },
  { id: 'salmon', label: 'Salmón' },
  { id: 'gambas', label: 'Gambas' },
  { id: 'aceitunas', label: 'Aceitunas' },
  { id: 'aguacate', label: 'Aguacate' },
  { id: 'queso_cottage', label: 'Queso cottage' },
  { id: 'cebolla', label: 'Cebolla' },
];

export const ALLERGY_OPTIONS: ChipItem[] = [
  { id: 'gluten', label: 'Gluten' },
  { id: 'lactosa', label: 'Lactosa' },
  { id: 'frutos_secos', label: 'Frutos secos' },
  { id: 'cacahuete', label: 'Cacahuete' },
  { id: 'huevo', label: 'Huevo' },
  { id: 'pescado', label: 'Pescado' },
  { id: 'marisco', label: 'Marisco' },
  { id: 'soja', label: 'Soja' },
  { id: 'sesamo', label: 'Sésamo' },
];

export const DEFAULT_PANTRY_OPTIONS: ChipItem[] = [
  { id: 'aceite_oliva', label: 'Aceite de oliva' },
  { id: 'ajo', label: 'Ajo' },
  { id: 'especias_curry', label: 'Especias / Curry' },
  { id: 'salsa_soja', label: 'Salsa de soja' },
  { id: 'caldo_verduras', label: 'Caldo de verduras' },
  { id: 'miel', label: 'Miel' },
  { id: 'arroz_basmati', label: 'Arroz basmati' },
  { id: 'avena', label: 'Avena' },
  { id: 'pasta_integral', label: 'Pasta integral' },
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

export function buildPreferredStoreOptions(countryInfo: CountryInfo): PreferredStoreOption[] {
  const autoOpt: PreferredStoreOption = {
    id: 'auto',
    label: 'Automático: el más barato',
    subtitle: `Compara los ${countryInfo.stores.length} súper de ${countryInfo.name} y elige la cesta más económica`,
    color: '#0F766E',
  };

  const storeOpts: PreferredStoreOption[] = countryInfo.stores.map((st) => {
    const theme = getStoreTheme(st.store_id, st.name, st.brand_color);
    return {
      id: st.store_id,
      label: st.name,
      subtitle: st.loyalty_tip
        ? `${st.loyalty_program} · ${st.loyalty_tip}`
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
