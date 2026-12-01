import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  HealthResponse,
  LlmProvider,
  RefreshReport,
  RuntimeSettings,
  StoreId,
  StoreProductPrice,
} from '../types/api';
import {
  api,
  ApiError,
  formatEur,
  getApiBaseUrl,
  saveApiBaseUrl,
} from '../services/api';
import { AISLE_LABELS } from '../constants/onboardingData';
import { colors, radius, shadows, spacing, STORE_THEMES } from '../theme/tokens';
import { ErrorBanner } from '../components/ErrorBanner';
import { FreshnessBadge, StoreBadge } from '../components/StoreBadge';

interface PricesSettingsScreenProps {
  onNewQuestionnaire: () => void;
}

const STORE_FILTERS: { id: StoreId | 'all'; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'aldi', label: 'Aldi' },
  { id: 'lidl', label: 'Lidl' },
  { id: 'tesco', label: 'Tesco' },
  { id: 'dunnes', label: 'Dunnes' },
  { id: 'supervalu', label: 'SuperValu' },
];

const AISLE_FILTERS: { id: string; label: string }[] = [
  { id: 'all', label: 'Todos los pasillos' },
  ...Object.entries(AISLE_LABELS).map(([id, label]) => ({ id, label })),
];

const LLM_PROVIDERS: { id: LlmProvider; label: string }[] = [
  { id: 'none', label: 'Desactivado' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'openai', label: 'OpenAI' },
];

