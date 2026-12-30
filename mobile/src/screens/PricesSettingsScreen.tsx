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
  IngredientMeta,
  LlmProvider,
  RefreshReport,
  RuntimeSettings,
  StoreId,
  StoreProductPrice,
  UnitType,
} from '../types/api';
import {
  api,
  ApiError,
  clearAdminKey,
  clearAllAppCache,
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
import { StoreBadge } from '../components/StoreBadge';
import { useLanguage } from '../i18n';

interface PricesSettingsScreenProps {
  onNewQuestionnaire: () => void;
  initialCountry?: CountryCode;
  lockedSection?: 'prices' | 'settings';
  onResetApp?: () => Promise<void> | void;
}

const AISLE_IDS: string[] = ['all', ...Object.keys(AISLE_LABELS)];

const FALLBACK_INGREDIENT_EN: Record<string, string> = {
  platano: 'Bananas',
  manzana: 'Apples',
  arandanos: 'Blueberries',
  fresas: 'Strawberries',
  limon: 'Lemons',
  aguacate: 'Avocado',
  tomate: 'Tomatoes',
  tomate_cherry: 'Cherry tomatoes',
  cebolla: 'Brown onions',
  ajo: 'Garlic',
  patata: 'Potatoes',
  boniato: 'Sweet potatoes',
  zanahoria: 'Carrots',
  espinacas: 'Baby spinach',
  brocoli: 'Broccoli',
  calabacin: 'Courgette',
  pimiento: 'Red peppers',
  pepino: 'Cucumber',
  lechuga: 'Mixed salad leaves',
  champinones: 'Chestnut mushrooms',
  coliflor: 'Cauliflower',
  judias_verdes: 'Green beans',
  pechuga_pollo: 'Chicken breast fillets',
  muslo_pollo: 'Chicken thighs',
  pavo_picado: 'Lean turkey mince',
  ternera_picada: 'Lean beef mince 5%',
  lomo_cerdo: 'Pork loin steaks',
  salmon: 'Salmon fillets',
  bacalao: 'Cod fillets',
  atun_lata: 'Tuna chunks in brine',
  gambas: 'King prawns',
  pavo_lonchas: 'Sliced roast turkey breast',
  tofu: 'Firm tofu',
  garbanzos: 'Chickpeas in water',
  lentejas: 'Red split lentils',
  alubias_negras: 'Black beans',
  hummus: 'Classic houmous',
  huevos: 'Free range eggs',
  leche: 'Fresh semi-skimmed milk',
  bebida_avena: 'Unsweetened oat drink',
  yogur_griego: 'Greek style natural yogurt',
  yogur_soja: 'Soya plain yogurt',
  queso_feta: 'Greek feta cheese',
  queso_cheddar: 'Mature cheddar',
  queso_cottage: 'Natural cottage cheese',
  mantequilla: 'Creamery butter',
  mozzarella: 'Fresh mozzarella cheese',
  arroz_basmati: 'Basmati rice',
  arroz_integral: 'Wholegrain brown rice',
  pasta_integral: 'Wholewheat penne pasta',
  pasta_sin_gluten: 'Gluten-free fusilli pasta',
  quinoa: 'Organic quinoa',
  cuscus: 'Couscous',
  alubias_rojas: 'Red kidney beans',
  avena: 'Porridge oats',
  pan_integral: 'Wholemeal sliced bread',
  pan_sin_gluten: 'Gluten-free sliced bread',
  tortillas_trigo: 'Wholemeal tortilla wraps',
  tortitas_maiz: 'Salted corn cakes',
  aceite_oliva: 'Extra virgin olive oil',
  tomate_triturado: 'Chopped tomatoes tin',
  leche_coco: 'Coconut milk tin',
  salsa_soja: 'Soy sauce',
  caldo_verduras: 'Vegetable stock cubes',
  miel: 'Clear honey',
  especias_curry: 'Mild curry powder',
  aceitunas: 'Pitted green olives',
  pesto: 'Green basil pesto',
  almendras: 'Whole almonds',
  nueces: 'Walnut halves',
  crema_cacahuete: '100% smooth peanut butter',
  semillas_chia: 'Chia seeds',
  semillas_calabaza: 'Pumpkin seeds',
  guisantes_congelados: 'Frozen garden peas',
  frutos_rojos_congelados: 'Frozen mixed berries',
  edamame: 'Frozen edamame beans',
};

const PROMO_LABELS_EN: Record<string, string> = {
  'Bajada de precio': 'Price drop',
  'Oferta Supermercado': 'Store offer',
  'Oferta Lidl': 'Lidl offer',
  'Superprecio ALDI': 'ALDI Super Price',
  'Super Preço ALDI': 'ALDI Super Price',
  'Super Prix ALDI': 'ALDI Super Price',
  'ALDI Preis-Hit': 'ALDI Price Hit',
  'Preço Baixo': 'Low price',
  'Precio ClubDIA': 'ClubDIA Price',
  'EDEKA App Preis': 'EDEKA App Price',
  'Sconto Fìdaty': 'Fìdaty Discount',
  'Avantage Carte': 'Card Benefit',
};

function formatPackSuffixEn(packSize: number, packUnit: UnitType): string {
  if (packUnit === 'g') {
    if (packSize >= 1000) {
      const kg = packSize / 1000;
      return Number.isInteger(kg) ? `${kg}kg` : `${kg.toFixed(2).replace(/\.?0+$/, '')}kg`;
    }
    return `${Math.round(packSize)}g`;
  }
  if (packUnit === 'ml') {
    if (packSize >= 1000) {
      const l = packSize / 1000;
      return Number.isInteger(l) ? `${l}L` : `${l.toFixed(2).replace(/\.?0+$/, '')}L`;
    }
    return `${Math.round(packSize)}ml`;
  }
  const cnt = Math.max(1, Math.round(packSize));
  return cnt === 1 ? '1 pc' : `${cnt} Pack`;
}

function translatePromoLabel(label: string, isEn: boolean): string {
  if (!isEn || !label) return label;
  const trimmed = label.trim();
  if (trimmed in PROMO_LABELS_EN) {
    return PROMO_LABELS_EN[trimmed];
  }
  const ofertaMatch = /^Oferta\s+(.+)$/i.exec(trimmed);
  if (ofertaMatch) {
    return `${ofertaMatch[1]} offer`;
  }
  const precioMatch = /^Precio\s+(.+)$/i.exec(trimmed);
  if (precioMatch) {
    return `${precioMatch[1]} price`;
  }
  return trimmed;
}

type ExtendedProductPrice = StoreProductPrice & {
  name_en?: string | null;
  product_name_en?: string | null;
  ingredient_name?: string | null;
  ingredient_name_en?: string | null;
};

export const PricesSettingsScreen: React.FC<PricesSettingsScreenProps> = ({
  onNewQuestionnaire,
  initialCountry = 'IE',
  lockedSection,
  onResetApp,
}) => {
  const { isEn, tx, tCountry, tAisleName, tPriceSource, tUnitPrice } = useLanguage();
  const { colors, isDark, toggleMode } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const scrollRef = useRef<ScrollView>(null);
  const [section, setSection] = useState<'prices' | 'settings'>(lockedSection ?? 'prices');

  useEffect(() => {
    if (lockedSection) {
      setSection(lockedSection);
    }
  }, [lockedSection]);

  // Countries & Prices explorer state
  const [countries, setCountries] = useState<CountryInfo[]>(FALLBACK_COUNTRIES);
  const [ingredientsById, setIngredientsById] = useState<Record<string, IngredientMeta>>({});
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

  const activeCountryLabel = useMemo(
    () => tCountry(activeCountry.country_code),
    [activeCountry.country_code, tCountry]
  );

  const storeFilters = useMemo<{ id: StoreId | 'all'; label: string }[]>(
    () => [
      { id: 'all', label: tx('Todos', 'All') },
      ...activeCountry.stores.map((st) => ({
        id: st.store_id,
        label: st.short_name,
      })),
    ],
    [activeCountry, tx]
  );

  const aisleFilters = useMemo<{ id: string; label: string }[]>(
    () =>
      AISLE_IDS.map((id) => ({
        id,
        label:
          id === 'all'
            ? tx('Todos los pasillos', 'All aisles')
            : tAisleName(id, AISLE_LABELS[id]),
      })),
    [tx, tAisleName]
  );

  const llmProviders = useMemo<{ id: LlmProvider; label: string }[]>(
    () => [
      { id: 'none', label: tx('Desactivado', 'Disabled') },
      { id: 'gemini', label: 'Gemini' },
      { id: 'openai', label: 'OpenAI' },
    ],
    [tx]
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
    api
      .getIngredients()
      .then((list) => {
        if (active && Array.isArray(list) && list.length > 0) {
          const map: Record<string, IngredientMeta> = {};
          for (const item of list) {
            map[item.ingredient_id] = item;
          }
          setIngredientsById(map);
        }
      })
      .catch(() => {
        // Built-in English dictionary handles offline fallback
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
  const [savingAi, setSavingAi] = useState(false);
  const [resettingCache, setResettingCache] = useState(false);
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
          api
            .getAppAccessConfig(storedKey)
            .then((cfg) => {
              if (mounted) {
                setAccessConfig(cfg);
                setUnlockPasscodeInput(cfg.unlock_passcode ?? '');
              }
            })
            .catch(() => {});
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
      setError(tx('Introduce tu clave de administrador.', 'Please enter your administrator key.'));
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
      setNotice(
        tx(
          'Modo administrador desbloqueado en este dispositivo.',
          'Admin mode unlocked on this device.'
        )
      );
      api
        .getAppAccessConfig(cleanKey)
        .then((cfg) => {
          setAccessConfig(cfg);
          setUnlockPasscodeInput(cfg.unlock_passcode ?? '');
        })
        .catch(() => {});
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : tx('Clave de administrador incorrecta.', 'Incorrect administrator key.')
      );
    } finally {
      setVerifyingAdmin(false);
    }
  };

  const handleLockAdmin = async () => {
    await clearAdminKey();
    setAdminUnlocked(false);
    setRefreshReport(null);
    setNotice(tx('Modo administrador bloqueado.', 'Admin mode locked.'));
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
          : tx('No se pudieron cargar los precios.', 'Could not load supermarket prices.')
      );
    } finally {
      setLoadingPrices(false);
    }
  }, [selectedCountry, selectedStore, selectedAisle, searchQuery, tx]);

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
      setNotice(
        tx(
          `Precios de supermercados de ${activeCountryLabel} actualizados.`,
          `Supermarket prices for ${activeCountryLabel} updated.`
        )
      );
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : tx('Error al actualizar los precios en vivo.', 'Failed to refresh live prices.')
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
      setNotice(
        tx(
          `Conectado correctamente a ChefMenu API v${h.version}.`,
          `Connected to ChefMenu API v${h.version}.`
        )
      );
    } catch (err: unknown) {
      setHealth(null);
      setError(
        err instanceof ApiError
          ? err.message
          : tx('No se pudo conectar con el servidor.', 'Could not connect to the server.')
      );
    } finally {
      setTestingHealth(false);
    }
  };

  const handleSaveAiSettings = async () => {
    setSavingAi(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.updateAiSettings({
        llm_provider: llmProvider,
        llm_api_key: llmKey.trim() || null,
      });
      setSettings(updated);
      setLlmKey('');
      setNotice(
        tx(
          'Asistente IA actualizado correctamente.',
          'AI assistant settings saved.'
        )
      );
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : tx('No se pudo guardar la configuración de IA.', 'Could not save AI settings.')
      );
    } finally {
      setSavingAi(false);
    }
  };

  const handleResetAppCache = async () => {
    setResettingCache(true);
    setError(null);
    try {
      if (onResetApp) {
        await onResetApp();
      } else {
        await clearAllAppCache();
        setNotice(
          tx(
            'Caché borrada correctamente.',
            'App cache cleared.'
          )
        );
      }
    } finally {
      setResettingCache(false);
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
      setNotice(
        tx(
          'Ajustes guardados en el servidor correctamente.',
          'Settings saved on the server.'
        )
      );
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : tx(
              'No se pudieron guardar los ajustes en el servidor.',
              'Could not save settings on the server.'
            )
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const getLocalizedProductName = useCallback(
    (item: StoreProductPrice): string => {
      const ext = item as ExtendedProductPrice;
      if (!isEn) {
        return item.product_name;
      }
      if (ext.product_name_en) {
        return ext.product_name_en;
      }
      if (ext.name_en) {
        return ext.name_en.toLowerCase().startsWith(item.brand.toLowerCase())
          ? ext.name_en
          : `${item.brand} ${ext.name_en} ${formatPackSuffixEn(item.pack_size, item.pack_unit)}`;
      }
      const ccode = item.country_code ?? selectedCountry;
      if (ccode === 'ES' || ccode === 'PT') {
        const rawEn =
          ext.ingredient_name_en ||
          ingredientsById[item.ingredient_id]?.name_en ||
          FALLBACK_INGREDIENT_EN[item.ingredient_id] ||
          ext.ingredient_name;
        if (rawEn) {
          const cleanEn = rawEn
            .replace(/^Irish\s+/i, '')
            .replace(/\bIrish\s+/gi, '')
            .trim();
          const label = cleanEn.charAt(0).toUpperCase() + cleanEn.slice(1);
          return `${item.brand} ${label} ${formatPackSuffixEn(item.pack_size, item.pack_unit)}`.trim();
        }
      }
      return (ext.ingredient_name || item.product_name)
        .replace(/\bPack\s+(\d+)\s+uds\b/gi, '$1 Pack')
        .replace(/\bEmb\.\s*(\d+)\s+un\b/gi, '$1 Pack')
        .replace(/\b1\s+ud\b/gi, '1 pc');
    },
    [isEn, selectedCountry, ingredientsById]
  );

  const renderPriceSourceBadge = (source: string) => {
    const norm = (source || 'reference').trim().toLowerCase();
    let bg = colors.surfaceContainerHigh;
    let fg = colors.onSurfaceVariant;
    let dot = colors.outline;

    if (norm === 'live') {
      bg = colors.successBg;
      fg = colors.success;
      dot = colors.success;
    } else if (norm === 'cached' || norm === 'cache' || norm === 'hybrid') {
      bg = colors.infoBg;
      fg = colors.info;
      dot = colors.info;
    }

    return (
      <View style={[styles.sourceBadge, { backgroundColor: bg }]}>
        <View style={[styles.sourceBadgeDot, { backgroundColor: dot }]} />
        <Text style={[styles.sourceBadgeText, { color: fg }]}>{tPriceSource(source)}</Text>
      </View>
    );
  };

  return (
    <View style={styles.root}>
      {/* M3 Top App Bar */}
      <View style={styles.topAppBar}>
        <AppLogo size={36} />
        <View style={styles.topTitleCol}>
          <Text style={styles.topTitle}>
            {lockedSection === 'prices'
              ? tx('Precios', 'Prices')
              : lockedSection === 'settings'
              ? tx('Ajustes', 'Settings')
              : tx('Precios y Ajustes', 'Prices & Settings')}
          </Text>
          <Text style={styles.topSubtitle} numberOfLines={1}>
            {lockedSection === 'settings'
              ? tx('Tema, idioma, servidor y acceso', 'Theme, language, server & access')
              : tx(
                  '7 países europeos · 52 supermercados · Gratis',
                  '7 European countries · 52 supermarkets · Free'
                )}
          </Text>
        </View>
      </View>

      {/* Authentic M3 Segmented Button (Precios / Ajustes) */}
      {!lockedSection ? (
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
            accessibilityRole="tab"
            accessibilityState={{ selected: section === 'prices' }}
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
              {tx('Precios', 'Prices')} · {activeCountry.country_code}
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
            accessibilityRole="tab"
            accessibilityState={{ selected: section === 'settings' }}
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
      ) : null}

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
            <Ionicons name="checkmark-circle" size={18} color={colors.primary} />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        ) : null}

        {section === 'prices' ? (
          <>
            {/* Horizontal M3 Country Selector Chip Bar (Clean ISO Code Pill + Localized Country) */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {countries.map((c) => {
                const active = c.country_code === selectedCountry;
                const countryName = tCountry(c.country_code);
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
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={countryName}
                  >
                    <View
                      style={[
                        styles.countryCodePill,
                        active && styles.countryCodePillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.countryCodeText,
                          active && styles.countryCodeTextActive,
                        ]}
                      >
                        {c.country_code}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.countryChipText,
                        active && styles.countryChipTextActive,
                      ]}
                    >
                      {countryName}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.explorerHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>
                  {tx('Explorador', 'Price Explorer')} · {activeCountryLabel}
                </Text>
                <Text style={styles.subtitle} numberOfLines={2}>
                  {tx(
                    `${prices.length} productos en ${activeCountry.stores.map((s) => s.short_name).join(', ')}`,
                    `${prices.length} products across ${activeCountry.stores.map((s) => s.short_name).join(', ')}`
                  )}
                </Text>
              </View>
              <View style={styles.currencyBadge}>
                <Ionicons
                  name="cash-outline"
                  size={13}
                  color={colors.onPrimaryContainer}
                />
                <Text style={styles.currencyBadgeText}>
                  {activeCountry.currency_code} ({activeCountry.currency_symbol})
                </Text>
              </View>
            </View>

            {/* Authentic M3 Search Bar */}
            <View style={styles.searchBar}>
              <Ionicons name="search" size={19} color={colors.onSurfaceVariant} />
              <TextInput
                style={styles.searchInput}
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder={tx(
                  'Buscar producto (pollo, salmón, avena, leche...)',
                  'Search product (chicken, salmon, oats, milk...)'
                )}
                placeholderTextColor={colors.textMuted}
              />
              {searchQuery.length > 0 ? (
                <Pressable
                  onPress={() => setSearchQuery('')}
                  style={styles.searchClearBtn}
                  accessibilityRole="button"
                  accessibilityLabel={tx('Limpiar búsqueda', 'Clear search')}
                >
                  <Ionicons name="close-circle" size={20} color={colors.onSurfaceVariant} />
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
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    {active ? (
                      <Ionicons
                        name="checkmark"
                        size={15}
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
              {aisleFilters.map((aisle) => {
                const active = selectedAisle === aisle.id;
                return (
                  <Pressable
                    key={aisle.id}
                    onPress={() => setSelectedAisle(aisle.id)}
                    style={[styles.aisleChip, active && styles.aisleChipActive]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    {active ? (
                      <Ionicons
                        name="checkmark"
                        size={14}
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
                  {tx(
                    `Cargando precios de ${activeCountryLabel}...`,
                    `Loading prices for ${activeCountryLabel}...`
                  )}
                </Text>
              </View>
            ) : prices.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="search-outline" size={34} color={colors.outline} />
                <Text style={styles.emptyTitle}>
                  {tx('Sin resultados', 'No results found')}
                </Text>
                <Text style={styles.emptyText}>
                  {tx(
                    'Prueba con otro término o quita los filtros de pasillo o supermercado.',
                    'Try another search term or clear the aisle and supermarket filters.'
                  )}
                </Text>
              </View>
            ) : (
              <View style={styles.pricesList}>
                {prices.slice(0, 80).map((item, idx) => {
                  const sym =
                    item.currency_symbol || activeCountry.currency_symbol || '€';
                  const displayUnit =
                    item.pack_unit === 'ud'
                      ? isEn
                        ? item.pack_size === 1
                          ? 'pc'
                          : 'pcs'
                        : item.pack_size === 1
                          ? 'ud'
                          : 'uds'
                      : item.pack_unit;
                  const promoText = item.loyalty_label
                    ? translatePromoLabel(item.loyalty_label, isEn)
                    : null;

                  return (
                    <View
                      key={`${item.store_id}-${item.ingredient_id}-${idx}`}
                      style={styles.priceCard}
                    >
                      <View style={styles.priceCardTop}>
                        <StoreBadge storeId={item.store_id} size="sm" />
                        {renderPriceSourceBadge(item.source)}
                      </View>

                      <View style={styles.priceCardMain}>
                        <View style={{ flex: 1, gap: 4 }}>
                          <Text style={styles.productName}>
                            {getLocalizedProductName(item)}
                          </Text>
                          <Text style={styles.productMeta}>
                            {item.brand} · {item.pack_size} {displayUnit}
                          </Text>
                          {promoText ? (
                            <View style={styles.promoPill}>
                              <Ionicons
                                name="pricetag"
                                size={11}
                                color={colors.onPrimaryContainer}
                              />
                              <Text style={styles.promoLabel}>{promoText}</Text>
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
                          <Text style={styles.unitLabel}>
                            {tUnitPrice(item.unit_price_label)}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
                {prices.length > 80 ? (
                  <Text style={styles.moreHint}>
                    {tx(
                      `Mostrando 80 de ${prices.length} productos. Usa el buscador o los filtros para afinar.`,
                      `Showing 80 of ${prices.length} products. Use search or filters to narrow down.`
                    )}
                  </Text>
                ) : null}
              </View>
            )}
          </>
        ) : (
          /* SETTINGS SECTION */
          <View style={styles.settingsWrap}>
            {/* Language card */}
            <View style={styles.card}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons
                      name="language-outline"
                      size={18}
                      color={colors.primary}
                    />
                    <Text style={styles.cardTitle}>
                      {tx('Idioma / Language', 'Language / Idioma')}
                    </Text>
                  </View>
                  <Text style={styles.cardSubInline}>
                    {tx(
                      'Cambia entre español e inglés en toda la aplicación.',
                      'Switch between Spanish and English across the app.'
                    )}
                  </Text>
                </View>
                <LanguageToggle />
              </View>
            </View>

            {/* Dark mode / Appearance card */}
            <View style={styles.card}>
              <View style={styles.switchRow}>
                <View style={{ flex: 1, gap: 3 }}>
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
                  <Text style={styles.cardSubInline}>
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
                pressed && { opacity: 0.86 },
              ]}
              accessibilityRole="button"
            >
              <Ionicons name="sparkles" size={18} color={colors.onSecondaryContainer} />
              <Text style={styles.newPlanCardBtnText}>
                {tx(
                  'Nuevo cuestionario y generar otra dieta',
                  'New questionnaire & generate another plan'
                )}
              </Text>
            </Pressable>

            {/* Clean Consumer Supermarket Coverage Info Card */}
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
                    {tx(
                      'Precios reales de supermercados europeos',
                      'Live European supermarket prices'
                    )}
                  </Text>
                  <Text style={styles.weeklySyncSchedule}>
                    {tx(
                      'Actualización gratuita · 7 países y 52 supermercados',
                      'Free updates · 7 countries & 52 supermarkets'
                    )}
                  </Text>
                </View>
              </View>

              <Text style={styles.weeklySyncBody}>
                {tx(
                  "Comparamos precios actualizados de los principales supermercados europeos (Mercadona, Carrefour, Tesco, Sainsbury's, Lidl, Aldi, Continente, REWE, Conad y más) en Irlanda, España, Reino Unido, Portugal, Francia, Alemania e Italia.",
                  "We compare up-to-date grocery prices across major European supermarkets (Mercadona, Carrefour, Tesco, Sainsbury's, Lidl, Aldi, Continente, REWE, Conad and more) in Ireland, Spain, the UK, Portugal, France, Germany and Italy."
                )}
              </Text>

              <View style={styles.weeklyBadgesRow}>
                <View style={styles.infoChip}>
                  <Ionicons
                    name="checkmark-done-outline"
                    size={13}
                    color={colors.onPrimaryContainer}
                  />
                  <Text style={styles.infoChipText}>
                    {tx('100% Gratis', '100% Free')}
                  </Text>
                </View>
                <View style={styles.infoChip}>
                  <Ionicons
                    name="storefront-outline"
                    size={13}
                    color={colors.onPrimaryContainer}
                  />
                  <Text style={styles.infoChipText}>
                    {tx('52 súpers UE + UK', '52 EU + UK stores')}
                  </Text>
                </View>
                <View style={styles.infoChip}>
                  <Ionicons
                    name="shield-checkmark-outline"
                    size={13}
                    color={colors.onPrimaryContainer}
                  />
                  <Text style={styles.infoChipText}>
                    {tx('Precios verificados', 'Verified prices')}
                  </Text>
                </View>
              </View>

              {health ? (
                <View style={styles.infoHealthPill}>
                  <Ionicons name="checkmark-circle" size={16} color={colors.primaryDark} />
                  <Text style={styles.infoHealthText}>
                    {tx(
                      `Activo · v${health.version} · 7 países (€/£)`,
                      `Online · v${health.version} · 7 countries (€/£)`
                    )}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Optional AI Recipe Assistant (No Admin Key Needed) */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {tx('Asistente IA de recetas (opcional)', 'AI Recipe Assistant (optional)')}
              </Text>
              <Text style={styles.cardSub}>
                {tx(
                  'El planificador funciona al 100% sin IA. Activa Gemini u OpenAI solo para sugerencias adicionales.',
                  'The meal planner works 100% without AI. Enable Gemini or OpenAI only for extra suggestions.'
                )}
              </Text>

              <View style={styles.segmentedContainer}>
                {llmProviders.map((p, idx) => {
                  const active = llmProvider === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => setLlmProvider(p.id)}
                      style={[
                        styles.segmentedBtn,
                        idx < llmProviders.length - 1 && styles.segmentedDivider,
                        active && styles.segmentedBtnActive,
                      ]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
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
                    {tx(
                      `API Key de ${llmProvider === 'gemini' ? 'Gemini' : 'OpenAI'}`,
                      `${llmProvider === 'gemini' ? 'Gemini' : 'OpenAI'} API Key`
                    )}
                    {settings?.llm_key_configured
                      ? tx(' · Configurada ✓', ' · Configured ✓')
                      : ''}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={llmKey}
                    onChangeText={setLlmKey}
                    placeholder={tx('Introduce tu API key...', 'Enter your API key...')}
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                    secureTextEntry
                  />
                </View>
              ) : null}

              <Pressable
                onPress={handleSaveAiSettings}
                disabled={savingAi}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  pressed && { opacity: 0.88 },
                ]}
                accessibilityRole="button"
              >
                {savingAi ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <Ionicons name="sparkles-outline" size={16} color={colors.onPrimary} />
                )}
                <Text style={styles.primaryBtnText}>
                  {savingAi
                    ? tx('Guardando IA...', 'Saving AI...')
                    : tx('Guardar configuración IA', 'Save AI settings')}
                </Text>
              </Pressable>
            </View>

            {/* Clear Cache & Reset App (No Admin Key Needed) */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {tx('Borrar caché y reiniciar app', 'Clear cache & reset app')}
              </Text>
              <Text style={styles.cardSub}>
                {tx(
                  'Limpia dieta actual, dietas guardadas, comidas consumidas, idioma y datos locales para empezar o enseñarla desde cero.',
                  'Clears current plan, saved diets, consumed meals, language, and local data to start or demo from scratch.'
                )}
              </Text>
              <Pressable
                onPress={handleResetAppCache}
                disabled={resettingCache}
                style={({ pressed }) => [
                  styles.dangerOutlineBtn,
                  pressed && { opacity: 0.85 },
                ]}
                accessibilityRole="button"
              >
                {resettingCache ? (
                  <ActivityIndicator size="small" color={colors.tertiary} />
                ) : (
                  <Ionicons name="trash-outline" size={16} color={colors.tertiary} />
                )}
                <Text style={styles.dangerOutlineBtnText}>
                  {resettingCache
                    ? tx('Borrando...', 'Clearing...')
                    : tx('Borrar caché y empezar de cero', 'Clear cache & start fresh')}
                </Text>
              </Pressable>
            </View>

            {!adminUnlocked ? (
              <View style={styles.card}>
                <Pressable
                  onPress={() => setShowAdminLogin((v) => !v)}
                  style={styles.adminHeaderToggle}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showAdminLogin }}
                >
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={styles.cardTitle}>
                      {tx('Acceso Administrador', 'Admin Access')}
                    </Text>
                    <Text style={styles.cardSubInline}>
                      {tx(
                        'Solo el administrador puede forzar la actualización de precios o cambiar ajustes del servidor.',
                        'Only administrators can trigger manual price refreshes or change server settings.'
                      )}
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
                      placeholder={tx(
                        'Introduce la clave de administrador',
                        'Enter administrator key'
                      )}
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
                      accessibilityRole="button"
                    >
                      {verifyingAdmin ? (
                        <ActivityIndicator size="small" color={colors.onPrimary} />
                      ) : (
                        <Ionicons name="key-outline" size={16} color={colors.onPrimary} />
                      )}
                      <Text style={styles.primaryBtnText}>
                        {verifyingAdmin
                          ? tx('Verificando...', 'Verifying...')
                          : tx('Desbloquear panel admin', 'Unlock admin panel')}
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
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={styles.cardTitle}>
                        {tx('Panel Administrador activo', 'Admin Panel Active')}
                      </Text>
                      <Text style={styles.cardSubInline}>
                        {tx(
                          `Puedes actualizar manualmente los precios de ${activeCountryLabel} (${activeCountry.stores.length} supermercados).`,
                          `Manually refresh prices for ${activeCountryLabel} (${activeCountry.stores.length} supermarkets).`
                        )}
                      </Text>
                    </View>
                    <Pressable
                      onPress={handleLockAdmin}
                      style={({ pressed }) => [
                        styles.lockAdminBtn,
                        pressed && { opacity: 0.85 },
                      ]}
                      accessibilityRole="button"
                    >
                      <Ionicons
                        name="lock-closed"
                        size={13}
                        color={colors.onSecondaryContainer}
                      />
                      <Text style={styles.lockAdminBtnText}>
                        {tx('Bloquear', 'Lock')}
                      </Text>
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
                    accessibilityRole="button"
                  >
                    {refreshingPrices ? (
                      <ActivityIndicator size="small" color={colors.onPrimary} />
                    ) : (
                      <Ionicons name="refresh" size={16} color={colors.onPrimary} />
                    )}
                    <Text style={styles.primaryBtnText}>
                      {refreshingPrices
                        ? tx('Actualizando precios...', 'Refreshing prices...')
                        : tx(
                            `Actualizar precios (${activeCountry.country_code}) ahora`,
                            `Refresh ${activeCountry.country_code} prices now`
                          )}
                    </Text>
                  </Pressable>

                  {refreshReport ? (
                    <View style={styles.reportCard}>
                      <Text style={styles.reportTitle}>
                        {tx('Resultado de actualización', 'Refresh summary')}
                      </Text>
                      <View style={styles.reportGrid}>
                        {Object.values(refreshReport.results).map((res) => {
                          const detailMsg = isEn
                            ? res.message_en ?? res.message
                            : res.message;
                          return (
                            <View key={res.store_id} style={styles.reportItem}>
                              <View style={styles.reportRow}>
                                <Text style={styles.reportStore} numberOfLines={1}>
                                  {getStoreTheme(res.store_id).shortName}
                                </Text>
                                {renderPriceSourceBadge(res.status)}
                                <Text style={styles.reportCount}>
                                  {res.items_updated} {tx('prod.', 'items')}
                                </Text>
                              </View>
                              {detailMsg ? (
                                <Text style={styles.reportMsg} numberOfLines={2}>
                                  {detailMsg}
                                </Text>
                              ) : null}
                            </View>
                          );
                        })}
                      </View>
                    </View>
                  ) : null}
                </View>

                {/* Optional External Provider Token Card */}
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>
                    {tx(
                      'Proveedor externo de precios (opcional)',
                      'External price provider (optional)'
                    )}
                  </Text>
                  <Text style={styles.cardSub}>
                    {tx(
                      'Los conectores directos gratuitos ya cubren los 52 supermercados. Configura un token externo solo si necesitas una fuente adicional.',
                      'Built-in direct connectors already cover all 52 supermarkets for free. Configure an external token only if you need an extra data source.'
                    )}
                  </Text>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>
                      {tx('Token externo opcional', 'Optional external token')}
                      {settings?.apify_token_configured
                        ? tx(' · Configurado ✓', ' · Configured ✓')
                        : ''}
                    </Text>
                    <TextInput
                      style={styles.input}
                      value={apifyToken}
                      onChangeText={setApifyToken}
                      placeholder={tx('Pegar token opcional...', 'Paste optional token...')}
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
                    accessibilityRole="button"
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
                      {savingSettings
                        ? tx('Guardando...', 'Saving...')
                        : tx('Guardar token opcional', 'Save optional token')}
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>
                    {tx('Conexión con el servidor', 'Server Connection')}
                  </Text>
                  <Text style={styles.cardSub}>
                    {tx(
                      'Dirección de la API del servidor (en local: http://localhost:8000).',
                      'Backend API base URL (local default: http://localhost:8000).'
                    )}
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
                    accessibilityRole="button"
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
                      {testingHealth
                        ? tx('Probando...', 'Testing...')
                        : tx('Guardar y probar conexión', 'Save & test connection')}
                    </Text>
                  </Pressable>

                  {health ? (
                    <View style={styles.healthPill}>
                      <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
                      <Text style={styles.healthText}>
                        {tx(
                          `Activo · v${health.version} · Modo precios: ${tPriceSource(health.price_source_mode)}`,
                          `Online · v${health.version} · Price mode: ${tPriceSource(health.price_source_mode)}`
                        )}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>
                    {tx('Motor de precios en tiempo real', 'Real-time Price Engine')}
                  </Text>
                  <View style={styles.switchRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.switchLabel}>
                        {tx('Activar consulta en vivo', 'Enable live price lookup')}
                      </Text>
                      <Text style={styles.switchSub}>
                        {tx(
                          'Conectores directos a supermercados con respaldo automático en caché semanal',
                          'Direct supermarket connectors with automatic weekly cache fallback'
                        )}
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
                      {tx('BasketWatch API Key (opcional)', 'BasketWatch API Key (optional)')}
                      {settings?.basketwatch_key_configured
                        ? tx(' · Configurada ✓', ' · Configured ✓')
                        : ''}
                    </Text>
                    <TextInput
                      style={styles.input}
                      value={basketwatchKey}
                      onChangeText={setBasketwatchKey}
                      placeholder={tx(
                        'Pegar clave (dejar vacío para mantener)',
                        'Paste key (leave blank to keep current)'
                      )}
                      placeholderTextColor={colors.textMuted}
                      autoCapitalize="none"
                      secureTextEntry
                    />
                  </View>
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>
                    {tx('Guardar ajustes de precios', 'Save price engine settings')}
                  </Text>
                  <Pressable
                    onPress={handleSaveServerSettings}
                    disabled={savingSettings}
                    style={({ pressed }) => [
                      styles.primaryBtn,
                      pressed && { opacity: 0.88 },
                    ]}
                    accessibilityRole="button"
                  >
                    {savingSettings ? (
                      <ActivityIndicator size="small" color={colors.onPrimary} />
                    ) : (
                      <Ionicons name="save-outline" size={16} color={colors.onPrimary} />
                    )}
                    <Text style={styles.primaryBtnText}>
                      {savingSettings
                        ? tx('Guardando...', 'Saving...')
                        : tx('Guardar ajustes del servidor', 'Save server settings')}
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
                          setError(err instanceof ApiError ? err.message : tx('Error', 'Error'));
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
                    <View style={styles.inlineInputRow}>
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
                            setError(err instanceof ApiError ? err.message : tx('Error', 'Error'));
                          } finally {
                            setSavingAccess(false);
                          }
                        }}
                        disabled={savingAccess}
                        style={[styles.primaryBtn, styles.inlineActionBtn]}
                        accessibilityRole="button"
                      >
                        <Text style={styles.primaryBtnText}>{tx('Guardar', 'Save')}</Text>
                      </Pressable>
                    </View>
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>
                      {tx(
                        'Autorizar código de dispositivo (CM-XXXX-XXXX)',
                        'Authorize device code (CM-XXXX-XXXX)'
                      )}
                    </Text>
                    <View style={styles.inlineInputRow}>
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
                            setNotice(
                              tx(`Dispositivo ${clean} autorizado.`, `Device ${clean} authorized.`)
                            );
                          } catch (err: unknown) {
                            setError(err instanceof ApiError ? err.message : tx('Error', 'Error'));
                          } finally {
                            setSavingAccess(false);
                          }
                        }}
                        disabled={savingAccess || !newDeviceIdInput.trim()}
                        style={[
                          styles.primaryBtn,
                          styles.inlineActionBtn,
                          (!newDeviceIdInput.trim() || savingAccess) && { opacity: 0.6 },
                        ]}
                        accessibilityRole="button"
                      >
                        <Text style={styles.primaryBtnText}>{tx('Autorizar', 'Authorize')}</Text>
                      </Pressable>
                    </View>
                  </View>

                  {accessConfig && accessConfig.allowed_device_ids.length > 0 ? (
                    <View style={{ gap: 8, marginTop: spacing.xs }}>
                      <Text style={styles.fieldLabel}>
                        {tx('Dispositivos autorizados', 'Authorized devices')} (
                        {accessConfig.allowed_device_ids.length})
                      </Text>
                      {accessConfig.allowed_device_ids.map((devId) => (
                        <View key={devId} style={styles.deviceRow}>
                          <Text style={styles.deviceIdText}>{devId}</Text>
                          <Pressable
                            onPress={async () => {
                              setSavingAccess(true);
                              try {
                                const updated = await api.updateAppAccessConfig({
                                  remove_device_id: devId,
                                });
                                setAccessConfig(updated);
                                setNotice(
                                  tx(
                                    `Permiso revocado a ${devId}.`,
                                    `Permission revoked for ${devId}.`
                                  )
                                );
                              } catch (err: unknown) {
                                setError(err instanceof ApiError ? err.message : tx('Error', 'Error'));
                              } finally {
                                setSavingAccess(false);
                              }
                            }}
                            disabled={savingAccess}
                            style={styles.revokeBtn}
                            accessibilityRole="button"
                          >
                            <Text style={styles.revokeBtnText}>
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

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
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
      marginTop: 2,
      letterSpacing: 0.1,
    },
    segmentedWrap: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
      backgroundColor: colors.background,
    },
    segmentedContainer: {
      flexDirection: 'row',
      borderRadius: radius.full,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      overflow: 'hidden',
      backgroundColor: colors.surface,
    },
    segmentedBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 44,
      paddingHorizontal: spacing.sm,
    },
    segmentedDivider: {
      borderRightWidth: 1,
      borderRightColor: colors.outlineVariant,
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
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
      paddingBottom: spacing.xxxl,
      gap: spacing.md,
    },
    noticeBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.primaryContainer,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.containerBorder,
      padding: spacing.md,
    },
    noticeText: {
      flex: 1,
      fontSize: 13,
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
      lineHeight: 17,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    currencyBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.primaryContainer,
      borderWidth: 1,
      borderColor: colors.containerBorder,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.full,
    },
    currencyBadgeText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.onPrimaryContainer,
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
      gap: 8,
    },
    reportItem: {
      gap: 2,
    },
    reportRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    reportStore: {
      flex: 1,
      fontSize: 12,
      fontWeight: '700',
      color: colors.onSurface,
    },
    reportCount: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.onSurfaceVariant,
      minWidth: 56,
      textAlign: 'right',
    },
    reportMsg: {
      fontSize: 11,
      color: colors.textMuted,
    },
    searchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerHigh,
      borderRadius: radius.xxl,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      paddingLeft: spacing.lg,
      paddingRight: spacing.xs,
      minHeight: 50,
      gap: spacing.sm,
    },
    searchInput: {
      flex: 1,
      fontSize: 14,
      color: colors.onSurface,
      paddingVertical: 10,
    },
    searchClearBtn: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    filterRow: {
      gap: spacing.sm,
      paddingVertical: 2,
      paddingRight: spacing.md,
    },
    countryChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingLeft: 8,
      paddingRight: 14,
      minHeight: 44,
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
    countryCodePill: {
      paddingHorizontal: 7,
      paddingVertical: 3,
      borderRadius: radius.full,
      backgroundColor: colors.surfaceContainerHigh,
    },
    countryCodePillActive: {
      backgroundColor: colors.primary,
    },
    countryCodeText: {
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.4,
      color: colors.onSurfaceVariant,
    },
    countryCodeTextActive: {
      color: colors.onPrimary,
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
      gap: 6,
      paddingHorizontal: 14,
      minHeight: 44,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    filterChipActive: {
      backgroundColor: colors.secondaryContainer,
      borderColor: colors.secondary,
    },
    filterChipText: {
      fontSize: 13,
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
      gap: 5,
      paddingHorizontal: 13,
      minHeight: 44,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceContainer,
      borderWidth: 1,
      borderColor: colors.border,
    },
    aisleChipActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primary,
    },
    aisleChipText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.onSurfaceVariant,
    },
    aisleChipTextActive: {
      color: colors.onPrimaryContainer,
      fontWeight: '700',
    },
    sourceBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: radius.sm,
      gap: 5,
      alignSelf: 'flex-start',
    },
    sourceBadgeDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    sourceBadgeText: {
      fontSize: 11,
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
      paddingHorizontal: spacing.lg,
      gap: 6,
    },
    emptyTitle: {
      ...typography.titleMedium,
      color: colors.onSurface,
    },
    emptyText: {
      fontSize: 13,
      lineHeight: 19,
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
      gap: spacing.sm,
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
      lineHeight: 20,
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
      borderWidth: 1,
      borderColor: colors.containerBorder,
      alignSelf: 'flex-start',
      paddingHorizontal: 8,
      paddingVertical: 3,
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
      gap: 1,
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
    weeklySyncCard: {
      backgroundColor: colors.primaryContainer,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.containerBorder,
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
      opacity: 0.92,
    },
    weeklyBadgesRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    infoChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.containerOverlay,
      borderWidth: 1,
      borderColor: colors.containerBorder,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: radius.sm,
    },
    infoChipText: {
      fontSize: 11,
      fontWeight: '700',
      color: colors.onPrimaryContainer,
    },
    infoHealthPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.containerOverlay,
      borderWidth: 1,
      borderColor: colors.containerBorder,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: radius.md,
    },
    infoHealthText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.onPrimaryContainer,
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
    cardSubInline: {
      fontSize: 12,
      color: colors.onSurfaceVariant,
      lineHeight: 18,
    },
    adminHeaderToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: 44,
    },
    lockAdminBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.secondaryContainer,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      paddingHorizontal: 12,
      minHeight: 44,
      borderRadius: radius.full,
    },
    lockAdminBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.onSecondaryContainer,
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
    inlineInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    inlineActionBtn: {
      paddingHorizontal: 16,
      height: 46,
    },
    primaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      backgroundColor: colors.primary,
      minHeight: 46,
      paddingHorizontal: spacing.md,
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
      minHeight: 46,
      paddingHorizontal: spacing.md,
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
      gap: 8,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: radius.md,
    },
    healthText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.primary,
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: 44,
    },
    switchLabel: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.onSurface,
    },
    switchSub: {
      fontSize: 12,
      lineHeight: 17,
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
    deviceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.surface,
      paddingLeft: spacing.md,
      paddingRight: spacing.xs,
      minHeight: 46,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
    },
    deviceIdText: {
      fontWeight: '700',
      color: colors.onSurface,
      fontSize: 13,
    },
    revokeBtn: {
      minHeight: 44,
      paddingHorizontal: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    revokeBtnText: {
      color: colors.error,
      fontWeight: '700',
      fontSize: 12,
    },
    newPlanCardBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.secondaryContainer,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      borderRadius: radius.full,
      minHeight: 52,
      paddingHorizontal: spacing.lg,
    },
    newPlanCardBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.onSecondaryContainer,
    },
    dangerOutlineBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      borderWidth: 1,
      borderColor: colors.tertiary,
      borderRadius: radius.full,
      minHeight: 46,
      paddingHorizontal: spacing.lg,
      backgroundColor: colors.tertiaryContainer,
    },
    dangerOutlineBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.onTertiaryContainer,
    },
  });
