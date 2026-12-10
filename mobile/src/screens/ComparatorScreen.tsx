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
import { getCountryByCode } from '../constants/onboardingData';
import { useLanguage } from '../i18n';
import {
  getStoreTheme,
  radius,
  shadows,
  spacing,
  ThemeColors,
  typography,
} from '../theme/tokens';
import { useTheme } from '../theme/ThemeContext';
import { AppLogo } from '../components/AppLogo';
import { ErrorBanner } from '../components/ErrorBanner';
import { LanguageToggle } from '../components/LanguageToggle';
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
  const { tx, tCountry } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [switchingStore, setSwitchingStore] = useState<StoreId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const activeCountry = useMemo(
    () => getCountryByCode(plan.country ?? plan.request.country),
    [plan.country, plan.request.country]
  );
  const countryName = plan.country_name || activeCountry.name;
  const currencySymbol =
    plan.currency_symbol || activeCountry.currency_symbol || '€';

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
      const nextSym = updated.currency_symbol || currencySymbol;
      setSuccessMsg(
        `Lista cambiada a ${updated.selected_store_name} (${formatEur(updated.estimated_total_eur, nextSym)}).`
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
    <View style={styles.root}>
      {/* M3 Top App Bar */}
      <View style={styles.topAppBar}>
        <AppLogo size={36} />
        <View style={styles.topTitleCol}>
          <Text style={styles.title} numberOfLines={1}>
            {tx('Comparador', 'Price Comparison')} · {activeCountry.flag} {tCountry(countryName)}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {tx(
              `Tu cesta comparada en los ${rankedStores.length} supermercados de ${tCountry(countryName)}`,
              `Your basket across ${rankedStores.length} supermarkets in ${tCountry(countryName)}`
            )}
          </Text>
        </View>
        <LanguageToggle />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Expressive M3 Tonal Savings Summary Card */}
        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={styles.summaryLabel}>
                {tx('Supermercado más barato para tu menú', 'Cheapest supermarket for your plan')}
              </Text>
              <Text style={styles.summaryStore}>
                {cheapest?.store_name ?? plan.selected_store_name}
              </Text>
            </View>
            <View style={styles.savingsPill}>
              <Ionicons
                name="trending-down"
                size={15}
                color={colors.onPrimary}
              />
              <Text style={styles.savingsPillText}>
                {tx('Ahorra', 'Save')} {formatEur(maxSavings, currencySymbol)}
              </Text>
            </View>
          </View>
          <View style={styles.summaryMetaStrip}>
            <Text style={styles.summaryFoot}>
              {tx('Presupuesto:', 'Budget:')}{' '}
              <Text style={styles.bold}>
                {formatEur(plan.budget_eur, currencySymbol)}
              </Text>{' '}
              ({plan.period_days} {tx('días', 'days')}) · {tx('Activo:', 'Active:')}{' '}
              <Text style={styles.bold}>{plan.selected_store_name}</Text>
            </Text>
          </View>
        </View>

        {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}

        {successMsg ? (
          <View style={styles.successBanner}>
            <Ionicons name="checkmark-circle" size={18} color={colors.success} />
            <Text style={styles.successText}>{successMsg}</Text>
            <Pressable
              onPress={onGoToShopping}
              style={({ pressed }) => [styles.goListBtn, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.goListText}>{tx('Ver lista', 'View list')}</Text>
            </Pressable>
          </View>
        ) : null}

        {/* M3 Linear Progress Comparison Card */}
        <View style={styles.chartCard}>
          <View style={styles.chartHeaderRow}>
            <Text style={styles.chartTitle}>
              {tx('Comparativa visual de cesta', 'Basket price breakdown')}
            </Text>
            <Text style={styles.chartSub}>{tx('Ordenado por precio', 'Sorted by price')}</Text>
          </View>
          <View style={styles.barsWrap}>
            {rankedStores.map((store) => {
              const pct = Math.max(18, (store.total_eur / maxTotal) * 100);
              const theme = getStoreTheme(
                store.store_id,
                store.store_name,
                store.brand_color
              );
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
                            ? colors.primary
                            : theme.brandColor,
                        },
                      ]}
                    />
                  </View>
                  <Text
                    style={[
                      styles.barAmount,
                      store.is_cheapest && styles.barAmountCheapest,
                    ]}
                  >
                    {formatEur(store.total_eur, currencySymbol)}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        {/* Ranked M3 Tonal Store Cards */}
        <View style={styles.cardsWrap}>
          {rankedStores.map((store, index) => {
            const isSelected = store.store_id === plan.selected_store;
            const isSwitching = switchingStore === store.store_id;
            const theme = getStoreTheme(
              store.store_id,
              store.store_name,
              store.brand_color
            );
            const isFilledCta = store.is_cheapest;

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
                      <StoreBadge
                        storeId={store.store_id}
                        storeName={store.store_name}
                        brandColor={store.brand_color}
                        showFullName
                      />
                    </View>
                    <Text style={styles.cardPrice}>
                      {formatEur(store.total_eur, currencySymbol)}
                    </Text>
                  </View>

                  {/* M3 Tonal Badge Chips */}
                  <View style={styles.badgesRow}>
                    {store.is_cheapest ? (
                      <View style={styles.cheapestBadge}>
                        <Ionicons
                          name="trophy"
                          size={12}
                          color={colors.onPrimaryContainer}
                        />
                        <Text style={styles.cheapestBadgeText}>
                          {tx('Más barato', 'Cheapest')}
                        </Text>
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
                      <Ionicons
                        name={
                          store.within_budget
                            ? 'checkmark-circle-outline'
                            : 'alert-circle-outline'
                        }
                        size={12}
                        color={
                          store.within_budget
                            ? colors.onSecondaryContainer
                            : colors.onTertiaryContainer
                        }
                      />
                      <Text
                        style={[
                          styles.budgetBadgeText,
                          store.within_budget
                            ? styles.budgetBadgeTextOk
                            : styles.budgetBadgeTextOver,
                        ]}
                      >
                        {store.within_budget
                          ? tx('En presupuesto', 'Within budget')
                          : tx('Sobre presupuesto', 'Over budget')}
                      </Text>
                    </View>

                    <FreshnessBadge source={store.price_freshness} />
                  </View>

                  <View style={styles.statsLine}>
                    <Text style={styles.statText}>
                      {store.savings_vs_most_expensive_eur > 0
                        ? tx(
                            `Ahorras ${formatEur(store.savings_vs_most_expensive_eur, currencySymbol)} frente al más caro`,
                            `Save ${formatEur(store.savings_vs_most_expensive_eur, currencySymbol)} vs most expensive`
                          )
                        : tx('Referencia de precio más alto', 'Highest price reference')}
                    </Text>
                    <Text style={styles.statItems}>
                      {store.matched_items}/{store.total_items} {tx('prod.', 'items')}
                    </Text>
                  </View>

                  {/* Loyalty Tip Tonal Surface */}
                  <View style={styles.loyaltyBox}>
                    <Ionicons
                      name="card-outline"
                      size={15}
                      color={colors.primary}
                    />
                    <Text style={styles.loyaltyText}>
                      <Text style={styles.loyaltyProgram}>{theme.loyaltyLabel}: </Text>
                      {store.loyalty_tip}
                    </Text>
                  </View>

                  {/* Full-pill M3 Filled / Filled Tonal Action Button */}
                  {isSelected ? (
                    <View style={styles.activeStoreBanner}>
                      <Ionicons
                        name="checkmark-circle"
                        size={17}
                        color={colors.primary}
                      />
                      <Text style={styles.activeStoreText}>
                        {tx('Supermercado activo en tu lista', 'Active supermarket on your list')}
                      </Text>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => handleSwitchStore(store.store_id)}
                      disabled={switchingStore !== null}
                      style={({ pressed }) => [
                        styles.switchBtn,
                        isFilledCta ? styles.switchBtnFilled : styles.switchBtnTonal,
                        pressed && { opacity: 0.88 },
                        switchingStore !== null && { opacity: 0.65 },
                      ]}
                    >
                      {isSwitching ? (
                        <ActivityIndicator
                          size="small"
                          color={
                            isFilledCta
                              ? colors.onPrimary
                              : colors.onSecondaryContainer
                          }
                        />
                      ) : (
                        <Ionicons
                          name="swap-horizontal"
                          size={16}
                          color={
                            isFilledCta
                              ? colors.onPrimary
                              : colors.onSecondaryContainer
                          }
                        />
                      )}
                      <Text
                        style={[
                          styles.switchBtnText,
                          isFilledCta
                            ? styles.switchBtnTextFilled
                            : styles.switchBtnTextTonal,
                        ]}
                      >
                        {isSwitching ? 'Recalculando cesta...' : 'Usar este súper'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topAppBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.background,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  topTitleCol: {
    flex: 1,
  },
  title: {
    ...typography.titleLarge,
    fontSize: 20,
    lineHeight: 24,
    color: colors.onSurface,
  },
  subtitle: {
    ...typography.labelMedium,
    color: colors.onSurfaceVariant,
    marginTop: 1,
    letterSpacing: 0.1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: 92,
    gap: spacing.md,
  },
  summaryCard: {
    backgroundColor: colors.primaryContainer,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.level1,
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
    color: colors.onPrimaryContainer,
    opacity: 0.78,
  },
  summaryStore: {
    ...typography.titleLarge,
    fontSize: 20,
    color: colors.onPrimaryContainer,
  },
  savingsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.full,
  },
  savingsPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onPrimary,
  },
  summaryMetaStrip: {
    backgroundColor: 'rgba(255, 255, 255, 0.52)',
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  summaryFoot: {
    fontSize: 12,
    color: colors.onPrimaryContainer,
  },
  bold: {
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.successBg,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  successText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.onPrimaryContainer,
  },
  goListBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  goListText: {
    color: colors.onPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  chartCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: spacing.md,
    ...shadows.level1,
  },
  chartHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chartTitle: {
    ...typography.titleMedium,
    color: colors.onSurface,
  },
  chartSub: {
    ...typography.labelSmall,
    color: colors.onSurfaceVariant,
  },
  barsWrap: {
    gap: 12,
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
    color: colors.onSurfaceVariant,
  },
  barLabelSelected: {
    color: colors.primary,
    fontWeight: '700',
  },
  barTrack: {
    flex: 1,
    height: 10,
    backgroundColor: colors.surfaceContainerHigh,
    borderRadius: radius.full,
    overflow: 'hidden',
  },
  barFill: {
    height: 10,
    borderRadius: radius.full,
  },
  barAmount: {
    width: 60,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSurface,
  },
  barAmountCheapest: {
    color: colors.primary,
  },
  cardsWrap: {
    gap: spacing.md,
  },
  storeCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    overflow: 'hidden',
    flexDirection: 'row',
    ...shadows.level1,
  },
  storeCardSelected: {
    borderColor: colors.primary,
    borderWidth: 2,
    backgroundColor: colors.surfaceContainerLow,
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
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankCircleFirst: {
    backgroundColor: colors.primaryContainer,
  },
  rankText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
  },
  rankTextFirst: {
    color: colors.onPrimaryContainer,
  },
  cardPrice: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.onSurface,
    letterSpacing: -0.3,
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
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  cheapestBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  budgetBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  budgetBadgeOk: {
    backgroundColor: colors.secondaryContainer,
  },
  budgetBadgeOver: {
    backgroundColor: colors.tertiaryContainer,
  },
  budgetBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  budgetBadgeTextOk: {
    color: colors.onSecondaryContainer,
  },
  budgetBadgeTextOver: {
    color: colors.onTertiaryContainer,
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
    color: colors.onSurfaceVariant,
  },
  statItems: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  loyaltyBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.md,
    padding: spacing.sm + 2,
  },
  loyaltyText: {
    flex: 1,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    lineHeight: 17,
  },
  loyaltyProgram: {
    fontWeight: '700',
    color: colors.onSurface,
  },
  activeStoreBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.primaryContainer,
    height: 44,
    borderRadius: radius.full,
  },
  activeStoreText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  switchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 44,
    borderRadius: radius.full,
  },
  switchBtnFilled: {
    backgroundColor: colors.primary,
  },
  switchBtnTonal: {
    backgroundColor: colors.secondaryContainer,
  },
  switchBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  switchBtnTextFilled: {
    color: colors.onPrimary,
  },
  switchBtnTextTonal: {
    color: colors.onSecondaryContainer,
  },
});
