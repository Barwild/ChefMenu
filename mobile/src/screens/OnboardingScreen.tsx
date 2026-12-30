import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  BudgetPeriod,
  CountryCode,
  CountryInfo,
  DietType,
  IngredientMeta,
  NutritionGoal,
  PlanRequest,
  PlanResponse,
  PortionSize,
  PreferredStoreId,
} from '../types/api';
import {
  ALLERGY_OPTIONS,
  buildPreferredStoreOptions,
  calculateBmi,
  calculateEstablishedKcal,
  calculateMaintenanceKcal,
  CALORIE_OPTIONS,
  COMMON_DISLIKES,
  DEFAULT_PANTRY_OPTIONS,
  DIET_EXTRA_OPTIONS,
  DIET_OPTIONS,
  FALLBACK_COUNTRIES,
  getBmiCategory,
  getCountryByCode,
  GOAL_OPTIONS,
  KITCHEN_UTENSIL_OPTIONS,
  PORTION_OPTIONS,
} from '../constants/onboardingData';
import { api, ApiError, getApiBaseUrl, saveApiBaseUrl } from '../services/api';
import { useLanguage } from '../i18n';
import { radius, shadows, spacing, ThemeColors, typography } from '../theme/tokens';
import { useTheme } from '../theme/ThemeContext';
import { AppLogo } from '../components/AppLogo';
import { ErrorBanner } from '../components/ErrorBanner';
import { LanguageToggle } from '../components/LanguageToggle';
import { ProgressBar } from '../components/ProgressBar';

interface OnboardingScreenProps {
  onPlanGenerated: (plan: PlanResponse) => void;
  onCancel?: () => void;
  hasExistingPlan: boolean;
  initialRequest?: PlanRequest | null;
  previousPlan?: PlanResponse | null;
}

