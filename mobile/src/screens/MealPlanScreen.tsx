import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { MealSlot, PlannedMeal, PlanResponse } from '../types/api';
import {
  api,
  ApiError,
  deleteSavedDiet,
  formatEur,
  loadConsumedMeals,
  loadSavedDiets,
  saveConsumedMeals,
  SavedDietEntry,
  saveDietToLibrary,
} from '../services/api';
import { DIET_EXTRA_OPTIONS, DIET_OPTIONS, getCookingMethodBadges, getCountryByCode } from '../constants/onboardingData';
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
import { MacroPill } from '../components/MacroPill';
import { ProgressBar } from '../components/ProgressBar';
import { RecipeModal } from '../components/RecipeModal';
import { FreshnessBadge, StoreBadge } from '../components/StoreBadge';
import { exportDietPdf } from '../utils/pdfExport';

interface MealPlanScreenProps {
  plan: PlanResponse;
  onPlanUpdated: (updated: PlanResponse) => void;
  onNewWeekGenerated: (newPlan: PlanResponse) => Promise<void> | void;
  onOpenOnboarding: () => void;
  onGoToComparator: () => void;
  consumedKeys?: string[];
  onToggleConsumed?: (dayNumber: number, slot: MealSlot) => void;
}

const DIET_LABELS: Record<string, string> = {
  omnivora: 'Omnívora',
  mediterranea: 'Mediterránea',
  vegetariana: 'Vegetariana',
  vegana: 'Vegana',
  alta_proteina: 'Alta en proteína',
  keto: 'Keto',
  sin_gluten: 'Sin gluten',
  sin_lactosa: 'Sin lactosa',
};

const SLOT_ICONS: Record<MealSlot, keyof typeof Ionicons.glyphMap> = {
  desayuno: 'sunny-outline',
  comida: 'restaurant-outline',
  cena: 'moon-outline',
  snack: 'cafe-outline',
};

function translateTipFallbackEn(tip: string): string {
  const out = tip;
  if (out.startsWith('Comprar en ') && out.includes(' ahorra ')) {
    const m = out.match(/^Comprar en (.+?) ahorra ([^ ]+) frente a (.+?) para este mismo menú(?: en (.+?))?\.$/);
    if (m) {
      return `Shopping at ${m[1]} saves ${m[2]} compared to ${m[3]} for this exact menu.`;
    }
  }
  if (out.startsWith('Tu presupuesto es muy ajustado')) {
    return 'Your budget is very tight: mark staples you already have in your pantry or choose Savings mode to reduce packs.';
  }
  if (out.startsWith('Se han reutilizado ingredientes clave')) {
    const m = out.match(/\(([^)]+)\)/);
    return m
      ? `Key ingredients (${m[1]}) are reused across multiple recipes to make the most of every pack.`
      : 'Key ingredients are reused across multiple recipes to make the most of every pack.';
  }
  if (out.startsWith('Desayunos calculados para')) {
    const m = out.match(/(\d+)\s*persona.*?(\d+)\s*personas/);
    if (m) return `Breakfasts calculated for ${m[1]} person(s) and lunches/dinners for ${m[2]} people.`;
  }
  if (out.startsWith('Mix saludable')) {
    return 'Healthy mix: balanced menu combining your selected nutrition goals.';
  }
  if (out.startsWith('Preferencias aplicadas')) {
    return out.replace('Preferencias aplicadas a tu menú:', 'Preferences applied to your menu:');
  }
  if (out.startsWith('Recetas y pasos adaptados')) {
    return out.replace('Recetas y pasos adaptados a tus utensilios:', 'Recipes and cooking steps adapted to your utensils:');
  }
  if (out.startsWith('IMC calculado:')) {
    return out
      .replace('IMC calculado:', 'Calculated BMI:')
      .replace('Objetivo calorías:', 'Calorie target:');
  }
  return out;
}

