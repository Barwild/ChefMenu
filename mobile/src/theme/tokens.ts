import { Platform, ViewStyle } from 'react-native';
import { StoreId } from '../types/api';

export const colors = {
  // Primary Irish culinary emerald palette
  primary: '#0F766E',
  primaryDark: '#115E59',
  primaryLight: '#CCFBF1',
  primarySoft: '#E6F7F5',

  // Mint accents
  mint: '#10B981',
  mintLight: '#D1FAE5',
  mintDark: '#047857',

  // Warm parchment background & crisp elevated cards
  background: '#F6F5F0',
  surface: '#FFFFFF',
  surfaceMuted: '#F1EFE8',
  surfaceTint: '#FAF9F5',

  // Slate typography
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  textLight: '#94A3B8',
  textInverse: '#FFFFFF',

  // Borders
  border: '#E5E3DA',
  borderStrong: '#CBD5E1',

  // Semantic colors
  success: '#059669',
  successBg: '#ECFDF5',
  warning: '#D97706',
  warningBg: '#FFFBEB',
  danger: '#DC2626',
  dangerBg: '#FEF2F2',
  info: '#0284C7',
  infoBg: '#F0F9FF',

  // Macro pill colors
  protein: '#0F766E',
  proteinBg: '#CCFBF1',
  carbs: '#B45309',
  carbsBg: '#FEF3C7',
  fat: '#7C3AED',
  fatBg: '#EDE9FE',
  kcal: '#BE123C',
  kcalBg: '#FFE4E6',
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

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
};

export const typography = {
  h1: {
    fontSize: 26,
    fontWeight: '800' as const,
    color: colors.text,
    letterSpacing: -0.5,
  },
  h2: {
    fontSize: 20,
    fontWeight: '700' as const,
    color: colors.text,
    letterSpacing: -0.3,
  },
  h3: {
    fontSize: 16,
    fontWeight: '700' as const,
    color: colors.text,
  },
  body: {
    fontSize: 14,
    fontWeight: '400' as const,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  bodyStrong: {
    fontSize: 14,
    fontWeight: '600' as const,
    color: colors.text,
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

export const shadows: Record<'card' | 'elevated' | 'subtle', ViewStyle> = {
  subtle: Platform.select<ViewStyle>({
    web: {
      boxShadow: '0px 1px 3px rgba(15, 23, 42, 0.05)',
    } as ViewStyle,
    default: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.05,
      shadowRadius: 3,
      elevation: 1,
    },
  }) as ViewStyle,
  card: Platform.select<ViewStyle>({
    web: {
      boxShadow: '0px 4px 14px rgba(15, 23, 42, 0.06)',
    } as ViewStyle,
    default: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.07,
      shadowRadius: 8,
      elevation: 3,
    },
  }) as ViewStyle,
  elevated: Platform.select<ViewStyle>({
    web: {
      boxShadow: '0px 10px 28px rgba(15, 23, 42, 0.12)',
    } as ViewStyle,
    default: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.12,
      shadowRadius: 14,
      elevation: 6,
    },
  }) as ViewStyle,
};

export const MAX_SHELL_WIDTH = 520;
