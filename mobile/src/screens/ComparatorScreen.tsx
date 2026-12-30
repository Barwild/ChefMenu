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

const LOYALTY_TIPS_EN_BY_STORE: Record<string, string> = {
  // Ireland (7)
  tesco:
    'Save up to 25% on meat, dairy, and pantry staples with Tesco Clubcard.',
  dunnes:
    'Apply €10 off €50 shop-and-save vouchers at Dunnes Stores to cut your basket by up to 20%.',
  supervalu:
    'Scan Real Rewards to unlock weekly money-off vouchers and deals on fresh Irish produce.',
  aldi:
    'Aldi Super 6 weekly offers on fresh fruit, veg, and meat trim an extra €3–€5 off your shop.',
  lidl:
    'Activate coupons in the Lidl Plus app alongside weekly Super Savers on fresh produce.',
  marks_spencer_ie:
    'Activate personalised offers in the M&S Sparks app to save on fresh meals and fruit.',
  eurospar_ie:
    'Use your SuperEasy Rewards card at Eurospar for exclusive member-only prices every week.',

  // Spain (9)
  mercadona:
    'Mercadona keeps everyday low prices without coupons: prioritise Hacendado own-brand for pantry, dairy, and pulses.',
  carrefour_es:
    'Earn 1% cashback in your El Club Carrefour ChequeAhorro and stack 3-for-2 and 50% off 2nd unit promos.',
  lidl_es:
    'Activate weekly coupons in the Lidl Plus app before checkout to save up to 20% on fresh produce and Milbona.',
  aldi_es:
    'Take advantage of ALDI weekend Super Deals on fresh fruit, vegetables, and GutBio organics.',
  consum:
    "Redeem your monthly Mundo Consum gift vouchers and pick 'My 9 Favourites' for instant discounts.",
  dia:
    'Scan your ClubDIA card in the app to apply personalised 15%–25% coupons on Nueva Calidad DIA.',
  alcampo:
    "Auchan value packs at Alcampo deliver some of Spain's lowest per-kilo prices on rice, pasta, and meat.",
  eroski:
    'Activate savings vouchers in the Eroski Club app to earn instant wallet cashback on local fresh produce.',
  el_corte_ingles:
    'Look for 50% and 70% off 2nd unit deals at El Corte Inglés Supermarket on tinned goods and dairy.',

  // United Kingdom (8)
  tesco_uk:
    'Scan Tesco Clubcard to unlock Clubcard Prices and Aldi Price Match across hundreds of everyday essentials.',
  sainsburys:
    "Link your Nectar account at Sainsbury's to unlock personalised Nectar Prices and earn redeemable points.",
  asda:
    'Complete missions in the Asda Rewards app to build your Cashpot in pounds and pair with Just Essentials.',
  morrisons:
    "Earn 5 More Points on promoted items with Morrisons More Card towards £5 'Morrisons Fiver' vouchers.",
  aldi_uk:
    'Aldi Super 6 weekly deals on British fruit, veg, and meat cut £3–£5 off your weekly basket.',
  lidl_uk:
    'Activate Lidl Plus GB coupons and hit monthly spend milestones to unlock a 10% off voucher.',
  waitrose:
    'Use your personalised weekly myWaitrose vouchers and pick the Essential Waitrose range to keep costs down.',
  marks_spencer_uk:
    "Look for M&S Food 'Remarksable Value' labels on staples like milk, eggs, bread, and fruit alongside Sparks.",

  // Portugal (7)
  continente:
    'Activate 10% and 15% store-wide coupons in the Cartão Continente app to earn instant card balance.',
  pingo_doce:
    'Link the O Meu Pingo Doce app for 20% instant weekend discounts and fuel savings.',
  mercadona_pt:
    'Hacendado own-brand at Mercadona Portugal keeps stable everyday low prices all month without flyers.',
  lidl_pt:
    'Activate weekly Lidl Plus Portugal coupons before checkout to cut prices on fruit, meat, and Milbona.',
  aldi_pt:
    'Wednesday and weekend ALDI Freshness deals lower your spend on vegetables, fruit, and fresh protein.',
  auchan_pt:
    "Auchan Portugal's 'Thumbs Up' value range keeps pantry staples and pulses at rock-bottom prices.",
  intermarche_pt:
    'Use your Cartão Poupança at Intermarché Portugal and pick PorSi own-brand for pantry and dairy.',

  // France (7)
  leclerc:
    'Earn up to 34% back in Ticket E.Leclerc credit on Marque Repère items to redeem on your next shop.',
  carrefour_fr:
    'Get 10% back every day in your loyalty pot on fruit, veg, and Carrefour Bio with Le Club Carrefour.',
  intermarche_fr:
    'Unlock 10% loyalty credit on Intermarché own brands Pâturages, Chabrior, and Monique Ranou.',
  auchan_fr:
    'Earn euros in your Waaoh! loyalty pot across hundreds of Auchan staples and family packs.',
  systeme_u:
    'On Tuesdays and Thursdays, Carte U earns extra €uros Carte U on U and U Bio own-brand products.',
  lidl_fr:
    'Scan Lidl Plus France at checkout to trigger instant coupons and digital scratch-and-win cards.',
  aldi_fr:
    'Pays Gourmand and Simplement Bon own brands at Aldi France deliver steady discount prices all week.',

  // Germany (7)
  rewe:
    'Activate REWE Bonus in the app to build weekly euro cashback and pick ja! to match discounter prices.',
  edeka:
    'Combine EDEKA App coupons with PAYBACK points and choose GUT & GÜNSTIG own-brand on daily staples.',
  aldi_de:
    'Monday and Friday Aktionstage deals at ALDI Germany cut prices on fruit, veg, and Meine Metzgerei meats.',
  lidl_de:
    'Activate Rabattsammler milestones and coupons in Lidl Plus Deutschland to save on Milbona, meat, and veg.',
  kaufland:
    'Scan Kaufland Card for member-only prices and pick K-Classic staples in weekly value packs.',
  penny:
    'Activate Vorteils-Coupons in the PENNY App alongside PAYBACK points to save on Naturgut produce and meat.',
  netto:
    'Use weekly Netto-App coupons on BioBio and Gutes Land ranges to keep your grocery bill minimal.',

  // Italy (7)
  conad:
    "Show Carta Insieme at Conad to access 'Bassi e Fissi' locked-low prices on pasta, dairy, olive oil, and produce.",
  coop_it:
    'Your SocioCoop card unlocks permanent member discounts on Coop, ViviVerde, and Origine products.',
  esselunga:
    'Carta Fìdaty at Esselunga unlocks 30%–40% Sconti Fìdaty deals plus the budget Esselunga Smart range.',
  eurospin:
    "Eurospin leads Italy's 'Spesa Intelligente' discount shopping: Tre Mulini, Land, and Delizie dal Sole maximise savings.",
  carrefour_it:
    'Use your SpesAmica PAYBACK card at Carrefour Italy to earn points and save on Simpl and Carrefour Classic.',
  lidl_it:
    'Activate digital coupons in Lidl Plus Italia to save on Italiamo, Milbona, fresh vegetables, and proteins.',
  aldi_it:
    "ALDI Italy's 'Regione che Vai' regional range and weekly deals cut the cost of fresh produce and cheese.",
};

