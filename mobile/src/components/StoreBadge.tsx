import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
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

export const StoreBadge: React.FC<StoreBadgeProps> = ({
  storeId,
  storeName,
  brandColor,
  size = 'md',
  showFullName = false,
}) => {
  const theme = getStoreTheme(storeId, storeName, brandColor);
  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: theme.brandColor },
        size === 'sm' && styles.pillSm,
      ]}
    >
      <View style={[styles.accentDot, { backgroundColor: theme.accentColor }]} />
      <Text style={[styles.text, size === 'sm' && styles.textSm]} numberOfLines={1}>
        {showFullName ? theme.name : theme.shortName}
      </Text>
    </View>
  );
};

interface FreshnessBadgeProps {
  source: string;
}

export const FreshnessBadge: React.FC<FreshnessBadgeProps> = ({ source }) => {
  const { colors } = useTheme();
  let label = 'Referencia';
  let bg = colors.surfaceContainerHigh;
  let fg = colors.onSurfaceVariant;
  let dot = colors.outline;

  if (source === 'live') {
    label = 'En vivo';
    bg = colors.successBg;
    fg = colors.success;
    dot = colors.success;
  } else if (source === 'cached' || source === 'hybrid') {
    label = source === 'hybrid' ? 'Híbrido' : 'Caché semanal';
    bg = colors.infoBg;
    fg = colors.info;
    dot = colors.info;
  }

  return (
    <View style={[styles.freshPill, { backgroundColor: bg }]}>
      <View style={[styles.freshDot, { backgroundColor: dot }]} />
      <Text style={[styles.freshText, { color: fg }]}>{label}</Text>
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
  },
  text: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.15,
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
    gap: 5,
    alignSelf: 'flex-start',
  },
  freshDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  freshText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
