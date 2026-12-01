import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../theme/tokens';

type MacroVariant = 'kcal' | 'protein' | 'carbs' | 'fat';

interface MacroPillProps {
  label: string;
  value: string | number;
  variant: MacroVariant;
  compact?: boolean;
}

const VARIANT_COLORS: Record<MacroVariant, { bg: string; fg: string }> = {
  kcal: { bg: colors.kcalBg, fg: colors.kcal },
  protein: { bg: colors.proteinBg, fg: colors.protein },
  carbs: { bg: colors.carbsBg, fg: colors.carbs },
  fat: { bg: colors.fatBg, fg: colors.fat },
};

export const MacroPill: React.FC<MacroPillProps> = ({
  label,
  value,
  variant,
  compact = false,
}) => {
  const palette = VARIANT_COLORS[variant];
  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: palette.bg },
        compact && styles.pillCompact,
      ]}
    >
      <Text style={[styles.label, { color: palette.fg }, compact && styles.textCompact]}>
        {label}{' '}
        <Text style={styles.value}>{value}</Text>
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  pillCompact: {
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
  },
  value: {
    fontWeight: '800',
  },
  textCompact: {
    fontSize: 10,
  },
});
