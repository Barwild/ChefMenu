import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
  DietType,
  IngredientMeta,
  NutritionGoal,
  PlanRequest,
  PlanResponse,
  PreferredStoreId,
} from '../types/api';
import {
  ALLERGY_OPTIONS,
  COMMON_DISLIKES,
  DEFAULT_PANTRY_OPTIONS,
  DIET_OPTIONS,
  GOAL_OPTIONS,
  PREFERRED_STORE_OPTIONS,
} from '../constants/onboardingData';
import { api, ApiError, getApiBaseUrl, saveApiBaseUrl } from '../services/api';
import { colors, radius, shadows, spacing } from '../theme/tokens';
import { ErrorBanner } from '../components/ErrorBanner';
import { ProgressBar } from '../components/ProgressBar';

interface OnboardingScreenProps {
  onPlanGenerated: (plan: PlanResponse) => void;
  onCancel?: () => void;
  hasExistingPlan: boolean;
  initialRequest?: PlanRequest | null;
}

const TOTAL_STEPS = 4;
const PEOPLE_PRESETS = [1, 2, 3, 4, 6];

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({
  onPlanGenerated,
  onCancel,
  hasExistingPlan,
  initialRequest,
}) => {
  const [step, setStep] = useState(1);

  // Step 1
  const [people, setPeople] = useState(initialRequest?.people ?? 2);
  const [goal, setGoal] = useState<NutritionGoal>(initialRequest?.goal ?? 'equilibrada');
  const [includeSnacks, setIncludeSnacks] = useState<boolean>(
    initialRequest?.include_snacks ?? true
  );

  // Step 2
  const [dietType, setDietType] = useState<DietType>(
    initialRequest?.diet_type ?? 'mediterranea'
  );

  // Step 3
  const [catalog, setCatalog] = useState<IngredientMeta[]>([]);
  const [dislikeSearch, setDislikeSearch] = useState('');
  const [disliked, setDisliked] = useState<string[]>(
    initialRequest?.disliked_ingredients ?? []
  );
  const [allergies, setAllergies] = useState<string[]>(initialRequest?.allergies ?? []);
  const [pantryItems, setPantryItems] = useState<string[]>(
    initialRequest?.pantry_items ?? ['aceite_oliva', 'ajo']
  );

  // Step 4
  const [budgetPeriod, setBudgetPeriod] = useState<BudgetPeriod>(
    initialRequest?.budget_period ?? 'weekly'
  );
  const [budgetText, setBudgetText] = useState(
    String(initialRequest?.budget_eur ?? 85)
  );
  const [preferredStore, setPreferredStore] = useState<PreferredStoreId>(
    initialRequest?.preferred_store ?? 'auto'
  );

  // UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showUrlEditor, setShowUrlEditor] = useState(false);
  const [apiUrlInput, setApiUrlInput] = useState(getApiBaseUrl());

  useEffect(() => {
    let active = true;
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
    if (catalog.length === 0) return DEFAULT_PANTRY_OPTIONS;
    const staples = catalog.filter((i) => i.pantry_staple);
    const merged = [...DEFAULT_PANTRY_OPTIONS];
    const seen = new Set(merged.map((m) => m.id));
    for (const s of staples) {
      if (!seen.has(s.ingredient_id)) {
        merged.push({ id: s.ingredient_id, label: s.name_es });
        seen.add(s.ingredient_id);
      }
    }
    return merged;
  }, [catalog]);

  const budgetPresets = useMemo(() => {
    if (budgetPeriod === 'monthly') {
      return [180, 260, 350, 480];
    }
    return [45, 70, 95, 130];
  }, [budgetPeriod]);

  const toggleItem = (list: string[], setter: (v: string[]) => void, id: string) => {
    if (list.includes(id)) {
      setter(list.filter((item) => item !== id));
    } else {
      setter([...list, id]);
    }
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
    if (found) return found.name_es;
    const chip = COMMON_DISLIKES.find((c) => c.id === id);
    if (chip) return chip.label;
    return id.replace(/_/g, ' ');
  };

  const handlePeriodChange = (nextPeriod: BudgetPeriod) => {
    if (nextPeriod === budgetPeriod) return;
    const currentVal = parseFloat(budgetText) || 80;
    setBudgetPeriod(nextPeriod);
    if (nextPeriod === 'monthly' && currentVal < 150) {
      setBudgetText(String(Math.round(currentVal * 4)));
    } else if (nextPeriod === 'weekly' && currentVal >= 150) {
      setBudgetText(String(Math.max(30, Math.round(currentVal / 4))));
    }
  };

  const handleGenerate = async () => {
    setError(null);
    const parsedBudget = parseFloat(budgetText.replace(',', '.'));
    if (Number.isNaN(parsedBudget) || parsedBudget < 10 || parsedBudget > 5000) {
      setError('Introduce un presupuesto válido entre €10 y €5000.');
      return;
    }

    setLoading(true);
    try {
      const payload: PlanRequest = {
        people,
        diet_type: dietType,
        goal,
        disliked_ingredients: disliked,
        allergies,
        budget_eur: parsedBudget,
        budget_period: budgetPeriod,
        preferred_store: preferredStore,
        meals_per_day: includeSnacks ? 4 : 3,
        include_snacks: includeSnacks,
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
        setError('Ocurrió un error al generar tu plan. Inténtalo de nuevo.');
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
      .getIngredients()
      .then((items) => setCatalog(items))
      .catch(() => {});
  };

  const stepTitles = [
    'Tu hogar y objetivo',
    'Tipo de alimentación',
    'Gustos, alergias y despensa',
    'Presupuesto y súper en Irlanda',
  ];

  return (
    <View style={styles.root}>
      {/* Top Brand Header */}
      <View style={styles.topHeader}>
        <View style={styles.brandRow}>
          <View style={styles.logoMark}>
            <Ionicons name="leaf" size={20} color={colors.textInverse} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.brandTitle}>ChefMenu Irlanda</Text>
            <Text style={styles.brandSub}>
              Paso {step} de {TOTAL_STEPS} · {stepTitles[step - 1]}
            </Text>
          </View>
          {hasExistingPlan && onCancel ? (
            <Pressable onPress={onCancel} style={styles.cancelPill}>
              <Text style={styles.cancelPillText}>Volver</Text>
            </Pressable>
          ) : null}
        </View>
        <ProgressBar
          progress={(step / TOTAL_STEPS) * 100}
          color={colors.mint}
          trackColor="rgba(255,255,255,0.22)"
          height={6}
        />
      </View>

      <ScrollView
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
            <View style={styles.card}>
              <Text style={styles.cardTitle}>¿Para cuántas personas cocinas?</Text>
              <Text style={styles.cardSubtitle}>
                Escalaremos todas las recetas y envases reales del supermercado.
              </Text>

              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() => setPeople((p) => Math.max(1, p - 1))}
                  style={[styles.stepCircleBtn, people <= 1 && styles.btnDisabled]}
                  disabled={people <= 1}
                >
                  <Ionicons name="remove" size={22} color={colors.primary} />
                </Pressable>
                <View style={styles.stepperCenter}>
                  <Text style={styles.stepperNumber}>{people}</Text>
                  <Text style={styles.stepperLabel}>
                    {people === 1 ? 'persona' : 'personas'}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setPeople((p) => Math.min(12, p + 1))}
                  style={[styles.stepCircleBtn, people >= 12 && styles.btnDisabled]}
                  disabled={people >= 12}
                >
                  <Ionicons name="add" size={22} color={colors.primary} />
                </Pressable>
              </View>

              <View style={styles.presetRow}>
                {PEOPLE_PRESETS.map((n) => {
                  const active = people === n;
                  return (
                    <Pressable
                      key={n}
                      onPress={() => setPeople(n)}
                      style={[styles.presetPill, active && styles.presetPillActive]}
                    >
                      <Text
                        style={[
                          styles.presetPillText,
                          active && styles.presetPillTextActive,
                        ]}
                      >
                        {n} {n === 1 ? 'pers.' : 'pers.'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>¿Cuál es tu objetivo principal?</Text>
              <View style={styles.goalGrid}>
                {GOAL_OPTIONS.map((item) => {
                  const active = goal === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => setGoal(item.id)}
                      style={[styles.goalCard, active && styles.goalCardActive]}
                    >
                      <View
                        style={[
                          styles.goalIconWrap,
                          active && styles.goalIconWrapActive,
                        ]}
                      >
                        <Ionicons
                          name={item.icon as keyof typeof Ionicons.glyphMap}
                          size={20}
                          color={active ? colors.textInverse : colors.primary}
                        />
                      </View>
                      <Text style={[styles.goalTitle, active && styles.goalTitleActive]}>
                        {item.label}
                      </Text>
                      <Text style={styles.goalSub}>{item.subtitle}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Comidas al día</Text>
              <View style={styles.segmentRow}>
                <Pressable
                  onPress={() => setIncludeSnacks(false)}
                  style={[styles.segmentBtn, !includeSnacks && styles.segmentBtnActive]}
                >
                  <Text
                    style={[
                      styles.segmentTitle,
                      !includeSnacks && styles.segmentTitleActive,
                    ]}
                  >
                    3 comidas
                  </Text>
                  <Text style={styles.segmentSub}>Desayuno, comida y cena</Text>
                </Pressable>
                <Pressable
                  onPress={() => setIncludeSnacks(true)}
                  style={[styles.segmentBtn, includeSnacks && styles.segmentBtnActive]}
                >
                  <Text
                    style={[
                      styles.segmentTitle,
                      includeSnacks && styles.segmentTitleActive,
                    ]}
                  >
                    4 comidas (con snack)
                  </Text>
                  <Text style={styles.segmentSub}>Incluye merienda saludable</Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}

        {/* STEP 2 */}
        {step === 2 ? (
          <View style={styles.stepWrap}>
            <Text style={styles.sectionLead}>
              Elige el estilo de dieta que mejor encaja contigo
            </Text>
            <View style={styles.dietList}>
              {DIET_OPTIONS.map((item) => {
                const active = dietType === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setDietType(item.id)}
                    style={[styles.dietCard, active && styles.dietCardActive]}
                  >
                    <View
                      style={[styles.dietIconBox, active && styles.dietIconBoxActive]}
                    >
                      <Ionicons
                        name={item.icon as keyof typeof Ionicons.glyphMap}
                        size={22}
                        color={active ? colors.textInverse : colors.primary}
                      />
                    </View>
                    <View style={styles.dietInfo}>
                      <View style={styles.dietTitleRow}>
                        <Text
                          style={[styles.dietTitle, active && styles.dietTitleActive]}
                        >
                          {item.label}
                        </Text>
                        {item.badge ? (
                          <View style={styles.dietBadge}>
                            <Text style={styles.dietBadgeText}>{item.badge}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.dietDesc}>{item.description}</Text>
                    </View>
                    <Ionicons
                      name={active ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={active ? colors.primary : colors.borderStrong}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* STEP 3 */}
        {step === 3 ? (
          <View style={styles.stepWrap}>
            {/* Dislikes */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Alimentos que NO te gustan</Text>
              <Text style={styles.cardSubtitle}>
                Los excluiremos por completo de tu menú semanal o mensual.
              </Text>

              <View style={styles.searchRow}>
                <Ionicons name="search" size={17} color={colors.textMuted} />
                <TextInput
                  style={styles.searchInput}
                  value={dislikeSearch}
                  onChangeText={setDislikeSearch}
                  placeholder="Buscar o escribir alimento (ej. brócoli, atún...)"
                  placeholderTextColor={colors.textLight}
                  onSubmitEditing={addCustomDislike}
                  returnKeyType="done"
                />
                {dislikeSearch.trim().length > 0 ? (
                  <Pressable onPress={addCustomDislike} style={styles.addBtn}>
                    <Text style={styles.addBtnText}>Añadir</Text>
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
                        <Text style={styles.chipDangerText}>
                          {getIngredientLabel(id)}
                        </Text>
                        <Ionicons name="close" size={14} color={colors.danger} />
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : null}

              <Text style={styles.miniLabel}>Selección rápida:</Text>
              <View style={styles.chipsWrap}>
                {COMMON_DISLIKES.map((item) => {
                  const selected = disliked.includes(item.id);
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => toggleItem(disliked, setDisliked, item.id)}
                      style={[styles.chip, selected && styles.chipSelectedRed]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextSelectedRed,
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Allergies */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Alergias e intolerancias</Text>
              <View style={styles.chipsWrap}>
                {ALLERGY_OPTIONS.map((item) => {
                  const selected = allergies.includes(item.id);
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => toggleItem(allergies, setAllergies, item.id)}
                      style={[styles.chip, selected && styles.chipSelectedAmber]}
                    >
                      <Ionicons
                        name={selected ? 'warning' : 'shield-outline'}
                        size={13}
                        color={selected ? colors.warning : colors.textMuted}
                      />
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextSelectedAmber,
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Initial Pantry */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Despensa inicial ("Ya tengo en casa")</Text>
              <Text style={styles.cardSubtitle}>
                No los cobraremos en tu cesta para ahorrar desde el primer día.
              </Text>
              <View style={styles.chipsWrap}>
                {pantryOptions.map((item) => {
                  const selected = pantryItems.includes(item.id);
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => toggleItem(pantryItems, setPantryItems, item.id)}
                      style={[styles.chip, selected && styles.chipSelectedGreen]}
                    >
                      <Ionicons
                        name={selected ? 'checkmark-circle' : 'add-circle-outline'}
                        size={14}
                        color={selected ? colors.primary : colors.textMuted}
                      />
                      <Text
                        style={[
                          styles.chipText,
                          selected && styles.chipTextSelectedGreen,
                        ]}
                      >
                        {item.label}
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
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Periodo y presupuesto en €</Text>

              <View style={styles.segmentRow}>
                <Pressable
                  onPress={() => handlePeriodChange('weekly')}
                  style={[
                    styles.segmentBtn,
                    budgetPeriod === 'weekly' && styles.segmentBtnActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentTitle,
                      budgetPeriod === 'weekly' && styles.segmentTitleActive,
                    ]}
                  >
                    Semanal
                  </Text>
                  <Text style={styles.segmentSub}>7 días de menú</Text>
                </Pressable>
                <Pressable
                  onPress={() => handlePeriodChange('monthly')}
                  style={[
                    styles.segmentBtn,
                    budgetPeriod === 'monthly' && styles.segmentBtnActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentTitle,
                      budgetPeriod === 'monthly' && styles.segmentTitleActive,
                    ]}
                  >
                    Mensual
                  </Text>
                  <Text style={styles.segmentSub}>28 días (4 semanas)</Text>
                </Pressable>
              </View>

              <View style={styles.budgetInputBox}>
                <Text style={styles.euroSign}>€</Text>
                <TextInput
                  style={styles.budgetInput}
                  value={budgetText}
                  onChangeText={setBudgetText}
                  keyboardType="numeric"
                  placeholder="85"
                />
                <Text style={styles.budgetPeriodSuffix} numberOfLines={1}>
                  / {budgetPeriod === 'weekly' ? 'semana' : 'mes'}
                </Text>
              </View>

              <View style={styles.presetRow}>
                {budgetPresets.map((amount) => {
                  const active = Number(budgetText) === amount;
                  return (
                    <Pressable
                      key={amount}
                      onPress={() => setBudgetText(String(amount))}
                      style={[styles.presetPill, active && styles.presetPillActive]}
                    >
                      <Text
                        style={[
                          styles.presetPillText,
                          active && styles.presetPillTextActive,
                        ]}
                      >
                        €{amount}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Supermercado preferido en Irlanda</Text>
              <Text style={styles.cardSubtitle}>
                Siempre podrás comparar los 5 supermercados y cambiar con un toque.
              </Text>
              <View style={styles.storeList}>
                {PREFERRED_STORE_OPTIONS.map((store) => {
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
                        size={20}
                        color={active ? colors.primary : colors.borderStrong}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Pressable
              onPress={() => setShowUrlEditor((v) => !v)}
              style={styles.serverLinkBtn}
            >
              <Ionicons name="server-outline" size={14} color={colors.textMuted} />
              <Text style={styles.serverLinkText}>
                Servidor API: {getApiBaseUrl()}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>

      {/* Bottom Wizard Action Bar */}
      <View style={styles.bottomBar}>
        {step > 1 ? (
          <Pressable
            onPress={() => setStep((s) => Math.max(1, s - 1))}
            disabled={loading}
            style={styles.backBtn}
          >
            <Ionicons name="arrow-back" size={18} color={colors.text} />
            <Text style={styles.backBtnText}>Atrás</Text>
          </Pressable>
        ) : null}

        {step < TOTAL_STEPS ? (
          <Pressable
            onPress={() => setStep((s) => Math.min(TOTAL_STEPS, s + 1))}
            style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.9 }]}
          >
            <Text style={styles.primaryBtnText}>Siguiente</Text>
            <Ionicons name="arrow-forward" size={18} color={colors.textInverse} />
          </Pressable>
        ) : (
          <Pressable
            onPress={handleGenerate}
            disabled={loading}
            style={({ pressed }) => [
              styles.primaryBtn,
              styles.generateBtn,
              pressed && { opacity: 0.9 },
              loading && { opacity: 0.8 },
            ]}
          >
            {loading ? (
              <>
                <ActivityIndicator size="small" color={colors.textInverse} />
                <Text style={styles.primaryBtnText}>Generando dieta y precios...</Text>
              </>
            ) : (
              <>
                <Ionicons name="sparkles" size={18} color={colors.textInverse} />
                <Text style={styles.primaryBtnText}>Generar mi dieta y lista</Text>
              </>
            )}
          </Pressable>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topHeader: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  logoMark: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    color: colors.textInverse,
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  brandSub: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  cancelPill: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  cancelPillText: {
    color: colors.textInverse,
    fontSize: 12,
    fontWeight: '700',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  stepWrap: {
    gap: spacing.lg,
  },
  sectionLead: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  cardSubtitle: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: -6,
    lineHeight: 18,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxl,
    paddingVertical: spacing.xs,
  },
  stepCircleBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.primarySoft,
    borderWidth: 1.5,
    borderColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: {
    opacity: 0.4,
  },
  stepperCenter: {
    alignItems: 'center',
    minWidth: 80,
  },
  stepperNumber: {
    fontSize: 34,
    fontWeight: '800',
    color: colors.primary,
  },
  stepperLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  presetPill: {
    flex: 1,
    minWidth: 58,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: radius.full,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  presetPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  presetPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  presetPillTextActive: {
    color: colors.textInverse,
  },
  goalGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  goalCard: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    gap: 6,
  },
  goalCardActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  goalIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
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
    color: colors.text,
  },
  goalTitleActive: {
    color: colors.primaryDark,
  },
  goalSub: {
    fontSize: 11,
    color: colors.textMuted,
    lineHeight: 15,
  },
  segmentRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  segmentBtn: {
    flex: 1,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    borderWidth: 1.5,
    borderColor: colors.border,
    gap: 2,
  },
  segmentBtnActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  segmentTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  segmentTitleActive: {
    color: colors.primaryDark,
  },
  segmentSub: {
    fontSize: 11,
    color: colors.textMuted,
  },
  dietList: {
    gap: spacing.sm,
  },
  dietCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    gap: spacing.md,
    ...shadows.subtle,
  },
  dietCardActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  dietIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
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
    color: colors.text,
  },
  dietTitleActive: {
    color: colors.primaryDark,
  },
  dietBadge: {
    backgroundColor: colors.mintLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  dietBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.mintDark,
  },
  dietDesc: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 17,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
  },
  addBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  addBtnText: {
    color: colors.textInverse,
    fontSize: 12,
    fontWeight: '700',
  },
  suggestionsBox: {
    backgroundColor: colors.surfaceTint,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  suggestionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  suggestionName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  suggestionEn: {
    fontSize: 12,
    color: colors.textMuted,
  },
  selectedWrap: {
    gap: 6,
  },
  miniLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  chipSelectedRed: {
    backgroundColor: colors.dangerBg,
    borderColor: '#FCA5A5',
  },
  chipTextSelectedRed: {
    color: colors.danger,
  },
  chipDanger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  chipDangerText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.danger,
  },
  chipSelectedAmber: {
    backgroundColor: colors.warningBg,
    borderColor: '#FCD34D',
  },
  chipTextSelectedAmber: {
    color: '#B45309',
  },
  chipSelectedGreen: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  chipTextSelectedGreen: {
    color: colors.primaryDark,
  },
  budgetInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
    paddingHorizontal: spacing.lg,
    height: 56,
    gap: spacing.sm,
  },
  euroSign: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.primary,
  },
  budgetInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 26,
    fontWeight: '800',
    color: colors.text,
  },
  budgetPeriodSuffix: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textMuted,
    flexShrink: 0,
  },
  storeList: {
    gap: spacing.sm,
  },
  storeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    gap: spacing.md,
  },
  storeOptionActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  storeColorBar: {
    width: 6,
    height: 36,
    borderRadius: 3,
  },
  storeOptionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  storeOptionTitleActive: {
    color: colors.primaryDark,
  },
  storeOptionSub: {
    fontSize: 12,
    color: colors.textMuted,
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
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    gap: spacing.sm,
  },
  urlTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  urlRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  urlInput: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: spacing.md,
    height: 40,
    fontSize: 13,
    color: colors.text,
  },
  urlSaveBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    justifyContent: 'center',
  },
  urlSaveText: {
    color: colors.textInverse,
    fontSize: 13,
    fontWeight: '700',
  },
  bottomBar: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    ...shadows.elevated,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  generateBtn: {
    backgroundColor: colors.primaryDark,
  },
  primaryBtnText: {
    color: colors.textInverse,
    fontSize: 15,
    fontWeight: '800',
  },
});
