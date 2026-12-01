import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { StoreId } from '../types/api';
import { colors, radius, STORE_THEMES } from '../theme/tokens';

interface StoreBadgeProps {
  storeId: StoreId;
  size?: 'sm' | 'md';
  showFullName?: boolean;
}

export const StoreBadge: React.FC<StoreBadgeProps> = ({
  storeId,
  size = 'md',
  showFullName = false,
}) => {
  const theme = STORE_THEMES[storeId];
  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: theme.brandColor },
        size === 'sm' && styles.pillSm,
      ]}
    >
      <View style={[styles.accentDot, { backgroundColor: theme.accentColor }]} />
      <Text style={[styles.text, size === 'sm' && styles.textSm]}>
        {showFullName ? theme.name : theme.shortName}
      </Text>
    </View>
  );
};

interface FreshnessBadgeProps {
  source: string;
}

export const FreshnessBadge: React.FC<FreshnessBadgeProps> = ({ source }) => {
  let label = 'Referencia IE';
  let bg = colors.surfaceMuted;
  let fg = colors.textSecondary;
  let dot = colors.textMuted;

  if (source === 'live') {
    label = 'En vivo';
    bg = colors.successBg;
    fg = colors.success;
    dot = colors.mint;
  } else if (source === 'cached' || source === 'hybrid') {
    label = source === 'hybrid' ? 'Híbrido IE' : 'Caché';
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
    borderRadius: radius.full,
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
    color: colors.textInverse,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  textSm: {
    fontSize: 11,
  },
  freshPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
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
    fontWeight: '700',
  },
});
