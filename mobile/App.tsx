import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  NativeModules,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AppTab, MealSlot, PlanResponse } from './src/types/api';
import {
  api,
  clearAllAppCache,
  getApiLanguage,
  getOrCreateDeviceId,
  loadApiBaseUrl,
  loadCheckedItems,
  loadConsumedMeals,
  loadCurrentPlan,
  loadPantryOverrides,
  saveCheckedItems,
  saveConsumedMeals,
  saveCurrentPlan,
  savePantryOverrides,
} from './src/services/api';
import { lightColors, MAX_SHELL_WIDTH, radius, shadows, ThemeColors, typography } from './src/theme/tokens';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import { AppLogo } from './src/components/AppLogo';
import { BottomTabBar } from './src/components/BottomTabBar';
import { LanguageProvider, useLanguage } from './src/i18n';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { PlayStoreGateScreen } from './src/screens/PlayStoreGateScreen';
import { MealPlanScreen } from './src/screens/MealPlanScreen';
import { ComparatorScreen } from './src/screens/ComparatorScreen';
import { ShoppingListScreen } from './src/screens/ShoppingListScreen';
import { PricesSettingsScreen } from './src/screens/PricesSettingsScreen';
import { StatsScreen } from './src/screens/StatsScreen';

function parseLinkParams(url?: string | null): { planId: string | null; tab: AppTab | null } {
  const validTabs: AppTab[] = ['plan', 'stats', 'prices', 'settings'];
  try {
    if (url) {
      const parsed = new URL(url);
      const planId = parsed.searchParams.get('plan');
      const rawTab = parsed.searchParams.get('tab');
      const hostTab = validTabs.includes(parsed.host as AppTab) ? (parsed.host as AppTab) : null;
      const tab = rawTab && validTabs.includes(rawTab as AppTab) ? (rawTab as AppTab) : hostTab;
      return { planId, tab };
    }
  } catch {
    // Ignore malformed deep-link URLs
  }
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.location) {
    return { planId: null, tab: null };
  }
  const params = new URLSearchParams(window.location.search);
  const planId = params.get('plan');
  const rawTab = params.get('tab');
  const tab = rawTab && validTabs.includes(rawTab as AppTab) ? (rawTab as AppTab) : null;
  return { planId, tab };
}

function normalizeLoadedPlan(raw: PlanResponse): PlanResponse {
  const req = raw.request ?? ({} as PlanResponse['request']);
  const country = raw.country ?? req.country ?? 'IE';
  const currencySymbol =
    raw.currency_symbol ?? (country === 'GB' ? '£' : '€');
  return {
    ...raw,
    country,
    country_name: raw.country_name ?? (country === 'IE' ? 'Irlanda' : country),
    currency_code: raw.currency_code ?? (country === 'GB' ? 'GBP' : 'EUR'),
    currency_symbol: currencySymbol,
    tips: Array.isArray(raw.tips) ? raw.tips : [],
    days: Array.isArray(raw.days) ? raw.days : [],
    store_comparison: Array.isArray(raw.store_comparison) ? raw.store_comparison : [],
    shopping_list: {
      ...raw.shopping_list,
      aisles: Array.isArray(raw.shopping_list?.aisles) ? raw.shopping_list.aisles : [],
    },
    request: {
      ...req,
      country,
      diet_types: Array.isArray(req.diet_types) && req.diet_types.length
        ? req.diet_types
        : [req.diet_type ?? 'mediterranea'],
      diet_options: Array.isArray(req.diet_options) ? req.diet_options : [],
      goals: Array.isArray(req.goals) && req.goals.length
        ? req.goals
        : [req.goal ?? 'equilibrada'],
      disliked_ingredients: Array.isArray(req.disliked_ingredients) ? req.disliked_ingredients : [],
      allergies: Array.isArray(req.allergies) ? req.allergies : [],
      pantry_items: Array.isArray(req.pantry_items) ? req.pantry_items : [],
    },
  };
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      const fallbackStyles = createStyles(lightColors);
      const isEn = getApiLanguage() === 'en';
      return (
        <View style={fallbackStyles.splash}>
          <AppLogo size={56} elevated />
          <Text style={fallbackStyles.splashText}>
            {isEn
              ? 'Something went wrong while loading this view.'
              : 'Algo salió mal al cargar la vista.'}
          </Text>
          <Pressable
            onPress={() => this.setState({ hasError: false })}
            style={fallbackStyles.retryButton}
          >
            <Text style={fallbackStyles.retryButtonText}>
              {isEn ? 'Retry' : 'Reintentar'}
            </Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AppInner />
      </LanguageProvider>
    </ThemeProvider>
  );
}