const TOTAL_STEPS = 4;
const PEOPLE_PRESETS = [1, 2, 3, 4, 6];
const WEIGHT_PRESETS = [55, 65, 75, 85, 95];
const HEIGHT_PRESETS = [160, 170, 175, 180, 185];

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({
  onPlanGenerated,
  onCancel,
  hasExistingPlan,
  initialRequest,
  previousPlan,
}) => {
  const { isEn, tx, tCountry, appName } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const scrollRef = useRef<ScrollView>(null);
  const [step, setStep] = useState(1);

  // Country & Stores
  const [countries, setCountries] = useState<CountryInfo[]>(FALLBACK_COUNTRIES);
  const [country, setCountry] = useState<CountryCode>(
    initialRequest?.country ?? 'IE'
  );
  const [budgetTouched, setBudgetTouched] = useState<boolean>(() => {
    if (!initialRequest?.budget_eur) return false;
    const initDef = getCountryByCode(initialRequest.country ?? 'IE').default_weekly_budget;
    return (
      initialRequest.budget_eur !== initDef &&
      initialRequest.budget_eur !== initDef * 4
    );
  });

  const activeCountry = useMemo(
    () => getCountryByCode(country, countries),
    [country, countries]
  );

  const preferredStoreOptions = useMemo(
    () => buildPreferredStoreOptions(activeCountry, isEn),
    [activeCountry, isEn]
  );

  // Step 1
  const [people, setPeople] = useState(initialRequest?.people ?? 2);
  const [weightKg, setWeightKg] = useState(initialRequest?.weight_kg ?? 70);
  const [heightCm, setHeightCm] = useState(initialRequest?.height_cm ?? 172);
  const [goals, setGoals] = useState<NutritionGoal[]>(() =>
    initialRequest?.goals?.length
      ? initialRequest.goals
      : [initialRequest?.goal ?? 'equilibrada']
  );
  const [mealsPerDay, setMealsPerDay] = useState<2 | 3 | 4>(() => {
    const m = initialRequest?.meals_per_day;
    if (m === 2 || m === 3 || m === 4) return m;
    return initialRequest?.include_snacks === false ? 3 : 4;
  });
  const [includeSnacksForTwo, setIncludeSnacksForTwo] = useState<boolean>(
    initialRequest?.meals_per_day === 2 ? Boolean(initialRequest?.include_snacks) : false
  );
  const [breakfastPeople, setBreakfastPeople] = useState<number | null>(
    initialRequest?.breakfast_people ?? null
  );
  const [portionSize, setPortionSize] = useState<PortionSize>(
    initialRequest?.portion_size ?? 'normal'
  );

  // Step 2
  const [dietTypes, setDietTypes] = useState<DietType[]>(() =>
    initialRequest?.diet_types?.length
      ? initialRequest.diet_types
      : [initialRequest?.diet_type ?? 'mediterranea']
  );
  const [dietOptions, setDietOptions] = useState<string[]>(
    initialRequest?.diet_options ?? []
  );
  const [kitchenUtensils, setKitchenUtensils] = useState<string[]>(
    initialRequest?.kitchen_utensils ?? []
  );
  const [dailyKcalTarget, setDailyKcalTarget] = useState<number | null>(
    initialRequest?.daily_kcal_target ?? null
  );

  const recommendedKcal = useMemo(
    () => calculateEstablishedKcal(weightKg, heightCm, goals, portionSize),
    [weightKg, heightCm, goals, portionSize]
  );

  const bmiValue = useMemo(
    () => calculateBmi(weightKg, heightCm),
    [weightKg, heightCm]
  );

  const bmiCategory = useMemo(
    () => getBmiCategory(bmiValue, isEn),
    [bmiValue, isEn]
  );

  const maintenanceKcal = useMemo(
    () => calculateMaintenanceKcal(weightKg, heightCm),
    [weightKg, heightCm]
  );

  const isWeightLossGoal =
    goals.includes('perder_peso') && !goals.includes('ganar_musculo');

  const closestPresetKcal = useMemo(() => {
    const presets = CALORIE_OPTIONS.filter((o) => o.kcal !== null).map(
      (o) => o.kcal as number
    );
    return presets.reduce((best, curr) =>
      Math.abs(curr - recommendedKcal) < Math.abs(best - recommendedKcal) ? curr : best
    );
  }, [recommendedKcal]);

  // Step 3
  const [catalog, setCatalog] = useState<IngredientMeta[]>([]);
  const [dislikeSearch, setDislikeSearch] = useState('');
  const [pantrySearch, setPantrySearch] = useState('');
  const [disliked, setDisliked] = useState<string[]>(
    initialRequest?.disliked_ingredients ?? []
  );
  const [allergies, setAllergies] = useState<string[]>(initialRequest?.allergies ?? []);
  const previousLeftoverItems = useMemo(() => {
    if (!previousPlan?.shopping_list?.aisles) return [];
    const seen = new Set<string>();
    const out: { id: string; label: string; labelEn: string }[] = [];
    for (const aisle of previousPlan.shopping_list.aisles) {
      for (const item of aisle.items) {
        if (!item.in_pantry && item.leftover_note && item.leftover_note.toLowerCase().includes('sobra') && !seen.has(item.ingredient_id)) {
          seen.add(item.ingredient_id);
          out.push({
            id: item.ingredient_id,
            label: item.name,
            labelEn: item.name_en || item.name,
          });
        }
      }
    }
    return out;
  }, [previousPlan]);

  const [pantryItems, setPantryItems] = useState<string[]>(() => {
    const base = initialRequest?.pantry_items ?? ['aceite_oliva', 'ajo'];
    const leftoverIds = previousPlan?.shopping_list?.aisles
      ? previousPlan.shopping_list.aisles
          .flatMap((a) => a.items)
          .filter((i) => !i.in_pantry && Boolean(i.leftover_note && i.leftover_note.toLowerCase().includes('sobra')))
          .map((i) => i.ingredient_id)
      : [];
    return Array.from(new Set([...base, ...leftoverIds]));
  });

  // Step 4
  const [budgetPeriod, setBudgetPeriod] = useState<BudgetPeriod>(
    initialRequest?.budget_period ?? 'weekly'
  );
  const [customDays, setCustomDays] = useState<number>(
    initialRequest?.custom_days ?? 3
  );
  const [budgetText, setBudgetText] = useState(() => {
    if (initialRequest?.budget_eur) {
      return String(initialRequest.budget_eur);
    }
    const initCountry = getCountryByCode(initialRequest?.country ?? 'IE');
    return String(Math.round(initCountry.default_weekly_budget));
  });
  const [preferredStore, setPreferredStore] = useState<PreferredStoreId>(
    initialRequest?.preferred_store ?? 'auto'
  );

  // UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showUrlEditor, setShowUrlEditor] = useState(false);
  const [apiUrlInput, setApiUrlInput] = useState(getApiBaseUrl());

  const scrollToTop = () => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      });
    }
  };

  useEffect(() => {
    scrollToTop();
  }, [step]);

  useEffect(() => {
    let active = true;
    api
      .getCountries()
      .then((remoteCountries) => {
        if (active && Array.isArray(remoteCountries) && remoteCountries.length > 0) {
          setCountries(remoteCountries);
        }
      })
      .catch(() => {
        // FALLBACK_COUNTRIES keeps UI instant & offline-resilient
      });

    api
      .getIngredients()
      .then((items) => {
        if (active) setCatalog(items);
      })
      .catch(() => {
        // Fallback chips work even if backend is offline during onboarding
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSelectCountry = (nextCode: CountryCode) => {
    if (nextCode === country) return;
    const nextCountry = getCountryByCode(nextCode, countries);
    setCountry(nextCode);
    setPreferredStore('auto');
    if (!budgetTouched) {
      const baseWeekly = Math.round(nextCountry.default_weekly_budget);
      setBudgetText(
        String(budgetPeriod === 'monthly' ? baseWeekly * 4 : baseWeekly)
      );
    }
  };

  const searchMatches = useMemo(() => {
    const q = dislikeSearch.trim().toLowerCase();
    if (!q) return [];
    return catalog
      .filter(
        (item) =>
          item.name_es.toLowerCase().includes(q) ||
          item.name_en.toLowerCase().includes(q) ||
          item.ingredient_id.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [catalog, dislikeSearch]);

  const pantryOptions = useMemo(() => {
    const leftoverIds = new Set(previousLeftoverItems.map((l) => l.id));
    const merged = DEFAULT_PANTRY_OPTIONS.map((opt) =>
      leftoverIds.has(opt.id)
        ? {
            ...opt,
            label: `${opt.label} (${tx('sobra', 'leftover')})`,
            labelEn: `${opt.labelEn || opt.label} (leftover)`,
          }
        : opt
    );
    const seen = new Set(merged.map((m) => m.id));
    for (const l of previousLeftoverItems) {
      if (!seen.has(l.id)) {
        merged.unshift({
          id: l.id,
          label: `${l.label} (${tx('sobra anterior', 'prev. leftover')})`,
          labelEn: `${l.labelEn} (prev. leftover)`,
        });
        seen.add(l.id);
      }
    }
    if (catalog.length > 0) {
      const staples = catalog.filter((i) => i.pantry_staple);
      for (const s of staples) {
        if (!seen.has(s.ingredient_id)) {
          merged.push({ id: s.ingredient_id, label: s.name_es, labelEn: s.name_en });
          seen.add(s.ingredient_id);
        }
      }
    }
    for (const id of pantryItems) {
      if (!seen.has(id)) {
        const found = catalog.find((c) => c.ingredient_id === id);
        merged.push({
          id,
          label: found ? found.name_es : id,
          labelEn: found ? found.name_en : id,
        });
        seen.add(id);
      }
    }
    return merged;
  }, [catalog, previousLeftoverItems, pantryItems, tx]);

  const budgetPresets = useMemo(() => {
    const base = Math.round(activeCountry.default_weekly_budget || 75);
    const weeklyPresets = [
      Math.max(35, Math.round((base * 0.65) / 5) * 5),
      base,
      Math.round((base * 1.25) / 5) * 5,
      Math.round((base * 1.65) / 5) * 5,
    ];
    if (budgetPeriod === 'days') {
      const ratio = Math.max(1, customDays) / 7;
      return weeklyPresets.map((v) => Math.max(15, Math.round((v * ratio) / 5) * 5));
    }
    if (budgetPeriod === 'monthly') {
      return weeklyPresets.map((v) => v * 4);
    }
    return weeklyPresets;
  }, [budgetPeriod, customDays, activeCountry.default_weekly_budget]);

  const toggleItem = (list: string[], setter: (v: string[]) => void, id: string) => {
    if (list.includes(id)) {
      setter(list.filter((item) => item !== id));
    } else {
      setter([...list, id]);
    }
  };

  const toggleDietType = (id: DietType) => {
    setDietTypes((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((item) => item !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const toggleGoal = (id: NutritionGoal) => {
    setGoals((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((item) => item !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const pantrySearchMatches = useMemo(() => {
    const q = pantrySearch.trim().toLowerCase();
    if (!q) return [];
    return catalog
      .filter(
        (item) =>
          item.name_es.toLowerCase().includes(q) ||
          item.name_en.toLowerCase().includes(q) ||
          item.ingredient_id.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [catalog, pantrySearch]);

  const addCustomPantry = () => {
    const raw = pantrySearch.trim();
    if (!raw) return;
    const exact = catalog.find(
      (i) =>
        i.name_es.toLowerCase() === raw.toLowerCase() ||
        i.name_en.toLowerCase() === raw.toLowerCase() ||
        i.ingredient_id.toLowerCase() === raw.toLowerCase()
    );
    const id = exact ? exact.ingredient_id : raw;
    if (!pantryItems.includes(id)) {
      setPantryItems([...pantryItems, id]);
    }
    setPantrySearch('');
  };

  const addCustomDislike = () => {
    const raw = dislikeSearch.trim();
    if (!raw) return;
    const exact = catalog.find(
      (i) =>
        i.name_es.toLowerCase() === raw.toLowerCase() ||
        i.name_en.toLowerCase() === raw.toLowerCase() ||
        i.ingredient_id.toLowerCase() === raw.toLowerCase()
    );
    const id = exact ? exact.ingredient_id : raw.toLowerCase().replace(/\s+/g, '_');
    if (!disliked.includes(id)) {
      setDisliked([...disliked, id]);
    }
    setDislikeSearch('');
  };

  const getIngredientLabel = (id: string): string => {
    const found = catalog.find((c) => c.ingredient_id === id);
    if (found) return isEn ? (found.name_en ?? found.name_es ?? id) : (found.name_es ?? id);
    const chip = COMMON_DISLIKES.find((c) => c.id === id);
    if (chip) return isEn ? (chip.labelEn ?? chip.label) : chip.label;
    return id.replace(/_/g, ' ');
  };

  const handlePeriodChange = (nextPeriod: BudgetPeriod) => {
    if (nextPeriod === budgetPeriod) return;
    const baseWeekly = Math.round(activeCountry.default_weekly_budget || 80);
    setBudgetPeriod(nextPeriod);
    if (!budgetTouched) {
      if (nextPeriod === 'days') {
        setBudgetText(String(Math.max(20, Math.round((baseWeekly * customDays) / 7))));
      } else if (nextPeriod === 'monthly') {
        setBudgetText(String(baseWeekly * 4));
      } else {
        setBudgetText(String(baseWeekly));
      }
      return;
    }
    const currentVal = parseFloat(budgetText) || baseWeekly;
    const prevDays =
      budgetPeriod === 'days' ? customDays : budgetPeriod === 'weekly' ? 7 : 28;
    const nextDays =
      nextPeriod === 'days' ? customDays : nextPeriod === 'weekly' ? 7 : 28;
    setBudgetText(String(Math.max(15, Math.round((currentVal * nextDays) / prevDays))));
  };

  const handleCustomDaysChange = (nextDays: number) => {
    const clamped = Math.max(1, Math.min(14, nextDays));
    if (!budgetTouched) {
      const baseWeekly = Math.round(activeCountry.default_weekly_budget || 80);
      setBudgetText(String(Math.max(15, Math.round((baseWeekly * clamped) / 7))));
    }
    setCustomDays(clamped);
  };

  const handleGenerate = async () => {
    setError(null);
    const parsedBudget = parseFloat(budgetText.replace(',', '.'));
    const sym = activeCountry.currency_symbol;
    if (Number.isNaN(parsedBudget) || parsedBudget < 10 || parsedBudget > 5000) {
      setError(`Introduce un presupuesto válido entre ${sym}10 y ${sym}5000.`);
      return;
    }

    const validStoreIds = new Set(activeCountry.stores.map((s) => s.store_id));
    const safePreferredStore: PreferredStoreId =
      preferredStore === 'auto' || validStoreIds.has(preferredStore)
        ? preferredStore
        : 'auto';

    setLoading(true);
    try {
      const payload: PlanRequest = {
        country,
        people,
        diet_type: dietTypes[0],
        diet_types: dietTypes,
        diet_options: dietOptions,
        kitchen_utensils: kitchenUtensils,
        portion_size: portionSize,
        daily_kcal_target: dailyKcalTarget,
        weight_kg: weightKg,
        height_cm: heightCm,
        goal: goals[0],
        goals,
        disliked_ingredients: disliked,
        allergies,
        budget_eur: parsedBudget,
        budget_period: budgetPeriod,
        custom_days: budgetPeriod === 'days' ? customDays : 7,
        preferred_store: safePreferredStore,
        meals_per_day: mealsPerDay,
        include_snacks: mealsPerDay === 4 ? true : mealsPerDay === 2 ? includeSnacksForTwo : false,
        breakfast_people: mealsPerDay >= 3 && people >= 2 ? breakfastPeople : null,
        pantry_items: pantryItems,
        use_ai_recipes: false,
      };
      const plan = await api.generatePlan(payload);
      onPlanGenerated(plan);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.isNetworkError) {
          setShowUrlEditor(true);
        }
      } else {
        setError(
          tx(
            'Ocurrió un error al generar tu plan. Inténtalo de nuevo.',
            'An error occurred while generating your plan. Please try again.'
          )
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSaveApiUrl = async () => {
    await saveApiBaseUrl(apiUrlInput);
    setShowUrlEditor(false);
    setError(null);
    api
      .getCountries()
      .then((remote) => {
        if (Array.isArray(remote) && remote.length > 0) setCountries(remote);
      })
      .catch(() => {});
    api
      .getIngredients()
      .then((items) => setCatalog(items))
      .catch(() => {});
  };

  const stepTitles = [
    tx('País, hogar y objetivo', 'Country, household & goal'),
    tx('Dieta y utensilios', 'Diet & appliances'),
    tx('Gustos, alergias y despensa', 'Dislikes, allergies & pantry'),
    tx(
      `Presupuesto y súper en ${tCountry(activeCountry.name)}`,
      `Budget & stores in ${tCountry(activeCountry.name)}`
    ),
  ];

  return (
    <View style={styles.root}>
      {/* M3 Top Header with AppLogo + Linear Progress Indicator */}
      <View style={styles.topHeader}>
        <View style={styles.brandRow}>
          <AppLogo size={42} elevated />
          <View style={styles.brandTextWrap}>
            <Text style={styles.brandTitle} numberOfLines={1}>
              {appName} · [{activeCountry.country_code}] {tCountry(activeCountry.name)}
            </Text>
            <Text style={styles.brandSub} numberOfLines={1}>
              {tx(`Paso ${step} de ${TOTAL_STEPS}`, `Step ${step} of ${TOTAL_STEPS}`)} · {stepTitles[step - 1]}
            </Text>
          </View>
          <LanguageToggle />
          {hasExistingPlan && onCancel ? (
            <Pressable
              onPress={onCancel}
              style={({ pressed }) => [
                styles.cancelPill,
                pressed && { opacity: 0.8 },
              ]}
            >
              <Text style={styles.cancelPillText}>{tx('Volver', 'Back')}</Text>
            </Pressable>
          ) : null}
        </View>
        <ProgressBar
          progress={(step / TOTAL_STEPS) * 100}
          color={colors.primary}
          trackColor={colors.surfaceContainerHigh}
          height={6}
        />
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {error ? (
          <ErrorBanner
            message={error}
            onDismiss={() => setError(null)}
            onRetry={step === 4 ? handleGenerate : undefined}
          />
        ) : null}

        {showUrlEditor ? (
          <View style={styles.urlCard}>
            <Text style={styles.urlTitle}>URL del servidor backend</Text>
            <View style={styles.urlRow}>
              <TextInput
                style={styles.urlInput}
                value={apiUrlInput}
                onChangeText={setApiUrlInput}
                placeholder="http://localhost:8000"
                placeholderTextColor={colors.textLight}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Pressable onPress={handleSaveApiUrl} style={styles.urlSaveBtn}>
                <Text style={styles.urlSaveText}>Guardar</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* STEP 1 */}
        {step === 1 ? (
          <View style={styles.stepWrap}>
            {/* Prominent M3 Country Selector Card */}
            <View style={styles.countryHeroCard}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.countryTitleGroup}>
                  <Ionicons name="globe-outline" size={20} color={colors.primary} />
                  <Text style={styles.cardTitle}>
                    {tx('¿En qué país haces la compra?', 'Which country do you shop in?')}
                  </Text>
                </View>
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>
                    {activeCountry.stores.length} {tx('súpers', 'stores')} · {activeCountry.currency_symbol}
                  </Text>
                </View>
              </View>
              <Text style={styles.cardSubtitle}>
                {tx(
                  'Comparamos los precios reales de los supermercados principales de tu país.',
                  'We compare real prices across the main supermarkets in your country.'
                )}
              </Text>

              <View style={styles.countryGrid}>
                {countries.map((item) => {
                  const active = item.country_code === country;
                  return (
                    <Pressable
                      key={item.country_code}
                      onPress={() => handleSelectCountry(item.country_code)}
                      style={[
                        styles.countryCard,
                        active && styles.countryCardActive,
                      ]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                    >
                      <View style={[styles.countryCodePill, active && styles.countryCodePillActive]}>
                        <Text style={[styles.countryCodeText, active && styles.countryCodeTextActive]}>
                          {item.country_code}
                        </Text>
                      </View>
                      <View style={styles.countryTextCol}>
                        <Text
                          style={[
                            styles.countryName,
                            active && styles.countryNameActive,
                          ]}
                          numberOfLines={1}
                        >
                          {tCountry(item.name)}
                        </Text>
                        <Text style={styles.countryMeta}>
                          {item.stores.length} {tx('súpers', 'stores')} · {item.currency_symbol}
                        </Text>
                      </View>
                      {active ? (
                        <Ionicons
                          name="checkmark-circle"
                          size={18}
                          color={colors.primary}
                        />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {tx('¿Para cuántas personas cocinas?', 'How many people are you cooking for?')}
              </Text>
              <Text style={styles.cardSubtitle}>
                {tx(
                  'Escalaremos todas las recetas y envases reales del supermercado.',
                  'We will scale all recipes and real supermarket pack sizes.'
                )}
              </Text>

              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() => setPeople((p) => Math.max(1, p - 1))}
                  style={({ pressed }) => [
                    styles.stepCircleBtn,
                    people <= 1 && styles.btnDisabled,
                    pressed && { opacity: 0.8 },
                  ]}
                  disabled={people <= 1}
                  accessibilityLabel="Reducir personas"
                >
                  <Ionicons name="remove" size={22} color={colors.onSecondaryContainer} />
                </Pressable>
                <View style={styles.stepperCenter}>
                  <Text style={styles.stepperNumber}>{people}</Text>
                  <Text style={styles.stepperLabel}>
                    {people === 1 ? tx('persona', 'person') : tx('personas', 'people')}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setPeople((p) => Math.min(12, p + 1))}
                  style={({ pressed }) => [
                    styles.stepCircleBtn,
                    people >= 12 && styles.btnDisabled,
                    pressed && { opacity: 0.8 },
                  ]}
                  disabled={people >= 12}
                  accessibilityLabel="Aumentar personas"
                >
                  <Ionicons name="add" size={22} color={colors.onSecondaryContainer} />
                </Pressable>
              </View>

              {/* M3 Filter Chips for People Presets */}
              <View style={styles.chipsWrap}>
                {PEOPLE_PRESETS.map((n) => {
                  const active = people === n;
                  return (
                    <Pressable
                      key={n}
                      onPress={() => setPeople(n)}
                      style={[styles.filterChip, active && styles.filterChipActive]}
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
                        {n} {tx('pers.', n === 1 ? 'person' : 'people')}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>
                  {tx('Peso y altura', 'Weight & height')}
                </Text>
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>
                    {tx(`~${recommendedKcal} kcal/día`, `~${recommendedKcal} kcal/day`)}
                  </Text>
                </View>
              </View>
              <Text style={styles.cardSubtitle}>
                {tx(
                  'Calculamos tu IMC y unas calorías realistas según tu peso, altura y objetivo.',
                  'We calculate your BMI and realistic calories from your weight, height and goal.'
                )}
              </Text>

              <View style={styles.bmiBanner}>
                <View style={styles.bmiTopRow}>
                  <Text style={styles.bmiTitle}>
                    {tx(`IMC: ${bmiValue}`, `BMI: ${bmiValue}`)} · {bmiCategory.label}
                  </Text>
                  <View style={styles.bmiBadge}>
                    <Text style={styles.bmiBadgeText}>
                      {isWeightLossGoal && recommendedKcal < maintenanceKcal
                        ? tx(
                            `Déficit: -${maintenanceKcal - recommendedKcal} kcal`,
                            `Deficit: -${maintenanceKcal - recommendedKcal} kcal`
                          )
                        : tx(`Mant.: ~${maintenanceKcal} kcal`, `Maint.: ~${maintenanceKcal} kcal`)}
                    </Text>
                  </View>
                </View>
                {isWeightLossGoal ? (
                  <Text style={styles.bmiSub}>
                    {bmiValue < 18.5
                      ? tx(
                          'Tu IMC está en bajo peso: mantenemos un aporte calórico seguro sin déficit agresivo.',
                          'Your BMI is underweight: we keep a safe calorie intake without an aggressive deficit.'
                        )
                      : tx(
                          `Mantenimiento estimado ~${maintenanceKcal} kcal/día → dieta en déficit de ~${recommendedKcal} kcal/día.`,
                          `Estimated maintenance ~${maintenanceKcal} kcal/day → deficit target ~${recommendedKcal} kcal/day.`
                        )}
                  </Text>
                ) : null}
              </View>

              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() => setWeightKg((w) => Math.max(35, w - 1))}
                  style={({ pressed }) => [
                    styles.stepCircleBtn,
                    weightKg <= 35 && styles.btnDisabled,
                    pressed && { opacity: 0.8 },
                  ]}
                  disabled={weightKg <= 35}
                  accessibilityLabel={tx('Reducir peso', 'Decrease weight')}
                >
                  <Ionicons name="remove" size={22} color={colors.onSecondaryContainer} />
                </Pressable>
                <View style={styles.stepperCenter}>
                  <Text style={styles.stepperNumber}>{weightKg}</Text>
                  <Text style={styles.stepperLabel}>kg</Text>
                </View>
                <Pressable
                  onPress={() => setWeightKg((w) => Math.min(200, w + 1))}
                  style={({ pressed }) => [
                    styles.stepCircleBtn,
                    weightKg >= 200 && styles.btnDisabled,
                    pressed && { opacity: 0.8 },
                  ]}
                  disabled={weightKg >= 200}
                  accessibilityLabel={tx('Aumentar peso', 'Increase weight')}
                >
                  <Ionicons name="add" size={22} color={colors.onSecondaryContainer} />
                </Pressable>
              </View>
              <View style={styles.chipsWrap}>
                {WEIGHT_PRESETS.map((w) => {
                  const active = weightKg === w;
                  return (
                    <Pressable
                      key={w}
                      onPress={() => setWeightKg(w)}
                      style={[styles.filterChip, active && styles.filterChipActive]}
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
                        {w} kg
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={[styles.stepperRow, { marginTop: spacing.sm }]}>
                <Pressable
                  onPress={() => setHeightCm((h) => Math.max(130, h - 1))}
                  style={({ pressed }) => [
                    styles.stepCircleBtn,
                    heightCm <= 130 && styles.btnDisabled,
                    pressed && { opacity: 0.8 },
                  ]}
                  disabled={heightCm <= 130}
                  accessibilityLabel={tx('Reducir altura', 'Decrease height')}
                >
                  <Ionicons name="remove" size={22} color={colors.onSecondaryContainer} />
                </Pressable>
                <View style={styles.stepperCenter}>
                  <Text style={styles.stepperNumber}>{heightCm}</Text>
                  <Text style={styles.stepperLabel}>cm</Text>
                </View>
                <Pressable
                  onPress={() => setHeightCm((h) => Math.min(220, h + 1))}
                  style={({ pressed }) => [
                    styles.stepCircleBtn,
                    heightCm >= 220 && styles.btnDisabled,
                    pressed && { opacity: 0.8 },
                  ]}
                  disabled={heightCm >= 220}
                  accessibilityLabel={tx('Aumentar altura', 'Increase height')}
                >
                  <Ionicons name="add" size={22} color={colors.onSecondaryContainer} />
                </Pressable>
              </View>
              <View style={styles.chipsWrap}>
                {HEIGHT_PRESETS.map((h) => {
                  const active = heightCm === h;
                  return (
                    <Pressable
                      key={h}
                      onPress={() => setHeightCm(h)}
                      style={[styles.filterChip, active && styles.filterChipActive]}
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
                        {h} cm
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>
                  {tx('¿Cuáles son tus objetivos?', 'What are your goals?')}
                </Text>
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>
                    {goals.length > 1
                      ? tx(`${goals.length} · Mix sano`, `${goals.length} · Healthy mix`)
                      : tx('1 elegido', '1 selected')}
                  </Text>
                </View>
              </View>
              <Text style={styles.cardSubtitle}>
                {tx(
                  'Elige 1 o combina 2 o más para hacer un mix saludable equilibrado.',
                  'Pick 1 or combine 2+ for a balanced healthy mix.'
                )}
              </Text>
              <View style={styles.goalGrid}>
                {GOAL_OPTIONS.map((item) => {
                  const active = goals.includes(item.id);
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => toggleGoal(item.id)}
                      style={[styles.goalCard, active && styles.goalCardActive]}
                    >
                      <View style={styles.goalCardTop}>
                        <View
                          style={[
                            styles.goalIconWrap,
                            active && styles.goalIconWrapActive,
                          ]}
                        >
                          <Ionicons
                            name={item.icon as keyof typeof Ionicons.glyphMap}
                            size={20}
                            color={
                              active ? colors.onPrimary : colors.onSecondaryContainer
                            }
                          />
                        </View>
                        {active ? (
                          <Ionicons
                            name="checkmark-circle"
                            size={18}
                            color={colors.primary}
                          />
                        ) : null}
                      </View>
                      <Text style={[styles.goalTitle, active && styles.goalTitleActive]}>
                        {isEn ? item.labelEn : item.label}
                      </Text>
                      <Text style={styles.goalSub}>
                        {isEn ? item.subtitleEn : item.subtitle}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>{tx('Comidas al día', 'Meals per day')}</Text>
              <Text style={styles.cardSubtitle}>
                {tx(
                  'Elige 2, 3 o 4 comidas diarias y adapta quién desayuna en casa.',
                  'Pick 2, 3 or 4 daily meals and tailor who eats breakfast.'
                )}
              </Text>
              {/* Authentic M3 Segmented Button */}
              <View style={styles.segmentedContainer}>
                <Pressable
                  onPress={() => setMealsPerDay(2)}
                  style={[
                    styles.segmentedItem,
                    styles.segmentedDivider,
                    mealsPerDay === 2 && styles.segmentedItemActive,
                  ]}
                >
                  <View style={styles.segmentedLabelRow}>
                    {mealsPerDay === 2 ? (
                      <Ionicons
                        name="checkmark"
                        size={15}
                        color={colors.onSecondaryContainer}
                      />
                    ) : null}
                    <Text
                      style={[
                        styles.segmentedTitle,
                        mealsPerDay === 2 && styles.segmentedTitleActive,
                      ]}
                    >
                      {tx('2 comidas', '2 meals')}
                    </Text>
                  </View>
                  <Text style={styles.segmentedSub}>
                    {tx('Comida y cena', 'Lunch & dinner')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setMealsPerDay(3)}
                  style={[
                    styles.segmentedItem,
                    styles.segmentedDivider,
                    mealsPerDay === 3 && styles.segmentedItemActive,
                  ]}
                >
                  <View style={styles.segmentedLabelRow}>
                    {mealsPerDay === 3 ? (
                      <Ionicons
                        name="checkmark"
                        size={15}
                        color={colors.onSecondaryContainer}
                      />
                    ) : null}
                    <Text
                      style={[
                        styles.segmentedTitle,
                        mealsPerDay === 3 && styles.segmentedTitleActive,
                      ]}
                    >
                      {tx('3 comidas', '3 meals')}
                    </Text>
                  </View>
                  <Text style={styles.segmentedSub}>
                    {tx('Desayuno, comida, cena', 'Breakfast, lunch, dinner')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setMealsPerDay(4)}
                  style={[
                    styles.segmentedItem,
                    mealsPerDay === 4 && styles.segmentedItemActive,
                  ]}
                >
                  <View style={styles.segmentedLabelRow}>
                    {mealsPerDay === 4 ? (
                      <Ionicons
                        name="checkmark"
                        size={15}
                        color={colors.onSecondaryContainer}
                      />
                    ) : null}
                    <Text
                      style={[
                        styles.segmentedTitle,
                        mealsPerDay === 4 && styles.segmentedTitleActive,
                      ]}
                    >
                      {tx('4 comidas', '4 meals')}
                    </Text>
                  </View>
                  <Text style={styles.segmentedSub}>
                    {tx('Con snack diario', 'With daily snack')}
                  </Text>
                </Pressable>
              </View>

              {mealsPerDay === 2 ? (
                <View style={[styles.chipsWrap, { marginTop: 4 }]}>
                  <Pressable
                    onPress={() => setIncludeSnacksForTwo((v) => !v)}
                    style={[
                      styles.filterChip,
                      includeSnacksForTwo && styles.filterChipActive,
                    ]}
                  >
                    <Ionicons
                      name={includeSnacksForTwo ? 'checkmark' : 'cafe-outline'}
                      size={15}
                      color={
                        includeSnacksForTwo
                          ? colors.onSecondaryContainer
                          : colors.onSurfaceVariant
                      }
                    />
                    <Text
                      style={[
                        styles.filterChipText,
                        includeSnacksForTwo && styles.filterChipTextActive,
                      ]}
                    >
                      {tx('Añadir snack (2 comidas + snack)', 'Add snack (2 meals + snack)')}
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              {mealsPerDay >= 3 && people >= 2 ? (
                <View style={{ marginTop: 6, gap: 6 }}>
                  <Text style={styles.cardSubtitle}>
                    {tx(
                      '¿Cuántas personas desayunan? (por si alguien en casa no desayuna)',
                      'How many people eat breakfast? (in case someone skips breakfast)'
                    )}
                  </Text>
                  <View style={styles.chipsWrap}>
                    <Pressable
                      onPress={() => setBreakfastPeople(null)}
                      style={[
                        styles.filterChip,
                        (breakfastPeople === null || breakfastPeople >= people) &&
                          styles.filterChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          (breakfastPeople === null || breakfastPeople >= people) &&
                            styles.filterChipTextActive,
                        ]}
                      >
                        {tx(`Todas (${people})`, `All (${people})`)}
                      </Text>
                    </Pressable>
                    {Array.from({ length: people - 1 }, (_, i) => i + 1).map((cnt) => {
                      const active = breakfastPeople === cnt;
                      return (
                        <Pressable
                          key={cnt}
                          onPress={() => setBreakfastPeople(cnt)}
                          style={[styles.filterChip, active && styles.filterChipActive]}
                        >
                          <Text
                            style={[
                              styles.filterChipText,
                              active && styles.filterChipTextActive,
                            ]}
                          >
                            {cnt === 1
                              ? tx('Solo 1 persona', 'Only 1 person')
                              : tx(`${cnt} personas`, `${cnt} people`)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {tx('¿Qué cantidad sueles comer?', 'How much do you usually eat?')}
              </Text>
              <Text style={styles.cardSubtitle}>
                {tx(
                  'Ajustaremos el tamaño de las raciones, las calorías y las cantidades de la lista.',
                  'We will adjust portion sizes, calories and shopping list amounts.'
                )}
              </Text>
              <View style={styles.segmentedContainer}>
                {PORTION_OPTIONS.map((opt, idx) => {
                  const active = portionSize === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => setPortionSize(opt.id)}
                      style={[
                        styles.segmentedItem,
                        idx < PORTION_OPTIONS.length - 1 && styles.segmentedDivider,
                        active && styles.segmentedItemActive,
                      ]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                    >
                      <View style={styles.segmentedLabelRow}>
                        {active ? (
                          <Ionicons
                            name="checkmark"
                            size={15}
                            color={colors.onSecondaryContainer}
                          />
                        ) : (
                          <Ionicons
                            name={opt.icon as keyof typeof Ionicons.glyphMap}
                            size={15}
                            color={colors.onSurfaceVariant}
                          />
                        )}
                        <Text
                          style={[
                            styles.segmentedTitle,
                            active && styles.segmentedTitleActive,
                          ]}
                        >
                          {isEn ? opt.labelEn : opt.label}
                        </Text>
                      </View>
                      <Text style={styles.segmentedSub}>
                        {isEn ? opt.subtitleEn : opt.subtitle}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>
                  {tx('Calorías diarias establecidas', 'Daily calorie target')}
                </Text>
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>
                    {dailyKcalTarget ? `${dailyKcalTarget} kcal` : `~${recommendedKcal} kcal`}
                  </Text>
                </View>
              </View>
              <Text style={styles.cardSubtitle}>
                {tx(
                  'Usa las calorías calculadas según tu peso y altura (Automático) o elige una cifra fija.',
                  'Use the calories calculated from your weight and height (Automatic) or pick a fixed target.'
                )}
              </Text>
              <View style={styles.goalGrid}>
                {CALORIE_OPTIONS.map((opt) => {
                  const active = dailyKcalTarget === opt.kcal;
                  const isSuggested = opt.kcal === closestPresetKcal;
                  return (
                    <Pressable
                      key={opt.kcal === null ? 'auto' : String(opt.kcal)}
                      onPress={() => setDailyKcalTarget(opt.kcal)}
                      style={[styles.goalCard, active && styles.goalCardActive]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                    >
                      <View style={styles.goalCardTop}>
                        <View
                          style={[
                            styles.goalIconWrap,
                            active && styles.goalIconWrapActive,
                          ]}
                        >
                          <Ionicons
                            name={opt.kcal === null ? 'sparkles-outline' : 'flame-outline'}
                            size={18}
                            color={
                              active ? colors.onPrimary : colors.onSecondaryContainer
                            }
                          />
                        </View>
                        {active ? (
                          <Ionicons
                            name="checkmark-circle"
                            size={18}
                            color={colors.primary}
                          />
                        ) : isSuggested ? (
                          <View style={styles.dietBadge}>
                            <Text style={styles.dietBadgeText}>
                              {tx('Sugerida', 'Suggested')}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={[styles.goalTitle, active && styles.goalTitleActive]}>
                        {isEn ? opt.labelEn : opt.label}
                      </Text>
                      <Text style={styles.goalSub}>
                        {opt.kcal === null
                          ? tx(
                              `~${recommendedKcal} kcal/día según peso y altura`,
                              `~${recommendedKcal} kcal/day from weight & height`
                            )
                          : isEn
                          ? opt.subtitleEn
                          : opt.subtitle}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        ) : null}

        {/* STEP 2 */}
        {step === 2 ? (
          <View style={styles.stepWrap}>
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>
                  {tx('¿Qué método de cocinar quieres?', 'How do you want to cook?')}
                </Text>
                {kitchenUtensils.length > 0 ? (
                  <View style={styles.countBadge}>
                    <Text style={styles.countBadgeText}>
                      {kitchenUtensils.length}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.cardSubtitle}>
                {tx(
                  'Elige airfryer, horno, plancha, sartén, olla, microondas… o deja "Cualquier método".',
                  'Pick airfryer, oven, grill, skillet, pot, microwave… or leave "Any method".'
                )}
              </Text>
              <View style={styles.chipsWrap}>
                <Pressable
                  onPress={() => setKitchenUtensils([])}
                  style={[
                    styles.filterChip,
                    kitchenUtensils.length === 0 && styles.filterChipActive,
                  ]}
                >
                  <Ionicons
                    name={kitchenUtensils.length === 0 ? 'checkmark' : 'sparkles-outline'}
                    size={15}
                    color={
                      kitchenUtensils.length === 0
                        ? colors.onSecondaryContainer
                        : colors.onSurfaceVariant
                    }
                  />
                  <Text
                    style={[
                      styles.filterChipText,
                      kitchenUtensils.length === 0 && styles.filterChipTextActive,
                    ]}
                  >
                    {tx('Cualquier método', 'Any method')}
                  </Text>
                </Pressable>
                {KITCHEN_UTENSIL_OPTIONS.map((opt) => {
                  const selected = kitchenUtensils.includes(opt.id);
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() =>
                        toggleItem(kitchenUtensils, setKitchenUtensils, opt.id)
                      }
                      style={[
                        styles.filterChip,
                        selected && styles.filterChipActive,
                      ]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                    >
                      <Ionicons
                        name={
                          (selected
                            ? 'checkmark'
                            : opt.icon) as keyof typeof Ionicons.glyphMap
                        }
                        size={15}
                        color={
                          selected
                            ? colors.onSecondaryContainer
                            : colors.onSurfaceVariant
                        }
                      />
                      <Text
                        style={[
                          styles.filterChipText,
                          selected && styles.filterChipTextActive,
                        ]}
                      >
                        {isEn ? opt.labelEn : opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.stepLeadRow}>
              <Text style={[styles.sectionLead, styles.stepLeadFlex]}>
                {tx(
                  'Elige uno o más estilos de dieta que encajen contigo',
                  'Pick one or more diet styles that fit you'
                )}
              </Text>
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>
                  {dietTypes.length}{' '}
                  {dietTypes.length === 1
                    ? tx('seleccionada', 'selected')
                    : tx('seleccionadas', 'selected')}
                </Text>
              </View>
            </View>
            <View style={styles.dietList}>
              {DIET_OPTIONS.map((item) => {
                const active = dietTypes.includes(item.id);
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => toggleDietType(item.id)}
                    style={[styles.dietCard, active && styles.dietCardActive]}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: active }}
                  >
                    <View
                      style={[styles.dietIconBox, active && styles.dietIconBoxActive]}
                    >
                      <Ionicons
                        name={item.icon as keyof typeof Ionicons.glyphMap}
                        size={22}
                        color={active ? colors.onPrimary : colors.onSecondaryContainer}
                      />
                    </View>
                    <View style={styles.dietInfo}>
                      <View style={styles.dietTitleRow}>
                        <Text
                          style={[styles.dietTitle, active && styles.dietTitleActive]}
                        >
                          {isEn ? item.labelEn : item.label}
                        </Text>
                        {item.badge ? (
                          <View style={styles.dietBadge}>
                            <Text style={styles.dietBadgeText}>
                              {isEn ? (item.badgeEn ?? item.badge) : item.badge}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.dietDesc}>
                        {isEn ? item.descriptionEn : item.description}
                      </Text>
                    </View>
                    <Ionicons
                      name={active ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={active ? colors.primary : colors.outlineVariant}
                    />
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>
                  {tx(
                    'Opciones de dieta adicionales (opcional)',
                    'Additional diet options (optional)'
                  )}
                </Text>
                {dietOptions.length > 0 ? (
                  <View style={styles.countBadge}>
                    <Text style={styles.countBadgeText}>
                      {dietOptions.length}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.cardSubtitle}>
                {tx(
                  'Combina restricciones o preferencias extra para afinar tus recetas.',
                  'Combine extra preferences or restrictions to fine-tune your recipes.'
                )}
              </Text>
              <View style={styles.chipsWrap}>
                {DIET_EXTRA_OPTIONS.filter(
                  (opt) => opt.id !== 'sin_gluten' && opt.id !== 'sin_lactosa'
                ).map((opt) => {
                  const selected = dietOptions.includes(opt.id);
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() =>
                        toggleItem(dietOptions, setDietOptions, opt.id)
                      }
                      style={[
                        styles.filterChip,
                        selected && styles.filterChipActive,
                      ]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                    >
                      <Ionicons
                        name={
                          (selected
                            ? 'checkmark'
                            : opt.icon) as keyof typeof Ionicons.glyphMap
                        }
                        size={15}
                        color={
                          selected
                            ? colors.onSecondaryContainer
                            : colors.onSurfaceVariant
                        }
                      />
                      <Text
                        style={[
                          styles.filterChipText,
                          selected && styles.filterChipTextActive,
                        ]}
                      >
                        {isEn ? opt.labelEn : opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

          </View>
        ) : null}

        {/* STEP 3 */}
        {step === 3 ? (
          <View style={styles.stepWrap}>
            {/* Dislikes */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {tx('Alimentos que NO te gustan', 'Foods you dislike')}
              </Text>
              <Text style={styles.cardSubtitle}>
                {tx(
                  'Los excluiremos por completo de tu menú semanal o mensual.',
                  'We will completely exclude them from your meal plan.'
                )}
              </Text>

              <View style={styles.searchBar}>
                <Ionicons name="search" size={18} color={colors.onSurfaceVariant} />
                <TextInput
                  style={styles.searchInput}
                  value={dislikeSearch}
                  onChangeText={setDislikeSearch}
                  placeholder={tx(
                    'Buscar o escribir alimento (ej. brócoli, atún...)',
                    'Search or type an ingredient (e.g. broccoli, tuna...)'
                  )}
                  placeholderTextColor={colors.textMuted}
                  onSubmitEditing={addCustomDislike}
                  returnKeyType="done"
                />
                {dislikeSearch.trim().length > 0 ? (
                  <Pressable onPress={addCustomDislike} style={styles.addBtn}>
                    <Text style={styles.addBtnText}>{tx('Añadir', 'Add')}</Text>
                  </Pressable>
                ) : null}
              </View>

              {searchMatches.length > 0 ? (
                <View style={styles.suggestionsBox}>
                  {searchMatches.map((item) => {
                    const already = disliked.includes(item.ingredient_id);
                    return (
                      <Pressable
                        key={item.ingredient_id}
                        onPress={() => {
                          if (!already) {
                            setDisliked([...disliked, item.ingredient_id]);
                          }
                          setDislikeSearch('');
                        }}
                        style={styles.suggestionRow}
                      >
                        <Text style={styles.suggestionName}>{item.name_es}</Text>
                        <Text style={styles.suggestionEn}>{item.name_en}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}

              {disliked.length > 0 ? (
                <View style={styles.selectedWrap}>
                  <Text style={styles.miniLabel}>Excluidos ({disliked.length}):</Text>
                  <View style={styles.chipsWrap}>
                    {disliked.map((id) => (
                      <Pressable
                        key={id}
                        onPress={() => toggleItem(disliked, setDisliked, id)}
                        style={styles.chipDanger}
                      >
                        <Ionicons name="checkmark" size={14} color={colors.onErrorContainer} />
                        <Text style={styles.chipDangerText}>
                          {getIngredientLabel(id)}
                        </Text>
                        <Ionicons name="close" size={14} color={colors.onErrorContainer} />
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}

              <Text style={styles.miniLabel}>{tx('Selección rápida:', 'Quick pick:')}</Text>
              <View style={styles.chipsWrap}>
                {COMMON_DISLIKES.map((item) => {
                  const selected = disliked.includes(item.id);
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => toggleItem(disliked, setDisliked, item.id)}
                      style={[
                        styles.filterChip,
                        selected && styles.chipSelectedRed,
                      ]}
                    >
                      {selected ? (
                        <Ionicons
                          name="checkmark"
                          size={14}
                          color={colors.onErrorContainer}
                        />
                      ) : null}
                      <Text
                        style={[
                          styles.filterChipText,
                          selected && styles.chipTextSelectedRed,
                        ]}
                      >
                        {isEn ? item.labelEn ?? item.label : item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Allergies */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {tx('Alergias e intolerancias', 'Allergies & intolerances')}
              </Text>
              <View style={styles.chipsWrap}>
                {ALLERGY_OPTIONS.map((item) => {
                  const selected = allergies.includes(item.id);
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => toggleItem(allergies, setAllergies, item.id)}
                      style={[
                        styles.filterChip,
                        selected && styles.chipSelectedAmber,
                      ]}
                    >
                      <Ionicons
                        name={selected ? 'checkmark' : 'shield-outline'}
                        size={14}
                        color={
                          selected
                            ? colors.onTertiaryContainer
                            : colors.onSurfaceVariant
                        }
                      />
                      <Text
                        style={[
                          styles.filterChipText,
                          selected && styles.chipTextSelectedAmber,
                        ]}
                      >
                        {isEn ? item.labelEn ?? item.label : item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Initial Pantry */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>
                  {tx(
                    'Despensa inicial ("Ya tengo en casa")',
                    'Initial pantry ("Already at home")'
                  )}
                </Text>
                {previousLeftoverItems.length > 0 ? (
                  <Pressable
                    onPress={() => {
                      const leftoverIds = previousLeftoverItems.map((l) => l.id);
                      const allSelected = leftoverIds.every((id) => pantryItems.includes(id));
                      if (allSelected) {
                        setPantryItems(pantryItems.filter((id) => !leftoverIds.includes(id)));
                      } else {
                        setPantryItems(Array.from(new Set([...pantryItems, ...leftoverIds])));
                      }
                    }}
                    style={styles.countBadge}
                  >
                    <Text style={styles.countBadgeText}>
                      {previousLeftoverItems.every((l) => pantryItems.includes(l.id))
                        ? tx('Quitar sobras', 'Remove leftovers')
                        : tx('Incluir sobras', 'Include leftovers')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              <Text style={styles.cardSubtitle}>
                {previousLeftoverItems.length > 0
                  ? tx(
                      `Hemos incluido automáticamente ${previousLeftoverItems.length} sobras del menú anterior. No las cobraremos en tu cesta.`,
                      `We automatically included ${previousLeftoverItems.length} leftovers from your previous plan. We won't charge them again.`
                    )
                  : tx(
                      'No los cobraremos en tu cesta para ahorrar desde el primer día.',
                      'We will exclude them from your basket total to save from day one.'
                    )}
              </Text>
              <View style={styles.searchBar}>
                <Ionicons name="search" size={18} color={colors.onSurfaceVariant} />
                <TextInput
                  style={styles.searchInput}
                  value={pantrySearch}
                  onChangeText={setPantrySearch}
                  placeholder={tx(
                    'Añadir más a despensa (ej. salmón, leche, pollo...)',
                    'Add more to pantry (e.g. salmon, milk, chicken...)'
                  )}
                  placeholderTextColor={colors.textMuted}
                  onSubmitEditing={addCustomPantry}
                  returnKeyType="done"
                />
                {pantrySearch.trim().length > 0 ? (
                  <Pressable onPress={addCustomPantry} style={styles.addBtn}>
                    <Text style={styles.addBtnText}>{tx('Añadir', 'Add')}</Text>
                  </Pressable>
                ) : null}
              </View>
              {pantrySearchMatches.length > 0 ? (
                <View style={styles.suggestionsBox}>
                  {pantrySearchMatches.map((item) => (
                    <Pressable
                      key={item.ingredient_id}
                      onPress={() => {
                        if (!pantryItems.includes(item.ingredient_id)) {
                          setPantryItems([...pantryItems, item.ingredient_id]);
                        }
                        setPantrySearch('');
                      }}
                      style={styles.suggestionRow}
                    >
                      <Text style={styles.suggestionName}>{item.name_es}</Text>
                      <Text style={styles.suggestionEn}>{item.name_en}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <View style={styles.chipsWrap}>
                {pantryOptions.map((item) => {
                  const selected = pantryItems.includes(item.id);
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => toggleItem(pantryItems, setPantryItems, item.id)}
                      style={[
                        styles.filterChip,
                        selected && styles.filterChipActive,
                      ]}
                    >
                      {selected ? (
                        <Ionicons
                          name="checkmark"
                          size={15}
                          color={colors.onSecondaryContainer}
                        />
                      ) : null}
                      <Text
                        style={[
                          styles.filterChipText,
                          selected && styles.filterChipTextActive,
                        ]}
                      >
                        {isEn ? item.labelEn ?? item.label : item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        ) : null}

        {/* STEP 4 */}
        {step === 4 ? (
          <View style={styles.stepWrap}>
            {/* Quick Country Switcher Strip in Step 4 */}
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardTitle}>{tx('País de compra', 'Shopping country')}</Text>
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>
                    {activeCountry.flag} {tCountry(activeCountry.name)} ({activeCountry.currency_code})
                  </Text>
                </View>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.countryStripRow}
              >
                {countries.map((c) => {
                  const active = c.country_code === country;
                  return (
                    <Pressable
                      key={c.country_code}
                      onPress={() => handleSelectCountry(c.country_code)}
                      style={[
                        styles.filterChip,
                        active && styles.filterChipActive,
                      ]}
                    >
                      <Text style={styles.countryChipFlag}>{c.flag}</Text>
                      <Text
                        style={[
                          styles.filterChipText,
                          active && styles.filterChipTextActive,
                        ]}
                      >
                        {tCountry(c.name)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {tx(
                  `Periodo y presupuesto en ${activeCountry.currency_symbol} (${activeCountry.currency_code})`,
                  `Period & budget in ${activeCountry.currency_symbol} (${activeCountry.currency_code})`
                )}
              </Text>

              {/* M3 Segmented Button for Budget Period: Días / Semanal / Mensual */}
              <View style={styles.segmentedContainer}>
                <Pressable
                  onPress={() => handlePeriodChange('days')}
                  style={[
                    styles.segmentedItem,
                    styles.segmentedDivider,
                    budgetPeriod === 'days' && styles.segmentedItemActive,
                  ]}
                >
                  <View style={styles.segmentedLabelRow}>
                    {budgetPeriod === 'days' ? (
                      <Ionicons
                        name="checkmark"
                        size={15}
                        color={colors.onSecondaryContainer}
                      />
                    ) : null}
                    <Text
                      style={[
                        styles.segmentedTitle,
                        budgetPeriod === 'days' && styles.segmentedTitleActive,
                      ]}
                    >
                      {tx('Días', 'Days')}
                    </Text>
                  </View>
                  <Text style={styles.segmentedSub}>{customDays} {tx('días', 'days')}</Text>
                </Pressable>
                <Pressable
                  onPress={() => handlePeriodChange('weekly')}
                  style={[
                    styles.segmentedItem,
                    styles.segmentedDivider,
                    budgetPeriod === 'weekly' && styles.segmentedItemActive,
                  ]}
                >
                  <View style={styles.segmentedLabelRow}>
                    {budgetPeriod === 'weekly' ? (
                      <Ionicons
                        name="checkmark"
                        size={15}
                        color={colors.onSecondaryContainer}
                      />
                    ) : null}
                    <Text
                      style={[
                        styles.segmentedTitle,
                        budgetPeriod === 'weekly' && styles.segmentedTitleActive,
                      ]}
                    >
                      {tx('Semanal', 'Weekly')}
                    </Text>
                  </View>
                  <Text style={styles.segmentedSub}>{tx('7 días', '7 days')}</Text>
                </Pressable>
                <Pressable
                  onPress={() => handlePeriodChange('monthly')}
                  style={[
                    styles.segmentedItem,
                    budgetPeriod === 'monthly' && styles.segmentedItemActive,
                  ]}
                >
                  <View style={styles.segmentedLabelRow}>
                    {budgetPeriod === 'monthly' ? (
                      <Ionicons
                        name="checkmark"
                        size={15}
                        color={colors.onSecondaryContainer}
                      />
                    ) : null}
                    <Text
                      style={[
                        styles.segmentedTitle,
                        budgetPeriod === 'monthly' && styles.segmentedTitleActive,
                      ]}
                    >
                      {tx('Mensual', 'Monthly')}
                    </Text>
                  </View>
                  <Text style={styles.segmentedSub}>{tx('28 días', '28 days')}</Text>
                </Pressable>
              </View>

              {budgetPeriod === 'days' ? (
                <View style={{ gap: spacing.sm }}>
                  <View style={styles.stepperRow}>
                    <Pressable
                      onPress={() => handleCustomDaysChange(customDays - 1)}
                      disabled={customDays <= 1}
                      style={[
                        styles.stepCircleBtn,
                        customDays <= 1 && styles.btnDisabled,
                      ]}
                      accessibilityLabel="Reducir días"
                    >
                      <Ionicons name="remove" size={20} color={colors.onSecondaryContainer} />
                    </Pressable>
                    <View style={styles.stepperCenter}>
                      <Text style={styles.stepperNumber}>{customDays}</Text>
                      <Text style={styles.stepperLabel}>
                        {customDays === 1 ? 'día de menú' : 'días de menú'}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => handleCustomDaysChange(customDays + 1)}
                      disabled={customDays >= 14}
                      style={[
                        styles.stepCircleBtn,
                        customDays >= 14 && styles.btnDisabled,
                      ]}
                      accessibilityLabel="Aumentar días"
                    >
                      <Ionicons name="add" size={20} color={colors.onSecondaryContainer} />
                    </Pressable>
                  </View>
                  <View style={styles.chipsWrap}>
                    {[2, 3, 4, 5, 6].map((d) => {
                      const active = customDays === d;
                      return (
                        <Pressable
                          key={`days-${d}`}
                          onPress={() => handleCustomDaysChange(d)}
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
                            {d} {tx('días', 'days')}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              <View style={styles.budgetInputBox}>
                <Text style={styles.euroSign}>{activeCountry.currency_symbol}</Text>
                <TextInput
                  style={styles.budgetInput}
                  value={budgetText}
                  onChangeText={(txt) => {
                    setBudgetTouched(true);
                    setBudgetText(txt);
                  }}
                  keyboardType="numeric"
                  placeholder={String(Math.round(activeCountry.default_weekly_budget))}
                  placeholderTextColor={colors.textLight}
                />
                <Text style={styles.budgetPeriodSuffix} numberOfLines={1}>
                  / {budgetPeriod === 'days'
                    ? tx(`${customDays} días`, `${customDays} days`)
                    : budgetPeriod === 'weekly'
                    ? tx('semana', 'week')
                    : tx('mes', 'month')}
                </Text>
              </View>

              <View style={styles.chipsWrap}>
                {budgetPresets.map((amount) => {
                  const active = Number(budgetText) === amount;
                  return (
                    <Pressable
                      key={amount}
                      onPress={() => {
                        setBudgetTouched(true);
                        setBudgetText(String(amount));
                      }}
                      style={[
                        styles.filterChip,
                        styles.budgetChipFlex,
                        active && styles.filterChipActive,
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
                          styles.filterChipText,
                          active && styles.filterChipTextActive,
                        ]}
                      >
                        {activeCountry.currency_symbol}
                        {amount}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {tx(
                  `Supermercado preferido en ${tCountry(activeCountry.name)}`,
                  `Preferred supermarket in ${tCountry(activeCountry.name)}`
                )}
              </Text>
              <Text style={styles.cardSubtitle}>
                {tx(
                  `Siempre podrás comparar los ${activeCountry.stores.length} supermercados de ${tCountry(activeCountry.name)} y cambiar con un toque.`,
                  `You can always compare all ${activeCountry.stores.length} supermarkets in ${tCountry(activeCountry.name)} and switch with one tap.`
                )}
              </Text>
              <View style={styles.storeList}>
                {preferredStoreOptions.map((store) => {
                  const active = preferredStore === store.id;
                  return (
                    <Pressable
                      key={store.id}
                      onPress={() => setPreferredStore(store.id)}
                      style={[styles.storeOption, active && styles.storeOptionActive]}
                    >
                      <View
                        style={[styles.storeColorBar, { backgroundColor: store.color }]}
                      />
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            styles.storeOptionTitle,
                            active && styles.storeOptionTitleActive,
                          ]}
                        >
                          {store.label}
                        </Text>
                        <Text style={styles.storeOptionSub}>{store.subtitle}</Text>
                      </View>
                      <Ionicons
                        name={active ? 'radio-button-on' : 'radio-button-off'}
                        size={21}
                        color={active ? colors.primary : colors.outline}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </View>

          </View>
        ) : null}
      </ScrollView>

      {/* Bottom M3 Wizard Action Bar (Full-pill 52px Filled CTA) */}
      <View style={styles.bottomBar}>
        {step > 1 ? (
          <Pressable
            onPress={() => {
              scrollToTop();
              setStep((s) => Math.max(1, s - 1));
            }}
            disabled={loading}
            style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="arrow-back" size={18} color={colors.onSecondaryContainer} />
            <Text style={styles.backBtnText}>{tx('Atrás', 'Back')}</Text>
          </Pressable>
        ) : null}

        {step < TOTAL_STEPS ? (
          <Pressable
            onPress={() => {
              scrollToTop();
              setStep((s) => Math.min(TOTAL_STEPS, s + 1));
            }}
            style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.9 }]}
          >
            <Text style={styles.primaryBtnText}>{tx('Siguiente', 'Next')}</Text>
            <Ionicons name="arrow-forward" size={18} color={colors.onPrimary} />
          </Pressable>
        ) : (
          <Pressable
            onPress={handleGenerate}
            disabled={loading}
            style={({ pressed }) => [
              styles.primaryBtn,
              pressed && { opacity: 0.9 },
              loading && { opacity: 0.8 },
            ]}
          >
            {loading ? (
              <>
                <ActivityIndicator size="small" color={colors.onPrimary} />
                <Text style={styles.primaryBtnText}>
                  {tx('Generando dieta...', 'Generating plan...')}
                </Text>
              </>
            ) : (
              <>
                <Ionicons name="sparkles" size={18} color={colors.onPrimary} />
                <Text style={styles.primaryBtnText}>
                  {tx('Generar mi dieta y lista', 'Generate my plan & list')}
                </Text>
              </>
            )}
          </Pressable>
        )}
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topHeader: {
    backgroundColor: colors.surfaceContainerLow,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    gap: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  brandTextWrap: {
    flex: 1,
  },
  brandTitle: {
    ...typography.titleLarge,
    fontSize: 20,
    lineHeight: 24,
    color: colors.onSurface,
  },
  brandSub: {
    ...typography.labelMedium,
    color: colors.onSurfaceVariant,
    marginTop: 2,
    letterSpacing: 0.1,
  },
  cancelPill: {
    backgroundColor: colors.secondaryContainer,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.full,
  },
  cancelPillText: {
    color: colors.onSecondaryContainer,
    fontSize: 13,
    fontWeight: '600',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: 120,
  },
  stepWrap: {
    gap: spacing.lg,
  },
  sectionLead: {
    ...typography.titleMedium,
    color: colors.onSurface,
  },
  stepLeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  stepLeadFlex: {
    flex: 1,
  },
  countBadge: {
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  countBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  countryHeroCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
    ...shadows.level2,
  },
  countryTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  countryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  countryCard: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 54,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  countryCardActive: {
    backgroundColor: colors.secondaryContainer,
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  countryCodePill: {
    minWidth: 32,
    height: 26,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  countryCodePillActive: {
    backgroundColor: colors.primary,
  },
  countryCodeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.onSurface,
    letterSpacing: 0.4,
  },
  countryCodeTextActive: {
    color: colors.onPrimary,
  },
  countryTextCol: {
    flex: 1,
    minWidth: 0,
  },
  countryName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSurface,
  },
  countryNameActive: {
    color: colors.onSecondaryContainer,
  },
  countryMeta: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    marginTop: 1,
  },
  countryStripRow: {
    gap: 8,
    paddingVertical: 2,
  },
  countryChipFlag: {
    fontSize: 15,
  },
  card: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    ...shadows.level1,
  },
  cardTitle: {
    ...typography.titleMedium,
    color: colors.onSurface,
  },
  cardSubtitle: {
    ...typography.bodyMedium,
    color: colors.onSurfaceVariant,
    marginTop: -6,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxl,
    paddingVertical: spacing.xs,
  },
  stepCircleBtn: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    backgroundColor: colors.secondaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: {
    opacity: 0.38,
  },
  stepperCenter: {
    alignItems: 'center',
    minWidth: 84,
  },
  stepperNumber: {
    ...typography.displaySmall,
    color: colors.primary,
  },
  stepperLabel: {
    ...typography.labelMedium,
    color: colors.onSurfaceVariant,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  // Authentic M3 Filter Chip (8dp radius, outlineVariant border, secondaryContainer active)
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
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
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  filterChipTextActive: {
    color: colors.onSecondaryContainer,
  },
  budgetChipFlex: {
    flex: 1,
    minWidth: 66,
  },
  goalGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  goalCard: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: 6,
  },
  goalCardActive: {
    backgroundColor: colors.secondaryContainer,
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  goalCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  goalIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalIconWrapActive: {
    backgroundColor: colors.primary,
  },
  goalTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
  },
  goalTitleActive: {
    color: colors.onSecondaryContainer,
  },
  goalSub: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    lineHeight: 16,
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
  segmentedItem: {
    flex: 1,
    paddingVertical: 11,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  segmentedDivider: {
    borderRightWidth: 1,
    borderRightColor: colors.outline,
  },
  segmentedItemActive: {
    backgroundColor: colors.secondaryContainer,
  },
  segmentedLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  segmentedTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onSurface,
  },
  segmentedTitleActive: {
    color: colors.onSecondaryContainer,
    fontWeight: '700',
  },
  segmentedSub: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
  },
  dietList: {
    gap: spacing.sm,
  },
  dietCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: spacing.md,
    ...shadows.level1,
  },
  dietCardActive: {
    borderColor: colors.primary,
    borderWidth: 1.5,
    backgroundColor: colors.surfaceContainerLow,
  },
  dietIconBox: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.secondaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dietIconBoxActive: {
    backgroundColor: colors.primary,
  },
  dietInfo: {
    flex: 1,
    gap: 3,
  },
  dietTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dietTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
  },
  dietTitleActive: {
    color: colors.primaryDark,
  },
  dietBadge: {
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  dietBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  dietDesc: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    lineHeight: 17,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerHigh,
    borderRadius: radius.xxl,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    height: 48,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.onSurface,
  },
  addBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  addBtnText: {
    color: colors.onPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  suggestionsBox: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    overflow: 'hidden',
  },
  suggestionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  suggestionName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
  },
  suggestionEn: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  selectedWrap: {
    gap: 6,
  },
  miniLabel: {
    ...typography.labelMedium,
    color: colors.onSurfaceVariant,
  },
  chipSelectedRed: {
    backgroundColor: colors.errorContainer,
    borderColor: colors.errorContainer,
  },
  chipTextSelectedRed: {
    color: colors.onErrorContainer,
  },
  chipDanger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.errorContainer,
  },
  chipDangerText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onErrorContainer,
  },
  chipSelectedAmber: {
    backgroundColor: colors.tertiaryContainer,
    borderColor: colors.tertiaryContainer,
  },
  chipTextSelectedAmber: {
    color: colors.onTertiaryContainer,
  },
  budgetInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.primary,
    paddingHorizontal: spacing.lg,
    height: 58,
    gap: spacing.sm,
  },
  euroSign: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.primary,
  },
  budgetInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 26,
    fontWeight: '700',
    color: colors.onSurface,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  budgetPeriodSuffix: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
    flexShrink: 0,
  },
  storeList: {
    gap: spacing.sm,
  },
  storeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: spacing.md,
  },
  storeOptionActive: {
    backgroundColor: colors.secondaryContainer,
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  storeColorBar: {
    width: 6,
    height: 36,
    borderRadius: 3,
  },
  storeOptionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
  },
  storeOptionTitleActive: {
    color: colors.onSecondaryContainer,
  },
  storeOptionSub: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    marginTop: 1,
  },
  serverLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: spacing.xs,
  },
  serverLinkText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  urlCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: spacing.sm,
  },
  urlTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSurface,
  },
  urlRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  urlInput: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingHorizontal: spacing.md,
    height: 42,
    fontSize: 13,
    color: colors.onSurface,
  },
  urlSaveBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.full,
    justifyContent: 'center',
  },
  urlSaveText: {
    color: colors.onPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  bottomBar: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surfaceContainerLow,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 52,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.full,
    backgroundColor: colors.secondaryContainer,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSecondaryContainer,
  },
  primaryBtn: {
    flex: 1,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    ...shadows.level1,
  },
  primaryBtnText: {
    color: colors.onPrimary,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  bmiBanner: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    gap: 4,
  },
  bmiTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bmiTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onSurface,
  },
  bmiBadge: {
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  bmiBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  bmiSub: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.onSurfaceVariant,
  },
});