const LOYALTY_LABEL_EN: Record<string, string> = {
  '€10 en €50': '€10 off €50',
  'Siempre Precios Bajos': 'Everyday Low Prices',
  Superofertas: 'Super Deals',
  'Super Ofertas': 'Super Deals',
  'Preços Baixos': 'Everyday Low Prices',
  'Tarjeta ECI': 'ECI Card',
  'Club Ahorro': 'Savings Club',
};

function translateLoyaltyTipEn(storeId: string, rawTip: string): string {
  const byStore = LOYALTY_TIPS_EN_BY_STORE[storeId];
  if (byStore) return byStore;
  if (!rawTip) return '';

  // Phrase-level fallback in case an unrecognized store ID arrives from the API
  return rawTip
    .replace(/^Activa los cupones semanales en la app /i, 'Activate weekly coupons in the ')
    .replace(/^Activa los cupones en la app /i, 'Activate coupons in the ')
    .replace(/^Activa tus ofertas personalizadas en la app /i, 'Activate personalised offers in the ')
    .replace(/^Aprovecha las promociones /i, 'Take advantage of ')
    .replace(/^Aprovecha los /i, 'Take advantage of ')
    .replace(/^Escanea /i, 'Scan ')
    .replace(/^Usa tu tarjeta /i, 'Use your ')
    .replace(/frutas, verduras y carnes frescas/gi, 'fresh fruit, veg, and meat')
    .replace(/frutas, verduras/gi, 'fruit and vegetables')
    .replace(/básicos de despensa/gi, 'pantry staples')
    .replace(/despensa y lácteos/gi, 'pantry and dairy')
    .replace(/conservas y lácteos/gi, 'tinned goods and dairy')
    .replace(/marca propia/gi, 'own-brand')
    .replace(/precios exclusivos para socios cada semana/gi, 'exclusive member prices every week');
}

