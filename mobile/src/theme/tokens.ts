import { Platform, ViewStyle } from 'react-native';
import { StoreId } from '../types/api';

/**
 * Material Design 3 (Material You) Emerald/Teal Culinary Design System
 * for ChefMenu Irlanda.
 *
 * Includes full M3 tonal surface hierarchy, semantic roles, typography scale,
 * shape tokens, and elevation levels while keeping backwards-compatible keys.
 */
export const colors = {
  // M3 Primary (Irish Culinary Emerald / Teal)
  primary: '#006A60',
  onPrimary: '#FFFFFF',
  primaryDark: '#004F47',
  primaryContainer: '#9EF2E4',
  onPrimaryContainer: '#00201C',
  // Legacy aliases
  primaryLight: '#9EF2E4',
  primarySoft: '#E2F5F1',

  // M3 Secondary (Muted Sage Teal)
  secondary: '#4A635F',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#CCE8E2',
  onSecondaryContainer: '#05201C',

  // M3 Tertiary (Warm Culinary Terracotta / Amber)
  tertiary: '#9C4500',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#FFDBCB',
  onTertiaryContainer: '#331200',

  // Mint / Emerald accent aliases
  mint: '#00877A',
  mintLight: '#9EF2E4',
  mintDark: '#004F47',

  // M3 Layered Tonal Surfaces
  background: '#F4FBF8',
  surface: '#FFFFFF',
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#EEF5F2',
  surfaceContainer: '#E7F0EC',
  surfaceContainerHigh: '#E0EAE5',
  surfaceContainerHighest: '#D9E4DF',
  surfaceMuted: '#E7F0EC',
  surfaceTint: '#EEF5F2',
  surfaceVariant: '#DAE5E1',

  // M3 On-Surface / Typography roles
  onSurface: '#171D1B',
  onSurfaceVariant: '#3F4946',
  text: '#171D1B',
  textSecondary: '#3F4946',
  textMuted: '#606B68',
  textLight: '#85918D',
  textInverse: '#FFFFFF',

  // M3 Outlines & Borders
  outline: '#6F7976',
  outlineVariant: '#BEC9C5',
  border: '#DCE5E1',
  borderStrong: '#BEC9C5',

  // M3 Semantic & Error roles
  error: '#BA1A1A',
  onError: '#FFFFFF',
  errorContainer: '#FFDAD6',
  onErrorContainer: '#410002',

  success: '#006E4B',
  successBg: '#D4F7E6',
  warning: '#9C4500',
  warningBg: '#FFDBCB',
  danger: '#BA1A1A',
  dangerBg: '#FFDAD6',
  info: '#006494',
  infoBg: '#D3ECFF',

  // M3 Tonal Macro Pill colors
  protein: '#005048',
  proteinBg: '#D2F6EE',
  carbs: '#7A3500',
  carbsBg: '#FFE3D4',
  fat: '#54387C',
  fatBg: '#F1E2FF',
  kcal: '#8C1D3B',
  kcalBg: '#FFE0E7',

  // Scrim for Modal Bottom Sheets
  scrim: 'rgba(13, 25, 22, 0.44)',
};

export interface StoreTheme {
  id: StoreId;
  name: string;
  shortName: string;
  brandColor: string;
  accentColor: string;
  softBg: string;
  textColor: string;
  loyaltyLabel: string;
}

