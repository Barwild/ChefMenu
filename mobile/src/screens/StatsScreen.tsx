import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PlanResponse } from '../types/api';
import { useLanguage } from '../i18n';
import {
  MAX_SHELL_WIDTH,
  radius,
  shadows,
  spacing,
  ThemeColors,
  typography,
} from '../theme/tokens';
import { useTheme } from '../theme/ThemeContext';
import { AppLogo } from '../components/AppLogo';
import { LanguageToggle } from '../components/LanguageToggle';
import { ProgressBar } from '../components/ProgressBar';

interface StatsScreenProps {
  plan: PlanResponse;
  consumedKeys: string[];
  onResetConsumed: () => void;
}

export const StatsScreen: React.FC<StatsScreenProps> = ({
  plan,
  consumedKeys,
  onResetConsumed,
}) => {
  const { tx, tDayName } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const stats = useMemo(() => {
    let planKcal = 0;
    let planP = 0;
    let planC = 0;
    let planF = 0;
    let consumedKcal = 0;
    let consumedP = 0;
    let consumedC = 0;
    let consumedF = 0;
    let totalMeals = 0;
    let consumedCount = 0;
    const consumedSet = new Set(consumedKeys);

    const perDay = plan.days.map((day) => {
      let dayConsumedKcal = 0;
      let dayConsumedCount = 0;
      for (const meal of day.meals) {
        totalMeals += 1;
        planKcal += meal.kcal_per_serving;
        planP += meal.protein_g;
        planC += meal.carbs_g;
        planF += meal.fat_g;
        if (consumedSet.has(`${day.day_number}:${meal.slot}`)) {
          consumedCount += 1;
          dayConsumedCount += 1;
          dayConsumedKcal += meal.kcal_per_serving;
          consumedKcal += meal.kcal_per_serving;
          consumedP += meal.protein_g;
          consumedC += meal.carbs_g;
          consumedF += meal.fat_g;
        }
      }
      return {
        dayNumber: day.day_number,
        dayName: day.day_name,
        plannedKcal: day.kcal_per_person,
        consumedKcal: dayConsumedKcal,
        totalMeals: day.meals.length,
        consumedMeals: dayConsumedCount,
      };
    });

    const planMacroKcal = Math.max(1, 4 * planP + 4 * planC + 9 * planF);
    const consumedMacroKcal = Math.max(1, 4 * consumedP + 4 * consumedC + 9 * consumedF);

    return {
      planKcal,
      planP,
      planC,
      planF,
      planPctP: Math.round((400 * planP) / planMacroKcal),
      planPctC: Math.round((400 * planC) / planMacroKcal),
      planPctF: Math.round((900 * planF) / planMacroKcal),
      consumedKcal,
      consumedP,
      consumedC,
      consumedF,
      consumedPctP: consumedCount ? Math.round((400 * consumedP) / consumedMacroKcal) : 0,
      consumedPctC: consumedCount ? Math.round((400 * consumedC) / consumedMacroKcal) : 0,
      consumedPctF: consumedCount ? Math.round((900 * consumedF) / consumedMacroKcal) : 0,
      totalMeals,
      consumedCount,
      completionPct: totalMeals ? Math.round((consumedCount * 100) / totalMeals) : 0,
      perDay,
    };
  }, [plan.days, consumedKeys]);

  return (
    <View style={styles.root}>
      <View style={styles.topAppBar}>
        <View style={styles.brandRow}>
          <AppLogo size={30} />
          <View>
            <Text style={styles.topTitle}>{tx('Estadísticas de Macros', 'Macro Statistics')}</Text>
            <Text style={styles.topSubtitle}>
              {tx('Consumo real vs dieta actual', 'Real intake vs current diet')}
            </Text>
          </View>
        </View>
        <LanguageToggle />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="checkmark-done-circle-outline" size={20} color={colors.primary} />
            <Text style={styles.cardTitle}>
              {tx('Macros consumidos', 'Consumed macros')}
            </Text>
          </View>
          <Text style={styles.bigMetric}>
            {stats.consumedKcal} <Text style={styles.bigMetricSub}>/ {stats.planKcal} kcal</Text>
          </Text>
          <ProgressBar
            progress={stats.completionPct}
            color={colors.primary}
            trackColor={colors.surfaceContainerHigh}
            height={10}
          />
          <Text style={styles.mutedText}>
            {tx(
              `${stats.consumedCount} de ${stats.totalMeals} comidas marcadas (${stats.completionPct}%)`,
              `${stats.consumedCount} of ${stats.totalMeals} meals marked eaten (${stats.completionPct}%)`
            )}
          </Text>
          <View style={styles.macroGrid}>
            <View style={styles.macroBox}>
              <Text style={styles.macroBoxLabel}>{tx('Proteína', 'Protein')}</Text>
              <Text style={styles.macroBoxVal}>{stats.consumedP} g</Text>
              <Text style={styles.macroBoxSub}>
                {stats.consumedPctP}% · / {stats.planP} g
              </Text>
            </View>
            <View style={styles.macroBox}>
              <Text style={styles.macroBoxLabel}>{tx('Hidratos', 'Carbs')}</Text>
              <Text style={styles.macroBoxVal}>{stats.consumedC} g</Text>
              <Text style={styles.macroBoxSub}>
                {stats.consumedPctC}% · / {stats.planC} g
              </Text>
            </View>
            <View style={styles.macroBox}>
              <Text style={styles.macroBoxLabel}>{tx('Grasas', 'Fat')}</Text>
              <Text style={styles.macroBoxVal}>{stats.consumedF} g</Text>
              <Text style={styles.macroBoxSub}>
                {stats.consumedPctF}% · / {stats.planF} g
              </Text>
            </View>
          </View>
          {stats.consumedCount > 0 ? (
            <Pressable onPress={onResetConsumed} style={styles.resetBtn}>
              <Ionicons name="refresh-outline" size={15} color={colors.onTertiaryContainer} />
              <Text style={styles.resetBtnText}>
                {tx('Reiniciar consumidos', 'Reset consumed')}
              </Text>
            </Pressable>
          ) : (
            <Text style={styles.hintText}>
              {tx(
                'Pulsa "Consumido" en las comidas de Mi Menú para registrar tu consumo real.',
                'Tap "Mark eaten" on meals in My Plan to track your real intake.'
              )}
            </Text>
          )}
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="nutrition-outline" size={20} color={colors.primary} />
            <Text style={styles.cardTitle}>
              {tx('Macros de la dieta actual', 'Current diet macros')}
            </Text>
          </View>
          <Text style={styles.bigMetric}>
            {plan.nutrition_summary.avg_kcal_per_person_day}{' '}
            <Text style={styles.bigMetricSub}>{tx('kcal/día promedio', 'kcal/day avg')}</Text>
          </Text>
          <View style={styles.macroGrid}>
            <View style={styles.macroBox}>
              <Text style={styles.macroBoxLabel}>{tx('Proteína', 'Protein')}</Text>
              <Text style={styles.macroBoxVal}>{plan.nutrition_summary.avg_protein_g} g/d</Text>
              <Text style={styles.macroBoxSub}>{stats.planPctP}% kcal</Text>
            </View>
            <View style={styles.macroBox}>
              <Text style={styles.macroBoxLabel}>{tx('Hidratos', 'Carbs')}</Text>
              <Text style={styles.macroBoxVal}>{plan.nutrition_summary.avg_carbs_g} g/d</Text>
              <Text style={styles.macroBoxSub}>{stats.planPctC}% kcal</Text>
            </View>
            <View style={styles.macroBox}>
              <Text style={styles.macroBoxLabel}>{tx('Grasas', 'Fat')}</Text>
              <Text style={styles.macroBoxVal}>{plan.nutrition_summary.avg_fat_g} g/d</Text>
              <Text style={styles.macroBoxSub}>{stats.planPctF}% kcal</Text>
            </View>
          </View>
          <Text style={styles.whoNote}>
            {tx(
              'Referencia OMS/WHO: 10–15% proteína · 45–65% hidratos · ≤30% grasas',
              'WHO reference: 10–15% protein · 45–65% carbs · ≤30% fat'
            )}
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="calendar-outline" size={20} color={colors.primary} />
            <Text style={styles.cardTitle}>
              {tx('Progreso por día', 'Daily progress')}
            </Text>
          </View>
          {stats.perDay.map((d) => {
            const pct = d.plannedKcal ? Math.min(100, Math.round((d.consumedKcal * 100) / d.plannedKcal)) : 0;
            return (
              <View key={d.dayNumber} style={styles.dayRow}>
                <View style={styles.dayRowTop}>
                  <Text style={styles.dayLabel}>
                    {tDayName(d.dayName)} · {tx(`Día ${d.dayNumber}`, `Day ${d.dayNumber}`)}
                  </Text>
                  <Text style={styles.dayVal}>
                    {d.consumedKcal} / {d.plannedKcal} kcal ({d.consumedMeals}/{d.totalMeals})
                  </Text>
                </View>
                <ProgressBar
                  progress={pct}
                  color={colors.primary}
                  trackColor={colors.surfaceContainerHigh}
                  height={6}
                />
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
};

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },
    topAppBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    brandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    topTitle: {
      fontWeight: '800',
      fontSize: 18,
      color: colors.onSurface,
    },
    topSubtitle: {
      ...typography.caption,
      color: colors.onSurfaceVariant,
    },
    scroll: {
      flex: 1,
    },
    scrollContent: {
      padding: spacing.lg,
      gap: spacing.md,
      width: '100%',
      maxWidth: MAX_SHELL_WIDTH,
      alignSelf: 'center',
      paddingBottom: 96,
    },
    card: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: radius.lg,
      padding: spacing.lg,
      gap: spacing.sm,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      ...shadows.card,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    cardTitle: {
      fontWeight: '700',
      fontSize: 15,
      color: colors.onSurface,
    },
    bigMetric: {
      fontSize: 24,
      fontWeight: '800',
      color: colors.primary,
    },
    bigMetricSub: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.onSurfaceVariant,
    },
    mutedText: {
      ...typography.caption,
      color: colors.onSurfaceVariant,
    },
    macroGrid: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: 4,
    },
    macroBox: {
      flex: 1,
      backgroundColor: colors.surfaceContainer,
      borderRadius: radius.md,
      padding: spacing.sm,
      gap: 2,
    },
    macroBoxLabel: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.onSurfaceVariant,
    },
    macroBoxVal: {
      fontSize: 15,
      fontWeight: '800',
      color: colors.onSurface,
    },
    macroBoxSub: {
      fontSize: 11,
      color: colors.onSurfaceVariant,
    },
    whoNote: {
      fontSize: 12,
      color: colors.primary,
      fontWeight: '600',
      marginTop: 4,
    },
    hintText: {
      fontSize: 12,
      color: colors.onSurfaceVariant,
    },
    resetBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      alignSelf: 'flex-start',
      marginTop: 4,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.full,
      backgroundColor: colors.tertiaryContainer,
    },
    resetBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.onTertiaryContainer,
    },
    dayRow: {
      gap: 5,
      paddingVertical: 4,
    },
    dayRowTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    dayLabel: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.onSurface,
    },
    dayVal: {
      fontSize: 12,
      color: colors.onSurfaceVariant,
      fontWeight: '600',
    },
  });
