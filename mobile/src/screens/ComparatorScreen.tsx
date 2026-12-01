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
import { PlanResponse, StoreId } from '../types/api';
import { api, ApiError, formatEur } from '../services/api';
import { colors, radius, shadows, spacing, STORE_THEMES } from '../theme/tokens';
import { ErrorBanner } from '../components/ErrorBanner';
import { FreshnessBadge, StoreBadge } from '../components/StoreBadge';

interface ComparatorScreenProps {
  plan: PlanResponse;
  onPlanUpdated: (updated: PlanResponse) => void;
  onGoToShopping: () => void;
}

export const ComparatorScreen: React.FC<ComparatorScreenProps> = ({
  plan,
  onPlanUpdated,
  onGoToShopping,
}) => {
  const [switchingStore, setSwitchingStore] = useState<StoreId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const rankedStores = useMemo(() => {
    return [...plan.store_comparison].sort((a, b) => a.total_eur - b.total_eur);
  }, [plan.store_comparison]);

  const maxTotal = useMemo(() => {
    return rankedStores.reduce((max, s) => Math.max(max, s.total_eur), 1);
  }, [rankedStores]);

  const cheapest = rankedStores[0];
  const maxSavings = cheapest?.savings_vs_most_expensive_eur ?? 0;

  const handleSwitchStore = async (storeId: StoreId) => {
    if (storeId === plan.selected_store) return;
    setSwitchingStore(storeId);
    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await api.switchStore(plan.plan_id, { store_id: storeId });
      onPlanUpdated(updated);
      setSuccessMsg(
        `Lista cambiada a ${updated.selected_store_name} (${formatEur(updated.estimated_total_eur)}).`
      );
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo cambiar de supermercado.'
      );
    } finally {
      setSwitchingStore(null);
    }
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <Text style={styles.title}>Comparador Irlanda</Text>
        <Text style={styles.subtitle}>
          Tu cesta exacta comparada en los 5 principales supermercados irlandeses.
        </Text>
      </View>

      {/* Savings Summary Card */}
      <View style={styles.summaryCard}>
        <View style={styles.summaryRow}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.summaryLabel}>Supermercado más barato para tu menú</Text>
            <Text style={styles.summaryStore}>
              {cheapest?.store_name ?? plan.selected_store_name}
            </Text>
          </View>
          <View style={styles.savingsPill}>
            <Ionicons name="trending-down" size={16} color={colors.mintDark} />
            <Text style={styles.savingsPillText}>
              Ahorra {formatEur(maxSavings)}
            </Text>
          </View>
        </View>
        <Text style={styles.summaryFoot}>
          Presupuesto objetivo: <Text style={styles.bold}>{formatEur(plan.budget_eur)}</Text>{' '}
          ({plan.period_days} días) · Activo:{' '}
          <Text style={styles.bold}>{plan.selected_store_name}</Text>
        </Text>
      </View>

      {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}

      {successMsg ? (
        <View style={styles.successBanner}>
          <Ionicons name="checkmark-circle" size={18} color={colors.success} />
          <Text style={styles.successText}>{successMsg}</Text>
          <Pressable onPress={onGoToShopping} style={styles.goListBtn}>
            <Text style={styles.goListText}>Ver lista</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Visual Bar Comparison Chart */}
      <View style={styles.chartCard}>
        <Text style={styles.chartTitle}>Comparativa visual de cesta</Text>
        <View style={styles.barsWrap}>
          {rankedStores.map((store) => {
            const pct = Math.max(18, (store.total_eur / maxTotal) * 100);
            const theme = STORE_THEMES[store.store_id];
            const isSelected = store.store_id === plan.selected_store;
            return (
              <View key={store.store_id} style={styles.barRow}>
                <Text
                  style={[styles.barLabel, isSelected && styles.barLabelSelected]}
                  numberOfLines={1}
                >
                  {theme.shortName}
                </Text>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        width: `${pct}%`,
                        backgroundColor: store.is_cheapest
                          ? colors.mint
                          : theme.brandColor,
                      },
                    ]}
                  />
                </View>
                <Text style={styles.barAmount}>{formatEur(store.total_eur)}</Text>
              </View>
            );
          })}
        </View>
      </View>

      {/* Ranked Store Cards */}
      <View style={styles.cardsWrap}>
        {rankedStores.map((store, index) => {
          const isSelected = store.store_id === plan.selected_store;
          const isSwitching = switchingStore === store.store_id;
          const theme = STORE_THEMES[store.store_id];

          return (
            <View
              key={store.store_id}
              style={[
                styles.storeCard,
                isSelected && styles.storeCardSelected,
              ]}
            >
              <View
                style={[styles.cardAccentStrip, { backgroundColor: theme.brandColor }]}
              />

              <View style={styles.cardBody}>
                <View style={styles.cardTopRow}>
                  <View style={styles.rankAndBadge}>
                    <View
                      style={[
                        styles.rankCircle,
                        index === 0 && styles.rankCircleFirst,
                      ]}
                    >
                      <Text
                        style={[
                          styles.rankText,
                          index === 0 && styles.rankTextFirst,
                        ]}
                      >
                        #{index + 1}
                      </Text>
                    </View>
                    <StoreBadge storeId={store.store_id} showFullName />
                  </View>
                  <Text style={styles.cardPrice}>{formatEur(store.total_eur)}</Text>
                </View>

                <View style={styles.badgesRow}>
                  {store.is_cheapest ? (
                    <View style={styles.cheapestBadge}>
                      <Ionicons name="trophy" size={12} color={colors.mintDark} />
                      <Text style={styles.cheapestBadgeText}>Más barato</Text>
                    </View>
                  ) : null}

                  <View
                    style={[
                      styles.budgetBadge,
                      store.within_budget
                        ? styles.budgetBadgeOk
                        : styles.budgetBadgeOver,
                    ]}
                  >
                    <Text
                      style={[
                        styles.budgetBadgeText,
                        store.within_budget
                          ? styles.budgetBadgeTextOk
                          : styles.budgetBadgeTextOver,
                      ]}
                    >
                      {store.within_budget ? 'En presupuesto' : 'Sobre presupuesto'}
                    </Text>
                  </View>

                  <FreshnessBadge source={store.price_freshness} />
                </View>

                <View style={styles.statsLine}>
                  <Text style={styles.statText}>
                    {store.savings_vs_most_expensive_eur > 0
                      ? `Ahorras ${formatEur(store.savings_vs_most_expensive_eur)} frente al más caro`
                      : 'Referencia de precio más alto'}
                  </Text>
                  <Text style={styles.statItems}>
                    {store.matched_items}/{store.total_items} prod.
                  </Text>
                </View>

                {/* Loyalty Tip */}
                <View style={styles.loyaltyBox}>
                  <Ionicons name="card-outline" size={14} color={colors.primary} />
                  <Text style={styles.loyaltyText}>
                    <Text style={styles.loyaltyProgram}>{theme.loyaltyLabel}: </Text>
                    {store.loyalty_tip}
                  </Text>
                </View>

                {/* Action Button */}
                {isSelected ? (
                  <View style={styles.activeStoreBanner}>
                    <Ionicons
                      name="checkmark-circle"
                      size={16}
                      color={colors.primary}
                    />
                    <Text style={styles.activeStoreText}>
                      Supermercado activo en tu lista
                    </Text>
                  </View>
                ) : (
                  <Pressable
                    onPress={() => handleSwitchStore(store.store_id)}
                    disabled={switchingStore !== null}
                    style={({ pressed }) => [
                      styles.switchBtn,
                      pressed && { opacity: 0.85 },
                      switchingStore !== null && { opacity: 0.65 },
                    ]}
                  >
                    {isSwitching ? (
                      <ActivityIndicator size="small" color={colors.textInverse} />
                    ) : (
                      <Ionicons
                        name="swap-horizontal"
                        size={16}
                        color={colors.textInverse}
                      />
                    )}
                    <Text style={styles.switchBtnText}>
                      {isSwitching
                        ? 'Recalculando cesta...'
                        : 'Cambiar lista a este súper'}
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
    gap: spacing.md,
  },
  header: {
    gap: 3,
  },
  title: {
    fontSize: 23,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 18,
  },
  summaryCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
    ...shadows.card,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  summaryStore: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.text,
  },
  savingsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.mintLight,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  savingsPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.mintDark,
  },
  summaryFoot: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  bold: {
    fontWeight: '700',
    color: colors.text,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.successBg,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: radius.md,
    padding: spacing.md,
  },
  successText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#065F46',
  },
  goListBtn: {
    backgroundColor: colors.success,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  goListText: {
    color: colors.textInverse,
    fontSize: 12,
    fontWeight: '700',
  },
  chartCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.md,
    ...shadows.card,
  },
  chartTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  barsWrap: {
    gap: 10,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  barLabel: {
    width: 72,
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  barLabelSelected: {
    color: colors.primary,
    fontWeight: '800',
  },
  barTrack: {
    flex: 1,
    height: 12,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.full,
    overflow: 'hidden',
  },
  barFill: {
    height: 12,
    borderRadius: radius.full,
  },
  barAmount: {
    width: 58,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: '800',
    color: colors.text,
  },
  cardsWrap: {
    gap: spacing.md,
  },
  storeCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    flexDirection: 'row',
    ...shadows.card,
  },
  storeCardSelected: {
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  cardAccentStrip: {
    width: 6,
  },
  cardBody: {
    flex: 1,
    padding: spacing.lg,
    gap: spacing.sm + 2,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  rankAndBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rankCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankCircleFirst: {
    backgroundColor: colors.mintLight,
  },
  rankText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textSecondary,
  },
  rankTextFirst: {
    color: colors.mintDark,
  },
  cardPrice: {
    fontSize: 21,
    fontWeight: '800',
    color: colors.text,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  cheapestBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.mintLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  cheapestBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.mintDark,
  },
  budgetBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  budgetBadgeOk: {
    backgroundColor: colors.successBg,
  },
  budgetBadgeOver: {
    backgroundColor: colors.warningBg,
  },
  budgetBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  budgetBadgeTextOk: {
    color: colors.success,
  },
  budgetBadgeTextOver: {
    color: colors.warning,
  },
  statsLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  statText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  statItems: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
  },
  loyaltyBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: colors.background,
    borderRadius: radius.sm,
    padding: spacing.sm + 2,
  },
  loyaltyText: {
    flex: 1,
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  loyaltyProgram: {
    fontWeight: '700',
    color: colors.text,
  },
  activeStoreBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primarySoft,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  activeStoreText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  switchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.primary,
    paddingVertical: 11,
    borderRadius: radius.md,
  },
  switchBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textInverse,
  },
});