export const STORE_THEMES: Record<StoreId, StoreTheme> = {
  // 🇮🇪 Ireland (7)
  tesco: {
    id: 'tesco',
    name: 'Tesco Ireland',
    shortName: 'Tesco',
    brandColor: '#00539F',
    accentColor: '#EE1C2E',
    softBg: '#EBF3FC',
    textColor: '#003F7D',
    loyaltyLabel: 'Clubcard',
  },
  dunnes: {
    id: 'dunnes',
    name: 'Dunnes Stores',
    shortName: 'Dunnes',
    brandColor: '#1F2937',
    accentColor: '#C5A059',
    softBg: '#F3F4F6',
    textColor: '#111827',
    loyaltyLabel: '€10 en €50',
  },
  supervalu: {
    id: 'supervalu',
    name: 'SuperValu',
    shortName: 'SuperValu',
    brandColor: '#E31837',
    accentColor: '#006837',
    softBg: '#FDECEF',
    textColor: '#B5122B',
    loyaltyLabel: 'Real Rewards',
  },
  aldi: {
    id: 'aldi',
    name: 'Aldi Ireland',
    shortName: 'Aldi',
    brandColor: '#00529B',
    accentColor: '#F39200',
    softBg: '#E8F2FB',
    textColor: '#003E75',
    loyaltyLabel: 'Super 6',
  },
  lidl: {
    id: 'lidl',
    name: 'Lidl Ireland',
    shortName: 'Lidl',
    brandColor: '#0050AA',
    accentColor: '#FFF000',
    softBg: '#EBF2FC',
    textColor: '#003D82',
    loyaltyLabel: 'Lidl Plus',
  },
  marks_spencer_ie: {
    id: 'marks_spencer_ie',
    name: 'M&S Food Ireland',
    shortName: 'M&S Food',
    brandColor: '#005A43',
    accentColor: '#C5A059',
    softBg: '#EAF5F1',
    textColor: '#004231',
    loyaltyLabel: 'Sparks',
  },
  eurospar_ie: {
    id: 'eurospar_ie',
    name: 'Eurospar Ireland',
    shortName: 'Eurospar',
    brandColor: '#00843D',
    accentColor: '#E31837',
    softBg: '#EAF7F0',
    textColor: '#00632E',
    loyaltyLabel: 'SuperEasy',
  },

  // 🇪🇸 Spain (9)
  mercadona: {
    id: 'mercadona',
    name: 'Mercadona',
    shortName: 'Mercadona',
    brandColor: '#009432',
    accentColor: '#F79F1F',
    softBg: '#E9F7EE',
    textColor: '#006E25',
    loyaltyLabel: 'Siempre Precios Bajos',
  },
  carrefour_es: {
    id: 'carrefour_es',
    name: 'Carrefour España',
    shortName: 'Carrefour',
    brandColor: '#004E9E',
    accentColor: '#E30613',
    softBg: '#EBF2FA',
    textColor: '#003A75',
    loyaltyLabel: 'El Club Carrefour',
  },
  lidl_es: {
    id: 'lidl_es',
    name: 'Lidl España',
    shortName: 'Lidl',
    brandColor: '#0050AA',
    accentColor: '#FFF000',
    softBg: '#EBF2FC',
    textColor: '#003D82',
    loyaltyLabel: 'Lidl Plus',
  },
  aldi_es: {
    id: 'aldi_es',
    name: 'Aldi España',
    shortName: 'Aldi',
    brandColor: '#00529B',
    accentColor: '#F39200',
    softBg: '#E8F2FB',
    textColor: '#003E75',
    loyaltyLabel: 'Superofertas',
  },
  consum: {
    id: 'consum',
    name: 'Consum',
    shortName: 'Consum',
    brandColor: '#E86C00',
    accentColor: '#FDB913',
    softBg: '#FFF3E8',
    textColor: '#B35300',
    loyaltyLabel: 'Mundo Consum',
  },
  dia: {
    id: 'dia',
    name: 'DIA',
    shortName: 'DIA',
    brandColor: '#D5001C',
    accentColor: '#FFD100',
    softBg: '#FDEBED',
    textColor: '#A30015',
    loyaltyLabel: 'ClubDIA',
  },
  alcampo: {
    id: 'alcampo',
    name: 'Alcampo',
    shortName: 'Alcampo',
    brandColor: '#E0001A',
    accentColor: '#009640',
    softBg: '#FDECEE',
    textColor: '#AD0014',
    loyaltyLabel: 'Club Alcampo',
  },
  eroski: {
    id: 'eroski',
    name: 'Eroski',
    shortName: 'Eroski',
    brandColor: '#E30613',
    accentColor: '#005596',
    softBg: '#FDECEE',
    textColor: '#B0040F',
    loyaltyLabel: 'Eroski Club',
  },
  el_corte_ingles: {
    id: 'el_corte_ingles',
    name: 'Supermercado El Corte Inglés',
    shortName: 'El Corte Inglés',
    brandColor: '#007A33',
    accentColor: '#C5A059',
    softBg: '#E9F6EE',
    textColor: '#005C26',
    loyaltyLabel: 'Tarjeta ECI',
  },

  // 🇬🇧 United Kingdom (8)
  tesco_uk: {
    id: 'tesco_uk',
    name: 'Tesco UK',
    shortName: 'Tesco',
    brandColor: '#00539F',
    accentColor: '#EE1C2E',
    softBg: '#EBF3FC',
    textColor: '#003F7D',
    loyaltyLabel: 'Clubcard',
  },
  sainsburys: {
    id: 'sainsburys',
    name: "Sainsbury's",
    shortName: "Sainsbury's",
    brandColor: '#F06C00',
    accentColor: '#7A1C4B',
    softBg: '#FFF3E8',
    textColor: '#B85200',
    loyaltyLabel: 'Nectar',
  },
  asda: {
    id: 'asda',
    name: 'Asda',
    shortName: 'Asda',
    brandColor: '#538C13',
    accentColor: '#FFC72C',
    softBg: '#EFF8E6',
    textColor: '#3E690E',
    loyaltyLabel: 'Asda Rewards',
  },
  morrisons: {
    id: 'morrisons',
    name: 'Morrisons',
    shortName: 'Morrisons',
    brandColor: '#006E3A',
    accentColor: '#FFD100',
    softBg: '#E8F6EF',
    textColor: '#00522B',
    loyaltyLabel: 'More Card',
  },
  aldi_uk: {
    id: 'aldi_uk',
    name: 'Aldi UK',
    shortName: 'Aldi',
    brandColor: '#00529B',
    accentColor: '#F39200',
    softBg: '#E8F2FB',
    textColor: '#003E75',
    loyaltyLabel: 'Super 6',
  },
  lidl_uk: {
    id: 'lidl_uk',
    name: 'Lidl GB',
    shortName: 'Lidl',
    brandColor: '#0050AA',
    accentColor: '#FFF000',
    softBg: '#EBF2FC',
    textColor: '#003D82',
    loyaltyLabel: 'Lidl Plus',
  },
  waitrose: {
    id: 'waitrose',
    name: 'Waitrose',
    shortName: 'Waitrose',
    brandColor: '#4E6F14',
    accentColor: '#C5D86D',
    softBg: '#EFF5E6',
    textColor: '#3A530F',
    loyaltyLabel: 'myWaitrose',
  },
  marks_spencer_uk: {
    id: 'marks_spencer_uk',
    name: 'M&S Food UK',
    shortName: 'M&S Food',
    brandColor: '#005A43',
    accentColor: '#C5A059',
    softBg: '#EAF5F1',
    textColor: '#004231',
    loyaltyLabel: 'Sparks',
  },

  // 🇵🇹 Portugal (7)
  continente: {
    id: 'continente',
    name: 'Continente',
    shortName: 'Continente',
    brandColor: '#E30613',
    accentColor: '#FFD100',
    softBg: '#FDECEE',
    textColor: '#B0040F',
    loyaltyLabel: 'Cartão Continente',
  },
  pingo_doce: {
    id: 'pingo_doce',
    name: 'Pingo Doce',
    shortName: 'Pingo Doce',
    brandColor: '#4A8F13',
    accentColor: '#FFD100',
    softBg: '#EEF7E7',
    textColor: '#36690E',
    loyaltyLabel: 'Poupa Mais',
  },
  mercadona_pt: {
    id: 'mercadona_pt',
    name: 'Mercadona Portugal',
    shortName: 'Mercadona',
    brandColor: '#009432',
    accentColor: '#F79F1F',
    softBg: '#E9F7EE',
    textColor: '#006E25',
    loyaltyLabel: 'Preços Baixos',
  },
  lidl_pt: {
    id: 'lidl_pt',
    name: 'Lidl Portugal',
    shortName: 'Lidl',
    brandColor: '#0050AA',
    accentColor: '#FFF000',
    softBg: '#EBF2FC',
    textColor: '#003D82',
    loyaltyLabel: 'Lidl Plus',
  },
  aldi_pt: {
    id: 'aldi_pt',
    name: 'Aldi Portugal',
    shortName: 'Aldi',
    brandColor: '#00529B',
    accentColor: '#F39200',
    softBg: '#E8F2FB',
    textColor: '#003E75',
    loyaltyLabel: 'Super Ofertas',
  },
  auchan_pt: {
    id: 'auchan_pt',
    name: 'Auchan Portugal',
    shortName: 'Auchan',
    brandColor: '#E0001A',
    accentColor: '#009640',
    softBg: '#FDECEE',
    textColor: '#AD0014',
    loyaltyLabel: 'Clube Auchan',
  },
  intermarche_pt: {
    id: 'intermarche_pt',
    name: 'Intermarché Portugal',
    shortName: 'Intermarché',
    brandColor: '#CC0000',
    accentColor: '#F59E0B',
    softBg: '#FCECEC',
    textColor: '#990000',
    loyaltyLabel: 'Cartão Poupança',
  },

  // 🇫🇷 France (7)
  leclerc: {
    id: 'leclerc',
    name: 'E.Leclerc',
    shortName: 'E.Leclerc',
    brandColor: '#0066CC',
    accentColor: '#FF6600',
    softBg: '#EBF4FC',
    textColor: '#004C99',
    loyaltyLabel: 'Ticket E.Leclerc',
  },
  carrefour_fr: {
    id: 'carrefour_fr',
    name: 'Carrefour France',
    shortName: 'Carrefour',
    brandColor: '#004E9E',
    accentColor: '#E30613',
    softBg: '#EBF2FA',
    textColor: '#003A75',
    loyaltyLabel: 'Club Carrefour',
  },
  intermarche_fr: {
    id: 'intermarche_fr',
    name: 'Intermarché',
    shortName: 'Intermarché',
    brandColor: '#CC0000',
    accentColor: '#F59E0B',
    softBg: '#FCECEC',
    textColor: '#990000',
    loyaltyLabel: 'Carte Fidélité',
  },
  auchan_fr: {
    id: 'auchan_fr',
    name: 'Auchan France',
    shortName: 'Auchan',
    brandColor: '#E0001A',
    accentColor: '#009640',
    softBg: '#FDECEE',
    textColor: '#AD0014',
    loyaltyLabel: 'Carte Waaoh!',
  },
  systeme_u: {
    id: 'systeme_u',
    name: 'Coopérative U / Super U',
    shortName: 'Super U',
    brandColor: '#007799',
    accentColor: '#E30613',
    softBg: '#E8F5F8',
    textColor: '#005973',
    loyaltyLabel: 'Carte U',
  },
  lidl_fr: {
    id: 'lidl_fr',
    name: 'Lidl France',
    shortName: 'Lidl',
    brandColor: '#0050AA',
    accentColor: '#FFF000',
    softBg: '#EBF2FC',
    textColor: '#003D82',
    loyaltyLabel: 'Lidl Plus',
  },
  aldi_fr: {
    id: 'aldi_fr',
    name: 'Aldi France',
    shortName: 'Aldi',
    brandColor: '#00529B',
    accentColor: '#F39200',
    softBg: '#E8F2FB',
    textColor: '#003E75',
    loyaltyLabel: 'Prix Bas Aldi',
  },

  // 🇩🇪 Germany (7)
  rewe: {
    id: 'rewe',
    name: 'REWE',
    shortName: 'REWE',
    brandColor: '#CC071E',
    accentColor: '#FFD100',
    softBg: '#FCECEE',
    textColor: '#990516',
    loyaltyLabel: 'REWE Bonus',
  },
  edeka: {
    id: 'edeka',
    name: 'EDEKA',
    shortName: 'EDEKA',
    brandColor: '#005CA9',
    accentColor: '#FFED00',
    softBg: '#EBF3FA',
    textColor: '#00447D',
    loyaltyLabel: 'EDEKA App',
  },
  aldi_de: {
    id: 'aldi_de',
    name: 'ALDI Süd / Nord',
    shortName: 'ALDI',
    brandColor: '#00529B',
    accentColor: '#F39200',
    softBg: '#E8F2FB',
    textColor: '#003E75',
    loyaltyLabel: 'ALDI Preis',
  },
  lidl_de: {
    id: 'lidl_de',
    name: 'Lidl Deutschland',
    shortName: 'Lidl',
    brandColor: '#0050AA',
    accentColor: '#FFF000',
    softBg: '#EBF2FC',
    textColor: '#003D82',
    loyaltyLabel: 'Lidl Plus',
  },
  kaufland: {
    id: 'kaufland',
    name: 'Kaufland',
    shortName: 'Kaufland',
    brandColor: '#E10915',
    accentColor: '#FFD100',
    softBg: '#FDECEE',
    textColor: '#AB0710',
    loyaltyLabel: 'Kaufland Card',
  },
  penny: {
    id: 'penny',
    name: 'PENNY',
    shortName: 'PENNY',
    brandColor: '#CD1719',
    accentColor: '#FFCC00',
    softBg: '#FCECEE',
    textColor: '#9B1113',
    loyaltyLabel: 'PENNY App',
  },
  netto: {
    id: 'netto',
    name: 'Netto Marken-Discount',
    shortName: 'Netto',
    brandColor: '#C90022',
    accentColor: '#FFE500',
    softBg: '#FCEBED',
    textColor: '#960019',
    loyaltyLabel: 'Netto-App',
  },

  // 🇮🇹 Italy (7)
  conad: {
    id: 'conad',
    name: 'Conad',
    shortName: 'Conad',
    brandColor: '#E30613',
    accentColor: '#F7941D',
    softBg: '#FDECEE',
    textColor: '#B0040F',
    loyaltyLabel: 'Carta Insieme',
  },
  coop_it: {
    id: 'coop_it',
    name: 'Coop Italia',
    shortName: 'Coop',
    brandColor: '#E30613',
    accentColor: '#008542',
    softBg: '#FDECEE',
    textColor: '#B0040F',
    loyaltyLabel: 'Socio Coop',
  },
  esselunga: {
    id: 'esselunga',
    name: 'Esselunga',
    shortName: 'Esselunga',
    brandColor: '#004B93',
    accentColor: '#E30613',
    softBg: '#EBF2FA',
    textColor: '#00376B',
    loyaltyLabel: 'Carta Fìdaty',
  },
  eurospin: {
    id: 'eurospin',
    name: 'Eurospin',
    shortName: 'Eurospin',
    brandColor: '#0054A6',
    accentColor: '#FFD200',
    softBg: '#EBF2FA',
    textColor: '#003E7A',
    loyaltyLabel: 'App Eurospin',
  },
  carrefour_it: {
    id: 'carrefour_it',
    name: 'Carrefour Italia',
    shortName: 'Carrefour',
    brandColor: '#004E9E',
    accentColor: '#E30613',
    softBg: '#EBF2FA',
    textColor: '#003A75',
    loyaltyLabel: 'SpesAmica',
  },
  lidl_it: {
    id: 'lidl_it',
    name: 'Lidl Italia',
    shortName: 'Lidl',
    brandColor: '#0050AA',
    accentColor: '#FFF000',
    softBg: '#EBF2FC',
    textColor: '#003D82',
    loyaltyLabel: 'Lidl Plus',
  },
  aldi_it: {
    id: 'aldi_it',
    name: 'ALDI Italia',
    shortName: 'ALDI',
    brandColor: '#00529B',
    accentColor: '#F39200',
    softBg: '#E8F2FB',
    textColor: '#003E75',
    loyaltyLabel: 'Super Offerte',
  },
};

