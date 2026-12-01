import { DietType, NutritionGoal, PreferredStoreId } from '../types/api';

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
    description: 'Apta para celíacos: arroz, patata irlandesa, quinoa, pasta y pan sin gluten.',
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

export interface PreferredStoreOption {
  id: PreferredStoreId;
  label: string;
  subtitle: string;
  color: string;
}

export const PREFERRED_STORE_OPTIONS: PreferredStoreOption[] = [
  {
    id: 'auto',
    label: 'Automático: el más barato',
    subtitle: 'Compara los 5 súper de Irlanda y elige la cesta más económica',
    color: '#0F766E',
  },
  {
    id: 'aldi',
    label: 'Aldi Ireland',
    subtitle: 'Precios bajos diarios y ofertas Super 6',
    color: '#00529B',
  },
  {
    id: 'lidl',
    label: 'Lidl Ireland',
    subtitle: 'Gran relación calidad-precio y cupones Lidl Plus',
    color: '#0050AA',
  },
  {
    id: 'tesco',
    label: 'Tesco Ireland',
    subtitle: 'Amplio surtido con descuentos Clubcard',
    color: '#00539F',
  },
  {
    id: 'dunnes',
    label: 'Dunnes Stores',
    subtitle: 'Calidad irlandesa y vales de €10 por cada €50',
    color: '#1F2937',
  },
  {
    id: 'supervalu',
    label: 'SuperValu',
    subtitle: 'Producto local irlandés y puntos Real Rewards',
    color: '#E31837',
  },
];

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
