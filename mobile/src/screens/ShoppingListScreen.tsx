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
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { PlanResponse, ShoppingItem } from '../types/api';
import { api, ApiError, formatEur } from '../services/api';
import { colors, radius, shadows, spacing } from '../theme/tokens';
import { ErrorBanner } from '../components/ErrorBanner';
import { ProgressBar } from '../components/ProgressBar';
import { FreshnessBadge, StoreBadge } from '../components/StoreBadge';

type ListFilter = 'all' | 'pending' | 'checked';

interface ShoppingListScreenProps {
  plan: PlanResponse;
  checkedIds: string[];
  pantryOverrideIds: string[];
  onToggleChecked: (ingredientId: string) => void;
  onClearChecked: () => void;
  onTogglePantry: (ingredientId: string) => void;
  onPlanUpdated: (updated: PlanResponse) => void;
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
}) => {
  const [filter, setFilter] = useState<ListFilter>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const buildPlainTextList = (onlyPending = false): string => {
    const lines: string[] = [];
    lines.push(
      `🛒 Lista de compra — ${plan.shopping_list.store_name} (${plan.period_days} días · ${plan.request.people} pers.)`
    );
    lines.push(
      `💶 Total estimado a comprar: ${formatEur(stats.remainingTotalEur)} (Ahorro despensa: ${formatEur(stats.totalPantrySavings)})`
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
          `${mark} ${item.name} — Receta: ${item.needed_display} | Envase: ${item.packs_to_buy} × ${item.pack_name} (${formatEur(item.line_total_eur)})`
        );
      }
      lines.push('');
    }

    lines.push('Generado con ChefMenu Irlanda');
    return lines.join('\n');
  };

  const buildCsvList = (): string => {
    const header = [
      'Pasillo',
      'Producto',
      'Medida Receta',
      'Envase Supermercado',
      'Packs',
      'Precio EUR',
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
            escapeCsvField(item.name),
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
    // UTF-8 BOM so Excel opens Spanish accents cleanly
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
    const text = buildPlainTextList(false);
    setExportModalOpen(false);
    try {
      if (Platform.OS === 'web') {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          await navigator.share({
            title: `Lista de compra · ${plan.shopping_list.store_name}`,
            text,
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
      // User cancelled share dialog or browser blocked popup; fallback to clipboard
      try {
        await Clipboard.setStringAsync(text);
        showSuccess('Lista copiada al portapapeles para pegar donde quieras.');
      } catch {
        setError('No se pudo abrir el menú de compartir.');
      }
    }
  };

  const handleDownloadTxt = async () => {
    const text = buildPlainTextList(false);
    const filename = `chefmenu-lista-${plan.shopping_list.store_id}.txt`;
    setExportModalOpen(false);
    if (triggerWebDownload(filename, text, 'text/plain;charset=utf-8')) {
      showSuccess(`Archivo ${filename} descargado.`);
    } else {
      await handleShareList();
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
      await api.refreshPrices({ stores: [plan.selected_store], force: true });
      const updated = await api.switchStore(plan.plan_id, {
        store_id: plan.selected_store,
      });
      onPlanUpdated(updated);
      showSuccess(
        `Precios de ${updated.selected_store_name} actualizados (${formatEur(updated.estimated_total_eur)}).`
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

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Header Card */}
        <View style={styles.headerCard}>
          <View style={styles.headerTopRow}>
            <View style={styles.storeGroup}>
              <StoreBadge storeId={plan.shopping_list.store_id} showFullName />
              <FreshnessBadge source={plan.shopping_list.price_freshness} />
            </View>
            <Text style={styles.periodTag}>{plan.period_days} días</Text>
          </View>

          <View style={styles.totalsRow}>
            <View>
              <Text style={styles.totalLabel}>Cesta restante por comprar</Text>
              <Text style={styles.totalValue}>{formatEur(stats.remainingTotalEur)}</Text>
            </View>
            <View style={styles.savingsBox}>
              <Text style={styles.savingsLabel}>Ahorro despensa</Text>
              <Text style={styles.savingsValue}>
                -{formatEur(stats.totalPantrySavings)}
              </Text>
            </View>
          </View>

          <View style={styles.progressSection}>
            <View style={styles.progressLabels}>
              <Text style={styles.progressText}>Progreso de compra</Text>
              <Text style={styles.progressCount}>
                {stats.coveredCount}/{stats.totalItemsCount} productos
              </Text>
            </View>
            <ProgressBar
              progress={stats.progressPct}
              color={colors.mint}
              trackColor={colors.surfaceMuted}
              height={8}
            />
          </View>

          <View style={styles.actionsRow}>
            <Pressable
              onPress={() => setExportModalOpen(true)}
              style={({ pressed }) => [
                styles.actionBtnPrimary,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Ionicons name="share-outline" size={16} color={colors.textInverse} />
              <Text style={styles.actionBtnPrimaryText}>Exportar / Compartir</Text>
            </Pressable>

            <Pressable
              onPress={handleRefreshPrices}
              disabled={refreshing}
              style={({ pressed }) => [
                styles.actionBtnSecondary,
                pressed && { opacity: 0.8 },
                refreshing && { opacity: 0.65 },
              ]}
            >
              {refreshing ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Ionicons name="refresh" size={16} color={colors.primary} />
              )}
              <Text style={styles.actionBtnSecondaryText}>
                {refreshing ? 'Actualizando...' : 'Actualizar'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Quick Filter & Reset Bar */}
        <View style={styles.filterBar}>
          <View style={styles.filterPills}>
            {(
              [
                { id: 'all', label: `Todos (${stats.totalItemsCount})` },
                { id: 'pending', label: `Pendientes (${stats.pendingCount})` },
                { id: 'checked', label: `Marcados (${stats.coveredCount})` },
              ] as const
            ).map((opt) => {
              const active = filter === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setFilter(opt.id)}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      active && styles.filterPillTextActive,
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
              <Ionicons name="close-circle-outline" size={14} color={colors.textMuted} />
              <Text style={styles.clearTicksText}>Limpiar tics</Text>
            </Pressable>
          ) : null}
        </View>

        {statusMessage ? (
          <View style={styles.infoBanner}>
            <Ionicons name="checkmark-circle" size={18} color={colors.success} />
            <Text style={styles.infoBannerText}>{statusMessage}</Text>
          </View>
        ) : null}

        {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}

        {visibleAisles.length === 0 ? (
          <View style={styles.emptyFilterCard}>
            <Ionicons
              name={filter === 'pending' ? 'checkmark-done-circle' : 'cart-outline'}
              size={34}
              color={colors.mint}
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
          </View>
        ) : null}

        {/* Aisles */}
        {visibleAisles.map((aisle) => {
          const dynamicSubtotal = aisle.items.reduce(
            (sum, item) => sum + (isItemInPantry(item) ? 0 : item.line_total_eur),
            0
          );

          return (
            <View key={aisle.aisle_id} style={styles.aisleSection}>
              <View style={styles.aisleHeader}>
                <Text style={styles.aisleTitle}>{aisle.aisle_name}</Text>
                <Text style={styles.aisleSubtotal}>{formatEur(dynamicSubtotal)}</Text>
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
                        {/* Checkbox + tappable header area for easy one-handed ticking */}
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
                              color={colors.textInverse}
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
                              {item.name}
                            </Text>
                            <View style={styles.priceColumn}>
                              <Text
                                style={[
                                  styles.itemPrice,
                                  inPantry && styles.itemPriceStriked,
                                ]}
                              >
                                {inPantry ? '€0.00' : formatEur(item.line_total_eur)}
                              </Text>
                              <Text style={styles.unitPrice}>
                                {item.unit_price_label}
                              </Text>
                            </View>
                          </Pressable>

                          {/* Exact Recipe Measure & Supermarket Pack */}
                          <View style={styles.measuresBox}>
                            <View style={styles.measureRow}>
                              <Text style={styles.measureKey}>Medida exacta:</Text>
                              <Text style={styles.measureVal}>
                                {item.needed_display}
                              </Text>
                            </View>
                            <View style={styles.measureRow}>
                              <Text style={styles.measureKey}>Envase súper:</Text>
                              <Text style={styles.packVal}>
                                {item.packs_to_buy} × {item.pack_name}
                              </Text>
                            </View>
                          </View>

                          {/* Leftover & loyalty notes */}
                          {item.leftover_note ? (
                            <Text style={styles.leftoverText}>
                              ♻️ {item.leftover_note}
                            </Text>
                          ) : null}

                          {item.loyalty_note ? (
                            <View style={styles.loyaltyTag}>
                              <Ionicons
                                name="pricetag"
                                size={11}
                                color={colors.primary}
                              />
                              <Text style={styles.loyaltyTagText}>
                                {item.loyalty_note}
                              </Text>
                            </View>
                          ) : null}

                          {/* Used in meals */}
                          {item.used_in_meals.length > 0 ? (
                            <Text style={styles.mealsUsed} numberOfLines={2}>
                              Usado en: {item.used_in_meals.join(' · ')}
                            </Text>
                          ) : null}

                          {/* Bottom row: Pantry toggle */}
                          <View style={styles.itemFooterRow}>
                            <FreshnessBadge source={item.price_source} />

                            <Pressable
                              onPress={() => onTogglePantry(item.ingredient_id)}
                              disabled={item.in_pantry}
                              style={[
                                styles.pantryToggle,
                                inPantry && styles.pantryToggleActive,
                              ]}
                            >
                              <Ionicons
                                name={inPantry ? 'home' : 'home-outline'}
                                size={13}
                                color={
                                  inPantry ? colors.textInverse : colors.primary
                                }
                              />
                              <Text
                                style={[
                                  styles.pantryToggleText,
                                  inPantry && styles.pantryToggleTextActive,
                                ]}
                              >
                                {item.in_pantry
                                  ? 'En despensa inicial'
                                  : inPantry
                                  ? 'Ya lo tengo ✓'
                                  : 'Ya lo tengo'}
                              </Text>
                            </Pressable>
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

      {/* Export & Share Modal */}
      <Modal
        visible={exportModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setExportModalOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setExportModalOpen(false)}
        >
          <Pressable style={styles.exportSheet} onPress={() => {}}>
            <View style={styles.exportHeader}>
              <View>
                <Text style={styles.exportTitle}>Exportar lista de compra</Text>
                <Text style={styles.exportSub}>
                  {plan.shopping_list.store_name} · {stats.pendingCount} pendientes ·{' '}
                  {formatEur(stats.remainingTotalEur)}
                </Text>
              </View>
              <Pressable
                onPress={() => setExportModalOpen(false)}
                style={styles.closeBtn}
              >
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.exportActions}>
              <Pressable
                onPress={() => handleCopyText(false)}
                style={styles.exportOption}
              >
                <View style={[styles.exportIcon, { backgroundColor: colors.primarySoft }]}>
                  <Ionicons name="copy-outline" size={20} color={colors.primary} />
                </View>
                <View style={styles.exportTextCol}>
                  <Text style={styles.exportOptionTitle}>Copiar lista completa</Text>
                  <Text style={styles.exportOptionSub}>
                    Texto con tics ✅/⬜, medidas exactas y envases
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>

              <Pressable
                onPress={() => handleCopyText(true)}
                style={styles.exportOption}
              >
                <View style={[styles.exportIcon, { backgroundColor: '#FEF3C7' }]}>
                  <Ionicons name="checkbox-outline" size={20} color="#B45309" />
                </View>
                <View style={styles.exportTextCol}>
                  <Text style={styles.exportOptionTitle}>Copiar solo pendientes</Text>
                  <Text style={styles.exportOptionSub}>
                    Solo los {stats.pendingCount} productos que te faltan por comprar
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>

              <Pressable onPress={handleShareList} style={styles.exportOption}>
                <View style={[styles.exportIcon, { backgroundColor: '#DCFCE7' }]}>
                  <Ionicons name="logo-whatsapp" size={20} color="#15803D" />
                </View>
                <View style={styles.exportTextCol}>
                  <Text style={styles.exportOptionTitle}>
                    Compartir por WhatsApp / App
                  </Text>
                  <Text style={styles.exportOptionSub}>
                    Envía la lista a tu móvil o a otra persona
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>

              <Pressable onPress={handleDownloadTxt} style={styles.exportOption}>
                <View style={[styles.exportIcon, { backgroundColor: '#E0F2FE' }]}>
                  <Ionicons name="document-text-outline" size={20} color="#0369A1" />
                </View>
                <View style={styles.exportTextCol}>
                  <Text style={styles.exportOptionTitle}>Descargar checklist (.txt)</Text>
                  <Text style={styles.exportOptionSub}>
                    Archivo listo para guardar o imprimir
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>

              <Pressable onPress={handleDownloadCsv} style={styles.exportOption}>
                <View style={[styles.exportIcon, { backgroundColor: '#EDE9FE' }]}>
                  <Ionicons name="grid-outline" size={20} color="#6D28D9" />
                </View>
                <View style={styles.exportTextCol}>
                  <Text style={styles.exportOptionTitle}>
                    Descargar Excel / Google Sheets (.csv)
                  </Text>
                  <Text style={styles.exportOptionSub}>
                    Tabla con pasillos, precios unitarios y estado
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>

              <Pressable onPress={handleCopyShareLink} style={styles.exportOption}>
                <View style={[styles.exportIcon, { backgroundColor: colors.surfaceMuted }]}>
                  <Ionicons name="link-outline" size={20} color={colors.text} />
                </View>
                <View style={styles.exportTextCol}>
                  <Text style={styles.exportOptionTitle}>Copiar enlace directo</Text>
                  <Text style={styles.exportOptionSub}>
                    Abre esta lista en cualquier navegador o móvil
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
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
  headerCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.md,
    ...shadows.card,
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
    color: colors.textMuted,
    backgroundColor: colors.surfaceMuted,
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
    color: colors.textMuted,
  },
  totalValue: {
    fontSize: 30,
    fontWeight: '800',
    color: colors.text,
    marginTop: 2,
  },
  savingsBox: {
    alignItems: 'flex-end',
    backgroundColor: colors.successBg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.md,
  },
  savingsLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.success,
  },
  savingsValue: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.success,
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
    color: colors.textSecondary,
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingVertical: 11,
    borderRadius: radius.md,
  },
  actionBtnPrimaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textInverse,
  },
  actionBtnSecondary: {
    flex: 0.9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primarySoft,
    paddingVertical: 11,
    borderRadius: radius.md,
  },
  actionBtnSecondaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primaryDark,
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
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  filterPillTextActive: {
    color: colors.textInverse,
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
    color: colors.textMuted,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.successBg,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.primaryDark,
  },
  emptyFilterCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  emptyFilterTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  emptyFilterSub: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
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
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  aisleSubtotal: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.primary,
  },
  aisleCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...shadows.card,
  },
  itemRow: {
    padding: spacing.md,
  },
  itemDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  itemRowPantry: {
    backgroundColor: '#F5FAF8',
  },
  itemRowChecked: {
    backgroundColor: '#F9FAFB',
  },
  itemTopLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    backgroundColor: colors.surface,
  },
  checkboxChecked: {
    backgroundColor: colors.mint,
    borderColor: colors.mint,
  },
  checkboxPantry: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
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
    fontWeight: '700',
    color: colors.text,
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
    fontWeight: '800',
    color: colors.text,
  },
  itemPriceStriked: {
    color: colors.success,
  },
  unitPrice: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  measuresBox: {
    backgroundColor: colors.background,
    borderRadius: radius.sm,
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
    fontWeight: '600',
    color: colors.textMuted,
  },
  measureVal: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  packVal: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
    flexShrink: 1,
  },
  leftoverText: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  loyaltyTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySoft,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  loyaltyTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  mealsUsed: {
    fontSize: 11,
    color: colors.textMuted,
    lineHeight: 15,
  },
  itemFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    gap: spacing.sm,
  },
  pantryToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  pantryToggleActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  pantryToggleText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  pantryToggleTextActive: {
    color: colors.textInverse,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    padding: spacing.md,
  },
  exportSheet: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.elevated,
  },
  exportHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  exportTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  exportSub: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportActions: {
    gap: spacing.xs + 2,
  },
  exportOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  exportIcon: {
    width: 40,
    height: 40,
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
    color: colors.text,
  },
  exportOptionSub: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 1,
  },
});