export const PricesSettingsScreen: React.FC<PricesSettingsScreenProps> = ({
  onNewQuestionnaire,
}) => {
  const [section, setSection] = useState<'prices' | 'settings'>('prices');

  // Prices explorer state
  const [selectedStore, setSelectedStore] = useState<StoreId | 'all'>('all');
  const [selectedAisle, setSelectedAisle] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [prices, setPrices] = useState<StoreProductPrice[]>([]);
  const [loadingPrices, setLoadingPrices] = useState(false);
  const [refreshingPrices, setRefreshingPrices] = useState(false);
  const [refreshReport, setRefreshReport] = useState<RefreshReport | null>(null);

  // Settings state
  const [apiUrl, setApiUrl] = useState(getApiBaseUrl());
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [settings, setSettings] = useState<RuntimeSettings | null>(null);
  const [liveScraping, setLiveScraping] = useState(true);
  const [apifyToken, setApifyToken] = useState('');
  const [basketwatchKey, setBasketwatchKey] = useState('');
  const [llmProvider, setLlmProvider] = useState<LlmProvider>('none');
  const [llmKey, setLlmKey] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingHealth, setTestingHealth] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchPrices = useCallback(async () => {
    setLoadingPrices(true);
    setError(null);
    try {
      const data = await api.getPrices({
        store: selectedStore,
        category: selectedAisle,
        q: searchQuery,
      });
      setPrices(data);
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudieron cargar los precios.'
      );
    } finally {
      setLoadingPrices(false);
    }
  }, [selectedStore, selectedAisle, searchQuery]);

  const fetchSettingsAndHealth = useCallback(async () => {
    try {
      const [h, s] = await Promise.all([api.getHealth(), api.getSettings()]);
      setHealth(h);
      setSettings(s);
      setLiveScraping(s.live_scraping_enabled);
      setLlmProvider(s.llm_provider);
    } catch {
      // Non-fatal on mount
    }
  }, []);

  useEffect(() => {
    if (section === 'prices') {
      const timer = setTimeout(() => {
        fetchPrices();
      }, 220);
      return () => clearTimeout(timer);
    }
    fetchSettingsAndHealth();
    return undefined;
  }, [section, fetchPrices, fetchSettingsAndHealth]);

  const handleRefreshNow = async () => {
    setRefreshingPrices(true);
    setError(null);
    setNotice(null);
    try {
      const report = await api.refreshPrices({
        stores: selectedStore === 'all' ? undefined : [selectedStore],
        force: true,
      });
      setRefreshReport(report);
      await fetchPrices();
      setNotice('Precios de supermercados de Irlanda actualizados.');
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Error al actualizar los precios en vivo.'
      );
    } finally {
      setRefreshingPrices(false);
    }
  };

  const handleSaveAndTestUrl = async () => {
    setTestingHealth(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await saveApiBaseUrl(apiUrl);
      setApiUrl(saved);
      const h = await api.getHealth();
      setHealth(h);
      const s = await api.getSettings();
      setSettings(s);
      setLiveScraping(s.live_scraping_enabled);
      setLlmProvider(s.llm_provider);
      setNotice(`Conectado correctamente a ChefMenu API v${h.version}.`);
    } catch (err: unknown) {
      setHealth(null);
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo conectar con el servidor.'
      );
    } finally {
      setTestingHealth(false);
    }
  };

  const handleSaveServerSettings = async () => {
    setSavingSettings(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.updateSettings({
        live_scraping_enabled: liveScraping,
        apify_token: apifyToken.trim() || undefined,
        basketwatch_api_key: basketwatchKey.trim() || undefined,
        llm_provider: llmProvider,
        llm_api_key: llmKey.trim() || undefined,
      });
      setSettings(updated);
      setApifyToken('');
      setBasketwatchKey('');
      setLlmKey('');
      setNotice('Ajustes guardados en el backend correctamente.');
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudieron guardar los ajustes en el servidor.'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <View style={styles.root}>
      {/* Sub-navigation tabs */}
      <View style={styles.topTabsWrap}>
        <Pressable
          onPress={() => setSection('prices')}
          style={[styles.topTab, section === 'prices' && styles.topTabActive]}
        >
          <Ionicons
            name="pricetag"
            size={15}
            color={section === 'prices' ? colors.textInverse : colors.textSecondary}
          />
          <Text
            style={[
              styles.topTabText,
              section === 'prices' && styles.topTabTextActive,
            ]}
          >
            Precios Irlanda
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setSection('settings')}
          style={[styles.topTab, section === 'settings' && styles.topTabActive]}
        >
          <Ionicons
            name="settings-outline"
            size={15}
            color={
              section === 'settings' ? colors.textInverse : colors.textSecondary
            }
          />
          <Text
            style={[
              styles.topTabText,
              section === 'settings' && styles.topTabTextActive,
            ]}
          >
            Ajustes
          </Text>
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}

        {notice ? (
          <View style={styles.noticeBanner}>
            <Ionicons name="checkmark-circle" size={16} color={colors.success} />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}

        {section === 'prices' ? (
          <>
            <View style={styles.explorerHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>Explorador de Precios IE</Text>
                <Text style={styles.subtitle}>
                  {prices.length} productos mostrados en Tesco, Dunnes, SuperValu, Aldi y
                  Lidl
                </Text>
              </View>
              <Pressable
                onPress={handleRefreshNow}
                disabled={refreshingPrices}
                style={({ pressed }) => [
                  styles.refreshBtn,
                  pressed && { opacity: 0.85 },
                  refreshingPrices && { opacity: 0.65 },
                ]}
              >
                {refreshingPrices ? (
                  <ActivityIndicator size="small" color={colors.textInverse} />
                ) : (
                  <Ionicons name="refresh" size={15} color={colors.textInverse} />
                )}
                <Text style={styles.refreshBtnText}>
                  {refreshingPrices ? 'Actualizando...' : 'Actualizar ahora'}
                </Text>
              </Pressable>
            </View>

            {refreshReport ? (
              <View style={styles.reportCard}>
                <Text style={styles.reportTitle}>Resultado de actualización</Text>
                <View style={styles.reportGrid}>
                  {Object.values(refreshReport.results).map((res) => (
                    <View key={res.store_id} style={styles.reportRow}>
                      <Text style={styles.reportStore}>
                        {STORE_THEMES[res.store_id]?.shortName ?? res.store_id}
                      </Text>
                      <FreshnessBadge source={res.status} />
                      <Text style={styles.reportCount}>
                        {res.items_updated} prod.
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {/* Search bar */}
            <View style={styles.searchBox}>
              <Ionicons name="search" size={17} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Buscar producto (pollo, salmon, oats, milk...)"
                placeholderTextColor={colors.textLight}
              />
              {searchQuery.length > 0 ? (
                <Pressable onPress={() => setSearchQuery('')}>
                  <Ionicons name="close-circle" size={18} color={colors.textMuted} />
                </Pressable>
              ) : null}
            </View>

            {/* Store filter chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {STORE_FILTERS.map((st) => {
                const active = selectedStore === st.id;
                return (
                  <Pressable
                    key={st.id}
                    onPress={() => setSelectedStore(st.id)}
                    style={[styles.filterPill, active && styles.filterPillActive]}
                  >
                    <Text
                      style={[
                        styles.filterPillText,
                        active && styles.filterPillTextActive,
                      ]}
                    >
                      {st.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Aisle filter chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {AISLE_FILTERS.map((aisle) => {
                const active = selectedAisle === aisle.id;
                return (
                  <Pressable
                    key={aisle.id}
                    onPress={() => setSelectedAisle(aisle.id)}
                    style={[
                      styles.aislePill,
                      active && styles.aislePillActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.aislePillText,
                        active && styles.aislePillTextActive,
                      ]}
                    >
                      {aisle.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Prices List */}
            {loadingPrices ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={styles.loadingText}>Cargando precios de Irlanda...</Text>
              </View>
            ) : prices.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="search-outline" size={32} color={colors.textLight} />
                <Text style={styles.emptyTitle}>Sin resultados</Text>
                <Text style={styles.emptyText}>
                  Prueba con otro término o quita los filtros de pasillo/supermercado.
                </Text>
              </View>
            ) : (
              <View style={styles.pricesList}>
                {prices.slice(0, 80).map((item, idx) => (
                  <View
                    key={`${item.store_id}-${item.ingredient_id}-${idx}`}
                    style={styles.priceCard}
                  >
                    <View style={styles.priceCardTop}>
                      <StoreBadge storeId={item.store_id} size="sm" />
                      <FreshnessBadge source={item.source} />
                    </View>

                    <View style={styles.priceCardMain}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.productName}>{item.product_name}</Text>
                        <Text style={styles.productMeta}>
                          {item.brand} · {item.pack_size} {item.pack_unit}
                        </Text>
                        {item.loyalty_label ? (
                          <Text style={styles.promoLabel}>🏷️ {item.loyalty_label}</Text>
                        ) : null}
                      </View>

                      <View style={styles.priceRight}>
                        {item.promo_price_eur != null ? (
                          <>
                            <Text style={styles.promoPrice}>
                              {formatEur(item.promo_price_eur)}
                            </Text>
                            <Text style={styles.originalPrice}>
                              {formatEur(item.price_eur)}
                            </Text>
                          </>
                        ) : (
                          <Text style={styles.regularPrice}>
                            {formatEur(item.price_eur)}
                          </Text>
                        )}
                        <Text style={styles.unitLabel}>{item.unit_price_label}</Text>
                      </View>
                    </View>
                  </View>
                ))}
                {prices.length > 80 ? (
                  <Text style={styles.moreHint}>
                    Mostrando 80 de {prices.length} productos. Usa el buscador o filtros
                    para afinar.
                  </Text>
                ) : null}
              </View>
            )}
          </>
        ) : (
          /* SETTINGS SECTION */
          <View style={styles.settingsWrap}>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Conexión con el Backend</Text>
              <Text style={styles.cardSub}>
                Dirección del servidor FastAPI (en local: http://localhost:8000).
              </Text>
              <TextInput
                style={styles.input}
                value={apiUrl}
                onChangeText={setApiUrl}
                placeholder="http://localhost:8000"
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Pressable
                onPress={handleSaveAndTestUrl}
                disabled={testingHealth}
                style={styles.primaryBtn}
              >
                {testingHealth ? (
                  <ActivityIndicator size="small" color={colors.textInverse} />
                ) : (
                  <Ionicons name="pulse" size={16} color={colors.textInverse} />
                )}
                <Text style={styles.primaryBtnText}>
                  {testingHealth ? 'Probando...' : 'Guardar y probar conexión'}
                </Text>
              </Pressable>

              {health ? (
                <View style={styles.healthPill}>
                  <Ionicons name="checkmark-circle" size={15} color={colors.success} />
                  <Text style={styles.healthText}>
                    Online · v{health.version} · Modo precios: {health.price_source_mode}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Motor de precios en tiempo real</Text>
              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchLabel}>Activar consulta en vivo</Text>
                  <Text style={styles.switchSub}>
                    Intenta obtener precios reales con degradación automática a caché/IE
                  </Text>
                </View>
                <Switch
                  value={liveScraping}
                  onValueChange={setLiveScraping}
                  trackColor={{ false: colors.borderStrong, true: colors.mint }}
                  thumbColor={colors.surface}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>
                  BasketWatch API Key (opcional){' '}
                  {settings?.basketwatch_key_configured ? '· Configurada ✓' : ''}
                </Text>
                <TextInput
                  style={styles.input}
                  value={basketwatchKey}
                  onChangeText={setBasketwatchKey}
                  placeholder="Pegar clave para dejar sin cambios si vacío"
                  autoCapitalize="none"
                  secureTextEntry
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>
                  Apify Token (opcional){' '}
                  {settings?.apify_token_configured ? '· Configurado ✓' : ''}
                </Text>
                <TextInput
                  style={styles.input}
                  value={apifyToken}
                  onChangeText={setApifyToken}
                  placeholder="apify_api_..."
                  autoCapitalize="none"
                  secureTextEntry
                />
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Asistente IA de recetas (opcional)</Text>
              <Text style={styles.cardSub}>
                El planificador funciona 100% sin IA. Puedes activar Gemini u OpenAI para
                consejos extra.
              </Text>
              <View style={styles.providerRow}>
                {LLM_PROVIDERS.map((p) => {
                  const active = llmProvider === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => setLlmProvider(p.id)}
                      style={[
                        styles.providerBtn,
                        active && styles.providerBtnActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.providerText,
                          active && styles.providerTextActive,
                        ]}
                      >
                        {p.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {llmProvider !== 'none' ? (
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>
                    API Key de {llmProvider === 'gemini' ? 'Gemini' : 'OpenAI'}{' '}
                    {settings?.llm_key_configured ? '· Configurada ✓' : ''}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={llmKey}
                    onChangeText={setLlmKey}
                    placeholder="Introduce tu API key..."
                    autoCapitalize="none"
                    secureTextEntry
                  />
                </View>
              ) : null}

              <Pressable
                onPress={handleSaveServerSettings}
                disabled={savingSettings}
                style={styles.primaryBtn}
              >
                {savingSettings ? (
                  <ActivityIndicator size="small" color={colors.textInverse} />
                ) : (
                  <Ionicons name="save-outline" size={16} color={colors.textInverse} />
                )}
                <Text style={styles.primaryBtnText}>
                  {savingSettings ? 'Guardando...' : 'Guardar ajustes del servidor'}
                </Text>
              </Pressable>
            </View>

            <Pressable onPress={onNewQuestionnaire} style={styles.newPlanCardBtn}>
              <Ionicons name="sparkles" size={18} color={colors.primary} />
              <Text style={styles.newPlanCardBtnText}>
                Nuevo cuestionario y generar otra dieta
              </Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topTabsWrap: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    backgroundColor: colors.background,
  },
  topTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  topTabActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  topTabText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  topTabTextActive: {
    color: colors.textInverse,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxxl,
    gap: spacing.md,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.successBg,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: radius.md,
    padding: spacing.md,
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#065F46',
  },
  explorerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
  },
  subtitle: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.full,
  },
  refreshBtnText: {
    color: colors.textInverse,
    fontSize: 12,
    fontWeight: '700',
  },
  reportCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  reportTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  reportGrid: {
    gap: 6,
  },
  reportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reportStore: {
    width: 82,
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  reportCount: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: spacing.md,
    height: 44,
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
  },
  filterRow: {
    gap: spacing.xs + 2,
  },
  filterPill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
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
  aislePill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
  },
  aislePillActive: {
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  aislePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  aislePillTextActive: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  loadingBox: {
    alignItems: 'center',
    paddingVertical: 40,
    gap: spacing.sm,
  },
  loadingText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 36,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  emptyText: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
  },
  pricesList: {
    gap: spacing.sm,
  },
  priceCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs + 2,
    ...shadows.subtle,
  },
  priceCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  priceCardMain: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  productName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  productMeta: {
    fontSize: 12,
    color: colors.textMuted,
  },
  promoLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
    marginTop: 2,
  },
  priceRight: {
    alignItems: 'flex-end',
  },
  regularPrice: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  promoPrice: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.success,
  },
  originalPrice: {
    fontSize: 11,
    color: colors.textMuted,
    textDecorationLine: 'line-through',
  },
  unitLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  moreHint: {
    textAlign: 'center',
    fontSize: 12,
    color: colors.textMuted,
    paddingVertical: spacing.sm,
  },
  settingsWrap: {
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.md,
    ...shadows.card,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  cardSub: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: -6,
    lineHeight: 17,
  },
  input: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: spacing.md,
    height: 44,
    fontSize: 13,
    color: colors.text,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: radius.md,
  },
  primaryBtnText: {
    color: colors.textInverse,
    fontSize: 13,
    fontWeight: '700',
  },
  healthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.successBg,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radius.sm,
  },
  healthText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#065F46',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  switchSub: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  providerRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  providerBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  providerBtnActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  providerText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  providerTextActive: {
    color: colors.primaryDark,
  },
  newPlanCardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primarySoft,
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: radius.lg,
    paddingVertical: 15,
  },
  newPlanCardBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.primaryDark,
  },
});
