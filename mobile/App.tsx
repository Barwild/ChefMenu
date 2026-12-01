import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AppTab, PlanResponse } from './src/types/api';
import {
  api,
  loadApiBaseUrl,
  loadCheckedItems,
  loadCurrentPlan,
  loadPantryOverrides,
  saveCheckedItems,
  saveCurrentPlan,
  savePantryOverrides,
} from './src/services/api';
import { colors, MAX_SHELL_WIDTH, radius, shadows } from './src/theme/tokens';
import { BottomTabBar } from './src/components/BottomTabBar';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { MealPlanScreen } from './src/screens/MealPlanScreen';
import { ComparatorScreen } from './src/screens/ComparatorScreen';
import { ShoppingListScreen } from './src/screens/ShoppingListScreen';
import { PricesSettingsScreen } from './src/screens/PricesSettingsScreen';

function parseWebParams(): { planId: string | null; tab: AppTab | null } {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.location) {
    return { planId: null, tab: null };
  }
  const params = new URLSearchParams(window.location.search);
  const planId = params.get('plan');
  const rawTab = params.get('tab');
  const validTabs: AppTab[] = ['plan', 'comparator', 'shopping', 'prices'];
  const tab = rawTab && validTabs.includes(rawTab as AppTab) ? (rawTab as AppTab) : null;
  return { planId, tab };
}

export default function App() {
  const { width } = useWindowDimensions();
  const isWideWeb = Platform.OS === 'web' && width > MAX_SHELL_WIDTH + 32;

  const [booting, setBooting] = useState(true);
  const [plan, setPlan] = useState<PlanResponse | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('plan');
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [pantryOverrideIds, setPantryOverrideIds] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      await loadApiBaseUrl();
      const { planId: sharedPlanId, tab: requestedTab } = parseWebParams();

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
        loadedPlan = await loadCurrentPlan();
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
          setActiveTab('shopping');
        }
      }
      setBooting(false);
    })();
    return () => {
      active = false;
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
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.splashText}>Cargando ChefMenu Irlanda...</Text>
        </View>
      );
    }

    if (!plan || showOnboarding) {
      return (
        <OnboardingScreen
          onPlanGenerated={handlePlanGenerated}
          onCancel={plan ? () => setShowOnboarding(false) : undefined}
          hasExistingPlan={Boolean(plan)}
          initialRequest={plan?.request ?? null}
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
              onOpenOnboarding={() => setShowOnboarding(true)}
              onGoToComparator={() => setActiveTab('comparator')}
            />
          ) : null}

          {activeTab === 'comparator' ? (
            <ComparatorScreen
              plan={plan}
              onPlanUpdated={handlePlanUpdated}
              onGoToShopping={() => setActiveTab('shopping')}
            />
          ) : null}

          {activeTab === 'shopping' ? (
            <ShoppingListScreen
              plan={plan}
              checkedIds={checkedIds}
              pantryOverrideIds={pantryOverrideIds}
              onToggleChecked={handleToggleChecked}
              onClearChecked={handleClearChecked}
              onTogglePantry={handleTogglePantry}
              onPlanUpdated={handlePlanUpdated}
            />
          ) : null}

          {activeTab === 'prices' ? (
            <PricesSettingsScreen
              onNewQuestionnaire={() => setShowOnboarding(true)}
            />
          ) : null}

          {/* Quick-access floating Shopping List pill visible from any other screen */}
          {activeTab !== 'shopping' ? (
            <Pressable
              onPress={() => setActiveTab('shopping')}
              style={({ pressed }) => [
                styles.floatingCartPill,
                pressed && { transform: [{ scale: 0.96 }] },
              ]}
            >
              <Ionicons name="cart" size={16} color={colors.textInverse} />
              <Text style={styles.floatingCartText}>
                Lista ({remainingToBuyCount})
              </Text>
            </Pressable>
          ) : null}
        </View>

        <BottomTabBar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          shoppingBadgeCount={remainingToBuyCount}
        />
      </View>
    );
  };

  return (
    <SafeAreaProvider>
      <View style={[styles.outerBg, isWideWeb && styles.outerBgWeb]}>
        <StatusBar style={showOnboarding || !plan ? 'light' : 'dark'} />
        <SafeAreaView
          style={[styles.shell, isWideWeb && styles.shellWeb]}
          edges={['top', 'bottom']}
        >
          {renderContent()}
        </SafeAreaView>
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  outerBg: {
    flex: 1,
    backgroundColor: colors.background,
  },
  outerBgWeb: {
    backgroundColor: '#E8E6DC',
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
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: '#D6D3C4',
    ...shadows.elevated,
  },
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: colors.background,
  },
  splashText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  mainLayout: {
    flex: 1,
  },
  screenArea: {
    flex: 1,
    position: 'relative',
  },
  floatingCartPill: {
    position: 'absolute',
    right: 16,
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.full,
    ...shadows.elevated,
  },
  floatingCartText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textInverse,
  },
});
