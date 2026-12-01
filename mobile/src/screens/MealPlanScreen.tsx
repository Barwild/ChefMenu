import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MealSlot, PlannedMeal, PlanResponse } from '../types/api';
import { api, ApiError, formatEur } from '../services/api';
import { colors, radius, shadows, spacing } from '../theme/tokens';
import { ErrorBanner } from '../components/ErrorBanner';
import { MacroPill } from '../components/MacroPill';
import { ProgressBar } from '../components/ProgressBar';
import { RecipeModal } from '../components/RecipeModal';
import { FreshnessBadge, StoreBadge } from '../components/StoreBadge';

interface MealPlanScreenProps {
  plan: PlanResponse;
  onPlanUpdated: (updated: PlanResponse) => void;
  onOpenOnboarding: () => void;
  onGoToComparator: () => void;
}

const DIET_LABELS: Record<string, string> = {
  omnivora: 'Omnívora',
  mediterranea: 'Mediterránea',
  vegetariana: 'Vegetariana',
  vegana: 'Vegana',
  alta_proteina: 'Alta en proteína',
  keto: 'Keto',
  sin_gluten: 'Sin gluten',
  sin_lactosa: 'Sin lactosa',
};

const SLOT_ICONS: Record<MealSlot, keyof typeof Ionicons.glyphMap> = {
  desayuno: 'sunny-outline',
  comida: 'restaurant-outline',
  cena: 'moon-outline',
  snack: 'cafe-outline',
};

