import { Platform, ViewStyle } from 'react-native';
import { StoreId } from '../types/api';

/**
 * Material Design 3 (Material You) Emerald/Teal Culinary Design System
 * for ChefMenu Irlanda.
 *
 * Includes full M3 tonal surface hierarchy, semantic roles, typography scale,
 * shape tokens, and elevation levels while keeping backwards-compatible keys.
 */
export type ThemeMode = 'light' | 'dark';

export const lightColors = {
  // M3 Primary (Softened Culinary Emerald / Teal)
  primary: '#1B6B61',
  onPrimary: '#FFFFFF',
  primaryDark: '#125048',
  primaryContainer: '#CFEBE5',
  onPrimaryContainer: '#0C3530',
  // Legacy aliases
  primaryLight: '#CFEBE5',
  primarySoft: '#E7F3F0',

  // M3 Secondary (Muted Sage Teal)
  secondary: '#4F6662',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#DCE9E5',
  onSecondaryContainer: '#18302C',

  // M3 Tertiary (Warm Culinary Terracotta / Amber)
  tertiary: '#9D5320',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#FBE2D4',
  onTertiaryContainer: '#3E1D07',

  // Mint / Emerald accent aliases
  mint: '#238276',
  mintLight: '#CFEBE5',
  mintDark: '#125048',

  // M3 Layered Tonal Surfaces (Soft warm-sage neutrals, low glare)
  background: '#F2F5F3',
  surface: '#FAFBF9',
  surfaceContainerLowest: '#FCFDFC',
  surfaceContainerLow: '#EEF2EF',
  surfaceContainer: '#E6ECE8',
  surfaceContainerHigh: '#DEE6E1',
  surfaceContainerHighest: '#D6DFDA',
  surfaceMuted: '#E6ECE8',
  surfaceTint: '#EEF2EF',
  surfaceVariant: '#DCE4DF',

  // M3 On-Surface / Typography roles (Soft charcoal, comfortable contrast)
  onSurface: '#232D2A',
  onSurfaceVariant: '#4B5753',
  text: '#232D2A',
  textSecondary: '#4B5753',
  textMuted: '#6A7772',
  textLight: '#8B9793',
  textInverse: '#FAFBF9',

  // M3 Outlines & Borders (Subtle, non-harsh)
  outline: '#76827E',
  outlineVariant: '#C7D1CD',
  border: '#DFE6E2',
  borderStrong: '#C7D1CD',

  // M3 Semantic & Error roles
  error: '#B53835',
  onError: '#FFFFFF',
  errorContainer: '#FADEDC',
  onErrorContainer: '#4A1211',

  success: '#1D6E52',
  successBg: '#DCF3E8',
  warning: '#9D5320',
  warningBg: '#FBE2D4',
  danger: '#B53835',
  dangerBg: '#FADEDC',
  info: '#24668C',
  infoBg: '#DCECF7',

  // M3 Tonal Macro Pill colors (Soft pastels, readable text)
  protein: '#185951',
  proteinBg: '#DCF1EC',
  carbs: '#824417',
  carbsBg: '#F9E6DA',
  fat: '#5A417D',
  fatBg: '#EFE5F9',
  kcal: '#892D46',
  kcalBg: '#F9E2E8',

  // Scrim for Modal Bottom Sheets
  scrim: 'rgba(18, 28, 25, 0.38)',

  // Tonal container inset pills / glass overlays
  containerOverlay: 'rgba(255, 255, 255, 0.64)',
  containerBorder: 'rgba(18, 80, 72, 0.16)',
};

export type ThemeColors = typeof lightColors;

export const darkColors: ThemeColors = {
  // M3 Primary (Soft Luminous Teal on Dark)
  primary: '#5CD3C2',
  onPrimary: '#062722',
  primaryDark: '#82E5D6',
  primaryContainer: '#133832',
  onPrimaryContainer: '#D7F7F1',
  // Legacy aliases
  primaryLight: '#1B4740',
  primarySoft: '#142E2A',

  // M3 Secondary (Rich Dark Slate-Sage)
  secondary: '#A0C6BE',
  onSecondary: '#0E2521',
  secondaryContainer: '#1E3430',
  onSecondaryContainer: '#D8EDE8',

  // M3 Tertiary (Warm Culinary Amber on Dark)
  tertiary: '#F2B488',
  onTertiary: '#361703',
  tertiaryContainer: '#442512',
  onTertiaryContainer: '#FCE3CF',

  // Mint / Emerald accent aliases
  mint: '#5CD3C2',
  mintLight: '#1B4740',
  mintDark: '#82E5D6',

  // M3 Layered Tonal Surfaces (Rich deep forest-slate, WCAG AA contrast)
  background: '#0F1614',
  surface: '#151E1C',
  surfaceContainerLowest: '#121A18',
  surfaceContainerLow: '#192421',
  surfaceContainer: '#1E2B28',
  surfaceContainerHigh: '#243330',
  surfaceContainerHighest: '#2B3C38',
  surfaceMuted: '#1E2B28',
  surfaceTint: '#192421',
  surfaceVariant: '#22302D',

  // M3 On-Surface / Typography roles (Crisp warm off-white, high contrast)
  onSurface: '#E7F0ED',
  onSurfaceVariant: '#BFD1CB',
  text: '#E7F0ED',
  textSecondary: '#BFD1CB',
  textMuted: '#96AAA4',
  textLight: '#7A8E88',
  textInverse: '#0F1614',

  // M3 Outlines & Borders
  outline: '#6F827C',
  outlineVariant: '#33443F',
  border: '#273632',
  borderStrong: '#384A45',

  // M3 Semantic & Error roles
  error: '#F2938E',
  onError: '#3D0B09',
  errorContainer: '#4A1A19',
  onErrorContainer: '#FCE4E2',

  success: '#6EE0AE',
  successBg: '#143829',
  warning: '#F2B488',
  warningBg: '#422613',
  danger: '#F2938E',
  dangerBg: '#4A1A19',
  info: '#82C8F5',
  infoBg: '#153244',

  // M3 Tonal Macro Pill colors (Deep dark badges, crisp readable text)
  protein: '#80E5D6',
  proteinBg: '#143630',
  carbs: '#F4B88E',
  carbsBg: '#3E2516',
  fat: '#D1B5F6',
  fatBg: '#2E2042',
  kcal: '#F49CB4',
  kcalBg: '#401B26',

  // Scrim for Modal Bottom Sheets
  scrim: 'rgba(5, 9, 8, 0.68)',

  // Tonal container inset pills / glass overlays (rich dark forest inset, never washed-out gray)
  containerOverlay: 'rgba(9, 20, 18, 0.54)',
  containerBorder: 'rgba(130, 229, 214, 0.22)',
};

export function getThemeColors(mode: ThemeMode): ThemeColors {
  return mode === 'dark' ? darkColors : lightColors;
}

export const colors = lightColors;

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