function AppInner() {
  const { appName, tx, setLang } = useLanguage();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { width } = useWindowDimensions();
  const isWideWeb = Platform.OS === 'web' && width > MAX_SHELL_WIDTH + 32;

  const [booting, setBooting] = useState(true);
  const [languageChosen, setLanguageChosen] = useState(true);
  const [accessBlocked, setAccessBlocked] = useState(false);
  const [accessChecking, setAccessChecking] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState('');
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('plan');
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [pantryOverrideIds, setPantryOverrideIds] = useState<string[]>([]);
  const [consumedKeys, setConsumedKeys] = useState<string[]>([]);
  const [comparatorModalOpen, setComparatorModalOpen] = useState(false);
  const [shoppingModalOpen, setShoppingModalOpen] = useState(false);

  useEffect(() => {
    let active = true;
    if (!plan?.plan_id) {
      setConsumedKeys([]);
      return;
    }
    loadConsumedMeals(plan.plan_id).then((keys) => {
      if (active) setConsumedKeys(keys);
    });
    return () => {
      active = false;
    };
  }, [plan?.plan_id]);

  const handleToggleConsumed = (dayNumber: number, slot: MealSlot) => {
    if (!plan?.plan_id) return;
    const key = `${dayNumber}:${slot}`;
    const next = consumedKeys.includes(key)
      ? consumedKeys.filter((k) => k !== key)
      : [...consumedKeys, key];
    setConsumedKeys(next);
    saveConsumedMeals(plan.plan_id, next);
  };

  const handleResetConsumed = () => {
    if (!plan?.plan_id) return;
    setConsumedKeys([]);
    saveConsumedMeals(plan.plan_id, []);
  };

  const verifyAppAccess = async (passcode?: string): Promise<boolean> => {
    if ((Platform.OS !== 'android' && Platform.OS !== 'web') || __DEV__) {
      setAccessBlocked(false);
      return true;
    }
    setAccessChecking(true);
    setAccessError(null);
    try {
      const installer: string | null =
        Platform.OS === 'android'
          ? (await NativeModules.InstallSourceModule?.getInstallerPackageName?.()) ?? null
          : null;
      if (Platform.OS === 'android' && installer === 'com.android.vending') {
        setAccessBlocked(false);
        return true;
      }
      const id = await getOrCreateDeviceId();
      setDeviceId(id);
      const res = await api.verifyAppAccess({
        device_id: id,
        installer_package: installer,
        platform: Platform.OS === 'web' ? 'web' : 'android',
        passcode: passcode ?? null,
      });
      if (res.allowed) {
        await AsyncStorage.setItem('@chefmenu:access_verified', id).catch(() => {});
        setAccessBlocked(false);
        return true;
      }
      await AsyncStorage.removeItem('@chefmenu:access_verified').catch(() => {});
      setAccessBlocked(true);
      if (passcode) {
        setAccessError(
          tx(
            'Código de permiso no válido o dispositivo aún no autorizado.',
            'Invalid access code or device not yet authorized.'
          )
        );
      }
      return false;
    } catch {
      const cachedId = await AsyncStorage.getItem('@chefmenu:access_verified').catch(() => null);
      if (cachedId) {
        setAccessBlocked(false);
        return true;
      }
      setAccessBlocked(true);
      setAccessError(
        tx(
          'Conéctate a internet para verificar el permiso de acceso.',
          'Connect to the internet to verify your access permission.'
        )
      );
      return false;
    } finally {
      setAccessChecking(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const chosen = await AsyncStorage.getItem('@chefmenu:language_chosen');
        if (active && !chosen) {
          setLanguageChosen(false);
        }
      } catch {
        // Ignore
      }
      await loadApiBaseUrl();
      await verifyAppAccess();
      const initialUrl = Platform.OS !== 'web' ? await Linking.getInitialURL().catch(() => null) : null;
      const { planId: sharedPlanId, tab: requestedTab } = parseLinkParams(initialUrl);

      let loadedPlan: PlanResponse | null = null;
      if (sharedPlanId) {
        try {
          loadedPlan = await api.getPlan(sharedPlanId);
          await saveCurrentPlan(loadedPlan);
        } catch {
          // Fallback to locally stored plan
        }
      }

      if (!loadedPlan) {
        const stored = await loadCurrentPlan();
        loadedPlan = stored ? normalizeLoadedPlan(stored) : null;
      } else {
        loadedPlan = normalizeLoadedPlan(loadedPlan);
      }

      if (!active) return;
      if (loadedPlan) {
        const [localChecked, localPantry] = await Promise.all([
          loadCheckedItems(loadedPlan.plan_id),
          loadPantryOverrides(loadedPlan.plan_id),
        ]);

        let mergedChecked = localChecked;
        let mergedPantry = localPantry;
        try {
          const remote = await api.getChecklist(loadedPlan.plan_id);
          if (remote.checked_ids.length > 0 && localChecked.length === 0) {
            mergedChecked = remote.checked_ids;
            await saveCheckedItems(loadedPlan.plan_id, mergedChecked);
          }
          if (remote.pantry_override_ids.length > 0 && localPantry.length === 0) {
            mergedPantry = remote.pantry_override_ids;
            await savePantryOverrides(loadedPlan.plan_id, mergedPantry);
          }
        } catch {
          // Offline / cold-start safe
        }

        if (!active) return;
        setPlan(loadedPlan);
        setCheckedIds(mergedChecked);
        setPantryOverrideIds(mergedPantry);
        if (requestedTab) {
          setActiveTab(requestedTab);
        } else if (sharedPlanId) {
          setShoppingModalOpen(true);
        }
      }
      setBooting(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Linking.addEventListener('url', async ({ url }) => {
      const { planId: linkedPlanId, tab: linkedTab } = parseLinkParams(url);
      if (!linkedPlanId) return;
      try {
        const fetched = normalizeLoadedPlan(await api.getPlan(linkedPlanId));
        await saveCurrentPlan(fetched);
        setPlan(fetched);
        setShowOnboarding(false);
        if (linkedTab) {
          setActiveTab(linkedTab);
        } else {
          setActiveTab('plan');
        }
      } catch {
        // Ignore unreachable shared plan
      }
    });
    return () => {
      sub.remove();
    };
  }, []);

  const syncChecklistToCloud = (
    planId: string,
    nextChecked: string[],
    nextPantry: string[]
  ) => {
    api
      .saveChecklist(planId, {
        checked_ids: nextChecked,
        pantry_override_ids: nextPantry,
      })
      .catch(() => {
        // Local storage already persisted; cloud sync is best-effort
      });
  };

  const handlePlanGenerated = async (newPlan: PlanResponse) => {
    setPlan(newPlan);
    setCheckedIds([]);
    setPantryOverrideIds([]);
    setShowOnboarding(false);
    setActiveTab('plan');
    await saveCurrentPlan(newPlan);
  };

  const handlePlanUpdated = async (updatedPlan: PlanResponse) => {
    setPlan(updatedPlan);
    await saveCurrentPlan(updatedPlan);
  };

  const handleNewWeekGenerated = async (newPlan: PlanResponse) => {
    setPlan(newPlan);
    setCheckedIds([]);
    setPantryOverrideIds([]);
    await saveCurrentPlan(newPlan);
  };

  const handleNewWeek = async () => {
    if (!plan) return;
    const nextPlan = await api.newWeek(plan.plan_id);
    await handleNewWeekGenerated(nextPlan);
  };

  const handleToggleChecked = async (ingredientId: string) => {
    if (!plan) return;
    const next = checkedIds.includes(ingredientId)
      ? checkedIds.filter((id) => id !== ingredientId)
      : [...checkedIds, ingredientId];
    setCheckedIds(next);
    await saveCheckedItems(plan.plan_id, next);
    syncChecklistToCloud(plan.plan_id, next, pantryOverrideIds);
  };

  const handleClearChecked = async () => {
    if (!plan) return;
    setCheckedIds([]);
    await saveCheckedItems(plan.plan_id, []);
    syncChecklistToCloud(plan.plan_id, [], pantryOverrideIds);
  };

  const handleTogglePantry = async (ingredientId: string) => {
    if (!plan) return;
    const next = pantryOverrideIds.includes(ingredientId)
      ? pantryOverrideIds.filter((id) => id !== ingredientId)
      : [...pantryOverrideIds, ingredientId];
    setPantryOverrideIds(next);
    await savePantryOverrides(plan.plan_id, next);
    syncChecklistToCloud(plan.plan_id, checkedIds, next);
  };

  const remainingToBuyCount = useMemo(() => {
    if (!plan) return 0;
    const checkedSet = new Set(checkedIds);
    const pantrySet = new Set(pantryOverrideIds);
    let count = 0;
    for (const aisle of plan.shopping_list.aisles) {
      for (const item of aisle.items) {
        const covered =
          item.in_pantry ||
          pantrySet.has(item.ingredient_id) ||
          checkedSet.has(item.ingredient_id);
        if (!covered) count += 1;
      }
    }
    return count;
  }, [plan, checkedIds, pantryOverrideIds]);

  const renderContent = () => {
    if (booting) {
      return (
        <View style={styles.splash}>
          <AppLogo size={76} elevated />
          <View style={styles.splashCopy}>
            <Text style={styles.splashTitle}>{appName}</Text>
            <Text style={styles.splashText}>
              {tx('Cargando tu plan y supermercados...', 'Loading your plan and supermarkets...')}
            </Text>
          </View>
          <ActivityIndicator size="small" color={colors.primary} />
        </View>
      );
    }

    if (!languageChosen) {
      return (
        <View style={styles.splash}>
          <AppLogo size={64} elevated />
          <View style={styles.splashCopy}>
            <Text style={styles.splashTitle}>Elige tu idioma · Choose language</Text>
            <Text style={styles.splashText}>
              Podrás cambiarlo luego en Ajustes · You can change it later in Settings
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 8 }}>
            <Pressable
              onPress={async () => {
                setLang('es');
                await AsyncStorage.setItem('@chefmenu:language_chosen', '1').catch(() => {});
                setLanguageChosen(true);
              }}
              style={styles.langPickBtn}
            >
              <Text style={styles.langPickBtnText}>🇪🇸 Español</Text>
            </Pressable>
            <Pressable
              onPress={async () => {
                setLang('en');
                await AsyncStorage.setItem('@chefmenu:language_chosen', '1').catch(() => {});
                setLanguageChosen(true);
              }}
              style={styles.langPickBtn}
            >
              <Text style={styles.langPickBtnText}>🇬🇧 English</Text>
            </Pressable>
          </View>
        </View>
      );
    }

    if (accessBlocked) {
      return (
        <PlayStoreGateScreen
          deviceId={deviceId}
          checking={accessChecking}
          errorMessage={accessError}
          onRetryVerify={verifyAppAccess}
        />
      );
    }

    if (!plan || showOnboarding) {
      return (
        <OnboardingScreen
          onPlanGenerated={handlePlanGenerated}
          onCancel={plan ? () => setShowOnboarding(false) : undefined}
          hasExistingPlan={Boolean(plan)}
          initialRequest={plan?.request ?? null}
          previousPlan={plan}
        />
      );
    }

    return (
      <View style={styles.mainLayout}>
        <View style={styles.screenArea}>
          {activeTab === 'plan' ? (
            <MealPlanScreen
              plan={plan}
              onPlanUpdated={handlePlanUpdated}
              onNewWeekGenerated={handleNewWeekGenerated}
              onOpenOnboarding={() => setShowOnboarding(true)}
              onGoToComparator={() => setComparatorModalOpen(true)}
              consumedKeys={consumedKeys}
              onToggleConsumed={handleToggleConsumed}
            />
          ) : null}

          {activeTab === 'stats' ? (
            <StatsScreen
              plan={plan}
              consumedKeys={consumedKeys}
              onResetConsumed={handleResetConsumed}
            />
          ) : null}

          {activeTab === 'prices' ? (
            <PricesSettingsScreen
              onNewQuestionnaire={() => setShowOnboarding(true)}
              initialCountry={plan.country ?? plan.request.country ?? 'IE'}
              lockedSection="prices"
            />
          ) : null}

          {activeTab === 'settings' ? (
            <PricesSettingsScreen
              onNewQuestionnaire={() => setShowOnboarding(true)}
              initialCountry={plan.country ?? plan.request.country ?? 'IE'}
              lockedSection="settings"
              onResetApp={async () => {
                await clearAllAppCache();
                setPlan(null);
                setCheckedIds([]);
                setPantryOverrideIds([]);
                setConsumedKeys([]);
                setShowOnboarding(false);
                setActiveTab('plan');
                setLanguageChosen(false);
              }}
            />
          ) : null}
        </View>

        <Pressable
          onPress={() => setShoppingModalOpen(true)}
          style={({ pressed }) => [styles.shoppingFab, pressed && { opacity: 0.9 }]}
          accessibilityLabel={tx('Abrir lista de la compra', 'Open shopping list')}
        >
          <Ionicons name="cart" size={22} color={colors.onPrimary} />
          <Text style={styles.shoppingFabText}>{tx('Lista', 'List')}</Text>
          {remainingToBuyCount > 0 ? (
            <View style={styles.shoppingFabBadge}>
              <Text style={styles.shoppingFabBadgeText}>
                {remainingToBuyCount > 99 ? '99+' : remainingToBuyCount}
              </Text>
            </View>
          ) : null}
        </Pressable>

        <Modal
          visible={comparatorModalOpen}
          animationType="slide"
          onRequestClose={() => setComparatorModalOpen(false)}
        >
          <SafeAreaView
            style={{
              flex: 1,
              minHeight: 0,
              backgroundColor: colors.background,
              ...(Platform.OS === 'web' ? { height: '100%', overflow: 'hidden' as const } : {}),
            }}
            edges={['top', 'bottom']}
          >
            <View style={styles.modalTopBar}>
              <Text style={styles.modalTopTitle}>{tx('Comparar supermercados', 'Compare supermarkets')}</Text>
              <Pressable onPress={() => setComparatorModalOpen(false)} style={styles.modalCloseBtn}>
                <Ionicons name="close" size={22} color={colors.onSurface} />
              </Pressable>
            </View>
            <View style={{ flex: 1, minHeight: 0 }}>
              <ComparatorScreen
                plan={plan}
                onPlanUpdated={handlePlanUpdated}
                onGoToShopping={() => {
                  setComparatorModalOpen(false);
                  setShoppingModalOpen(true);
                }}
              />
            </View>
          </SafeAreaView>
        </Modal>

        <Modal
          visible={shoppingModalOpen}
          animationType="slide"
          onRequestClose={() => setShoppingModalOpen(false)}
        >
          <SafeAreaView
            style={{
              flex: 1,
              minHeight: 0,
              backgroundColor: colors.background,
              ...(Platform.OS === 'web' ? { height: '100%', overflow: 'hidden' as const } : {}),
            }}
            edges={['top', 'bottom']}
          >
            <View style={styles.modalTopBar}>
              <Text style={styles.modalTopTitle}>{tx('Lista de la compra', 'Shopping List')}</Text>
              <Pressable onPress={() => setShoppingModalOpen(false)} style={styles.modalCloseBtn}>
                <Ionicons name="close" size={22} color={colors.onSurface} />
              </Pressable>
            </View>
            <View style={{ flex: 1, minHeight: 0 }}>
              <ShoppingListScreen
                plan={plan}
                checkedIds={checkedIds}
                pantryOverrideIds={pantryOverrideIds}
                onToggleChecked={handleToggleChecked}
                onClearChecked={handleClearChecked}
                onTogglePantry={handleTogglePantry}
                onPlanUpdated={handlePlanUpdated}
                onNewWeek={async () => {
                  setShoppingModalOpen(false);
                  await handleNewWeek();
                }}
              />
            </View>
          </SafeAreaView>
        </Modal>

        <BottomTabBar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
        />
      </View>
    );
  };

  return (
    <AppErrorBoundary>
      <SafeAreaProvider>
        <View style={[styles.outerBg, isWideWeb && styles.outerBgWeb]}>
          <StatusBar style={isDark ? 'light' : 'dark'} />
          <SafeAreaView
            style={[styles.shell, isWideWeb && styles.shellWeb]}
            edges={['top', 'bottom']}
          >
            {renderContent()}
          </SafeAreaView>
        </View>
      </SafeAreaProvider>
    </AppErrorBoundary>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
  outerBg: {
    flex: 1,
    backgroundColor: colors.background,
  },
  outerBgWeb: {
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  shell: {
    flex: 1,
    width: '100%',
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  shellWeb: {
    maxWidth: MAX_SHELL_WIDTH,
    borderRadius: radius.xxl,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    ...shadows.level3,
  },
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    backgroundColor: colors.background,
  },
  splashCopy: {
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 24,
  },
  splashTitle: {
    ...typography.titleLarge,
    color: colors.onSurface,
    textAlign: 'center',
  },
  splashText: {
    ...typography.bodyMedium,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
  shoppingFab: {
    position: 'absolute',
    right: 16,
    bottom: 90,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    height: 48,
    borderRadius: 24,
    ...shadows.level3,
    zIndex: 20,
  },
  shoppingFabText: {
    color: colors.onPrimary,
    fontWeight: '800',
    fontSize: 13,
  },
  shoppingFabBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.tertiary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  shoppingFabBadgeText: {
    color: colors.onTertiary,
    fontSize: 11,
    fontWeight: '800',
  },
  modalTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  modalTopTitle: {
    fontWeight: '700',
    fontSize: 17,
    color: colors.onSurface,
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceContainer,
  },
  langPickBtn: {
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    ...shadows.card,
  },
  langPickBtnText: {
    color: colors.onPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  mainLayout: {
    flex: 1,
  },
  screenArea: {
    flex: 1,
    position: 'relative',
  },
  retryButton: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 22,
    borderRadius: radius.full,
    ...shadows.level2,
  },
  retryButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onPrimary,
    letterSpacing: 0.1,
  },
});
}
