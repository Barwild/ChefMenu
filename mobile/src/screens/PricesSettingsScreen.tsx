import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  AppAccessAdminConfig,
  CountryCode,
  CountryInfo,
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
  clearAdminKey,
  formatEur,
  getApiBaseUrl,
  loadAdminKey,
  saveAdminKey,
  saveApiBaseUrl,
} from '../services/api';
import {
  AISLE_LABELS,
  FALLBACK_COUNTRIES,
  getCountryByCode,
} from '../constants/onboardingData';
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
import { useLanguage } from '../i18n';

interface PricesSettingsScreenProps {
  onNewQuestionnaire: () => void;
  initialCountry?: CountryCode;
}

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
  initialCountry = 'IE',
}) => {
  const { tx } = useLanguage();
  const { colors, isDark, toggleMode } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const scrollRef = useRef<ScrollView>(null);
  const [section, setSection] = useState<'prices' | 'settings'>('prices');

  // Countries & Prices explorer state
  const [countries, setCountries] = useState<CountryInfo[]>(FALLBACK_COUNTRIES);
  const [selectedCountry, setSelectedCountry] = useState<CountryCode>(initialCountry);
  const [selectedStore, setSelectedStore] = useState<StoreId | 'all'>('all');
  const [selectedAisle, setSelectedAisle] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [prices, setPrices] = useState<StoreProductPrice[]>([]);
  const [loadingPrices, setLoadingPrices] = useState(false);
  const [refreshingPrices, setRefreshingPrices] = useState(false);
  const [refreshReport, setRefreshReport] = useState<RefreshReport | null>(null);

  const activeCountry = useMemo(
    () => getCountryByCode(selectedCountry, countries),
    [selectedCountry, countries]
  );

  const storeFilters = useMemo<{ id: StoreId | 'all'; label: string }[]>(
    () => [
      { id: 'all', label: 'Todos' },
      ...activeCountry.stores.map((st) => ({
        id: st.store_id,
        label: st.short_name,
      })),
    ],
    [activeCountry]
  );

  const scrollToTop = () => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      });
    }
  };

  useEffect(() => {
    setSelectedCountry(initialCountry);
    setSelectedStore('all');
  }, [initialCountry]);

  useEffect(() => {
    scrollToTop();
  }, [section, selectedCountry, selectedStore]);

  useEffect(() => {
    let active = true;
    api
      .getCountries()
      .then((remote) => {
        if (active && Array.isArray(remote) && remote.length > 0) {
          setCountries(remote);
        }
      })
      .catch(() => {
        // Fallback countries work seamlessly offline
      });
    return () => {
      active = false;
    };
  }, []);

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

  // Admin mode state (server price refresh & server config are admin-only)
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [adminKeyInput, setAdminKeyInput] = useState('');
  const [verifyingAdmin, setVerifyingAdmin] = useState(false);
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [accessConfig, setAccessConfig] = useState<AppAccessAdminConfig | null>(null);
  const [newDeviceIdInput, setNewDeviceIdInput] = useState('');
  const [unlockPasscodeInput, setUnlockPasscodeInput] = useState('');
  const [savingAccess, setSavingAccess] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const storedKey = await loadAdminKey();
      if (!mounted || !storedKey) return;
      try {
        await api.verifyAdmin(storedKey);
        if (mounted) {
          setAdminUnlocked(true);
          api.getAppAccessConfig(storedKey).then((cfg) => {
            if (mounted) {
              setAccessConfig(cfg);
              setUnlockPasscodeInput(cfg.unlock_passcode ?? '');
            }
          }).catch(() => {});
        }
      } catch {
        // Saved key no longer valid
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleUnlockAdmin = async () => {
    const cleanKey = adminKeyInput.trim();
    if (!cleanKey) {
      setError('Introduce tu clave de administrador.');
      return;
    }
    setVerifyingAdmin(true);
    setError(null);
    setNotice(null);
    try {
      await api.verifyAdmin(cleanKey);
      await saveAdminKey(cleanKey);
      setAdminUnlocked(true);
      setAdminKeyInput('');
      setShowAdminLogin(false);
      setNotice('Modo administrador desbloqueado en este dispositivo.');
      api.getAppAccessConfig(cleanKey).then((cfg) => {
        setAccessConfig(cfg);
        setUnlockPasscodeInput(cfg.unlock_passcode ?? '');
      }).catch(() => {});
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Clave de administrador incorrecta.'
      );
    } finally {
      setVerifyingAdmin(false);
    }
  };

  const handleLockAdmin = async () => {
    await clearAdminKey();
    setAdminUnlocked(false);
    setRefreshReport(null);
    setNotice('Modo administrador bloqueado.');
  };

  const fetchPrices = useCallback(async () => {
    setLoadingPrices(true);
    setError(null);
    try {
      const data = await api.getPrices({
        country: selectedCountry,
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
  }, [selectedCountry, selectedStore, selectedAisle, searchQuery]);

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
        country: selectedCountry,
        stores: selectedStore === 'all' ? undefined : [selectedStore],
        force: true,
      });
      setRefreshReport(report);
      await fetchPrices();
      setNotice(`Precios de supermercados de ${activeCountry.name} actualizados.`);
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
      {/* M3 Top App Bar */}
      <View style={styles.topAppBar}>
        <AppLogo size={36} />
        <View style={styles.topTitleCol}>
          <Text style={styles.topTitle}>{tx('Precios y Ajustes', 'Prices & Settings')}</Text>
          <Text style={styles.topSubtitle} numberOfLines={1}>
            {tx(
              '7 países europeos · 52 supermercados · €0/mes',
              '7 European countries · 52 supermarkets · €0/mo'
            )}
          </Text>
        </View>
        <LanguageToggle />
      </View>

      {/* Authentic M3 Segmented Button (Precios / Ajustes) */}
      <View style={styles.segmentedWrap}>
        <View style={styles.segmentedContainer}>
          <Pressable
            onPress={() => {
              scrollToTop();
              setSection('prices');
            }}
            style={[
              styles.segmentedBtn,
              styles.segmentedDivider,
              section === 'prices' && styles.segmentedBtnActive,
            ]}
          >
            <Ionicons
              name={section === 'prices' ? 'checkmark' : 'pricetag-outline'}
              size={16}
              color={
                section === 'prices'
                  ? colors.onSecondaryContainer
                  : colors.onSurfaceVariant
              }
            />
            <Text
              style={[
                styles.segmentedBtnText,
                section === 'prices' && styles.segmentedBtnTextActive,
              ]}
            >
              {tx('Precios', 'Prices')} ({activeCountry.flag} {activeCountry.country_code})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              scrollToTop();
              setSection('settings');
            }}
            style={[
              styles.segmentedBtn,
              section === 'settings' && styles.segmentedBtnActive,
            ]}
          >
            <Ionicons
              name={section === 'settings' ? 'checkmark' : 'settings-outline'}
              size={16}
              color={
                section === 'settings'
                  ? colors.onSecondaryContainer
                  : colors.onSurfaceVariant
              }
            />
            <Text
              style={[
                styles.segmentedBtnText,
                section === 'settings' && styles.segmentedBtnTextActive,
              ]}
            >
              {tx('Ajustes', 'Settings')}
            </Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}

        {notice ? (
          <View style={styles.noticeBanner}>
            <Ionicons name="checkmark-circle" size={17} color={colors.primary} />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}

        {section === 'prices' ? (
          <>
            {/* Horizontal M3 Country Selector Chip Bar */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {countries.map((c) => {
                const active = c.country_code === selectedCountry;
                return (
                  <Pressable
                    key={c.country_code}
                    onPress={() => {
                      if (c.country_code !== selectedCountry) {
                        setSelectedCountry(c.country_code);
                        setSelectedStore('all');
                        scrollToTop();
                      }
                    }}
                    style={[styles.countryChip, active && styles.countryChipActive]}
                  >
                    <Text style={styles.countryFlagText}>{c.flag}</Text>
                    <Text
                      style={[
                        styles.countryChipText,
                        active && styles.countryChipTextActive,
                      ]}
                    >
                      {c.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.explorerHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>
                  Explorador · {activeCountry.flag} {activeCountry.name}
                </Text>
                <Text style={styles.subtitle} numberOfLines={2}>
                  {prices.length} productos en{' '}
                  {activeCountry.stores.map((s) => s.short_name).join(', ')}
                </Text>
              </View>
              <View style={styles.weeklyBadge}>
                <Ionicons
                  name="leaf-outline"
                  size={13}
                  color={colors.onPrimaryContainer}
                />
                <Text style={styles.weeklyBadgeText}>
                  {activeCountry.currency_code} ({activeCountry.currency_symbol})
                </Text>
              </View>
            </View>

            {/* Authentic M3 Search Bar (28dp pill, surfaceContainerHigh) */}
            <View style={styles.searchBar}>
              <Ionicons name="search" size={19} color={colors.onSurfaceVariant} />
              <TextInput
                style={styles.searchInput}
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Buscar producto (pollo, salmón, avena, leche...)"
                placeholderTextColor={colors.textMuted}
              />
              {searchQuery.length > 0 ? (
                <Pressable onPress={() => setSearchQuery('')}>
                  <Ionicons name="close-circle" size={19} color={colors.onSurfaceVariant} />
                </Pressable>
              ) : null}
            </View>

            {/* M3 Store Filter Chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {storeFilters.map((st) => {
                const active = selectedStore === st.id;
                return (
                  <Pressable
                    key={st.id}
                    onPress={() => {
                      setSelectedStore(st.id);
                      scrollToTop();
                    }}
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
                      {st.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* M3 Aisle Filter Chips */}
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
                    style={[styles.aisleChip, active && styles.aisleChipActive]}
                  >
                    {active ? (
                      <Ionicons
                        name="checkmark"
                        size={13}
                        color={colors.onPrimaryContainer}
                      />
                    ) : null}
                    <Text
                      style={[
                        styles.aisleChipText,
                        active && styles.aisleChipTextActive,
                      ]}
                    >
                      {aisle.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* M3 Price List Cards */}
            {loadingPrices ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={styles.loadingText}>
                  Cargando precios de {activeCountry.name}...
                </Text>
              </View>
            ) : prices.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="search-outline" size={34} color={colors.outline} />
                <Text style={styles.emptyTitle}>Sin resultados</Text>
                <Text style={styles.emptyText}>
                  Prueba con otro término o quita los filtros de pasillo/supermercado.
                </Text>
              </View>
            ) : (
              <View style={styles.pricesList}>
                {prices.slice(0, 80).map((item, idx) => {
                  const sym =
                    item.currency_symbol || activeCountry.currency_symbol || '€';
                  return (
                    <View
                      key={`${item.store_id}-${item.ingredient_id}-${idx}`}
                      style={styles.priceCard}
                    >
                      <View style={styles.priceCardTop}>
                        <StoreBadge storeId={item.store_id} size="sm" />
                        <FreshnessBadge source={item.source} />
                      </View>

                      <View style={styles.priceCardMain}>
                        <View style={{ flex: 1, gap: 3 }}>
                          <Text style={styles.productName}>{item.product_name}</Text>
                          <Text style={styles.productMeta}>
                            {item.brand} · {item.pack_size} {item.pack_unit}
                          </Text>
                          {item.loyalty_label ? (
                            <View style={styles.promoPill}>
                              <Ionicons
                                name="pricetag"
                                size={11}
                                color={colors.onPrimaryContainer}
                              />
                              <Text style={styles.promoLabel}>{item.loyalty_label}</Text>
                            </View>
                          ) : null}
                        </View>

                        <View style={styles.priceRight}>
                          {item.promo_price_eur != null ? (
                            <>
                              <Text style={styles.promoPrice}>
                                {formatEur(item.promo_price_eur, sym)}
                              </Text>
                              <Text style={styles.originalPrice}>
                                {formatEur(item.price_eur, sym)}
                              </Text>
                            </>
                          ) : (
                            <Text style={styles.regularPrice}>
                              {formatEur(item.price_eur, sym)}
                            </Text>
                          )}
                          <Text style={styles.unitLabel}>{item.unit_price_label}</Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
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
            {/* Dark mode / Appearance card */}
            <View style={styles.card}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons
                      name={isDark ? 'moon' : 'sunny-outline'}
                      size={18}
                      color={colors.primary}
                    />
                    <Text style={styles.cardTitle}>
                      {tx('Modo oscuro', 'Dark mode')}
                    </Text>
                  </View>
                  <Text style={styles.cardSub}>
                    {tx(
                      'Cambia entre modo claro suave y modo oscuro para leer con mayor comodidad.',
                      'Switch between soft light mode and dark mode for comfortable reading.'
                    )}
                  </Text>
                </View>
                <Switch
                  value={isDark}
                  onValueChange={toggleMode}
                  trackColor={{ false: colors.outlineVariant, true: colors.primaryContainer }}
                  thumbColor={isDark ? colors.primary : colors.surface}
                  accessibilityLabel={tx('Activar modo oscuro', 'Toggle dark mode')}
                />
              </View>
            </View>

            <Pressable
              onPress={onNewQuestionnaire}
              style={({ pressed }) => [
                styles.newPlanCardBtn,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Ionicons name="sparkles" size={18} color={colors.onSecondaryContainer} />
              <Text style={styles.newPlanCardBtnText}>
                Nuevo cuestionario y generar otra dieta
              </Text>
            </Pressable>

            <View style={styles.weeklySyncCard}>
              <View style={styles.weeklySyncTop}>
                <View style={styles.weeklySyncIcon}>
                  <Ionicons
                    name="globe-outline"
                    size={22}
                    color={colors.onPrimary}
                  />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.weeklySyncTitle}>
                    Conectores directos gratuitos + Open Prices
                  </Text>
                  <Text style={styles.weeklySyncSchedule}>
                    €0/mes sin gastar en Apify · 7 países y 52 supermercados
                  </Text>
                </View>
              </View>

              <Text style={styles.weeklySyncBody}>
                ChefMenu consulta conectores directos gratuitos a supermercados europeos
                (Mercadona, Consum, SuperValu, Sainsbury's, Continente, Carrefour, etc.)
                combinados con la API pública colaborativa Open Food Facts Open Prices en
                Irlanda, España, Reino Unido, Portugal, Francia, Alemania e Italia.
              </Text>

              <View style={styles.weeklyBadgesRow}>
                <View style={styles.weeklyBadge}>
                  <Ionicons
                    name="wallet-outline"
                    size={12}
                    color={colors.onPrimaryContainer}
                  />
                  <Text style={styles.weeklyBadgeText}>€0/mes · Sin Apify</Text>
                </View>
                <View style={styles.weeklyBadge}>
                  <Ionicons
                    name="storefront-outline"
                    size={12}
                    color={colors.onPrimaryContainer}
                  />
                  <Text style={styles.weeklyBadgeText}>52 súpers UE + UK</Text>
                </View>
                <View style={styles.weeklyBadge}>
                  <Ionicons
                    name="cloud-done-outline"
                    size={12}
                    color={colors.onPrimaryContainer}
                  />
                  <Text style={styles.weeklyBadgeText}>Open Prices Live</Text>
                </View>
              </View>

              {health ? (
                <View style={styles.healthPill}>
                  <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
                  <Text style={styles.healthText}>
                    Online · v{health.version} · 7 países activos (€/£)
                  </Text>
                </View>
              ) : null}
            </View>

            {!adminUnlocked ? (
              <View style={styles.card}>
                <Pressable
                  onPress={() => setShowAdminLogin((v) => !v)}
                  style={styles.switchRow}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>Acceso Administrador</Text>
                    <Text style={styles.cardSub}>
                      Solo el administrador puede forzar la actualización de precios o
                      cambiar claves del servidor.
                    </Text>
                  </View>
                  <Ionicons
                    name={showAdminLogin ? 'chevron-up' : 'lock-closed-outline'}
                    size={20}
                    color={colors.primary}
                  />
                </Pressable>

                {showAdminLogin ? (
                  <View style={{ gap: spacing.sm }}>
                    <TextInput
                      style={styles.input}
                      value={adminKeyInput}
                      onChangeText={setAdminKeyInput}
                      placeholder="Introduce la clave de administrador"
                      placeholderTextColor={colors.textMuted}
                      autoCapitalize="none"
                      autoCorrect={false}
                      secureTextEntry
                    />
                    <Pressable
                      onPress={handleUnlockAdmin}
                      disabled={verifyingAdmin}
                      style={({ pressed }) => [
                        styles.primaryBtn,
                        pressed && { opacity: 0.88 },
                        verifyingAdmin && { opacity: 0.65 },
                      ]}
                    >
                      {verifyingAdmin ? (
                        <ActivityIndicator size="small" color={colors.onPrimary} />
                      ) : (
                        <Ionicons name="key-outline" size={16} color={colors.onPrimary} />
                      )}
                      <Text style={styles.primaryBtnText}>
                        {verifyingAdmin ? 'Verificando...' : 'Desbloquear panel admin'}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : (
              <>
                {/* Admin-only manual price refresh card */}
                <View style={styles.card}>
                  <View style={styles.switchRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>Panel Administrador activo</Text>
                      <Text style={styles.cardSub}>
                        Puedes actualizar manualmente los precios de {activeCountry.name} (
                        {activeCountry.stores.length} supermercados).
                      </Text>
                    </View>
                    <Pressable onPress={handleLockAdmin} style={styles.weeklyBadge}>
                      <Ionicons
                        name="lock-closed"
                        size={12}
                        color={colors.onPrimaryContainer}
                      />
                      <Text style={styles.weeklyBadgeText}>Bloquear</Text>
                    </Pressable>
                  </View>

                  <Pressable
                    onPress={handleRefreshNow}
                    disabled={refreshingPrices}
                    style={({ pressed }) => [
                      styles.primaryBtn,
                      pressed && { opacity: 0.88 },
                      refreshingPrices && { opacity: 0.65 },
                    ]}
                  >
                    {refreshingPrices ? (
                      <ActivityIndicator size="small" color={colors.onPrimary} />
                    ) : (
                      <Ionicons name="refresh" size={16} color={colors.onPrimary} />
                    )}
                    <Text style={styles.primaryBtnText}>
                      {refreshingPrices
                        ? 'Actualizando precios...'
                        : `Actualizar precios ${activeCountry.flag} ${activeCountry.country_code} ahora`}
                    </Text>
                  </Pressable>

                  {refreshReport ? (
                    <View style={styles.reportCard}>
                      <Text style={styles.reportTitle}>Resultado de actualización</Text>
                      <View style={styles.reportGrid}>
                        {Object.values(refreshReport.results).map((res) => (
                          <View key={res.store_id} style={styles.reportRow}>
                            <Text style={styles.reportStore} numberOfLines={1}>
                              {getStoreTheme(res.store_id).shortName}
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
                </View>

                {/* Optional External Token Card (Zero-Cost Direct + Open Prices default) */}
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>
                    Token Apify externo (100% opcional)
                  </Text>
                  <Text style={styles.cardSub}>
                    No necesitas Apify: los conectores directos gratuitos a supermercados y
                    Open Prices ya funcionan a €0/mes. Configúralo solo si deseas un proveedor
                    adicional.
                  </Text>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>
                      Apify Token opcional{' '}
                      {settings?.apify_token_configured ? '· Configurado ✓' : ''}
                    </Text>
                    <TextInput
                      style={styles.input}
                      value={apifyToken}
                      onChangeText={setApifyToken}
                      placeholder="apify_api_... (opcional)"
                      placeholderTextColor={colors.textMuted}
                      autoCapitalize="none"
                      autoCorrect={false}
                      secureTextEntry
                    />
                  </View>

                  <Pressable
                    onPress={handleSaveServerSettings}
                    disabled={savingSettings}
                    style={({ pressed }) => [
                      styles.tonalBtn,
                      pressed && { opacity: 0.88 },
                      savingSettings && { opacity: 0.65 },
                    ]}
                  >
                    {savingSettings ? (
                      <ActivityIndicator size="small" color={colors.onSecondaryContainer} />
                    ) : (
                      <Ionicons
                        name="cloud-upload-outline"
                        size={16}
                        color={colors.onSecondaryContainer}
                      />
                    )}
                    <Text style={styles.tonalBtnText}>
                      {savingSettings ? 'Guardando...' : 'Guardar token opcional'}
                    </Text>
                  </Pressable>
                </View>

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
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Pressable
                onPress={handleSaveAndTestUrl}
                disabled={testingHealth}
                style={({ pressed }) => [
                  styles.tonalBtn,
                  pressed && { opacity: 0.85 },
                ]}
              >
                {testingHealth ? (
                  <ActivityIndicator size="small" color={colors.onSecondaryContainer} />
                ) : (
                  <Ionicons
                    name="pulse"
                    size={16}
                    color={colors.onSecondaryContainer}
                  />
                )}
                <Text style={styles.tonalBtnText}>
                  {testingHealth ? 'Probando...' : 'Guardar y probar conexión'}
                </Text>
              </Pressable>

              {health ? (
                <View style={styles.healthPill}>
                  <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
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
                    Conectores directos gratuitos + Open Prices con degradación automática a caché
                  </Text>
                </View>
                <Switch
                  value={liveScraping}
                  onValueChange={setLiveScraping}
                  trackColor={{
                    false: colors.surfaceContainerHighest,
                    true: colors.primary,
                  }}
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
                  placeholder="Pegar clave (dejar vacío para mantener)"
                  placeholderTextColor={colors.textMuted}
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

              {/* M3 Segmented Button for LLM Provider */}
              <View style={styles.segmentedContainer}>
                {LLM_PROVIDERS.map((p, idx) => {
                  const active = llmProvider === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => setLlmProvider(p.id)}
                      style={[
                        styles.segmentedBtn,
                        idx < LLM_PROVIDERS.length - 1 && styles.segmentedDivider,
                        active && styles.segmentedBtnActive,
                      ]}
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
                          styles.segmentedBtnText,
                          styles.providerSegText,
                          active && styles.segmentedBtnTextActive,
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
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                    secureTextEntry
                  />
                </View>
              ) : null}

              <Pressable
                onPress={handleSaveServerSettings}
                disabled={savingSettings}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  pressed && { opacity: 0.88 },
                ]}
              >
                {savingSettings ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <Ionicons name="save-outline" size={16} color={colors.onPrimary} />
                )}
                <Text style={styles.primaryBtnText}>
                  {savingSettings ? 'Guardando...' : 'Guardar todos los ajustes'}
                </Text>
              </Pressable>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {tx('Control de acceso APK (Google Play)', 'APK Access Control (Google Play)')}
              </Text>
              <Text style={styles.cardSub}>
                {tx(
                  'Bloquea las APKs instaladas fuera de Google Play Store, salvo los dispositivos o clave que autorices.',
                  'Blocks APKs installed outside Google Play Store unless authorized by device code or passcode.'
                )}
              </Text>

              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchLabel}>
                    {tx('Solo Google Play Store', 'Google Play Store only')}
                  </Text>
                  <Text style={styles.switchSub}>
                    {tx(
                      'Exige descarga oficial o permiso expreso',
                      'Requires official Play Store install or admin permission'
                    )}
                  </Text>
                </View>
                <Switch
                  value={accessConfig?.play_store_only ?? true}
                  onValueChange={async (val) => {
                    setSavingAccess(true);
                    try {
                      const updated = await api.updateAppAccessConfig({ play_store_only: val });
                      setAccessConfig(updated);
                      setNotice(
                        val
                          ? tx('Bloqueo fuera de Google Play activado.', 'Google Play-only lock enabled.')
                          : tx('Bloqueo desactivado temporalmente.', 'Google Play lock disabled.')
                      );
                    } catch (err: unknown) {
                      setError(err instanceof ApiError ? err.message : 'Error');
                    } finally {
                      setSavingAccess(false);
                    }
                  }}
                  disabled={savingAccess}
                  trackColor={{
                    false: colors.surfaceContainerHighest,
                    true: colors.primary,
                  }}
                  thumbColor={colors.surface}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>
                  {tx('Clave de permiso para usuarios', 'User unlock passcode')}
                </Text>
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    value={unlockPasscodeInput}
                    onChangeText={setUnlockPasscodeInput}
                    placeholder={tx('Ej. CHEF2026', 'e.g. CHEF2026')}
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                  />
                  <Pressable
                    onPress={async () => {
                      setSavingAccess(true);
                      try {
                        const updated = await api.updateAppAccessConfig({
                          unlock_passcode: unlockPasscodeInput.trim(),
                        });
                        setAccessConfig(updated);
                        setNotice(tx('Clave de permiso actualizada.', 'Unlock passcode updated.'));
                      } catch (err: unknown) {
                        setError(err instanceof ApiError ? err.message : 'Error');
                      } finally {
                        setSavingAccess(false);
                      }
                    }}
                    disabled={savingAccess}
                    style={[styles.primaryBtn, { paddingHorizontal: 14, height: 42 }]}
                  >
                    <Text style={styles.primaryBtnText}>{tx('Guardar', 'Save')}</Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>
                  {tx('Autorizar código de dispositivo (CM-XXXX-XXXX)', 'Authorize device code (CM-XXXX-XXXX)')}
                </Text>
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    value={newDeviceIdInput}
                    onChangeText={setNewDeviceIdInput}
                    placeholder="CM-XXXX-XXXX"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="characters"
                  />
                  <Pressable
                    onPress={async () => {
                      const clean = newDeviceIdInput.trim().toUpperCase();
                      if (!clean) return;
                      setSavingAccess(true);
                      try {
                        const updated = await api.updateAppAccessConfig({ add_device_id: clean });
                        setAccessConfig(updated);
                        setNewDeviceIdInput('');
                        setNotice(tx(`Dispositivo ${clean} autorizado.`, `Device ${clean} authorized.`));
                      } catch (err: unknown) {
                        setError(err instanceof ApiError ? err.message : 'Error');
                      } finally {
                        setSavingAccess(false);
                      }
                    }}
                    disabled={savingAccess || !newDeviceIdInput.trim()}
                    style={[styles.primaryBtn, { paddingHorizontal: 14, height: 42 }]}
                  >
                    <Text style={styles.primaryBtnText}>{tx('Dar permiso', 'Authorize')}</Text>
                  </Pressable>
                </View>
              </View>

              {accessConfig && accessConfig.allowed_device_ids.length > 0 ? (
                <View style={{ gap: 6, marginTop: spacing.xs }}>
                  <Text style={styles.fieldLabel}>
                    {tx('Dispositivos autorizados', 'Authorized devices')} ({accessConfig.allowed_device_ids.length})
                  </Text>
                  {accessConfig.allowed_device_ids.map((devId) => (
                    <View
                      key={devId}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        backgroundColor: colors.surface,
                        paddingHorizontal: spacing.md,
                        paddingVertical: 8,
                        borderRadius: radius.md,
                        borderWidth: 1,
                        borderColor: colors.border,
                      }}
                    >
                      <Text style={{ fontWeight: '700', color: colors.onSurface, fontSize: 13 }}>
                        {devId}
                      </Text>
                      <Pressable
                        onPress={async () => {
                          setSavingAccess(true);
                          try {
                            const updated = await api.updateAppAccessConfig({ remove_device_id: devId });
                            setAccessConfig(updated);
                            setNotice(tx(`Permiso revocado a ${devId}.`, `Permission revoked for ${devId}.`));
                          } catch (err: unknown) {
                            setError(err instanceof ApiError ? err.message : 'Error');
                          } finally {
                            setSavingAccess(false);
                          }
                        }}
                        disabled={savingAccess}
                      >
                        <Text style={{ color: colors.error, fontWeight: '700', fontSize: 12 }}>
                          {tx('Revocar', 'Revoke')}
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
              </>
            )}
          </View>
        )}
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
  topTitle: {
    ...typography.titleLarge,
    fontSize: 20,
    lineHeight: 24,
    color: colors.onSurface,
  },
  topSubtitle: {
    ...typography.labelMedium,
    color: colors.onSurfaceVariant,
    marginTop: 1,
    letterSpacing: 0.1,
  },
  segmentedWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    backgroundColor: colors.background,
  },
  // Authentic M3 Segmented Button
  segmentedContainer: {
    flexDirection: 'row',
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.outline,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  segmentedBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: spacing.sm,
  },
  segmentedDivider: {
    borderRightWidth: 1,
    borderRightColor: colors.outline,
  },
  segmentedBtnActive: {
    backgroundColor: colors.secondaryContainer,
  },
  segmentedBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  segmentedBtnTextActive: {
    color: colors.onSecondaryContainer,
    fontWeight: '700',
  },
  providerSegText: {
    fontSize: 12,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: 92,
    gap: spacing.md,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primaryContainer,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.onPrimaryContainer,
  },
  explorerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  title: {
    ...typography.titleMedium,
    fontSize: 18,
    fontWeight: '700',
    color: colors.onSurface,
  },
  subtitle: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    height: 38,
    borderRadius: radius.full,
  },
  refreshBtnText: {
    color: colors.onPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  reportCard: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: spacing.sm,
  },
  reportTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSurface,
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
    color: colors.onSurface,
  },
  reportCount: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  // Authentic M3 Search Bar (28dp pill, surfaceContainerHigh)
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerHigh,
    borderRadius: radius.xxl,
    paddingHorizontal: spacing.lg,
    height: 50,
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.onSurface,
  },
  filterRow: {
    gap: spacing.sm,
  },
  countryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  countryChipActive: {
    backgroundColor: colors.primaryContainer,
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  countryFlagText: {
    fontSize: 16,
  },
  countryChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  countryChipTextActive: {
    color: colors.onPrimaryContainer,
    fontWeight: '700',
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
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
  aisleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    height: 30,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceContainer,
  },
  aisleChipActive: {
    backgroundColor: colors.primaryContainer,
  },
  aisleChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  aisleChipTextActive: {
    color: colors.onPrimaryContainer,
    fontWeight: '700',
  },
  loadingBox: {
    alignItems: 'center',
    paddingVertical: 40,
    gap: spacing.sm,
  },
  loadingText: {
    fontSize: 13,
    color: colors.onSurfaceVariant,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 36,
    gap: 6,
  },
  emptyTitle: {
    ...typography.titleMedium,
    color: colors.onSurface,
  },
  emptyText: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  pricesList: {
    gap: spacing.sm,
  },
  priceCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: spacing.xs + 2,
    ...shadows.level1,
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
    color: colors.onSurface,
  },
  productMeta: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  promoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryContainer,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.sm,
    marginTop: 2,
  },
  promoLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  priceRight: {
    alignItems: 'flex-end',
  },
  regularPrice: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.onSurface,
  },
  promoPrice: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.primary,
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
  // M3 Tonal Weekly Sync Card
  weeklySyncCard: {
    backgroundColor: colors.primaryContainer,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.level1,
  },
  weeklySyncTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  weeklySyncIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weeklySyncTitle: {
    ...typography.titleMedium,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  weeklySyncSchedule: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDark,
    marginTop: 1,
  },
  weeklySyncBody: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.onPrimaryContainer,
    opacity: 0.88,
  },
  weeklyBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  weeklyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.58)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  weeklyBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  weeklyFieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  weeklyInput: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(0, 106, 96, 0.25)',
    paddingHorizontal: spacing.md,
    height: 46,
    fontSize: 13,
    color: colors.onSurface,
  },
  card: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: spacing.md,
    ...shadows.level1,
  },
  cardTitle: {
    ...typography.titleMedium,
    color: colors.onSurface,
  },
  cardSub: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: -6,
    lineHeight: 18,
  },
  input: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingHorizontal: spacing.md,
    height: 46,
    fontSize: 13,
    color: colors.onSurface,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.primary,
    height: 44,
    borderRadius: radius.full,
  },
  primaryBtnText: {
    color: colors.onPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  tonalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: colors.secondaryContainer,
    height: 44,
    borderRadius: radius.full,
  },
  tonalBtnText: {
    color: colors.onSecondaryContainer,
    fontSize: 14,
    fontWeight: '700',
  },
  healthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: colors.surfaceContainerLow,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  healthText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primaryDark,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
  },
  switchSub: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
  },
  newPlanCardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.secondaryContainer,
    borderRadius: radius.full,
    height: 52,
  },
  newPlanCardBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSecondaryContainer,
  },
});