export const MealPlanScreen: React.FC<MealPlanScreenProps> = ({
  plan,
  onPlanUpdated,
  onOpenOnboarding,
  onGoToComparator,
}) => {
  const [selectedWeek, setSelectedWeek] = useState(1);
  const [selectedDayNumber, setSelectedDayNumber] = useState(
    plan.days[0]?.day_number ?? 1
  );
  const [activeModalMeal, setActiveModalMeal] = useState<{
    dayNumber: number;
    meal: PlannedMeal;
  } | null>(null);
  const [swappingKey, setSwappingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const totalWeeks = useMemo(() => {
    const maxWeek = plan.days.reduce((acc, d) => Math.max(acc, d.week_number || 1), 1);
    return maxWeek;
  }, [plan.days]);

  const weekDays = useMemo(() => {
    const filtered = plan.days.filter((d) => (d.week_number || 1) === selectedWeek);
    return filtered.length > 0 ? filtered : plan.days;
  }, [plan.days, selectedWeek]);

  const activeDay = useMemo(() => {
    return (
      weekDays.find((d) => d.day_number === selectedDayNumber) ??
      weekDays[0] ??
      plan.days[0]
    );
  }, [weekDays, selectedDayNumber, plan.days]);

  const handleSelectWeek = (weekNum: number) => {
    setSelectedWeek(weekNum);
    const firstOfWeek = plan.days.find((d) => (d.week_number || 1) === weekNum);
    if (firstOfWeek) {
      setSelectedDayNumber(firstOfWeek.day_number);
    }
  };

  const handleSwapMeal = async (dayNumber: number, slot: MealSlot) => {
    const key = `${dayNumber}:${slot}`;
    setSwappingKey(key);
    setError(null);
    try {
      const updated = await api.swapMeal(plan.plan_id, { day_number: dayNumber, slot });
      onPlanUpdated(updated);
      if (activeModalMeal && activeModalMeal.dayNumber === dayNumber) {
        const updatedDay = updated.days.find((d) => d.day_number === dayNumber);
        const updatedMeal = updatedDay?.meals.find((m) => m.slot === slot);
        if (updatedMeal) {
          setActiveModalMeal({ dayNumber, meal: updatedMeal });
        }
      }
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo cambiar el plato. Inténtalo de nuevo.'
      );
    } finally {
      setSwappingKey(null);
    }
  };

  const budgetBarColor = plan.within_budget ? colors.mint : colors.warning;

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Row */}
        <View style={styles.topRow}>
          <View>
            <Text style={styles.pageTitle}>Tu Plan de Dieta</Text>
            <Text style={styles.pageSubtitle}>
              {plan.request.people}{' '}
              {plan.request.people === 1 ? 'persona' : 'personas'} · {plan.period_days}{' '}
              días · {DIET_LABELS[plan.request.diet_type] ?? plan.request.diet_type}
            </Text>
          </View>
          <Pressable onPress={onOpenOnboarding} style={styles.newPlanBtn}>
            <Ionicons name="options-outline" size={16} color={colors.primary} />
            <Text style={styles.newPlanText}>Editar</Text>
          </Pressable>
        </View>

        {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}

        {/* Budget Summary Hero Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View style={styles.heroStoreGroup}>
              <StoreBadge storeId={plan.selected_store} showFullName />
              <FreshnessBadge source={plan.shopping_list.price_freshness} />
            </View>
            <Pressable onPress={onGoToComparator} style={styles.compareLink}>
              <Text style={styles.compareLinkText}>Comparar</Text>
              <Ionicons name="chevron-forward" size={14} color={colors.primaryLight} />
            </Pressable>
          </View>

          <View style={styles.budgetMainRow}>
            <View>
              <Text style={styles.budgetLabel}>Coste estimado cesta</Text>
              <View style={styles.priceLine}>
                <Text style={styles.priceBig}>{formatEur(plan.estimated_total_eur)}</Text>
                <Text style={styles.priceOf}>/ {formatEur(plan.budget_eur)}</Text>
              </View>
            </View>
            <View
              style={[
                styles.statusBadge,
                plan.within_budget ? styles.statusBadgeOk : styles.statusBadgeWarn,
              ]}
            >
              <Ionicons
                name={plan.within_budget ? 'checkmark-circle' : 'alert-circle'}
                size={14}
                color={plan.within_budget ? colors.mintLight : '#FEF3C7'}
              />
              <Text style={styles.statusBadgeText}>
                {plan.within_budget ? 'En presupuesto' : 'Ajustar presupuesto'}
              </Text>
            </View>
          </View>

          <ProgressBar
            progress={plan.budget_utilization_pct}
            color={budgetBarColor}
            trackColor="rgba(255,255,255,0.2)"
            height={8}
          />

          <View style={styles.metricsStrip}>
            <View style={styles.metricItem}>
              <Text style={styles.metricVal}>
                {formatEur(plan.cost_per_person_day_eur)}
              </Text>
              <Text style={styles.metricKey}>€/pers./día</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricItem}>
              <Text style={styles.metricVal}>
                {plan.nutrition_summary.avg_kcal_per_person_day}
              </Text>
              <Text style={styles.metricKey}>kcal/día</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricItem}>
              <Text style={styles.metricVal}>
                {plan.nutrition_summary.avg_protein_g}g / {plan.nutrition_summary.avg_carbs_g}g /{' '}
                {plan.nutrition_summary.avg_fat_g}g
              </Text>
              <Text style={styles.metricKey}>P / C / G</Text>
            </View>
          </View>
        </View>

        {/* Smart Tips Banner */}
        {plan.tips.length > 0 ? (
          <View style={styles.tipsBanner}>
            <View style={styles.tipsHeader}>
              <Ionicons name="bulb" size={16} color={colors.warning} />
              <Text style={styles.tipsTitle}>Consejos de ahorro en Irlanda</Text>
            </View>
            {plan.tips.slice(0, 3).map((tip, idx) => (
              <Text key={idx} style={styles.tipItem}>
                • {tip}
              </Text>
            ))}
          </View>
        ) : null}

        {/* Week Switcher for monthly plans */}
        {totalWeeks > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.weekRow}
          >
            {Array.from({ length: totalWeeks }, (_, i) => i + 1).map((weekNum) => {
              const active = selectedWeek === weekNum;
              return (
                <Pressable
                  key={weekNum}
                  onPress={() => handleSelectWeek(weekNum)}
                  style={[styles.weekPill, active && styles.weekPillActive]}
                >
                  <Text
                    style={[styles.weekPillText, active && styles.weekPillTextActive]}
                  >
                    Semana {weekNum}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Day Selector Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dayRow}
        >
          {weekDays.map((day) => {
            const active = activeDay?.day_number === day.day_number;
            const shortDay = day.day_name.slice(0, 3);
            return (
              <Pressable
                key={day.day_number}
                onPress={() => setSelectedDayNumber(day.day_number)}
                style={[styles.dayPill, active && styles.dayPillActive]}
              >
                <Text style={[styles.dayPillName, active && styles.dayPillNameActive]}>
                  {shortDay}
                </Text>
                <Text style={[styles.dayPillNum, active && styles.dayPillNumActive]}>
                  D{day.day_number}
                </Text>
                <Text style={[styles.dayPillCost, active && styles.dayPillCostActive]}>
                  {formatEur(day.total_cost_eur)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Active Day Header */}
        {activeDay ? (
          <View style={styles.daySummaryRow}>
            <Text style={styles.dayHeading}>
              {activeDay.day_name} · Día {activeDay.day_number}
            </Text>
            <Text style={styles.dayMeta}>
              {activeDay.kcal_per_person} kcal/pers. · {formatEur(activeDay.total_cost_eur)}
            </Text>
          </View>
        ) : null}

        {/* Meal Cards */}
        <View style={styles.mealsList}>
          {activeDay?.meals.map((meal) => {
            const key = `${activeDay.day_number}:${meal.slot}`;
            const isSwapping = swappingKey === key;
            return (
              <Pressable
                key={`${meal.slot}-${meal.recipe_id}`}
                onPress={() =>
                  setActiveModalMeal({ dayNumber: activeDay.day_number, meal })
                }
                style={({ pressed }) => [
                  styles.mealCard,
                  pressed && { transform: [{ scale: 0.992 }] },
                ]}
              >
                <View style={styles.mealTopRow}>
                  <View style={styles.slotBadge}>
                    <Ionicons
                      name={SLOT_ICONS[meal.slot]}
                      size={14}
                      color={colors.primary}
                    />
                    <Text style={styles.slotLabel}>{meal.slot_label}</Text>
                  </View>
                  <View style={styles.mealMetaRight}>
                    <View style={styles.timeBadge}>
                      <Ionicons name="time-outline" size={12} color={colors.textMuted} />
                      <Text style={styles.timeText}>{meal.prep_minutes} min</Text>
                    </View>
                    <Text style={styles.mealPrice}>
                      {formatEur(meal.estimated_cost_eur)}
                    </Text>
                  </View>
                </View>

                <Text style={styles.mealTitle}>{meal.title}</Text>

                <View style={styles.macroRow}>
                  <MacroPill
                    label="Kcal"
                    value={meal.kcal_per_serving}
                    variant="kcal"
                    compact
                  />
                  <MacroPill
                    label="P"
                    value={`${meal.protein_g}g`}
                    variant="protein"
                    compact
                  />
                  <MacroPill
                    label="C"
                    value={`${meal.carbs_g}g`}
                    variant="carbs"
                    compact
                  />
                  <MacroPill
                    label="G"
                    value={`${meal.fat_g}g`}
                    variant="fat"
                    compact
                  />
                </View>

                <View style={styles.mealFooter}>
                  <View style={styles.recipeLink}>
                    <Ionicons name="book-outline" size={14} color={colors.primary} />
                    <Text style={styles.recipeLinkText}>
                      Ver receta ({meal.ingredients.length} ingr.)
                    </Text>
                  </View>

                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      handleSwapMeal(activeDay.day_number, meal.slot);
                    }}
                    disabled={isSwapping}
                    style={({ pressed }) => [
                      styles.swapBtn,
                      pressed && { opacity: 0.75 },
                    ]}
                  >
                    {isSwapping ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <Ionicons name="shuffle" size={14} color={colors.primary} />
                    )}
                    <Text style={styles.swapBtnText}>
                      {isSwapping ? 'Cambiando...' : 'Cambiar plato'}
                    </Text>
                  </Pressable>
                </View>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      <RecipeModal
        meal={activeModalMeal?.meal ?? null}
        visible={activeModalMeal !== null}
        onClose={() => setActiveModalMeal(null)}
        swapping={
          activeModalMeal
            ? swappingKey ===
              `${activeModalMeal.dayNumber}:${activeModalMeal.meal.slot}`
            : false
        }
        onSwapMeal={
          activeModalMeal
            ? () =>
                handleSwapMeal(
                  activeModalMeal.dayNumber,
                  activeModalMeal.meal.slot
                )
            : undefined
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
    gap: spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pageTitle: {
    fontSize: 23,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -0.4,
  },
  pageSubtitle: {
    fontSize: 13,
    color: colors.textMuted,
    textTransform: 'capitalize',
    marginTop: 2,
  },
  newPlanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.subtle,
  },
  newPlanText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  heroCard: {
    backgroundColor: colors.primary,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.elevated,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  heroStoreGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  compareLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  compareLinkText: {
    color: colors.primaryLight,
    fontSize: 12,
    fontWeight: '700',
  },
  budgetMainRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  budgetLabel: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 12,
    fontWeight: '600',
  },
  priceLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  priceBig: {
    color: colors.textInverse,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  priceOf: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 14,
    fontWeight: '600',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  statusBadgeOk: {
    backgroundColor: 'rgba(16, 185, 129, 0.25)',
  },
  statusBadgeWarn: {
    backgroundColor: 'rgba(217, 119, 6, 0.35)',
  },
  statusBadgeText: {
    color: colors.textInverse,
    fontSize: 11,
    fontWeight: '700',
  },
  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
  },
  metricItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  metricVal: {
    color: colors.textInverse,
    fontSize: 13,
    fontWeight: '800',
  },
  metricKey: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 10,
    fontWeight: '600',
  },
  metricDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  tipsBanner: {
    backgroundColor: colors.warningBg,
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 4,
  },
  tipsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  tipsTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
  },
  tipItem: {
    fontSize: 12,
    color: '#78350F',
    lineHeight: 17,
  },
  weekRow: {
    gap: spacing.sm,
    paddingVertical: 2,
  },
  weekPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  weekPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  weekPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  weekPillTextActive: {
    color: colors.textInverse,
  },
  dayRow: {
    gap: spacing.sm,
    paddingVertical: 2,
  },
  dayPill: {
    width: 62,
    paddingVertical: 9,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    gap: 2,
    ...shadows.subtle,
  },
  dayPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dayPillName: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.text,
  },
  dayPillNameActive: {
    color: colors.textInverse,
  },
  dayPillNum: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textMuted,
  },
  dayPillNumActive: {
    color: colors.primaryLight,
  },
  dayPillCost: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
    marginTop: 1,
  },
  dayPillCostActive: {
    color: colors.mintLight,
  },
  daySummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  dayHeading: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  dayMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  mealsList: {
    gap: spacing.md,
  },
  mealCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm + 2,
    ...shadows.card,
  },
  mealTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  slotBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  slotLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  mealMetaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  timeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  timeText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  mealPrice: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
  },
  mealTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    lineHeight: 22,
  },
  macroRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  mealFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  recipeLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  recipeLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  swapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  swapBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
  },
});