export function getStoreTheme(
  storeId: StoreId,
  storeName?: string,
  brandColor?: string
): StoreTheme {
  const existing = STORE_THEMES[storeId];
  if (existing) return existing;

  const fallbackName =
    storeName?.trim() ||
    storeId
      .replace(/_(ie|es|gb|uk|pt|fr|de|it)$/i, '')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  const shortName =
    fallbackName.length > 14 ? fallbackName.split(' ')[0] : fallbackName;

  return {
    id: storeId,
    name: fallbackName,
    shortName,
    brandColor: brandColor || colors.primary,
    accentColor: '#FFD100',
    softBg: colors.surfaceContainerLow,
    textColor: colors.onSurface,
    loyaltyLabel: 'Club Ahorro',
  };
}

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

// M3 Shape System (12 / 16 / 24 / 28 / full)
export const radius = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 28,
  full: 999,
};

// M3 Type Scale + legacy aliases
export const typography = {
  displaySmall: {
    fontSize: 34,
    lineHeight: 42,
    fontWeight: '700' as const,
    color: colors.onSurface,
    letterSpacing: -0.5,
  },
  headlineSmall: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700' as const,
    color: colors.onSurface,
    letterSpacing: -0.3,
  },
  titleLarge: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700' as const,
    color: colors.onSurface,
    letterSpacing: -0.2,
  },
  titleMedium: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '600' as const,
    color: colors.onSurface,
    letterSpacing: 0.1,
  },
  bodyMedium: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400' as const,
    color: colors.onSurfaceVariant,
    letterSpacing: 0.15,
  },
  labelLarge: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600' as const,
    color: colors.onSurface,
    letterSpacing: 0.1,
  },
  labelMedium: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600' as const,
    color: colors.onSurfaceVariant,
    letterSpacing: 0.4,
  },
  labelSmall: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600' as const,
    color: colors.textMuted,
    letterSpacing: 0.4,
  },

  // Backwards-compatible aliases
  h1: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700' as const,
    color: colors.onSurface,
    letterSpacing: -0.3,
  },
  h2: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700' as const,
    color: colors.onSurface,
    letterSpacing: -0.2,
  },
  h3: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600' as const,
    color: colors.onSurface,
  },
  body: {
    fontSize: 14,
    fontWeight: '400' as const,
    color: colors.onSurfaceVariant,
    lineHeight: 20,
  },
  bodyStrong: {
    fontSize: 14,
    fontWeight: '600' as const,
    color: colors.onSurface,
    lineHeight: 20,
  },
  caption: {
    fontSize: 12,
    fontWeight: '500' as const,
    color: colors.textMuted,
  },
  micro: {
    fontSize: 11,
    fontWeight: '600' as const,
    color: colors.textMuted,
  },
};