function translateLoyaltyLabelEn(label: string): string {
  return LOYALTY_LABEL_EN[label] ?? label;
}

export const ComparatorScreen: React.FC<ComparatorScreenProps> = ({
  plan,
  onPlanUpdated,
  onGoToShopping,
}) => {
  const { isEn, tx, tCountry } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [switchingStore, setSwitchingStore] = useState<StoreId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [switchedStoreInfo, setSwitchedStoreInfo] = useState<{
    storeName: string;
    formattedTotal: string;
  } | null>(null);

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
    setSwitchedStoreInfo(null);
    try {
      const updated = await api.switchStore(plan.plan_id, { store_id: storeId });
      onPlanUpdated(updated);
      const nextSym = updated.currency_symbol || currencySymbol;
      setSwitchedStoreInfo({
        storeName: updated.selected_store_name,
        formattedTotal: formatEur(updated.estimated_total_eur, nextSym),
      });
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : tx(
              'No se pudo cambiar de supermercado.',
              'Could not switch supermarket.'
            )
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
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={true}
        nestedScrollEnabled={true}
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

        {switchedStoreInfo ? (
          <View style={styles.successBanner}>
            <Ionicons name="checkmark-circle" size={18} color={colors.success} />
            <Text style={styles.successText}>
              {tx(
                `Lista cambiada a ${switchedStoreInfo.storeName} (${switchedStoreInfo.formattedTotal}).`,
                `Switched list to ${switchedStoreInfo.storeName} (${switchedStoreInfo.formattedTotal}).`
              )}
            </Text>
            <Pressable
              onPress={onGoToShopping}
              style={({ pressed }) => [styles.goListBtn, pressed && { opacity: 0.85 }]}
              accessibilityRole="button"
              accessibilityLabel={tx('Ver lista de compra', 'View shopping list')}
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
                    numberOfLines={2}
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
                      <Text style={styles.loyaltyProgram}>
                        {isEn
                          ? translateLoyaltyLabelEn(theme.loyaltyLabel)
                          : theme.loyaltyLabel}
                        :{' '}
                      </Text>
                      {isEn
                        ? translateLoyaltyTipEn(store.store_id, store.loyalty_tip)
                        : store.loyalty_tip}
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
                      accessibilityRole="button"
                      accessibilityLabel={tx(
                        `Usar ${store.store_name}`,
                        `Use ${store.store_name}`
                      )}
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
                        {isSwitching
                          ? tx('Recalculando cesta...', 'Recalculating basket...')
                          : tx('Usar este súper', 'Use this store')}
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

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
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
    minHeight: 0,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: 100,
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
    opacity: isDark ? 0.88 : 0.8,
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
    fontVariant: ['tabular-nums'],
  },
  summaryMetaStrip: {
    backgroundColor: isDark ? 'rgba(0, 0, 0, 0.28)' : 'rgba(255, 255, 255, 0.56)',
    borderWidth: 1,
    borderColor: isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(12, 53, 48, 0.08)',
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
    minHeight: 40,
    justifyContent: 'center',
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
    gap: spacing.sm,
  },
  chartTitle: {
    ...typography.titleMedium,
    color: colors.onSurface,
    flexShrink: 1,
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
    width: 108,
    fontSize: 12,
    lineHeight: 15,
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
    minWidth: 62,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSurface,
    fontVariant: ['tabular-nums'],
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
    flex: 1,
    minWidth: 0,
  },
  rankCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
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
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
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
