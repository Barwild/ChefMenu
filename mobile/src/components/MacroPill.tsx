import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { radius } from '../theme/tokens';
import { useTheme } from '../theme/ThemeContext';

type MacroVariant = 'kcal' | 'protein' | 'carbs' | 'fat';

interface MacroPillProps {
  label: string;
  value: string | number;
  variant: MacroVariant;
  compact?: boolean;
}

export const MacroPill: React.FC<MacroPillProps> = ({
  label,
  value,
  variant,
  compact = false,
}) => {
  const { colors, isDark } = useTheme();
  const palette = {
    kcal: { bg: colors.kcalBg, fg: colors.kcal },
    protein: { bg: colors.proteinBg, fg: colors.protein },
    carbs: { bg: colors.carbsBg, fg: colors.carbs },
    fat: { bg: colors.fatBg, fg: colors.fat },
  }[variant];
  return (
    <View
      accessibilityLabel={`${label}: ${value}`}
      style={[
        styles.pill,
        {
          backgroundColor: palette.bg,
          borderWidth: isDark ? 1 : 0,
          borderColor: isDark ? 'rgba(255, 255, 255, 0.07)' : 'transparent',
        },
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
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  pillCompact: {
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  value: {
    fontWeight: '700',
  },
  textCompact: {
    fontSize: 11,
  },
});