export const MealPlanScreen: React.FC<MealPlanScreenProps> = ({
  plan,
  onPlanUpdated,
  onNewWeekGenerated,
  onOpenOnboarding,
  onGoToComparator,
  consumedKeys: externalConsumedKeys,
  onToggleConsumed: externalOnToggleConsumed,
}) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { height: windowHeight } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);

  const [selectedWeek, setSelectedWeek] = useState(1);
  const [selectedDayNumber, setSelectedDayNumber] = useState(
    plan.days[0]?.day_number ?? 1
  );
  const [activeModalMeal, setActiveModalMeal] = useState<{
    dayNumber: number;
    meal: PlannedMeal;
  } | null>(null);
  const [swappingKey, setSwappingKey] = useState<string | null>(null);
  const [newWeekModalOpen, setNewWeekModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [savedModalOpen, setSavedModalOpen] = useState(false);
  const [statsModalOpen, setStatsModalOpen] = useState(false);
  const [tipsModalOpen, setTipsModalOpen] = useState(false);
  const [moveModalMeal, setMoveModalMeal] = useState<{
    dayNumber: number;
    meal: PlannedMeal;
  } | null>(null);
  const [movingMeal, setMovingMeal] = useState(false);
  const { isEn, tx, tCountry, tDayName, tSlotLabel } = useLanguage();
  const [savedDiets, setSavedDiets] = useState<SavedDietEntry[]>([]);
  const [saveDietName, setSaveDietName] = useState('');
  const [localConsumedKeys, setLocalConsumedKeys] = useState<string[]>([]);
  const consumedKeys = externalConsumedKeys ?? localConsumedKeys;
  const previousLeftovers = useMemo(() => {
    const out: { id: string; name: string }[] = [];
    const seen = new Set<string>();
    for (const aisle of plan.shopping_list?.aisles ?? []) {
      for (const item of aisle.items) {
        if (!item.in_pantry && item.leftover_note && item.leftover_note.toLowerCase().includes('sobra') && !seen.has(item.ingredient_id)) {
          seen.add(item.ingredient_id);
          out.push({ id: item.ingredient_id, name: isEn && item.name_en ? item.name_en : item.name });
        }
      }
    }
    return out;
  }, [plan.shopping_list, isEn]);
  const [selectedLeftoverIds, setSelectedLeftoverIds] = useState<string[]>(() =>
    previousLeftovers.map((l) => l.id)
  );
  useEffect(() => {
    setSelectedLeftoverIds(previousLeftovers.map((l) => l.id));
  }, [plan.plan_id, previousLeftovers]);
  const [exportScope, setExportScope] = useState<'full' | 'day'>('full');
  const [creatingNewWeek, setCreatingNewWeek] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeCountry = useMemo(
    () => getCountryByCode(plan.country ?? plan.request.country),
    [plan.country, plan.request.country]
  );
  const countryName = plan.country_name || activeCountry.name;
  const currencySymbol =
    plan.currency_symbol || activeCountry.currency_symbol || '€';

  useEffect(() => {
    let active = true;
    loadSavedDiets().then((list) => {
      if (active) setSavedDiets(list);
    });
    if (!externalConsumedKeys) {
      loadConsumedMeals(plan.plan_id).then((keys) => {
        if (active) setLocalConsumedKeys(keys);
      });
    }
    return () => {
      active = false;
    };
  }, [plan.plan_id, externalConsumedKeys]);

  const toggleConsumedMeal = (dayNumber: number, slot: MealSlot) => {
    if (externalOnToggleConsumed) {
      externalOnToggleConsumed(dayNumber, slot);
      return;
    }
    const key = `${dayNumber}:${slot}`;
    const next = consumedKeys.includes(key)
      ? consumedKeys.filter((k) => k !== key)
      : [...consumedKeys, key];
    setLocalConsumedKeys(next);
    saveConsumedMeals(plan.plan_id, next);
  };

  const macroStats = useMemo(() => {
    let planKcal = 0;
    let planP = 0;
    let planC = 0;
    let planF = 0;
    let consumedKcal = 0;
    let consumedP = 0;
    let consumedC = 0;
    let consumedF = 0;
    let totalMeals = 0;
    let consumedCount = 0;
    const consumedSet = new Set(consumedKeys);
    for (const day of plan.days) {
      for (const meal of day.meals) {
        totalMeals += 1;
        planKcal += meal.kcal_per_serving;
        planP += meal.protein_g;
        planC += meal.carbs_g;
        planF += meal.fat_g;
        if (consumedSet.has(`${day.day_number}:${meal.slot}`)) {
          consumedCount += 1;
          consumedKcal += meal.kcal_per_serving;
          consumedP += meal.protein_g;
          consumedC += meal.carbs_g;
          consumedF += meal.fat_g;
        }
      }
    }
    const planMacroKcal = Math.max(1, 4 * planP + 4 * planC + 9 * planF);
    const consumedMacroKcal = Math.max(1, 4 * consumedP + 4 * consumedC + 9 * consumedF);
    return {
      planKcal,
      planP,
      planC,
      planF,
      planPctP: Math.round((400 * planP) / planMacroKcal),
      planPctC: Math.round((400 * planC) / planMacroKcal),
      planPctF: Math.round((900 * planF) / planMacroKcal),
      consumedKcal,
      consumedP,
      consumedC,
      consumedF,
      consumedPctP: consumedCount ? Math.round((400 * consumedP) / consumedMacroKcal) : 0,
      consumedPctC: consumedCount ? Math.round((400 * consumedC) / consumedMacroKcal) : 0,
      consumedPctF: consumedCount ? Math.round((900 * consumedF) / consumedMacroKcal) : 0,
      totalMeals,
      consumedCount,
      completionPct: totalMeals ? Math.round((consumedCount * 100) / totalMeals) : 0,
    };
  }, [plan.days, consumedKeys]);

  const handleSaveCurrentDiet = async () => {
    const next = await saveDietToLibrary(plan, saveDietName);
    setSavedDiets(next);
    setSaveDietName('');
    const msg = tx('¡Dieta guardada en tu biblioteca!', 'Diet saved to your library!');
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage((prev) => (prev === msg ? null : prev)), 4000);
  };

  const handleDeleteSavedDiet = async (id: string) => {
    const next = await deleteSavedDiet(id);
    setSavedDiets(next);
  };

  const handleMoveMealToDay = async (targetDayNumber: number) => {
    if (!moveModalMeal) return;
    setMovingMeal(true);
    setError(null);
    try {
      const updated = await api.swapBetweenDays(plan.plan_id, {
        day_a: moveModalMeal.dayNumber,
        slot_a: moveModalMeal.meal.slot,
        day_b: targetDayNumber,
        slot_b: moveModalMeal.meal.slot,
      });
      onPlanUpdated(updated);
      setMoveModalMeal(null);
      const msg = tx(
        `Comida intercambiada con el día ${targetDayNumber}.`,
        `Meal swapped with day ${targetDayNumber}.`
      );
      setStatusMessage(msg);
      setTimeout(() => setStatusMessage((prev) => (prev === msg ? null : prev)), 3500);
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : tx('No se pudo mover la comida.', 'Could not move meal.')
      );
    } finally {
      setMovingMeal(false);
    }
  };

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
  }, [plan.plan_id]);

  const dietTypesList = useMemo(() => {
    const list = plan.request.diet_types?.length
      ? plan.request.diet_types
      : [plan.request.diet_type];
    return list.map((d) => {
      const found = DIET_OPTIONS.find((o) => o.id === d);
      if (found) return isEn ? found.labelEn : found.label;
      return DIET_LABELS[d] ?? d;
    });
  }, [plan.request.diet_types, plan.request.diet_type, isEn]);

  const dietOptionsList = useMemo(() => {
    const opts = plan.request.diet_options ?? [];
    return opts.map((id) => {
      const found = DIET_EXTRA_OPTIONS.find((o) => o.id === id);
      return found ? (isEn ? found.labelEn : found.label) : id.replace(/_/g, ' ');
    });
  }, [plan.request.diet_options, isEn]);

  const totalWeeks = useMemo(() => {
    const maxWeek = plan.days.reduce((acc, d) => Math.max(acc, d.week_number || 1), 1);
    return maxWeek;
  }, [plan.days]);

  const weekDays = useMemo(() => {
    const filtered = plan.days.filter((d) => (d.week_number || 1) === selectedWeek);
    return filtered.length > 0 ? filtered : plan.days;
  }, [plan.days, selectedWeek]);

  const activeDay = useMemo(() => {
    return (
      weekDays.find((d) => d.day_number === selectedDayNumber) ??
      weekDays[0] ??
      plan.days[0]
    );
  }, [weekDays, selectedDayNumber, plan.days]);

  const handleSelectWeek = (weekNum: number) => {
    setSelectedWeek(weekNum);
    const firstOfWeek = plan.days.find((d) => (d.week_number || 1) === weekNum);
    if (firstOfWeek) {
      setSelectedDayNumber(firstOfWeek.day_number);
    }
    scrollToTop();
  };

  const handleSwapMeal = async (dayNumber: number, slot: MealSlot) => {
    const key = `${dayNumber}:${slot}`;
    setSwappingKey(key);
    setError(null);
    try {
      const updated = await api.swapMeal(plan.plan_id, { day_number: dayNumber, slot });
      onPlanUpdated(updated);
      if (activeModalMeal && activeModalMeal.dayNumber === dayNumber) {
        const updatedDay = updated.days.find((d) => d.day_number === dayNumber);
        const updatedMeal = updatedDay?.meals.find((m) => m.slot === slot);
        if (updatedMeal) {
          setActiveModalMeal({ dayNumber, meal: updatedMeal });
        }
      }
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo cambiar el plato. Inténtalo de nuevo.'
      );
    } finally {
      setSwappingKey(null);
    }
  };

  const handleCreateNewWeek = async () => {
    setCreatingNewWeek(true);
    setError(null);
    try {
      const mergedPantry = Array.from(
        new Set([...(plan.request.pantry_items ?? []), ...selectedLeftoverIds])
      );
      const nextPlan = await api.newWeek(plan.plan_id, mergedPantry);
      await onNewWeekGenerated(nextPlan);
      setSelectedWeek(1);
      setSelectedDayNumber(nextPlan.days[0]?.day_number ?? 1);
      setNewWeekModalOpen(false);
      scrollToTop();
      const msg = '¡Nueva semana creada con recetas diferentes!';
      setStatusMessage(msg);
      setTimeout(() => {
        setStatusMessage((prev) => (prev === msg ? null : prev));
      }, 4500);
    } catch (err: unknown) {
      setNewWeekModalOpen(false);
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo generar una nueva semana. Inténtalo de nuevo.'
      );
    } finally {
      setCreatingNewWeek(false);
    }
  };

  const budgetBarColor = plan.within_budget ? colors.primary : colors.tertiary;
  const sheetMaxHeight = Math.max(360, Math.round(windowHeight * 0.88));
  const scrollMaxHeight = Math.max(200, sheetMaxHeight - 130);

  const showTempStatus = (msg: string) => {
    setError(null);
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const escapeCsvField = (value: string | number): string => {
    const str = String(value ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const triggerWebDownload = (filename: string, content: string, mimeType: string): boolean => {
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
  };

  const getDaysForExport = () => {
    if (exportScope === 'day' && activeDay) {
      return [activeDay];
    }
    return plan.days;
  };

  const buildDietText = (): string => {
    const targetDays = getDaysForExport();
    const lines: string[] = [];
    const scopeLabel =
      exportScope === 'day' && activeDay
        ? `${activeDay.day_name} (Día ${activeDay.day_number})`
        : `Dieta completa (${plan.period_days} días)`;

    lines.push(`🥗 ChefMenu ${activeCountry.flag} ${countryName} — ${scopeLabel}`);
    lines.push(
      `👥 ${plan.request.people} ${plan.request.people === 1 ? 'persona' : 'personas'} · 🛒 ${plan.selected_store_name} · 🍽️ ${dietTypesList.join(' + ')}`
    );
    if (dietOptionsList.length > 0) {
      lines.push(`✨ Opciones: ${dietOptionsList.join(' · ')}`);
    }
    if (exportScope === 'full') {
      lines.push(
        `💶 Cesta estimada: ${formatEur(plan.estimated_total_eur, currencySymbol)} / ${formatEur(plan.budget_eur, currencySymbol)} · ~${plan.nutrition_summary.avg_kcal_per_person_day} kcal/día`
      );
    }
    lines.push('');

    for (const day of targetDays) {
      lines.push(
        `📅 ${day.day_name.toUpperCase()} — DÍA ${day.day_number} (${day.kcal_per_person} kcal/pers. · ${formatEur(day.total_cost_eur, currencySymbol)})`
      );
      for (const meal of day.meals) {
        const mealTitle = isEn && meal.title_en ? meal.title_en : meal.title;
        const mealSteps = isEn && meal.steps_en && meal.steps_en.length > 0 ? meal.steps_en : meal.steps;
        lines.push(
          `  • ${tSlotLabel(meal.slot, meal.slot_label)}: ${mealTitle} (${meal.prep_minutes} min · ${meal.kcal_per_serving} kcal · P ${meal.protein_g}g / C ${meal.carbs_g}g / G ${meal.fat_g}g)`
        );
        const ingSummary = meal.ingredients
          .map((ing) => `${isEn && ing.name_en ? ing.name_en : ing.name} (${ing.display_measure})`)
          .join(', ');
        lines.push(`    ${tx('Ingredientes', 'Ingredients')}: ${ingSummary}`);
        if (mealSteps.length > 0) {
          lines.push(`    ${tx('Pasos', 'Steps')}: ${mealSteps.join(' ')}`);
        }
      }
      lines.push('');
    }

    lines.push('Generado con ChefMenu');
    return lines.join('\n');
  };

  const buildDietCsv = (): string => {
    const targetDays = getDaysForExport();
    const header = [
      'Semana',
      'Día',
      'Nombre Día',
      'Turno',
      'Receta',
      'Tiempo (min)',
      'Kcal/pers',
      'Proteína (g)',
      'Carbs (g)',
      'Grasa (g)',
      `Coste (${currencySymbol})`,
      'Ingredientes',
      'Pasos',
    ].join(',');
    const rows = [header];

    for (const day of targetDays) {
      for (const meal of day.meals) {
        const mealTitle = isEn && meal.title_en ? meal.title_en : meal.title;
        const mealSteps = isEn && meal.steps_en && meal.steps_en.length > 0 ? meal.steps_en : meal.steps;
        const ingSummary = meal.ingredients
          .map((ing) => `${isEn && ing.name_en ? ing.name_en : ing.name} (${ing.display_measure})`)
          .join(' | ');
        const stepsSummary = mealSteps.join(' | ');
        rows.push(
          [
            escapeCsvField(day.week_number || 1),
            escapeCsvField(day.day_number),
            escapeCsvField(tDayName(day.day_name)),
            escapeCsvField(tSlotLabel(meal.slot, meal.slot_label)),
            escapeCsvField(mealTitle),
            escapeCsvField(meal.prep_minutes),
            escapeCsvField(meal.kcal_per_serving),
            escapeCsvField(meal.protein_g),
            escapeCsvField(meal.carbs_g),
            escapeCsvField(meal.fat_g),
            escapeCsvField(meal.estimated_cost_eur.toFixed(2)),
            escapeCsvField(ingSummary),
            escapeCsvField(stepsSummary),
          ].join(',')
        );
      }
    }
    return `\uFEFF${rows.join('\r\n')}`;
  };

  const handleCopyDietText = async () => {
    try {
      await Clipboard.setStringAsync(buildDietText());
      setExportModalOpen(false);
      showTempStatus(
        exportScope === 'day' && activeDay
          ? `Menú de ${activeDay.day_name} (Día ${activeDay.day_number}) copiado al portapapeles.`
          : 'Dieta completa copiada con recetas, medidas y pasos.'
      );
    } catch {
      setError('No se pudo copiar al portapapeles en este navegador.');
    }
  };

  const buildPlanShareUrl = (targetTab: 'plan' | 'shopping' = 'plan'): { webUrl: string; appUrl: string } => {
    const webBase =
      Platform.OS === 'web' && typeof window !== 'undefined' && window.location
        ? `${window.location.origin}${window.location.pathname}`
        : 'https://main.d1kdwe4g5zoyz9.amplifyapp.com/';
    const webUrl = `${webBase}?plan=${encodeURIComponent(plan.plan_id)}&tab=${targetTab}`;
    const appUrl = `chefmenu://${targetTab}?plan=${encodeURIComponent(plan.plan_id)}`;
    return { webUrl, appUrl };
  };

  const handleShareDiet = async () => {
    const { webUrl, appUrl } = buildPlanShareUrl('plan');
    const shareHeader = isEn
      ? `Open this diet directly in ChefMenu:\nApp: ${appUrl}\nWeb: ${webUrl}`
      : `Abre esta dieta directamente en ChefMenu:\nApp: ${appUrl}\nWeb: ${webUrl}`;
    const text = `${shareHeader}\n\n${buildDietText()}`;
    setExportModalOpen(false);
    try {
      if (Platform.OS === 'web') {
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          await navigator.share({
            title:
              exportScope === 'day' && activeDay
                ? `ChefMenu · ${activeDay.day_name} (Día ${activeDay.day_number})`
                : `ChefMenu · Dieta ${plan.period_days} días`,
            text,
            url: webUrl,
          });
          showTempStatus('Dieta compartida correctamente.');
          return;
        }
        const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
        await Linking.openURL(waUrl);
        showTempStatus('Abriendo WhatsApp con tu dieta.');
      } else {
        await Share.share({
          title:
            exportScope === 'day' && activeDay
              ? `ChefMenu · ${activeDay.day_name} (Día ${activeDay.day_number})`
              : `ChefMenu · Dieta ${plan.period_days} días`,
          message: text,
        });
      }
    } catch {
      try {
        await Clipboard.setStringAsync(text);
        showTempStatus('Dieta copiada al portapapeles para pegar donde quieras.');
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

  const handleDownloadDietPdf = async () => {
    const weekTag = getIsoWeekTag();
    const suffix =
      exportScope === 'day' && activeDay ? `dia-${activeDay.day_number}` : `${plan.period_days}dias`;
    const filename = `chefmenu-dieta-${weekTag}-${suffix}.pdf`;
    const scopeLabel =
      exportScope === 'day' && activeDay
        ? `${tDayName(activeDay.day_name)} (${tx('Día', 'Day')} ${activeDay.day_number})`
        : tx(`Dieta completa (${plan.period_days} días)`, `Full meal plan (${plan.period_days} days)`);
    setExportModalOpen(false);
    try {
      const result = await exportDietPdf({
        plan,
        days: getDaysForExport(),
        scopeLabel,
        countryName: tCountry(countryName),
        currencySymbol,
        dietTypesList,
        dietOptionsList,
        filename,
        lang: isEn ? 'en' : 'es',
      });
      if (result === 'saved') {
        showTempStatus(tx(`PDF ${filename} guardado correctamente.`, `PDF ${filename} saved.`));
      } else if (result === 'shared') {
        showTempStatus(tx(`PDF ${filename} generado correctamente.`, `PDF ${filename} generated.`));
      }
    } catch {
      setError(tx('No se pudo generar el PDF de la dieta.', 'Could not generate the meal plan PDF.'));
    }
  };

  const handleDownloadDietCsv = async () => {
    const csv = buildDietCsv();
    const suffix =
      exportScope === 'day' && activeDay ? `dia-${activeDay.day_number}` : `${plan.period_days}dias`;
    const filename = `chefmenu-dieta-${suffix}.csv`;
    setExportModalOpen(false);
    if (triggerWebDownload(filename, csv, 'text/csv;charset=utf-8')) {
      showTempStatus(
        tx(
          `Hoja ${filename} descargada (compatible con Excel y Google Sheets).`,
          `Sheet ${filename} downloaded (compatible with Excel & Google Sheets).`
        )
      );
    } else {
      try {
        await Share.share({ title: filename, message: csv });
      } catch {
        setError(tx('No se pudo exportar el archivo CSV.', 'Could not export the CSV file.'));
      }
    }
  };

  const handleCopyPlanLink = async () => {
    setExportModalOpen(false);
    let shareUrl = '';
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
      const url = new URL(window.location.href);
      url.searchParams.set('plan', plan.plan_id);
      url.searchParams.set('tab', 'plan');
      shareUrl = url.toString();
    } else {
      shareUrl = `chefmenu://plan?plan=${plan.plan_id}`;
    }
    try {
      await Clipboard.setStringAsync(shareUrl);
      showTempStatus(
        tx(
          'Enlace directo a tu dieta copiado. Ábrelo desde cualquier dispositivo.',
          'Direct link to your meal plan copied. Open it on any device.'
        )
      );
    } catch {
      setError(tx('No se pudo copiar el enlace.', 'Could not copy the link.'));
    }
  };

  return (
    <View style={styles.root}>
      {/* M3 Top App Bar */}
      <View style={styles.topAppBar}>
        <View style={styles.topBrandRow}>
          <View style={styles.topBrandLeft}>
            <AppLogo size={36} />
            <View style={styles.topTitleCol}>
              <Text style={styles.pageTitle} numberOfLines={1}>
                {tx('Tu Plan', 'Your Plan')} · [{activeCountry.country_code}] {tCountry(countryName)}
              </Text>
            </View>
          </View>
          {plan.tips.length > 0 ? (
            <Pressable
              onPress={() => setTipsModalOpen(true)}
              style={({ pressed }) => [styles.tipsCircleBtn, pressed && { opacity: 0.85 }]}
              accessibilityLabel={tx('Ver consejos', 'View tips')}
            >
              <Text style={styles.tipsCircleText}>i</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.topActions}>
          <Pressable
            onPress={() => setSavedModalOpen(true)}
            style={({ pressed }) => [styles.exportTopBtn, pressed && { opacity: 0.8 }]}
            accessibilityLabel={tx('Guardar o cargar dieta', 'Save or load diet')}
          >
            <Ionicons name="bookmark-outline" size={16} color={colors.primary} />
            <Text style={styles.newWeekTopBtnText}>{tx('Guardar', 'Save')}</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setExportScope('full');
              setExportModalOpen(true);
            }}
            style={({ pressed }) => [styles.exportTopBtn, pressed && { opacity: 0.8 }]}
            accessibilityLabel={tx('Exportar o compartir dieta', 'Export or share plan')}
          >
            <Ionicons name="share-outline" size={16} color={colors.primary} />
            <Text style={styles.newWeekTopBtnText}>{tx('Exportar', 'Export')}</Text>
          </Pressable>
          <Pressable
            onPress={() => setNewWeekModalOpen(true)}
            style={({ pressed }) => [styles.newWeekTopBtn, pressed && { opacity: 0.8 }]}
            accessibilityLabel={tx('Nueva semana o reiniciar', 'New week or reset')}
          >
            <Ionicons name="refresh-outline" size={15} color={colors.primary} />
            <Text style={styles.newWeekTopBtnText}>{tx('Nueva', 'New')}</Text>
          </Pressable>
          <Pressable
            onPress={onOpenOnboarding}
            style={({ pressed }) => [styles.editBtn, pressed && { opacity: 0.8 }]}
          >
            <Ionicons name="options-outline" size={16} color={colors.onSecondaryContainer} />
            <Text style={styles.editBtnText}>{tx('Editar', 'Edit')}</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {statusMessage ? (
          <View style={styles.infoBanner}>
            <Ionicons name="checkmark-circle" size={18} color={colors.primary} />
            <Text style={styles.infoBannerText}>{statusMessage}</Text>
          </View>
        ) : null}

        {error ? <ErrorBanner message={error} onDismiss={() => setError(null)} /> : null}

        {/* Expressive M3 Tonal Budget Hero Card (primaryContainer) */}
        <View style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View style={styles.heroStoreGroup}>
              <StoreBadge
                storeId={plan.selected_store}
                storeName={plan.selected_store_name}
                showFullName
              />
              <FreshnessBadge source={plan.shopping_list.price_freshness} />
            </View>
            <Pressable
              onPress={onGoToComparator}
              style={({ pressed }) => [styles.compareChip, pressed && { opacity: 0.8 }]}
            >
              <Text style={styles.compareChipText}>{tx('Comparar', 'Compare')}</Text>
              <Ionicons
                name="chevron-forward"
                size={14}
                color={colors.onPrimaryContainer}
              />
            </Pressable>
          </View>

          <View style={styles.budgetMainRow}>
            <View>
              <Text style={styles.budgetLabel}>{tx('Coste estimado cesta', 'Estimated basket')}</Text>
              <View style={styles.priceLine}>
                <Text style={styles.priceBig}>
                  {formatEur(plan.estimated_total_eur, currencySymbol)}
                </Text>
                <Text style={styles.priceOf}>
                  / {formatEur(plan.budget_eur, currencySymbol)}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.statusBadge,
                plan.within_budget ? styles.statusBadgeOk : styles.statusBadgeWarn,
              ]}
            >
              <Ionicons
                name={plan.within_budget ? 'checkmark-circle' : 'alert-circle'}
                size={14}
                color={
                  plan.within_budget ? colors.onPrimary : colors.onTertiaryContainer
                }
              />
              <Text
                style={[
                  styles.statusBadgeText,
                  !plan.within_budget && styles.statusBadgeTextWarn,
                ]}
              >
                {plan.within_budget ? tx('En presupuesto', 'Within budget') : tx('Ajustar', 'Over budget')}
              </Text>
            </View>
          </View>

          <ProgressBar
            progress={plan.budget_utilization_pct}
            color={budgetBarColor}
            trackColor="rgba(0, 32, 28, 0.14)"
            height={8}
          />

          <View style={styles.metricsStrip}>
            <View style={styles.metricItem}>
              <Text style={styles.metricVal}>
                {formatEur(plan.cost_per_person_day_eur, currencySymbol)}
              </Text>
              <Text style={styles.metricKey}>{currencySymbol}/{tx('pers./día', 'person/day')}</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricItem}>
              <Text style={styles.metricVal}>
                {plan.nutrition_summary.avg_kcal_per_person_day}
              </Text>
              <Text style={styles.metricKey}>{tx('kcal/día', 'kcal/day')}</Text>
            </View>
            <View style={styles.metricDivider} />
            <View style={styles.metricItem}>
              <Text style={styles.metricVal}>
                {plan.nutrition_summary.avg_protein_g}g /{' '}
                {plan.nutrition_summary.avg_carbs_g}g /{' '}
                {plan.nutrition_summary.avg_fat_g}g
              </Text>
              <Text style={styles.metricKey}>{tx('P / C / G', 'P / C / F')}</Text>
            </View>
          </View>
        </View>

        {/* M3 Filter Chip Week Switcher (Monthly plans) */}
        {totalWeeks > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.weekRow}
          >
            {Array.from({ length: totalWeeks }, (_, i) => i + 1).map((weekNum) => {
              const active = selectedWeek === weekNum;
              return (
                <Pressable
                  key={weekNum}
                  onPress={() => handleSelectWeek(weekNum)}
                  style={[styles.weekChip, active && styles.weekChipActive]}
                >
                  {active ? (
                    <Ionicons
                      name="checkmark"
                      size={14}
                      color={colors.onSecondaryContainer}
                    />
                  ) : null}
                  <Text
                    style={[styles.weekChipText, active && styles.weekChipTextActive]}
                  >
                    {tx(`Semana ${weekNum}`, `Week ${weekNum}`)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* M3 Day Selector Chips (2-row grid so all days are visible at once) */}
        <View style={styles.dayGrid}>
          {weekDays.map((day) => {
            const active = activeDay?.day_number === day.day_number;
            const shortDay = tDayName(day.day_name).slice(0, 3);
            return (
              <Pressable
                key={day.day_number}
                onPress={() => setSelectedDayNumber(day.day_number)}
                style={[styles.dayChip, styles.dayChipGrid, active && styles.dayChipActive]}
              >
                <Text style={[styles.dayChipName, active && styles.dayChipNameActive]}>
                  {shortDay}
                </Text>
                <Text style={[styles.dayChipNum, active && styles.dayChipNumActive]}>
                  D{day.day_number}
                </Text>
                <Text style={[styles.dayChipCost, active && styles.dayChipCostActive]}>
                  {formatEur(day.total_cost_eur, currencySymbol)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Active Day Header */}
        {activeDay ? (
          <View style={styles.daySummaryRow}>
            <View>
              <Text style={styles.dayHeading}>
                {tDayName(activeDay.day_name)} · {tx(`Día ${activeDay.day_number}`, `Day ${activeDay.day_number}`)}
              </Text>
              <Text style={styles.dayMeta}>
                {activeDay.kcal_per_person} {tx('kcal/pers.', 'kcal/person')} ·{' '}
                {formatEur(activeDay.total_cost_eur, currencySymbol)}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                setExportScope('day');
                setExportModalOpen(true);
              }}
              style={({ pressed }) => [styles.exportDayPill, pressed && { opacity: 0.82 }]}
            >
              <Ionicons name="share-outline" size={14} color={colors.primary} />
              <Text style={styles.exportDayPillText}>{tx('Exportar día', 'Export day')}</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Elevated M3 Meal Cards */}
        <View style={styles.mealsList}>
          {activeDay?.meals.map((meal) => {
            const key = `${activeDay.day_number}:${meal.slot}`;
            const isSwapping = swappingKey === key;
            return (
              <Pressable
                key={`${meal.slot}-${meal.recipe_id}`}
                onPress={() =>
                  setActiveModalMeal({ dayNumber: activeDay.day_number, meal })
                }
                style={({ pressed }) => [
                  styles.mealCard,
                  pressed && { transform: [{ scale: 0.992 }] },
                ]}
              >
                <View style={styles.mealTopRow}>
                  <View style={styles.slotBadge}>
                    <Ionicons
                      name={SLOT_ICONS[meal.slot]}
                      size={14}
                      color={colors.onSecondaryContainer}
                    />
                    <Text style={styles.slotLabel}>{tSlotLabel(meal.slot, meal.slot_label)}</Text>
                  </View>
                  <View style={styles.mealMetaRight}>
                    {meal.servings !== plan.request.people ? (
                      <View style={styles.timeBadge}>
                        <Ionicons
                          name="person-outline"
                          size={12}
                          color={colors.primary}
                        />
                        <Text style={[styles.timeText, { color: colors.primary }]}>
                          {meal.servings} {tx('pers.', 'serv.')}
                        </Text>
                      </View>
                    ) : null}
                    <View style={styles.timeBadge}>
                      <Ionicons
                        name="time-outline"
                        size={13}
                        color={colors.onSurfaceVariant}
                      />
                      <Text style={styles.timeText}>{meal.prep_minutes} min</Text>
                    </View>
                    <Text style={styles.mealPrice}>
                      {formatEur(meal.estimated_cost_eur, currencySymbol)}
                    </Text>
                  </View>
                </View>

                <View style={styles.methodRow}>
                  {getCookingMethodBadges(meal.cooking_methods, isEn).map((method) => (
                    <View
                      key={method.id}
                      style={[
                        styles.methodBadge,
                        method.isAirfryer && styles.methodBadgeAirfryer,
                      ]}
                    >
                      <Ionicons
                        name={method.icon as keyof typeof Ionicons.glyphMap}
                        size={12}
                        color={method.isAirfryer ? colors.onPrimaryContainer : colors.onSurfaceVariant}
                      />
                      <Text
                        style={[
                          styles.methodBadgeText,
                          method.isAirfryer && styles.methodBadgeTextAirfryer,
                        ]}
                      >
                        {method.label}
                      </Text>
                    </View>
                  ))}
                </View>

                <Text style={styles.mealTitle}>
                  {isEn && meal.title_en ? meal.title_en : meal.title}
                </Text>

                <View style={styles.macroRow}>
                  <MacroPill
                    label="Kcal"
                    value={meal.kcal_per_serving}
                    variant="kcal"
                    compact
                  />
                  <MacroPill
                    label="P"
                    value={`${meal.protein_g}g`}
                    variant="protein"
                    compact
                  />
                  <MacroPill
                    label="C"
                    value={`${meal.carbs_g}g`}
                    variant="carbs"
                    compact
                  />
                  <MacroPill
                    label={tx('G', 'F')}
                    value={`${meal.fat_g}g`}
                    variant="fat"
                    compact
                  />
                </View>

                <View style={styles.mealFooter}>
                  <View style={styles.recipeLink}>
                    <Ionicons name="book-outline" size={15} color={colors.primary} />
                    <Text style={styles.recipeLinkText}>
                      {tx(`Ver receta (${meal.ingredients.length} ingr.)`, `View recipe (${meal.ingredients.length} ingr.)`)}
                    </Text>
                  </View>

                  <View style={styles.mealFooterActions}>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        setMoveModalMeal({ dayNumber: activeDay.day_number, meal });
                      }}
                      style={({ pressed }) => [
                        styles.consumedBtn,
                        pressed && { opacity: 0.8 },
                      ]}
                    >
                      <Ionicons
                        name="swap-horizontal-outline"
                        size={14}
                        color={colors.onSecondaryContainer}
                      />
                      <Text style={styles.consumedBtnText}>
                        {tx('Mover', 'Move')}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        toggleConsumedMeal(activeDay.day_number, meal.slot);
                      }}
                      style={({ pressed }) => [
                        styles.consumedBtn,
                        consumedKeys.includes(`${activeDay.day_number}:${meal.slot}`) &&
                          styles.consumedBtnActive,
                        pressed && { opacity: 0.8 },
                      ]}
                    >
                      <Ionicons
                        name={
                          consumedKeys.includes(`${activeDay.day_number}:${meal.slot}`)
                            ? 'checkmark-circle'
                            : 'checkmark-circle-outline'
                        }
                        size={14}
                        color={
                          consumedKeys.includes(`${activeDay.day_number}:${meal.slot}`)
                            ? colors.onPrimary
                            : colors.onSecondaryContainer
                        }
                      />
                      <Text
                        style={[
                          styles.consumedBtnText,
                          consumedKeys.includes(`${activeDay.day_number}:${meal.slot}`) &&
                            styles.consumedBtnTextActive,
                        ]}
                      >
                        {consumedKeys.includes(`${activeDay.day_number}:${meal.slot}`)
                          ? tx('Comido', 'Eaten')
                          : tx('Consumido', 'Mark eaten')}
                      </Text>
                    </Pressable>

                    {/* M3 Filled Tonal Pill Button */}
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        handleSwapMeal(activeDay.day_number, meal.slot);
                      }}
                      disabled={isSwapping}
                      style={({ pressed }) => [
                        styles.swapBtn,
                        pressed && { opacity: 0.8 },
                      ]}
                    >
                    {isSwapping ? (
                      <ActivityIndicator size="small" color={colors.onSecondaryContainer} />
                    ) : (
                      <Ionicons
                        name="shuffle"
                        size={14}
                        color={colors.onSecondaryContainer}
                      />
                    )}
                    <Text style={styles.swapBtnText}>
                      {isSwapping ? tx('Cambiando...', 'Swapping...') : tx('Cambiar', 'Swap')}
                    </Text>
                  </Pressable>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>

        {/* M3 Tonal Card: End of Week / Restart */}
        <View style={styles.newWeekCard}>
          <View style={styles.newWeekCardHeader}>
            <View style={styles.newWeekIconCircle}>
              <Ionicons name="calendar-outline" size={20} color={colors.onPrimaryContainer} />
            </View>
            <View style={styles.newWeekCopy}>
              <Text style={styles.newWeekTitle}>
                {tx('¿Terminaste esta semana?', 'Finished this week?')}
              </Text>
              <Text style={styles.newWeekSubtitle}>
                {tx(
                  'Crea una semana nueva con recetas diferentes o reinicia el cuestionario.',
                  'Generate a new week with fresh recipes or update your preferences.'
                )}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => setNewWeekModalOpen(true)}
            style={({ pressed }) => [
              styles.newWeekCardBtn,
              pressed && { opacity: 0.88 },
            ]}
          >
            <Ionicons name="refresh-outline" size={17} color={colors.onPrimary} />
            <Text style={styles.newWeekCardBtnText}>
              {tx('Reiniciar y crear semana nueva', 'Generate new week')}
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* M3 Modal Bottom Sheet: New Week or Restart */}
      <Modal
        visible={newWeekModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => !creatingNewWeek && setNewWeekModalOpen(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => !creatingNewWeek && setNewWeekModalOpen(false)}
            accessibilityLabel="Cerrar fondo"
          />
          <View style={[styles.modalSheet, { maxHeight: sheetMaxHeight }]}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleCol}>
                <Text style={styles.modalTitle}>
                  {tx('Nueva semana o reiniciar', 'New week or reset')}
                </Text>
                <Text style={styles.modalSubtitle}>
                  {tx('Elige cómo quieres continuar con tu menú', 'Choose how you want to continue')}
                </Text>
              </View>
              <Pressable
                onPress={() => !creatingNewWeek && setNewWeekModalOpen(false)}
                style={styles.modalCloseBtn}
                accessibilityLabel={tx('Cerrar', 'Close')}
              >
                <Ionicons name="close" size={20} color={colors.onSurfaceVariant} />
              </Pressable>
            </View>

            <ScrollView
              style={[styles.sheetScroll, { maxHeight: scrollMaxHeight }]}
              contentContainerStyle={styles.sheetScrollContent}
              nestedScrollEnabled={true}
              showsVerticalScrollIndicator={true}
              keyboardShouldPersistTaps="handled"
            >
              <Pressable
                onPress={handleCreateNewWeek}
                disabled={creatingNewWeek}
                style={({ pressed }) => [
                  styles.sheetOptionPrimary,
                  pressed && { opacity: 0.9 },
                  creatingNewWeek && { opacity: 0.75 },
                ]}
              >
                <View style={styles.sheetOptionIconPrimary}>
                  {creatingNewWeek ? (
                    <ActivityIndicator size="small" color={colors.onPrimary} />
                  ) : (
                    <Ionicons name="sparkles-outline" size={20} color={colors.onPrimary} />
                  )}
                </View>
                <View style={styles.sheetOptionBody}>
                  <Text style={styles.sheetOptionTitle}>
                    {creatingNewWeek
                      ? tx('Creando nueva semana...', 'Creating new week...')
                      : tx('Crear semana nueva (misma dieta)', 'Generate new week (same diet)')}
                  </Text>
                  <Text style={styles.sheetOptionDesc}>
                    {tx(
                      'Genera recetas distintas manteniendo tu dieta, presupuesto y lista limpia.',
                      'Generate fresh recipes keeping your diet, budget, and a clean list.'
                    )}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.onPrimaryContainer}
                />
              </Pressable>

              <Pressable
                onPress={() => {
                  setNewWeekModalOpen(false);
                  onOpenOnboarding();
                }}
                disabled={creatingNewWeek}
                style={({ pressed }) => [
                  styles.sheetOptionSecondary,
                  pressed && { opacity: 0.88 },
                ]}
              >
                <View style={styles.sheetOptionIconSecondary}>
                  <Ionicons
                    name="options-outline"
                    size={20}
                    color={colors.onSecondaryContainer}
                  />
                </View>
                <View style={styles.sheetOptionBody}>
                  <Text style={styles.sheetOptionTitle}>
                    {tx(
                      'Reiniciar cuestionario (cambiar país/dieta/presupuesto)',
                      'Restart questionnaire (change country/diet/budget)'
                    )}
                  </Text>
                  <Text style={styles.sheetOptionDesc}>
                    {tx(
                      'Modifica país, personas, estilos de dieta, alergias o presupuesto.',
                      'Update country, people, diet styles, allergies, or budget.'
                    )}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.onSurfaceVariant}
                />
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* M3 Modal Bottom Sheet: Export / Share Diet (Full or By Day) */}
      <Modal
        visible={exportModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setExportModalOpen(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setExportModalOpen(false)}
            accessibilityLabel="Cerrar fondo"
          />
          <View style={[styles.modalSheet, { maxHeight: sheetMaxHeight }]}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleCol}>
                <Text style={styles.modalTitle}>Exportar o compartir dieta</Text>
                <Text style={styles.modalSubtitle}>
                  {exportScope === 'day' && activeDay
                    ? `${activeDay.day_name} · Día ${activeDay.day_number} (${activeDay.meals.length} platos)`
                    : `Dieta completa · ${plan.period_days} días · ${dietTypesList.join(' + ')}`}
                </Text>
              </View>
              <Pressable
                onPress={() => setExportModalOpen(false)}
                style={styles.modalCloseBtn}
                accessibilityLabel="Cerrar"
              >
                <Ionicons name="close" size={20} color={colors.onSurfaceVariant} />
              </Pressable>
            </View>

            {/* M3 Segmented Control: Dieta completa vs Solo este día */}
            <View style={styles.exportScopeRow}>
              <Pressable
                onPress={() => setExportScope('full')}
                style={[
                  styles.exportScopeBtn,
                  styles.exportScopeDivider,
                  exportScope === 'full' && styles.exportScopeBtnActive,
                ]}
              >
                {exportScope === 'full' ? (
                  <Ionicons name="checkmark" size={15} color={colors.onSecondaryContainer} />
                ) : null}
                <Text
                  style={[
                    styles.exportScopeText,
                    exportScope === 'full' && styles.exportScopeTextActive,
                  ]}
                >
                  Dieta completa ({plan.period_days}d)
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setExportScope('day')}
                style={[
                  styles.exportScopeBtn,
                  exportScope === 'day' && styles.exportScopeBtnActive,
                ]}
              >
                {exportScope === 'day' ? (
                  <Ionicons name="checkmark" size={15} color={colors.onSecondaryContainer} />
                ) : null}
                <Text
                  style={[
                    styles.exportScopeText,
                    exportScope === 'day' && styles.exportScopeTextActive,
                  ]}
                >
                  Solo Día {activeDay?.day_number ?? 1} ({activeDay?.day_name ?? ''})
                </Text>
              </Pressable>
            </View>

            {/* Quick day picker when "Solo Día" is selected */}
            {exportScope === 'day' && plan.days.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.exportDaysPicker}
              >
                {plan.days.map((d) => {
                  const selected = activeDay?.day_number === d.day_number;
                  return (
                    <Pressable
                      key={`exp-day-${d.day_number}`}
                      onPress={() => {
                        setSelectedWeek(d.week_number || 1);
                        setSelectedDayNumber(d.day_number);
                      }}
                      style={[
                        styles.exportDayChip,
                        selected && styles.exportDayChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.exportDayChipText,
                          selected && styles.exportDayChipTextActive,
                        ]}
                      >
                        D{d.day_number} · {d.day_name.slice(0, 3)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            <ScrollView
              style={[styles.sheetScroll, { maxHeight: scrollMaxHeight }]}
              contentContainerStyle={styles.sheetScrollContent}
              nestedScrollEnabled={true}
              showsVerticalScrollIndicator={true}
            >
              {previousLeftovers.length > 0 ? (
                <View style={styles.statsCardBox}>
                  <Text style={styles.statsSectionTitle}>
                    {tx('Sobras de esta semana (toca para quitar o poner)', 'Leftovers from this week (tap to toggle)')}
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                    {previousLeftovers.map((item) => {
                      const active = selectedLeftoverIds.includes(item.id);
                      return (
                        <Pressable
                          key={item.id}
                          onPress={() =>
                            setSelectedLeftoverIds((prev) =>
                              prev.includes(item.id)
                                ? prev.filter((id) => id !== item.id)
                                : [...prev, item.id]
                            )
                          }
                          style={[
                            styles.consumedBtn,
                            active && styles.consumedBtnActive,
                          ]}
                        >
                          <Ionicons
                            name={active ? 'checkmark' : 'add'}
                            size={13}
                            color={active ? colors.onPrimary : colors.onSecondaryContainer}
                          />
                          <Text
                            style={[
                              styles.consumedBtnText,
                              active && styles.consumedBtnTextActive,
                            ]}
                          >
                            {item.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              <Pressable onPress={handleCopyDietText} style={styles.sheetOptionSecondary}>
                <View style={[styles.sheetOptionIconSecondary, { backgroundColor: colors.primaryContainer }]}>
                  <Ionicons name="copy-outline" size={20} color={colors.onPrimaryContainer} />
                </View>
                <View style={styles.sheetOptionBody}>
                  <Text style={styles.sheetOptionTitle}>Copiar texto completo</Text>
                  <Text style={styles.sheetOptionDesc}>
                    Menú con calorías, ingredientes con medidas y pasos de cocina
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceVariant} />
              </Pressable>

              <Pressable onPress={handleShareDiet} style={styles.sheetOptionSecondary}>
                <View style={[styles.sheetOptionIconSecondary, { backgroundColor: '#DCFCE7' }]}>
                  <Ionicons name="logo-whatsapp" size={20} color="#15803D" />
                </View>
                <View style={styles.sheetOptionBody}>
                  <Text style={styles.sheetOptionTitle}>Compartir por WhatsApp / App</Text>
                  <Text style={styles.sheetOptionDesc}>
                    Envía el menú completo o el de hoy a tu móvil o familia
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceVariant} />
              </Pressable>

              <Pressable onPress={handleDownloadDietPdf} style={styles.sheetOptionSecondary}>
                <View style={[styles.sheetOptionIconSecondary, { backgroundColor: '#FEE2E2' }]}>
                  <Ionicons name="document-text-outline" size={20} color="#B91C1C" />
                </View>
                <View style={styles.sheetOptionBody}>
                  <Text style={styles.sheetOptionTitle}>Descargar guía de dieta (PDF)</Text>
                  <Text style={styles.sheetOptionDesc}>
                    Documento PDF maquetado con menús, medidas y pasos de cocina
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceVariant} />
              </Pressable>

              <Pressable onPress={handleDownloadDietCsv} style={styles.sheetOptionSecondary}>
                <View style={[styles.sheetOptionIconSecondary, { backgroundColor: '#EDE9FE' }]}>
                  <Ionicons name="grid-outline" size={20} color="#6D28D9" />
                </View>
                <View style={styles.sheetOptionBody}>
                  <Text style={styles.sheetOptionTitle}>Descargar Excel / Google Sheets (.csv)</Text>
                  <Text style={styles.sheetOptionDesc}>
                    Tabla organizada por día, turno, macros, ingredientes y pasos
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceVariant} />
              </Pressable>

              <Pressable onPress={handleCopyPlanLink} style={styles.sheetOptionSecondary}>
                <View style={styles.sheetOptionIconSecondary}>
                  <Ionicons name="link-outline" size={20} color={colors.onSecondaryContainer} />
                </View>
                <View style={styles.sheetOptionBody}>
                  <Text style={styles.sheetOptionTitle}>Copiar enlace directo</Text>
                  <Text style={styles.sheetOptionDesc}>
                    Abre esta misma dieta en cualquier navegador o dispositivo
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceVariant} />
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={savedModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setSavedModalOpen(false)}
      >
        <View style={styles.modalRoot}>
          <View style={[styles.modalSheet, { maxHeight: sheetMaxHeight }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {tx('Dietas guardadas', 'Saved diets')}
              </Text>
              <Pressable onPress={() => setSavedModalOpen(false)} style={styles.modalCloseBtn}>
                <Ionicons name="close" size={20} color={colors.onSurfaceVariant} />
              </Pressable>
            </View>
            <View style={styles.saveInputRow}>
              <TextInput
                style={styles.saveInput}
                value={saveDietName}
                onChangeText={setSaveDietName}
                placeholder={tx('Nombre para esta dieta (opcional)...', 'Name for this diet (optional)...')}
                placeholderTextColor={colors.textMuted}
              />
              <Pressable onPress={handleSaveCurrentDiet} style={styles.saveActionBtn}>
                <Ionicons name="bookmark" size={16} color={colors.onPrimary} />
                <Text style={styles.saveActionBtnText}>{tx('Guardar', 'Save')}</Text>
              </Pressable>
            </View>
            <ScrollView style={{ marginTop: spacing.md }} contentContainerStyle={{ gap: 8 }}>
              {savedDiets.length === 0 ? (
                <Text style={styles.modalSubtitle}>
                  {tx(
                    'Aún no tienes dietas guardadas. Guarda la actual para recuperarla cuando quieras.',
                    'No saved diets yet. Save the current one to restore it anytime.'
                  )}
                </Text>
              ) : (
                savedDiets.map((entry) => (
                  <View key={entry.id} style={styles.savedItemRow}>
                    <Pressable
                      onPress={() => {
                        onPlanUpdated(entry.plan);
                        setSavedModalOpen(false);
                        setSelectedWeek(1);
                        setSelectedDayNumber(entry.plan.days[0]?.day_number ?? 1);
                      }}
                      style={{ flex: 1 }}
                    >
                      <Text style={styles.sheetOptionTitle}>{entry.name}</Text>
                      <Text style={styles.sheetOptionDesc}>
                        {entry.plan.selected_store_name} · {formatEur(entry.plan.estimated_total_eur, entry.plan.currency_symbol ?? '€')} · {entry.savedAt.slice(0, 10)}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handleDeleteSavedDiet(entry.id)}
                      style={styles.deleteSavedBtn}
                    >
                      <Ionicons name="trash-outline" size={17} color={colors.tertiary} />
                    </Pressable>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={statsModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setStatsModalOpen(false)}
      >
        <View style={styles.modalRoot}>
          <View style={[styles.modalSheet, { maxHeight: sheetMaxHeight }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {tx('Estadística de Macros', 'Macro Statistics')}
              </Text>
              <Pressable onPress={() => setStatsModalOpen(false)} style={styles.modalCloseBtn}>
                <Ionicons name="close" size={20} color={colors.onSurfaceVariant} />
              </Pressable>
            </View>
            <ScrollView style={{ marginTop: spacing.sm }} contentContainerStyle={{ gap: 12 }}>
              <View style={styles.statsCardBox}>
                <Text style={styles.statsSectionTitle}>
                  {tx('Dieta actual (promedio/día y total)', 'Current diet (daily avg & total)')}
                </Text>
                <Text style={styles.statsLine}>
                  {tx('Promedio diario:', 'Daily avg:')} {plan.nutrition_summary.avg_kcal_per_person_day} kcal · P {plan.nutrition_summary.avg_protein_g}g ({macroStats.planPctP}%) · C {plan.nutrition_summary.avg_carbs_g}g ({macroStats.planPctC}%) · G {plan.nutrition_summary.avg_fat_g}g ({macroStats.planPctF}%)
                </Text>
                <Text style={styles.statsLineMuted}>
                  {tx('Total del plan:', 'Plan total:')} {macroStats.planKcal} kcal · P {macroStats.planP}g · C {macroStats.planC}g · G {macroStats.planF}g
                </Text>
                <Text style={styles.statsLineMuted}>
                  {tx('Referencia OMS: 10-15% proteína · 45-65% hidratos · ≤30% grasas', 'WHO reference: 10-15% protein · 45-65% carbs · ≤30% fat')}
                </Text>
              </View>

              <View style={styles.statsCardBox}>
                <Text style={styles.statsSectionTitle}>
                  {tx(`Consumido (${macroStats.consumedCount}/${macroStats.totalMeals} comidas · ${macroStats.completionPct}%)`, `Consumed (${macroStats.consumedCount}/${macroStats.totalMeals} meals · ${macroStats.completionPct}%)`)}
                </Text>
                <ProgressBar
                  progress={macroStats.completionPct}
                  color={colors.primary}
                  trackColor={colors.surfaceContainer}
                  height={8}
                />
                <Text style={styles.statsLine}>
                  {macroStats.consumedKcal} / {macroStats.planKcal} kcal · P {macroStats.consumedP}g ({macroStats.consumedPctP}%) · C {macroStats.consumedC}g ({macroStats.consumedPctC}%) · G {macroStats.consumedF}g ({macroStats.consumedPctF}%)
                </Text>
                {macroStats.consumedCount > 0 ? (
                  <Pressable
                    onPress={() => {
                      setLocalConsumedKeys([]);
                      saveConsumedMeals(plan.plan_id, []);
                    }}
                    style={styles.resetConsumedBtn}
                  >
                    <Text style={styles.resetConsumedBtnText}>
                      {tx('Reiniciar comidas consumidas', 'Reset consumed meals')}
                    </Text>
                  </Pressable>
                ) : (
                  <Text style={styles.statsLineMuted}>
                    {tx('Marca "Consumido" en cada comida para ver tu progreso real.', 'Tap "Mark eaten" on meals to track your real intake.')}
                  </Text>
                )}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={tipsModalOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setTipsModalOpen(false)}
      >
        <View style={styles.modalRoot}>
          <View style={[styles.modalSheet, { maxHeight: sheetMaxHeight }]}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={styles.tipsCircleBtn}>
                  <Text style={styles.tipsCircleText}>i</Text>
                </View>
                <Text style={styles.modalTitle}>
                  {tx(`Consejos en ${countryName}`, `Tips in ${tCountry(countryName)}`)}
                </Text>
              </View>
              <Pressable onPress={() => setTipsModalOpen(false)} style={styles.modalCloseBtn}>
                <Ionicons name="close" size={20} color={colors.onSurfaceVariant} />
              </Pressable>
            </View>
            <ScrollView style={{ marginTop: spacing.sm }} contentContainerStyle={{ gap: 10 }}>
              {plan.tips.map((tip, idx) => (
                <View key={idx} style={styles.statsCardBox}>
                  <Text style={styles.tipItem}>
                    • {isEn ? (plan.tips_en?.[idx] ?? translateTipFallbackEn(tip)) : tip}
                  </Text>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={moveModalMeal !== null}
        animationType="slide"
        transparent
        onRequestClose={() => !movingMeal && setMoveModalMeal(null)}
      >
        <View style={styles.modalRoot}>
          <View style={[styles.modalSheet, { maxHeight: sheetMaxHeight }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {tx('Cambiar comida de día', 'Swap meal with another day')}
              </Text>
              <Pressable
                onPress={() => !movingMeal && setMoveModalMeal(null)}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={20} color={colors.onSurfaceVariant} />
              </Pressable>
            </View>
            {moveModalMeal ? (
              <Text style={styles.modalSubtitle}>
                {tx(
                  `Elige con qué día quieres intercambiar "${moveModalMeal.meal.title}":`,
                  `Choose which day to swap "${moveModalMeal.meal.title_en || moveModalMeal.meal.title}" with:`
                )}
              </Text>
            ) : null}
            <ScrollView style={{ marginTop: spacing.sm }} contentContainerStyle={{ gap: 8 }}>
              {moveModalMeal
                ? plan.days
                    .filter((d) => d.day_number !== moveModalMeal.dayNumber)
                    .map((d) => {
                      const targetMeal = d.meals.find((m) => m.slot === moveModalMeal.meal.slot);
                      if (!targetMeal) return null;
                      return (
                        <Pressable
                          key={d.day_number}
                          onPress={() => handleMoveMealToDay(d.day_number)}
                          disabled={movingMeal}
                          style={styles.savedItemRow}
                        >
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text style={styles.sheetOptionTitle}>
                              {tDayName(d.day_name)} · {tx(`Día ${d.day_number}`, `Day ${d.day_number}`)}
                            </Text>
                            <Text style={styles.sheetOptionDesc} numberOfLines={2}>
                              {isEn && targetMeal.title_en ? targetMeal.title_en : targetMeal.title}
                            </Text>
                          </View>
                          {movingMeal ? (
                            <ActivityIndicator size="small" color={colors.primary} />
                          ) : (
                            <Ionicons name="swap-horizontal" size={18} color={colors.primary} />
                          )}
                        </Pressable>
                      );
                    })
                : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <RecipeModal
        meal={activeModalMeal?.meal ?? null}
        visible={activeModalMeal !== null}
        onClose={() => setActiveModalMeal(null)}
        currencySymbol={currencySymbol}
        swapping={
          activeModalMeal
            ? swappingKey ===
              `${activeModalMeal.dayNumber}:${activeModalMeal.meal.slot}`
            : false
        }
        onSwapMeal={
          activeModalMeal
            ? () =>
                handleSwapMeal(
                  activeModalMeal.dayNumber,
                  activeModalMeal.meal.slot
                )
            : undefined
        }
      />
    </View>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topAppBar: {
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    backgroundColor: colors.background,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  topBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  topBrandLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
    minWidth: 0,
  },
  topTitleCol: {
    flex: 1,
    minWidth: 0,
  },
  pageTitle: {
    ...typography.titleLarge,
    fontSize: 19,
    lineHeight: 23,
    color: colors.onSurface,
  },
  pageSubtitle: {
    ...typography.labelMedium,
    color: colors.onSurfaceVariant,
    textTransform: 'capitalize',
    marginTop: 1,
    letterSpacing: 0.1,
  },
  topActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  newWeekTopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingHorizontal: 10,
    height: 34,
    borderRadius: radius.full,
  },
  newWeekTopBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.secondaryContainer,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: radius.full,
  },
  editBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSecondaryContainer,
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
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  dietSummaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  dietSummaryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.secondaryContainer,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  dietSummaryChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onSecondaryContainer,
  },
  dietOptionChip: {
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  dietOptionChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: 110,
    gap: spacing.md,
  },
  heroCard: {
    backgroundColor: colors.primaryContainer,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.level1,
  },
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  heroStoreGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  compareChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: isDark ? 'rgba(0, 0, 0, 0.24)' : 'rgba(0, 106, 96, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  compareChipText: {
    color: colors.onPrimaryContainer,
    fontSize: 12,
    fontWeight: '700',
  },
  budgetMainRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  budgetLabel: {
    color: colors.onPrimaryContainer,
    opacity: 0.78,
    fontSize: 12,
    fontWeight: '600',
  },
  priceLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 2,
  },
  priceBig: {
    ...typography.displaySmall,
    fontSize: 32,
    lineHeight: 38,
    color: colors.onPrimaryContainer,
  },
  priceOf: {
    color: colors.onPrimaryContainer,
    opacity: 0.72,
    fontSize: 14,
    fontWeight: '600',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  statusBadgeOk: {
    backgroundColor: colors.primary,
  },
  statusBadgeWarn: {
    backgroundColor: colors.tertiaryContainer,
  },
  statusBadgeText: {
    color: colors.onPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
  statusBadgeTextWarn: {
    color: colors.onTertiaryContainer,
  },
  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: isDark ? 'rgba(0, 0, 0, 0.28)' : 'rgba(255, 255, 255, 0.56)',
    borderRadius: radius.lg,
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
  },
  metricItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  metricVal: {
    color: colors.onPrimaryContainer,
    fontSize: 13,
    fontWeight: '700',
  },
  metricKey: {
    color: colors.onPrimaryContainer,
    opacity: 0.7,
    fontSize: 10,
    fontWeight: '600',
  },
  metricDivider: {
    width: 1,
    height: 24,
    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(0, 32, 28, 0.14)',
  },
  tipsBanner: {
    backgroundColor: colors.tertiaryContainer,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 4,
  },
  tipsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  tipsTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onTertiaryContainer,
  },
  tipItem: {
    fontSize: 12,
    color: colors.onTertiaryContainer,
    opacity: 0.88,
    lineHeight: 18,
  },
  weekRow: {
    gap: spacing.sm,
    paddingVertical: 2,
  },
  weekChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  weekChipActive: {
    backgroundColor: colors.secondaryContainer,
    borderColor: colors.secondaryContainer,
  },
  weekChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  weekChipTextActive: {
    color: colors.onSecondaryContainer,
    fontWeight: '700',
  },
  dayRow: {
    gap: spacing.sm,
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  dayChip: {
    width: 64,
    paddingVertical: 10,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    gap: 2,
  },
  dayChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
    ...shadows.level1,
  },
  dayChipName: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onSurface,
  },
  dayChipNameActive: {
    color: colors.onPrimary,
  },
  dayChipNum: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  dayChipNumActive: {
    color: colors.primaryContainer,
  },
  dayChipCost: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
    marginTop: 1,
  },
  dayChipCostActive: {
    color: colors.primaryContainer,
  },
  daySummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  dayHeading: {
    ...typography.titleMedium,
    fontWeight: '700',
    color: colors.onSurface,
  },
  dayMeta: {
    ...typography.labelMedium,
    color: colors.onSurfaceVariant,
  },
  mealsList: {
    gap: spacing.md,
  },
  mealCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: spacing.sm + 2,
    ...shadows.level1,
  },
  mealTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  slotBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.secondaryContainer,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  slotLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onSecondaryContainer,
  },
  mealMetaRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  timeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  timeText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  mealPrice: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.onSurface,
  },
  mealTitle: {
    ...typography.titleMedium,
    color: colors.onSurface,
  },
  methodRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  methodBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  methodBadgeAirfryer: {
    backgroundColor: colors.primaryContainer,
    borderColor: colors.primary,
  },
  methodBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  methodBadgeTextAirfryer: {
    color: colors.onPrimaryContainer,
    fontWeight: '700',
  },
  macroRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  mealFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  mealFooterActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  recipeLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  recipeLinkText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  swapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.secondaryContainer,
    paddingHorizontal: 14,
    height: 34,
    borderRadius: radius.full,
  },
  swapBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onSecondaryContainer,
  },
  newWeekCard: {
    marginTop: spacing.xs,
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: spacing.md,
  },
  newWeekCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  newWeekIconCircle: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newWeekCopy: {
    flex: 1,
    gap: 2,
  },
  newWeekTitle: {
    ...typography.titleMedium,
    color: colors.onSurface,
  },
  newWeekSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.onSurfaceVariant,
  },
  newWeekCardBtn: {
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  newWeekCardBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onPrimary,
  },
  modalRoot: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalSheet: {
    width: '100%',
    maxWidth: MAX_SHELL_WIDTH,
    backgroundColor: colors.surfaceContainerLow,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    overflow: 'hidden',
    ...shadows.level3,
  },
  sheetScroll: {
    flexGrow: 0,
    flexShrink: 1,
    minHeight: 0,
  },
  sheetScrollContent: {
    paddingTop: spacing.md,
    paddingBottom: Platform.OS === 'ios' ? 32 : spacing.xl,
    gap: spacing.md,
  },
  modalHandle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.outlineVariant,
    marginBottom: spacing.xs,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  modalTitleCol: {
    flex: 1,
    gap: 2,
  },
  modalTitle: {
    ...typography.titleLarge,
    fontSize: 19,
    color: colors.onSurface,
  },
  modalSubtitle: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetOptionPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.primaryContainer,
    borderRadius: radius.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(0, 106, 96, 0.16)',
  },
  sheetOptionIconPrimary: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetOptionSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  sheetOptionIconSecondary: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.secondaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetOptionBody: {
    flex: 1,
    gap: 2,
  },
  sheetOptionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
  },
  sheetOptionDesc: {
    fontSize: 12,
    lineHeight: 16,
    color: colors.onSurfaceVariant,
  },
  exportTopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.primaryContainer,
  },
  exportDayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: 'rgba(0, 106, 96, 0.2)',
  },
  exportDayPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  exportScopeRow: {
    flexDirection: 'row',
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.outline,
    overflow: 'hidden',
    backgroundColor: colors.surfaceContainerLowest,
    marginTop: spacing.md,
  },
  exportScopeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  exportScopeDivider: {
    borderRightWidth: 1,
    borderRightColor: colors.outline,
  },
  exportScopeBtnActive: {
    backgroundColor: colors.secondaryContainer,
  },
  exportScopeText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
  },
  exportScopeTextActive: {
    color: colors.onSecondaryContainer,
  },
  exportDaysPicker: {
    gap: 6,
    paddingTop: spacing.sm,
    paddingBottom: 2,
  },
  exportDayChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  exportDayChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  exportDayChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
  },
  exportDayChipTextActive: {
    color: colors.onPrimary,
  },
  consumedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceContainer,
  },
  consumedBtnActive: {
    backgroundColor: colors.primary,
  },
  consumedBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.onSecondaryContainer,
  },
  consumedBtnTextActive: {
    color: colors.onPrimary,
  },
  saveInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: spacing.md,
  },
  saveInput: {
    flex: 1,
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    paddingHorizontal: 12,
    color: colors.onSurface,
    backgroundColor: colors.surfaceContainerLowest,
    fontSize: 13,
  },
  saveActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  saveActionBtnText: {
    color: colors.onPrimary,
    fontWeight: '700',
    fontSize: 13,
  },
  savedItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainer,
  },
  deleteSavedBtn: {
    padding: 6,
  },
  statsCardBox: {
    padding: 14,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainer,
    gap: 6,
  },
  statsSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onSurface,
  },
  statsLine: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.onSurface,
    lineHeight: 19,
  },
  statsLineMuted: {
    fontSize: 12,
    color: colors.onSurfaceVariant,
    lineHeight: 17,
  },
  resetConsumedBtn: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.tertiaryContainer,
  },
  resetConsumedBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onTertiaryContainer,
  },
  tipsCircleBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F97316',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipsCircleText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
    lineHeight: 18,
  },
  dayGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  dayChipGrid: {
    flexBasis: '23%',
    flexGrow: 1,
    minWidth: 72,
  },
});
