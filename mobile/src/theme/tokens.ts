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
};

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
