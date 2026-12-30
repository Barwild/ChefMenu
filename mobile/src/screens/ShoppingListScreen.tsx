import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { PlanResponse, ShoppingItem, SubstituteOption } from '../types/api';
import { api, ApiError, formatEur } from '../services/api';
import { getCountryByCode } from '../constants/onboardingData';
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
import { ErrorBanner } from '../components/ErrorBanner';
import { LanguageToggle } from '../components/LanguageToggle';
import { ProgressBar } from '../components/ProgressBar';
import { FreshnessBadge, StoreBadge } from '../components/StoreBadge';
import { exportShoppingListPdf } from '../utils/pdfExport';

type ListFilter = 'all' | 'pending' | 'checked';

interface ShoppingListScreenProps {
  plan: PlanResponse;
  checkedIds: string[];
  pantryOverrideIds: string[];
  onToggleChecked: (ingredientId: string) => void;
  onClearChecked: () => void;
  onTogglePantry: (ingredientId: string) => void;
  onPlanUpdated: (updated: PlanResponse) => void;
  onNewWeek?: () => Promise<void> | void;
}

function escapeCsvField(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerWebDownload(filename: string, content: string, mimeType: string): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || typeof Blob === 'undefined') {
    return false;
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export const ShoppingListScreen: React.FC<ShoppingListScreenProps> = ({
  plan,
  checkedIds,
  pantryOverrideIds,
  onToggleChecked,
  onClearChecked,
  onTogglePantry,
  onPlanUpdated,
  onNewWeek,
}) => {
  const { isEn, tx, tAisleName, tMeasure, tLeftoverNote, tUnitPrice } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { height: windowHeight } = useWindowDimensions();
  const [filter, setFilter] = useState<ListFilter>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [creatingNewWeek, setCreatingNewWeek] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [subTargetItem, setSubTargetItem] = useState<ShoppingItem | null>(null);
  const [subOptions, setSubOptions] = useState<SubstituteOption[]>([]);
  const [subLoading, setSubLoading] = useState(false);
  const [subApplying, setSubApplying] = useState(false);
  const [expandedMealsMap, setExpandedMealsMap] = useState<Record<string, boolean>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mealTitleEnMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const day of plan.days) {
      for (const meal of day.meals) {
        if (meal.title && meal.title_en) {
          map.set(meal.title.trim().toLowerCase(), meal.title_en);
        }
      }
    }
    return map;
  }, [plan.days]);

  const translateMealEntry = (entry: string): string => {
    if (!isEn) return entry;
    const direct = mealTitleEnMap.get(entry.trim().toLowerCase());
    if (direct) return direct;
    const colonIdx = entry.indexOf(':');
    if (colonIdx > 0) {
      const rest = entry.slice(colonIdx + 1).trim();
      const mapped = mealTitleEnMap.get(rest.toLowerCase());
      if (mapped) return mapped;
    }
    return entry;
  };

  const activeCountry = useMemo(
    () => getCountryByCode(plan.country ?? plan.request.country),
    [plan.country, plan.request.country]
  );
  const countryName = plan.country_name || activeCountry.name;
  const currencySymbol =
    plan.currency_symbol ||
    plan.shopping_list.currency_symbol ||
    activeCountry.currency_symbol ||
    '€';
  const currencyCode =
    plan.currency_code || activeCountry.currency_code || 'EUR';

  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);
  const pantrySet = useMemo(() => new Set(pantryOverrideIds), [pantryOverrideIds]);

  const isItemInPantry = (item: ShoppingItem): boolean =>
    item.in_pantry || pantrySet.has(item.ingredient_id);

  const stats = useMemo(() => {
    let totalItemsCount = 0;
    let coveredCount = 0;
    let pendingCount = 0;
    let tickedCount = 0;
    let remainingTotalEur = 0;
    let extraPantrySavingsEur = 0;

    for (const aisle of plan.shopping_list.aisles) {
      for (const item of aisle.items) {
        totalItemsCount += 1;
        const inHomePantry = item.in_pantry || pantrySet.has(item.ingredient_id);
        const isChecked = checkedSet.has(item.ingredient_id);

        if (inHomePantry) {
          coveredCount += 1;
          if (!item.in_pantry) {
            extraPantrySavingsEur += item.line_total_eur;
          }
        } else {
          remainingTotalEur += item.line_total_eur;
          if (isChecked) {
            coveredCount += 1;
            tickedCount += 1;
          } else {
            pendingCount += 1;
          }
        }
      }
    }

    const totalPantrySavings =
      plan.shopping_list.pantry_savings_eur + extraPantrySavingsEur;
    const progressPct =
      totalItemsCount > 0 ? (coveredCount / totalItemsCount) * 100 : 0;

    return {
      totalItemsCount,
      coveredCount,
      pendingCount,
      tickedCount,
      remainingTotalEur,
      totalPantrySavings,
      progressPct,
    };
  }, [plan.shopping_list, checkedSet, pantrySet]);

  const showSuccess = (msg: string) => {
    setError(null);
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const handleOpenSubstitute = async (item: ShoppingItem) => {
    setSubTargetItem(item);
    setSubOptions([]);
    setSubLoading(true);
    setError(null);
    try {
      const options = await api.getIngredientSubstitutes(
        plan.plan_id,
        item.ingredient_id
      );
      setSubOptions(options);
    } catch (err: unknown) {
      setSubTargetItem(null);
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudieron cargar los sustitutos disponibles.'
      );
    } finally {
      setSubLoading(false);
    }
  };

  const handleApplySubstitute = async (option: SubstituteOption) => {
    if (!subTargetItem || subApplying) return;
    const fromItem = subTargetItem;
    setSubApplying(true);
    setError(null);
    try {
      const updated = await api.substituteIngredient(plan.plan_id, {
        from_ingredient_id: fromItem.ingredient_id,
        to_ingredient_id: option.ingredient_id,
      });
      onPlanUpdated(updated);
      setSubTargetItem(null);
      showSuccess(
        `Sustituido "${fromItem.name}" por "${option.name}" en tu lista, recetas y platos.`
      );
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo aplicar la sustitución.'
      );
    } finally {
      setSubApplying(false);
    }
  };

  const buildPlainTextList = (onlyPending = false): string => {
    const lines: string[] = [];
    const moneyEmoji = currencySymbol === '£' ? '💷' : '💶';
    lines.push(
      `🛒 Lista de compra — ${plan.shopping_list.store_name} (${activeCountry.flag} ${countryName} · ${plan.period_days} días · ${plan.request.people} pers.)`
    );
    lines.push(
      `${moneyEmoji} Total estimado a comprar: ${formatEur(stats.remainingTotalEur, currencySymbol)} (Ahorro despensa: ${formatEur(stats.totalPantrySavings, currencySymbol)})`
    );
    lines.push(`✅ Progreso: ${stats.coveredCount}/${stats.totalItemsCount} productos`);
    lines.push('');

    for (const aisle of plan.shopping_list.aisles) {
      const itemsToExport = aisle.items.filter((i) => {
        if (isItemInPantry(i)) return false;
        if (onlyPending && checkedSet.has(i.ingredient_id)) return false;
        return true;
      });
      if (itemsToExport.length === 0) continue;

      lines.push(`📍 ${aisle.aisle_name.toUpperCase()}`);
      for (const item of itemsToExport) {
        const mark = checkedSet.has(item.ingredient_id) ? '✅' : '⬜';
        lines.push(
          `${mark} ${isEn && item.name_en ? item.name_en : item.name} — ${tx('Receta', 'Recipe')}: ${tMeasure(item.needed_display)} | ${tx('Envase', 'Pack')}: ${item.packs_to_buy} × ${item.pack_name} (${formatEur(item.line_total_eur, currencySymbol)})`
        );
      }
      lines.push('');
    }

    lines.push(`Generado con ChefMenu · ${activeCountry.flag} ${countryName}`);
    return lines.join('\n');
  };

  const buildCsvList = (): string => {
    const header = [
      'Pasillo',
      'Producto',
      'Medida Receta',
      'Envase Supermercado',
      'Packs',
      `Precio ${currencyCode}`,
      'Precio Unitario',
      'Estado',
      'Recetas',
    ].join(',');
    const rows = [header];

    for (const aisle of plan.shopping_list.aisles) {
      for (const item of aisle.items) {
        const inPantry = isItemInPantry(item);
        const checked = checkedSet.has(item.ingredient_id);
        const status = inPantry
          ? 'En despensa'
          : checked
          ? 'Comprado'
          : 'Pendiente';
        rows.push(
          [
            escapeCsvField(aisle.aisle_name),
            escapeCsvField(isEn && item.name_en ? item.name_en : item.name),
            escapeCsvField(item.needed_display),
            escapeCsvField(item.pack_name),
            escapeCsvField(inPantry ? 0 : item.packs_to_buy),
            escapeCsvField(inPantry ? '0.00' : item.line_total_eur.toFixed(2)),
            escapeCsvField(item.unit_price_label),
            escapeCsvField(status),
            escapeCsvField(item.used_in_meals.join(' | ')),
          ].join(',')
        );
      }
    }
    return `\uFEFF${rows.join('\r\n')}`;
  };

  const handleCopyText = async (onlyPending = false) => {
    try {
      await Clipboard.setStringAsync(buildPlainTextList(onlyPending));
      setExportModalOpen(false);
      showSuccess(
        onlyPending
          ? 'Lista de pendientes copiada al portapapeles.'
          : 'Lista completa copiada con medidas exactas y envases.'
      );
    } catch {
      setError('No se pudo copiar al portapapeles en este navegador.');
    }
  };

  const handleShareList = async () => {
    const webBase =
      Platform.OS === 'web' && typeof window !== 'undefined' && window.location
        ? `${window.location.origin}${window.location.pathname}`
        : 'https://main.d1kdwe4g5zoyz9.amplifyapp.com/';
    const webUrl = `${webBase}?plan=${encodeURIComponent(plan.plan_id)}&tab=shopping`;
    const appUrl = `chefmenu://shopping?plan=${encodeURIComponent(plan.plan_id)}`;
    const shareHeader = isEn
      ? `Open this shopping list in ChefMenu:\nApp: ${appUrl}\nWeb: ${webUrl}`
      : `Abre esta lista de la compra en ChefMenu:\nApp: ${appUrl}\nWeb: ${webUrl}`;
    const text = `${shareHeader}\n\n${buildPlainTextList(false)}`;
    setExportModalOpen(false);
    try {
      if (Platform.OS === 'web') {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          await navigator.share({
            title: `Lista de compra · ${plan.shopping_list.store_name}`,
            text,
            url: webUrl,
          });
          showSuccess('Lista compartida correctamente.');
          return;
        }
        const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
        await Linking.openURL(waUrl);
        showSuccess('Abriendo WhatsApp con tu lista de la compra.');
      } else {
        await Share.share({
          title: `Lista de compra · ${plan.shopping_list.store_name}`,
          message: text,
        });
      }
    } catch {
      try {
        await Clipboard.setStringAsync(text);
        showSuccess('Lista copiada al portapapeles para pegar donde quieras.');
      } catch {
        setError('No se pudo abrir el menú de compartir.');
      }
    }
  };

  const getIsoWeekTag = (date = new Date()): string => {
    const tmp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = tmp.getUTCDay() || 7;
    tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
    const label = isEn ? 'week' : 'semana';
    return `${label}-${String(weekNo).padStart(2, '0')}-${tmp.getUTCFullYear()}`;
  };

  const handleDownloadPdf = async () => {
    const weekTag = getIsoWeekTag();
    const filename = `chefmenu-lista-${weekTag}-${plan.shopping_list.store_id}.pdf`;
    setExportModalOpen(false);
    try {
      const result = await exportShoppingListPdf({
        plan,
        checkedSet,
        pantrySet,
        remainingTotalEur: stats.remainingTotalEur,
        totalPantrySavings: stats.totalPantrySavings,
        coveredCount: stats.coveredCount,
        totalItemsCount: stats.totalItemsCount,
        currencySymbol,
        filename,
      });
      if (result === 'saved') {
        showSuccess(`PDF ${filename} guardado correctamente.`);
      } else if (result === 'shared') {
        showSuccess(`PDF ${filename} generado correctamente.`);
      }
    } catch {
      setError('No se pudo generar el PDF de la lista.');
    }
  };

  const handleDownloadCsv = async () => {
    const csv = buildCsvList();
    const filename = `chefmenu-lista-${plan.shopping_list.store_id}.csv`;
    setExportModalOpen(false);
    if (triggerWebDownload(filename, csv, 'text/csv;charset=utf-8')) {
      showSuccess(`Hoja ${filename} descargada (compatible con Excel y Google Sheets).`);
    } else {
      try {
        await Share.share({ title: filename, message: csv });
      } catch {
        setError('No se pudo exportar el archivo CSV.');
      }
    }
  };

  const handleCopyShareLink = async () => {
    setExportModalOpen(false);
    let shareUrl = '';
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
      const url = new URL(window.location.href);
      url.searchParams.set('plan', plan.plan_id);
      url.searchParams.set('tab', 'shopping');
      shareUrl = url.toString();
    } else {
      shareUrl = `chefmenu://shopping?plan=${plan.plan_id}`;
    }
    try {
      await Clipboard.setStringAsync(shareUrl);
      showSuccess('Enlace directo a tu lista copiado. Ábrelo desde cualquier dispositivo.');
    } catch {
      setError('No se pudo copiar el enlace.');
    }
  };

  const handleRefreshPrices = async () => {
    setRefreshing(true);
    setError(null);
    setStatusMessage(null);
    try {
      await api.refreshPrices({
        country: plan.country ?? plan.request.country,
        stores: [plan.selected_store],
        force: true,
      });
      const updated = await api.switchStore(plan.plan_id, {
        store_id: plan.selected_store,
      });
      onPlanUpdated(updated);
      const nextSym = updated.currency_symbol || currencySymbol;
      showSuccess(
        `Precios de ${updated.selected_store_name} actualizados (${formatEur(updated.estimated_total_eur, nextSym)}).`
      );
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudieron actualizar los precios ahora mismo.'
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleTriggerNewWeek = async () => {
    if (!onNewWeek || creatingNewWeek) return;
    setCreatingNewWeek(true);
    setError(null);
    try {
      await onNewWeek();
      showSuccess('¡Nueva semana creada con recetas diferentes!');
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo generar una nueva semana. Inténtalo de nuevo.'
      );
    } finally {
      setCreatingNewWeek(false);
    }
  };

  const visibleAisles = useMemo(() => {
    return plan.shopping_list.aisles
      .map((aisle) => {
        const filteredItems = aisle.items.filter((item) => {
          const inPantry = isItemInPantry(item);
          const checked = checkedSet.has(item.ingredient_id);
          const isDone = inPantry || checked;
          if (filter === 'pending') return !isDone;
          if (filter === 'checked') return isDone;
          return true;
        });
        return { ...aisle, items: filteredItems };
      })
      .filter((aisle) => aisle.items.length > 0);
  }, [plan.shopping_list.aisles, filter, checkedSet, pantrySet]);

  const sheetMaxHeight = Math.max(360, Math.round(windowHeight * 0.88));
  const scrollMaxHeight = Math.max(200, sheetMaxHeight - 120);

  return (
    <View style={styles.root}>
      {/* M3 Top App Bar */}
      <View style={styles.topAppBar}>
        <AppLogo size={36} />
        <View style={styles.topTitleCol}>
          <Text style={styles.pageTitle} numberOfLines={1}>
            {tx('Lista de Compra', 'Shopping List')}
          </Text>
          <Text style={styles.pageSubtitle} numberOfLines={1}>
            {activeCountry.flag} {plan.shopping_list.store_name} · {plan.period_days}{' '}
            {tx('días', 'days')}
          </Text>
        </View>
        <View style={styles.periodChip}>
          <Text style={styles.periodChipText}>
            {stats.pendingCount} {tx('pend.', 'left')}
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={true}
        nestedScrollEnabled={true}
      >
        {/* M3 Tonal Header Card */}
        <View style={styles.headerCard}>
          <View style={styles.headerTopRow}>
            <View style={styles.storeGroup}>
              <StoreBadge
                storeId={plan.shopping_list.store_id}
                storeName={plan.shopping_list.store_name}
                showFullName
              />
              <FreshnessBadge source={plan.shopping_list.price_freshness} />
            </View>
            <Text style={styles.periodTag}>
              {plan.period_days} {tx('días', 'days')}
            </Text>
          </View>

          <View style={styles.totalsRow}>
            <View>
              <Text style={styles.totalLabel}>
                {tx('Cesta restante por comprar', 'Remaining basket to buy')}
              </Text>
              <Text style={styles.totalValue}>
                {formatEur(stats.remainingTotalEur, currencySymbol)}
              </Text>
            </View>
            <View style={styles.savingsBox}>
              <Text style={styles.savingsLabel}>{tx('Ahorro despensa', 'Pantry savings')}</Text>
              <Text style={styles.savingsValue}>
                -{formatEur(stats.totalPantrySavings, currencySymbol)}
              </Text>
            </View>
          </View>

          <View style={styles.progressSection}>
            <View style={styles.progressLabels}>
              <Text style={styles.progressText}>
                {tx('Progreso de compra', 'Shopping progress')}
              </Text>
              <Text style={styles.progressCount}>
                {stats.coveredCount}/{stats.totalItemsCount} {tx('productos', 'items')}
              </Text>
            </View>
            <ProgressBar
              progress={stats.progressPct}
              color={colors.primary}
              trackColor={colors.surfaceContainerHigh}
              height={8}
            />
          </View>

          <View style={styles.actionsRow}>
            <Pressable
              onPress={() => setExportModalOpen(true)}
              style={({ pressed }) => [
                styles.actionBtnPrimary,
                pressed && { opacity: 0.88 },
              ]}
            >
              <Ionicons name="share-outline" size={16} color={colors.onPrimary} />
              <Text style={styles.actionBtnPrimaryText}>
                {tx('Exportar / Compartir lista', 'Export / Share list')}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* M3 Filter Chips (with leading checkmarks) */}
        <View style={styles.filterBar}>
          <View style={styles.filterPills}>
            {(
              [
                { id: 'all', label: `${tx('Todos', 'All')} (${stats.totalItemsCount})` },
                { id: 'pending', label: `${tx('Pendientes', 'Pending')} (${stats.pendingCount})` },
                { id: 'checked', label: `${tx('Marcados', 'Checked')} (${stats.coveredCount})` },
              ] as const
            ).map((opt) => {
              const active = filter === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setFilter(opt.id)}
                  style={[styles.filterChip, active && styles.filterChipActive]}
                >
                  {active ? (
                    <Ionicons
                      name="checkmark"
                      size={14}
                      color={colors.onSecondaryContainer}
                    />
                  ) : null}
                  <Text
                    style={[
                      styles.filterChipText,
                      active && styles.filterChipTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {stats.tickedCount > 0 ? (
            <Pressable onPress={onClearChecked} style={styles.clearTicksBtn}>
              <Ionicons
                name="close-circle-outline"
                size={15}
                color={colors.onSurfaceVariant}
              />
              <Text style={styles.clearTicksText}>Limpiar tics</Text>
            </Pressable>
          ) : null}
        </View>

        {statusMessage ? (
          <View style={styles.infoBanner}>
            <Ionicons name="checkmark-circle" size={18} color={colors.primary} />
            <Text style={styles.infoBannerText}>{statusMessage}</Text>
          </View>
        ) : null}

        {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}

        {visibleAisles.length === 0 ? (
          <View style={styles.emptyFilterCard}>
            <Ionicons
              name={filter === 'pending' ? 'checkmark-done-circle' : 'cart-outline'}
              size={36}
              color={colors.primary}
            />
            <Text style={styles.emptyFilterTitle}>
              {filter === 'pending'
                ? '¡Compra completada!'
                : 'No hay productos marcados todavía'}
            </Text>
            <Text style={styles.emptyFilterSub}>
              {filter === 'pending'
                ? 'Todos los productos de tu lista ya están marcados o en despensa.'
                : 'Pulsa sobre cualquier producto para marcarlo con un tic.'}
            </Text>
            {filter === 'pending' && onNewWeek ? (
              <Pressable
                onPress={handleTriggerNewWeek}
                disabled={creatingNewWeek}
                style={({ pressed }) => [
                  styles.newWeekQuickBtn,
                  pressed && { opacity: 0.88 },
                  creatingNewWeek && { opacity: 0.75 },
                ]}
              >
                {creatingNewWeek ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <Ionicons name="refresh-outline" size={16} color={colors.onPrimary} />
                )}
                <Text style={styles.newWeekQuickBtnText}>
                  {creatingNewWeek
                    ? 'Creando semana nueva...'
                    : 'Terminé · Crear semana nueva'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {visibleAisles.length > 0 &&
        stats.pendingCount === 0 &&
        stats.totalItemsCount > 0 &&
        onNewWeek ? (
          <View style={styles.completedBanner}>
            <View style={styles.completedBannerCopy}>
              <Text style={styles.completedBannerTitle}>¡Compra completada!</Text>
              <Text style={styles.completedBannerSub}>
                ¿Listo para la siguiente semana?
              </Text>
            </View>
            <Pressable
              onPress={handleTriggerNewWeek}
              disabled={creatingNewWeek}
              style={({ pressed }) => [
                styles.newWeekQuickBtnCompact,
                pressed && { opacity: 0.88 },
                creatingNewWeek && { opacity: 0.75 },
              ]}
            >
              {creatingNewWeek ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <Ionicons name="refresh-outline" size={15} color={colors.onPrimary} />
              )}
              <Text style={styles.newWeekQuickBtnText}>
                {creatingNewWeek ? 'Creando...' : 'Terminé · Crear semana nueva'}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* M3 Aisles & List Items */}
        {visibleAisles.map((aisle) => {
          const dynamicSubtotal = aisle.items.reduce(
            (sum, item) => sum + (isItemInPantry(item) ? 0 : item.line_total_eur),
            0
          );

          return (
            <View key={aisle.aisle_id} style={styles.aisleSection}>
              <View style={styles.aisleHeader}>
                <Text style={styles.aisleTitle}>
                  {tAisleName(aisle.aisle_id, aisle.aisle_name)}
                </Text>
                <Text style={styles.aisleSubtotal}>
                  {formatEur(dynamicSubtotal, currencySymbol)}
                </Text>
              </View>

              <View style={styles.aisleCard}>
                {aisle.items.map((item, idx) => {
                  const inPantry = isItemInPantry(item);
                  const checked = checkedSet.has(item.ingredient_id);
                  const isDone = checked || inPantry;

                  return (
                    <View
                      key={`${item.ingredient_id}-${idx}`}
                      style={[
                        styles.itemRow,
                        idx < aisle.items.length - 1 && styles.itemDivider,
                        inPantry && styles.itemRowPantry,
                        checked && !inPantry && styles.itemRowChecked,
                      ]}
                    >
                      <View style={styles.itemTopLine}>
                        {/* Authentic 24x24 M3 Rounded-Square Checkbox */}
                        <Pressable
                          onPress={() => onToggleChecked(item.ingredient_id)}
                          disabled={inPantry}
                          style={[
                            styles.checkbox,
                            checked && styles.checkboxChecked,
                            inPantry && styles.checkboxPantry,
                          ]}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: isDone }}
                        >
                          {isDone ? (
                            <Ionicons
                              name="checkmark"
                              size={15}
                              color={colors.onPrimary}
                            />
                          ) : null}
                        </Pressable>

                        {/* Name & price */}
                        <View style={styles.itemMainInfo}>
                          <Pressable
                            onPress={() => !inPantry && onToggleChecked(item.ingredient_id)}
                            style={styles.namePriceRow}
                          >
                            <Text
                              style={[
                                styles.itemName,
                                isDone && styles.itemNameDone,
                              ]}
                            >
                              {isEn && item.name_en ? item.name_en : item.name}
                            </Text>
                            <View style={styles.priceColumn}>
                              <Text
                                style={[
                                  styles.itemPrice,
                                  inPantry && styles.itemPriceStriked,
                                ]}
                              >
                                {inPantry
                                  ? formatEur(0, currencySymbol)
                                  : formatEur(item.line_total_eur, currencySymbol)}
                              </Text>
                              <Text style={styles.unitPrice}>
                                {tUnitPrice(item.unit_price_label)}
                              </Text>
                            </View>
                          </Pressable>

                          {/* Exact Recipe Measure & Supermarket Pack */}
                          <View style={styles.measuresBox}>
                            <View style={styles.measureRow}>
                              <Text style={styles.measureKey}>
                                {tx('Medida exacta:', 'Exact amount:')}
                              </Text>
                              <Text style={styles.measureVal}>
                                {tMeasure(item.needed_display)}
                              </Text>
                            </View>
                            <View style={styles.measureRow}>
                              <Text style={styles.measureKey}>
                                {tx('Envase súper:', 'Store pack:')}
                              </Text>
                              <Text style={styles.packVal}>
                                {item.packs_to_buy} × {item.pack_name}
                              </Text>
                            </View>
                          </View>

                          {/* Leftover & loyalty notes */}
                          {item.leftover_note ? (
                            <Text style={styles.leftoverText}>
                              ♻️ {tLeftoverNote(item.leftover_note)}
                            </Text>
                          ) : null}

                          {item.loyalty_note ? (
                            <View style={styles.loyaltyTag}>
                              <Ionicons
                                name="pricetag"
                                size={11}
                                color={colors.onPrimaryContainer}
                              />
                              <Text style={styles.loyaltyTagText}>
                                {item.loyalty_note}
                              </Text>
                            </View>
                          ) : null}

                          {/* Used in meals */}
                          {item.used_in_meals.length > 0 ? (() => {
                            const isExpanded = Boolean(expandedMealsMap[item.ingredient_id]);
                            const translatedMeals = item.used_in_meals.map(translateMealEntry);
                            const visibleMeals = isExpanded ? translatedMeals : translatedMeals.slice(0, 2);
                            const remainingCount = translatedMeals.length - visibleMeals.length;
                            return (
                              <View style={styles.mealsUsedWrap}>
                                <Text style={styles.mealsUsed} numberOfLines={isExpanded ? undefined : 2}>
                                  {tx('Usado en:', 'Used in:')} {visibleMeals.join(' · ')}
                                </Text>
                                {translatedMeals.length > 2 ? (
                                  <Pressable
                                    onPress={() =>
                                      setExpandedMealsMap((prev) => ({
                                        ...prev,
                                        [item.ingredient_id]: !prev[item.ingredient_id],
                                      }))
                                    }
                                    style={styles.mealsTogglePill}
                                  >
                                    <Text style={styles.mealsToggleText}>
                                      {isExpanded
                                        ? tx('Ver menos', 'Show less')
                                        : tx(`+${remainingCount} más`, `+${remainingCount} more`)}
                                    </Text>
                                  </Pressable>
                                ) : null}
                              </View>
                            );
                          })() : null}

                          {/* Bottom row: Freshness, Substitute & "Ya lo tengo" Chip */}
                          <View style={styles.itemFooterRow}>
                            <FreshnessBadge source={item.price_source} />

                            <View style={styles.footerActionsRow}>
                              <Pressable
                                onPress={() => handleOpenSubstitute(item)}
                                style={({ pressed }) => [
                                  styles.subChip,
                                  pressed && { opacity: 0.8 },
                                ]}
                                accessibilityLabel={tx(
                                  `Sustituir ${item.name}`,
                                  `Substitute ${item.name_en || item.name}`
                                )}
                              >
                                <Ionicons
                                  name="swap-horizontal-outline"
                                  size={13}
                                  color={colors.onTertiaryContainer}
                                />
                                <Text style={styles.subChipText}>
                                  {tx('Sustituir', 'Swap')}
                                </Text>
                              </Pressable>

                              <Pressable
                                onPress={() => onTogglePantry(item.ingredient_id)}
                                disabled={item.in_pantry}
                                style={[
                                  styles.pantryChip,
                                  inPantry && styles.pantryChipActive,
                                ]}
                              >
                                <Ionicons
                                  name={inPantry ? 'checkmark' : 'home-outline'}
                                  size={13}
                                  color={
                                    inPantry
                                      ? colors.onPrimaryContainer
                                      : colors.onSecondaryContainer
                                  }
                                />
                                <Text
                                  style={[
                                    styles.pantryChipText,
                                    inPantry && styles.pantryChipTextActive,
                                  ]}
                                >
                                  {item.in_pantry
                                    ? tx('En despensa inicial', 'In initial pantry')
                                    : tx('Ya lo tengo', 'Have it')}
                                </Text>
                              </Pressable>
                            </View>
                          </View>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          );
        })}
      </ScrollView>

      {/* Authentic M3 Modal Bottom Sheet (Drag Handle + 28dp Top Radius) */}
      <Modal
        visible={exportModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setExportModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setExportModalOpen(false)}
            accessibilityLabel="Cerrar fondo"
          />
          <View style={[styles.exportSheet, { maxHeight: sheetMaxHeight }]}>
            <View style={styles.dragHandleWrap}>
              <View style={styles.dragHandle} />
            </View>

            <View style={styles.exportHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.exportTitle}>Exportar lista de compra</Text>
                <Text style={styles.exportSub}>
                  {plan.shopping_list.store_name} · {stats.pendingCount} pendientes ·{' '}
                  {formatEur(stats.remainingTotalEur, currencySymbol)}
                </Text>
              </View>
              <Pressable
                onPress={() => setExportModalOpen(false)}
                style={styles.closeBtn}
                accessibilityLabel="Cerrar menú de exportación"
              >
                <Ionicons name="close" size={20} color={colors.onSurfaceVariant} />
              </Pressable>
            </View>

            <ScrollView
              style={[styles.exportScroll, { maxHeight: scrollMaxHeight }]}
              contentContainerStyle={styles.exportActions}
              nestedScrollEnabled={true}
              showsVerticalScrollIndicator={true}
              keyboardShouldPersistTaps="handled"
            >
              <Pressable
                onPress={() => handleCopyText(false)}
                style={({ pressed }) => [
                  styles.exportOption,
                  pressed && styles.exportOptionPressed,
                ]}
              >
                <View
                  style={[styles.exportIcon, { backgroundColor: colors.primaryContainer }]}
                >
                  <Ionicons
                    name="copy-outline"
                    size={20}
                    color={colors.onPrimaryContainer}
                  />
                </View>
                <View style={styles.exportTextCol}>
                  <Text style={styles.exportOptionTitle}>Copiar lista completa</Text>
                  <Text style={styles.exportOptionSub}>
                    Texto con tics ✅/⬜, medidas exactas y envases
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.outline} />
              </Pressable>

              <Pressable
                onPress={() => handleCopyText(true)}
                style={({ pressed }) => [
                  styles.exportOption,
                  pressed && styles.exportOptionPressed,
                ]}
              >
                <View
                  style={[styles.exportIcon, { backgroundColor: colors.tertiaryContainer }]}
                >
                  <Ionicons
                    name="checkbox-outline"
                    size={20}
                    color={colors.onTertiaryContainer}
                  />
                </View>
                <View style={styles.exportTextCol}>
                  <Text style={styles.exportOptionTitle}>Copiar solo pendientes</Text>
                  <Text style={styles.exportOptionSub}>
                    Solo los {stats.pendingCount} productos que te faltan por comprar
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.outline} />
              </Pressable>

              <Pressable
                onPress={handleShareList}
                style={({ pressed }) => [
                  styles.exportOption,
                  pressed && styles.exportOptionPressed,
                ]}
              >
                <View style={[styles.exportIcon, { backgroundColor: colors.successBg }]}>
                  <Ionicons name="logo-whatsapp" size={20} color={colors.success} />
                </View>
                <View style={styles.exportTextCol}>
                  <Text style={styles.exportOptionTitle}>
                    Compartir por WhatsApp / App
                  </Text>
                  <Text style={styles.exportOptionSub}>
                    Envía la lista a tu móvil o a otra persona
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.outline} />
              </Pressable>

              <Pressable
                onPress={handleDownloadPdf}
                style={({ pressed }) => [
                  styles.exportOption,
                  pressed && styles.exportOptionPressed,
                ]}
              >
                <View style={[styles.exportIcon, { backgroundColor: '#FEE2E2' }]}>
                  <Ionicons
                    name="document-text-outline"
                    size={20}
                    color="#B91C1C"
                  />
                </View>
                <View style={styles.exportTextCol}>
                  <Text style={styles.exportOptionTitle}>Descargar checklist (PDF)</Text>
                  <Text style={styles.exportOptionSub}>
                    Documento PDF maquetado por pasillos listo para imprimir
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.outline} />
              </Pressable>

              <Pressable
                onPress={handleDownloadCsv}
                style={({ pressed }) => [
                  styles.exportOption,
                  pressed && styles.exportOptionPressed,
                ]}
              >
                <View style={[styles.exportIcon, { backgroundColor: colors.fatBg }]}>
                  <Ionicons name="grid-outline" size={20} color={colors.fat} />
                </View>
                <View style={styles.exportTextCol}>
                  <Text style={styles.exportOptionTitle}>
                    Descargar Excel / Google Sheets (.csv)
                  </Text>
                  <Text style={styles.exportOptionSub}>
                    Tabla con pasillos, precios unitarios y estado
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.outline} />
              </Pressable>

              <Pressable
                onPress={handleCopyShareLink}
                style={({ pressed }) => [
                  styles.exportOption,
                  pressed && styles.exportOptionPressed,
                ]}
              >
                <View
                  style={[styles.exportIcon, { backgroundColor: colors.secondaryContainer }]}
                >
                  <Ionicons
                    name="link-outline"
                    size={20}
                    color={colors.onSecondaryContainer}
                  />
                </View>
                <View style={styles.exportTextCol}>
                  <Text style={styles.exportOptionTitle}>Copiar enlace directo</Text>
                  <Text style={styles.exportOptionSub}>
                    Abre esta lista en cualquier navegador o móvil
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.outline} />
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Ingredient Substitution Bottom Sheet */}
      <Modal
        visible={Boolean(subTargetItem)}
        transparent
        animationType="slide"
        onRequestClose={() => !subApplying && setSubTargetItem(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => !subApplying && setSubTargetItem(null)}
            accessibilityLabel="Cerrar fondo"
          />
          <View style={[styles.exportSheet, { maxHeight: sheetMaxHeight }]}>
            <View style={styles.dragHandleWrap}>
              <View style={styles.dragHandle} />
            </View>

            <View style={styles.exportHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.exportTitle}>
                  {tx('Sustituir', 'Substitute')}{' '}
                  {isEn
                    ? (subTargetItem?.name_en || subTargetItem?.name || '')
                    : (subTargetItem?.name ?? '')}
                </Text>
                <Text style={styles.exportSub}>
                  {tx(
                    'Elige un ingrediente parecido para no cambiar la esencia de la receta. Se actualizará el plato y su nombre.',
                    'Pick a similar ingredient to keep the recipe faithful. Both the recipe and dish name will update.'
                  )}
                </Text>
              </View>
              <Pressable
                onPress={() => !subApplying && setSubTargetItem(null)}
                style={styles.closeBtn}
                accessibilityLabel={tx('Cerrar sustitución', 'Close substitute')}
              >
                <Ionicons name="close" size={20} color={colors.onSurfaceVariant} />
              </Pressable>
            </View>

            {subTargetItem && subTargetItem.used_in_meals.length > 0 ? (
              <Text style={styles.subMealHint} numberOfLines={2}>
                {tx('Afecta a:', 'Affects:')}{' '}
                {subTargetItem.used_in_meals.map(translateMealEntry).join(' · ')}
              </Text>
            ) : null}

            <ScrollView
              style={[styles.exportScroll, { maxHeight: scrollMaxHeight }]}
              contentContainerStyle={styles.exportActions}
              nestedScrollEnabled={true}
              showsVerticalScrollIndicator={true}
            >
              {subLoading ? (
                <View style={styles.subEmptyWrap}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.exportOptionSub}>
                    {tx(
                      'Buscando alternativas compatibles con tu dieta...',
                      'Finding diet-compatible alternatives...'
                    )}
                  </Text>
                </View>
              ) : subOptions.length === 0 ? (
                <View style={styles.subEmptyWrap}>
                  <Ionicons
                    name="alert-circle-outline"
                    size={26}
                    color={colors.onSurfaceVariant}
                  />
                  <Text style={styles.exportOptionSub}>
                    {tx(
                      'No hay sustitutos compatibles con tus filtros actuales.',
                      'No compatible substitutes for your current filters.'
                    )}
                  </Text>
                </View>
              ) : (
                subOptions.map((opt) => (
                  <Pressable
                    key={opt.ingredient_id}
                    onPress={() => handleApplySubstitute(opt)}
                    disabled={subApplying}
                    style={({ pressed }) => [
                      styles.exportOption,
                      pressed && styles.exportOptionPressed,
                      subApplying && { opacity: 0.65 },
                    ]}
                  >
                    <View
                      style={[
                        styles.exportIcon,
                        { backgroundColor: colors.tertiaryContainer },
                      ]}
                    >
                      <Ionicons
                        name="swap-horizontal"
                        size={20}
                        color={colors.onTertiaryContainer}
                      />
                    </View>
                    <View style={styles.exportTextCol}>
                      <Text style={styles.exportOptionTitle}>
                        {isEn ? ((opt as { name_en?: string }).name_en || opt.name) : opt.name}
                      </Text>
                      <Text style={styles.exportOptionSub}>
                        {tAisleName(opt.aisle_name)} ·{' '}
                        {tx(
                          'Se actualizará receta y nombre del plato',
                          'Recipe and dish name will update'
                        )}
                      </Text>
                    </View>
                    {subApplying ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={colors.outline}
                      />
                    )}
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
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
  pageTitle: {
    ...typography.titleLarge,
    fontSize: 20,
    lineHeight: 24,
    color: colors.onSurface,
  },
  pageSubtitle: {
    ...typography.labelMedium,
    color: colors.onSurfaceVariant,
    marginTop: 1,
    letterSpacing: 0.1,
  },
  periodChip: {
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  periodChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  scroll: {
    flex: 1,
    minHeight: 0,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: 108,
    gap: spacing.md,
  },
  headerCard: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: spacing.md,
    ...shadows.level1,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  storeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    flexWrap: 'wrap',
  },
  periodTag: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onSecondaryContainer,
    backgroundColor: colors.secondaryContainer,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  totalsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  totalLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  totalValue: {
    ...typography.displaySmall,
    fontSize: 30,
    lineHeight: 36,
    color: colors.onSurface,
    marginTop: 2,
  },
  savingsBox: {
    alignItems: 'flex-end',
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.md,
  },
  savingsLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
    opacity: 0.78,
  },
  savingsValue: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  progressSection: {
    gap: 6,
  },
  progressLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  progressCount: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionBtnPrimary: {
    flex: 1.35,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.primary,
    borderRadius: radius.full,
  },
  actionBtnPrimaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onPrimary,
  },
  actionBtnSecondary: {
    flex: 0.9,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.secondaryContainer,
    borderRadius: radius.full,
  },
  actionBtnSecondaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSecondaryContainer,
  },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
  },
  filterPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  // Authentic M3 Filter Chips
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  filterChipActive: {
    backgroundColor: colors.secondaryContainer,
    borderColor: colors.secondaryContainer,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  filterChipTextActive: {
    color: colors.onSecondaryContainer,
    fontWeight: '700',
  },
  clearTicksBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  clearTicksText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primaryContainer,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.onPrimaryContainer,
  },
  emptyFilterCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  emptyFilterTitle: {
    ...typography.titleMedium,
    color: colors.onSurface,
  },
  emptyFilterSub: {
    ...typography.bodyMedium,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  newWeekQuickBtn: {
    marginTop: spacing.xs,
    height: 42,
    paddingHorizontal: 18,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  newWeekQuickBtnCompact: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'flex-start',
  },
  newWeekQuickBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onPrimary,
  },
  completedBanner: {
    backgroundColor: colors.primaryContainer,
    borderRadius: radius.xl,
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: 'rgba(0, 106, 96, 0.14)',
  },
  completedBannerCopy: {
    gap: 2,
  },
  completedBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  completedBannerSub: {
    fontSize: 12,
    color: colors.onPrimaryContainer,
    opacity: 0.85,
  },
  aisleSection: {
    gap: spacing.xs + 2,
  },
  aisleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  aisleTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  aisleSubtotal: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  aisleCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    overflow: 'hidden',
    ...shadows.level1,
  },
  itemRow: {
    padding: spacing.md,
  },
  itemDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  itemRowPantry: {
    backgroundColor: colors.surfaceContainerLow,
  },
  itemRowChecked: {
    backgroundColor: '#F6FAF8',
  },
  itemTopLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  // Authentic 24x24 M3 Rounded-Square Checkbox
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    backgroundColor: colors.surface,
  },
  checkboxChecked: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  checkboxPantry: {
    backgroundColor: colors.secondary,
    borderColor: colors.secondary,
  },
  itemMainInfo: {
    flex: 1,
    gap: 6,
  },
  namePriceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  itemName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: colors.onSurface,
  },
  itemNameDone: {
    textDecorationLine: 'line-through',
    color: colors.textMuted,
  },
  priceColumn: {
    alignItems: 'flex-end',
  },
  itemPrice: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
  },
  itemPriceStriked: {
    color: colors.primary,
  },
  unitPrice: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textMuted,
  },
  measuresBox: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 3,
    gap: 3,
  },
  measureRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  measureKey: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.onSurfaceVariant,
  },
  measureVal: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  packVal: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onSurface,
    flexShrink: 1,
  },
  leftoverText: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    fontWeight: '500',
  },
  loyaltyTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryContainer,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  loyaltyTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  mealsUsedWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  mealsUsed: {
    fontSize: 11,
    color: colors.textMuted,
    lineHeight: 15,
    flexShrink: 1,
  },
  mealsTogglePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceContainerHigh,
  },
  mealsToggleText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
  },
  itemFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    marginTop: 2,
    gap: spacing.sm,
  },
  footerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  subChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 30,
    borderRadius: radius.sm,
    backgroundColor: colors.tertiaryContainer,
  },
  subChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.onTertiaryContainer,
  },
  subMealHint: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    marginTop: 2,
  },
  subEmptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl,
    gap: spacing.sm,
  },
  pantryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    height: 30,
    borderRadius: radius.sm,
    backgroundColor: colors.secondaryContainer,
  },
  pantryChipActive: {
    backgroundColor: colors.primaryContainer,
  },
  pantryChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.onSecondaryContainer,
  },
  pantryChipTextActive: {
    color: colors.onPrimaryContainer,
  },
  // Authentic M3 Modal Bottom Sheet
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  exportSheet: {
    width: '100%',
    maxWidth: MAX_SHELL_WIDTH,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    paddingHorizontal: spacing.lg,
    overflow: 'hidden',
    ...shadows.level3,
  },
  exportScroll: {
    flexGrow: 0,
    flexShrink: 1,
    minHeight: 0,
  },
  dragHandleWrap: {
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 2,
  },
  dragHandle: {
    width: 32,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.outlineVariant,
  },
  exportHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  exportTitle: {
    ...typography.titleLarge,
    fontSize: 19,
    color: colors.onSurface,
  },
  exportSub: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportActions: {
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
  },
  exportOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  exportOptionPressed: {
    backgroundColor: colors.surfaceContainerHigh,
  },
  exportIcon: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportTextCol: {
    flex: 1,
  },
  exportOptionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
  },
  exportOptionSub: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 1,
  },
});
