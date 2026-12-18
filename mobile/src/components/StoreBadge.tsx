import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLanguage } from '../i18n';
import { StoreId } from '../types/api';
import { getStoreTheme, radius } from '../theme/tokens';
import { useTheme } from '../theme/ThemeContext';

interface StoreBadgeProps {
  storeId: StoreId;
  storeName?: string;
  brandColor?: string;
  size?: 'sm' | 'md';
  showFullName?: boolean;
}

function isLightBrandColor(hex: string): boolean {
  const clean = (hex || '').replace('#', '').trim();
  let r = 0;
  let g = 0;
  let b = 0;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
  } else if (clean.length === 6) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  } else {
    return false;
  }
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.64;
}

export const StoreBadge: React.FC<StoreBadgeProps> = ({
  storeId,
  storeName,
  brandColor,
  size = 'md',
  showFullName = false,
}) => {
  const { isDark } = useTheme();
  const theme = getStoreTheme(storeId, storeName, brandColor);
  const pillBg = brandColor || theme.brandColor;
  const onLightBg = isLightBrandColor(pillBg);
  const fgColor = onLightBg ? '#111827' : '#FFFFFF';

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: pillBg,
          borderWidth: isDark || onLightBg ? 1 : 0,
          borderColor: onLightBg
            ? 'rgba(17, 24, 39, 0.16)'
            : 'rgba(255, 255, 255, 0.18)',
        },
        size === 'sm' && styles.pillSm,
      ]}
    >
      <View
        style={[
          styles.accentDot,
          {
            backgroundColor: theme.accentColor,
            borderWidth: onLightBg ? 1 : 0,
            borderColor: 'rgba(17, 24, 39, 0.25)',
          },
        ]}
      />
      <Text
        style={[styles.text, { color: fgColor }, size === 'sm' && styles.textSm]}
        numberOfLines={1}
        ellipsizeMode="tail"
      >
        {showFullName ? theme.name : theme.shortName}
      </Text>
    </View>
  );
};

interface FreshnessBadgeProps {
  source: string;
}

export const FreshnessBadge: React.FC<FreshnessBadgeProps> = ({ source }) => {
  const { tx } = useLanguage();
  const { colors, isDark } = useTheme();
  const normalized = (source || '').toLowerCase().trim();

  let label = tx('Referencia', 'Reference');
  let bg = colors.surfaceContainerHigh;
  let fg = colors.onSurfaceVariant;
  let dot = colors.outline;
  let borderColor = isDark ? colors.outlineVariant : 'rgba(118, 130, 126, 0.22)';

  if (normalized === 'live' || normalized === 'en vivo') {
    label = tx('En vivo', 'Live');
    bg = colors.successBg;
    fg = colors.success;
    dot = colors.success;
    borderColor = isDark ? 'rgba(106, 209, 163, 0.28)' : 'rgba(29, 110, 82, 0.2)';
  } else if (
    normalized === 'cached' ||
    normalized === 'hybrid' ||
    normalized === 'caché semanal' ||
    normalized === 'cache semanal' ||
    normalized === 'híbrido' ||
    normalized === 'hibrido'
  ) {
    const isHybrid =
      normalized === 'hybrid' || normalized === 'híbrido' || normalized === 'hibrido';
    label = isHybrid
      ? tx('Híbrido', 'Hybrid')
      : tx('Caché semanal', 'Weekly cache');
    bg = colors.infoBg;
    fg = colors.info;
    dot = colors.info;
    borderColor = isDark ? 'rgba(122, 192, 238, 0.28)' : 'rgba(36, 102, 140, 0.2)';
  }

  return (
    <View style={[styles.freshPill, { backgroundColor: bg, borderColor }]}>
      <View style={[styles.freshDot, { backgroundColor: dot }]} />
      <Text style={[styles.freshText, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
    gap: 6,
    alignSelf: 'flex-start',
    flexShrink: 1,
    maxWidth: '100%',
  },
  pillSm: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    gap: 5,
  },
  accentDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    flexShrink: 0,
  },
  text: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.15,
    flexShrink: 1,
  },
  textSm: {
    fontSize: 11,
  },
  freshPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: 5,
    alignSelf: 'flex-start',
    flexShrink: 0,
  },
  freshDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    flexShrink: 0,
  },
  freshText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