type ShadowKey = 'subtle' | 'card' | 'elevated' | 'level1' | 'level2' | 'level3' | 'fab';

const level1: ViewStyle = Platform.select<ViewStyle>({
  web: {
    boxShadow: '0px 1px 3px rgba(0, 32, 28, 0.08), 0px 1px 2px rgba(0, 32, 28, 0.05)',
  } as ViewStyle,
  default: {
    shadowColor: '#00201C',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.07,
    shadowRadius: 3,
    elevation: 1,
  },
}) as ViewStyle;

const level2: ViewStyle = Platform.select<ViewStyle>({
  web: {
    boxShadow: '0px 2px 6px rgba(0, 32, 28, 0.08), 0px 1px 3px rgba(0, 32, 28, 0.06)',
  } as ViewStyle,
  default: {
    shadowColor: '#00201C',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.09,
    shadowRadius: 6,
    elevation: 3,
  },
}) as ViewStyle;

const level3: ViewStyle = Platform.select<ViewStyle>({
  web: {
    boxShadow: '0px 6px 16px rgba(0, 32, 28, 0.14), 0px 2px 6px rgba(0, 32, 28, 0.08)',
  } as ViewStyle,
  default: {
    shadowColor: '#00201C',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 6,
  },
}) as ViewStyle;

export const shadows: Record<ShadowKey, ViewStyle> = {
  subtle: level1,
  card: level2,
  elevated: level3,
  level1,
  level2,
  level3,
  fab: level3,
};

export const MAX_SHELL_WIDTH = 520;
