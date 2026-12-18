import React, { useEffect, useMemo, useRef } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PlannedMeal } from '../types/api';
import {
  MAX_SHELL_WIDTH,
  radius,
  shadows,
  spacing,
  ThemeColors,
  typography,
} from '../theme/tokens';
import { useTheme } from '../theme/ThemeContext';
import { formatEur } from '../services/api';
import { useLanguage } from '../i18n';
import { MacroPill } from './MacroPill';

const RECIPE_TAG_LABELS: Record<string, { es: string; en: string }> = {
  saludable: { es: 'saludable', en: 'healthy' },
  economico: { es: 'económico', en: 'budget' },
  rapido: { es: 'rápido', en: 'quick' },
  fibra: { es: 'fibra', en: 'fibre' },
  saciante: { es: 'saciante', en: 'filling' },
  equilibrado: { es: 'equilibrado', en: 'balanced' },
  alta_proteina: { es: 'alta proteína', en: 'high-protein' },
  meal_prep: { es: 'meal prep', en: 'meal-prep' },
  batch_cooking: { es: 'meal prep', en: 'meal-prep' },
  para_llevar: { es: 'para llevar', en: 'to-go' },
  clasico: { es: 'clásico', en: 'classic' },
  airfryer: { es: 'airfryer', en: 'airfryer' },
  bajo_carbohidratos: { es: 'bajo en carbos', en: 'low-carb' },
  completo: { es: 'completo', en: 'complete' },
  confort: { es: 'reconfortante', en: 'comfort' },
  cuchara: { es: 'de cuchara', en: 'spoon-dish' },
  energia: { es: 'energía', en: 'energy' },
  familiar: { es: 'familiar', en: 'family' },
  ganar_musculo: { es: 'ganar músculo', en: 'muscle-gain' },
  horno: { es: 'horno', en: 'oven-baked' },
  keto: { es: 'keto', en: 'keto' },
  ligero: { es: 'ligero', en: 'light' },
  mediterraneo: { es: 'mediterráneo', en: 'mediterranean' },
  omega3: { es: 'omega-3', en: 'omega-3' },
  practico: { es: 'práctico', en: 'practical' },
  sabroso: { es: 'sabroso', en: 'tasty' },
  salado: { es: 'salado', en: 'savoury' },
  sin_coccion: { es: 'sin cocción', en: 'no-cook' },
  sin_gluten: { es: 'sin gluten', en: 'gluten-free' },
  sin_huevo: { es: 'sin huevo', en: 'egg-free' },
  sin_lactosa: { es: 'sin lactosa', en: 'lactose-free' },
  vegano: { es: 'vegano', en: 'vegan' },
  vegetariano: { es: 'vegetariano', en: 'vegetarian' },
};

function formatRecipeTag(rawTag: string, isEn: boolean): string {
  const key = rawTag.trim().replace(/^#+/, '').toLowerCase();
  const mapped = RECIPE_TAG_LABELS[key];
  if (mapped) {
    return `#${isEn ? mapped.en : mapped.es}`;
  }
  return `#${key.replace(/_/g, isEn ? '-' : ' ')}`;
}

const COOKING_METHOD_META: Record<
  string,
  { es: string; en: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  airfryer: { es: 'Freidora de aire', en: 'Airfryer', icon: 'flash-outline' },
  horno: { es: 'Horno', en: 'Oven', icon: 'cube-outline' },
  sarten: { es: 'Sartén', en: 'Skillet', icon: 'flame-outline' },
  olla: { es: 'Olla', en: 'Pot', icon: 'cafe-outline' },
  plancha: { es: 'Plancha', en: 'Grill', icon: 'grid-outline' },
  microondas: { es: 'Microondas', en: 'Microwave', icon: 'timer-outline' },
  batidora: { es: 'Batidora', en: 'Blender', icon: 'sync-outline' },
  sin_coccion: { es: 'Sin cocción', en: 'No-cook', icon: 'leaf-outline' },
};

function resolveCookingMethodBadges(methods: string[] | undefined, isEn: boolean) {
  const list = methods && methods.length > 0 ? methods : ['sin_coccion'];
  return list.map((rawId) => {
    const id = rawId.trim().toLowerCase();
    const meta = COOKING_METHOD_META[id];
    return {
      id,
      label: meta ? (isEn ? meta.en : meta.es) : rawId.replace(/_/g, ' '),
      icon: meta ? meta.icon : ('restaurant-outline' as keyof typeof Ionicons.glyphMap),
      isAirfryer: id === 'airfryer',
    };
  });
}

interface RecipeModalProps {
  meal: PlannedMeal | null;
  visible: boolean;
  onClose: () => void;
  onSwapMeal?: () => void;
  swapping?: boolean;
  currencySymbol?: string;
}

export const RecipeModal: React.FC<RecipeModalProps> = ({
  meal,
  visible,
  onClose,
  onSwapMeal,
  swapping = false,
  currencySymbol = '€',
}) => {
  const { isEn, tx, tSlotLabel, tMeasure } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { height: windowHeight } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (visible && meal) {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          scrollRef.current?.scrollTo({ y: 0, animated: false });
        });
      }
    }
  }, [visible, meal?.recipe_id]);

  if (!meal) return null;

  const sheetMaxHeight = Math.max(360, Math.round(windowHeight * 0.88));
  const scrollMaxHeight = Math.max(200, sheetMaxHeight - 150);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel={tx('Cerrar fondo', 'Close backdrop')}
        />
        <View style={[styles.sheet, { maxHeight: sheetMaxHeight }]}>
          {/* Authentic M3 Bottom Sheet Drag Handle */}
          <View style={styles.dragHandleWrap}>
            <View style={styles.dragHandle} />
          </View>

          <View style={styles.header}>
            <View style={styles.headerMeta}>
              <View style={styles.slotBadge}>
                <Text style={styles.slotText}>{tSlotLabel(meal.slot, meal.slot_label)}</Text>
              </View>
              <Text style={styles.costText}>
                {formatEur(meal.estimated_cost_eur, currencySymbol)}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.closeBtn, pressed && { opacity: 0.75 }]}
              accessibilityLabel={tx('Cerrar receta', 'Close recipe')}
            >
              <Ionicons name="close" size={20} color={colors.onSurfaceVariant} />
            </Pressable>
          </View>

          <ScrollView
            ref={scrollRef}
            style={[styles.scroll, { maxHeight: scrollMaxHeight }]}
            contentContainerStyle={styles.scrollContent}
            nestedScrollEnabled={true}
            showsVerticalScrollIndicator={true}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.methodRow}>
              {resolveCookingMethodBadges(meal.cooking_methods, isEn).map((method) => (
                <View
                  key={method.id}
                  style={[
                    styles.methodChip,
                    method.isAirfryer && styles.methodChipAirfryer,
                  ]}
                >
                  <Ionicons
                    name={method.icon}
                    size={13}
                    color={method.isAirfryer ? colors.onPrimaryContainer : colors.primary}
                  />
                  <Text
                    style={[
                      styles.methodChipText,
                      method.isAirfryer && styles.methodChipTextAirfryer,
                    ]}
                  >
                    {method.label}
                  </Text>
                </View>
              ))}
            </View>

            <Text style={styles.title}>{isEn && meal.title_en ? meal.title_en : meal.title}</Text>

            <View style={styles.infoRow}>
              <View style={styles.infoChip}>
                <Ionicons name="time-outline" size={14} color={colors.primary} />
                <Text style={styles.infoText}>{meal.prep_minutes} min</Text>
              </View>
              <View style={styles.infoChip}>
                <Ionicons name="people-outline" size={14} color={colors.primary} />
                <Text style={styles.infoText}>
                  {meal.servings}{' '}
                  {meal.servings === 1 ? tx('ración', 'serving') : tx('raciones', 'servings')}
                </Text>
              </View>
            </View>

            <View style={styles.macroRow}>
              <MacroPill label="Kcal" value={meal.kcal_per_serving} variant="kcal" />
              <MacroPill label="P" value={`${meal.protein_g}g`} variant="protein" />
              <MacroPill label="C" value={`${meal.carbs_g}g`} variant="carbs" />
              <MacroPill label={tx('G', 'F')} value={`${meal.fat_g}g`} variant="fat" />
            </View>

            {meal.tags.length > 0 ? (
              <View style={styles.tagsRow}>
                {meal.tags.map((tag) => (
                  <View key={tag} style={styles.tag}>
                    <Text style={styles.tagText}>{formatRecipeTag(tag, isEn)}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                {tx('Ingredientes exactos', 'Exact ingredients')} ({meal.servings}{' '}
                {meal.servings === 1 ? tx('persona', 'person') : tx('personas', 'people')})
              </Text>
              <View style={styles.ingredientsCard}>
                {meal.ingredients.map((ing, idx) => (
                  <View
                    key={`${ing.ingredient_id}-${idx}`}
                    style={[
                      styles.ingredientRow,
                      idx < meal.ingredients.length - 1 && styles.ingredientDivider,
                    ]}
                  >
                    <View style={styles.bullet} />
                    <Text style={styles.ingredientName}>
                      {isEn && ing.name_en ? ing.name_en : ing.name}
                    </Text>
                    <Text style={styles.ingredientAmount}>{tMeasure(ing.display_measure)}</Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                {tx('Preparación paso a paso', 'Step-by-step instructions')}
              </Text>
              <View style={styles.stepsList}>
                {(isEn && meal.steps_en && meal.steps_en.length > 0 ? meal.steps_en : meal.steps).map((step, index) => (
                  <View key={index} style={styles.stepRow}>
                    <View style={styles.stepNum}>
                      <Text style={styles.stepNumText}>{index + 1}</Text>
                    </View>
                    <Text style={styles.stepText}>{step}</Text>
                  </View>
                ))}
              </View>
            </View>
          </ScrollView>

          <View style={styles.footer}>
            {onSwapMeal ? (
              <Pressable
                onPress={onSwapMeal}
                disabled={swapping}
                accessibilityLabel={tx('Cambiar plato', 'Swap meal')}
                style={({ pressed }) => [
                  styles.swapBtn,
                  pressed && { opacity: 0.85 },
                  swapping && { opacity: 0.6 },
                ]}
              >
                <Ionicons name="shuffle" size={16} color={colors.onSecondaryContainer} />
                <Text style={styles.swapBtnText}>
                  {swapping ? tx('Cambiando...', 'Swapping...') : tx('Cambiar plato', 'Swap meal')}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={onClose}
              accessibilityLabel={tx('Entendido', 'Got it')}
              style={({ pressed }) => [styles.doneBtn, pressed && { opacity: 0.88 }]}
            >
              <Text style={styles.doneBtnText}>{tx('Entendido', 'Got it')}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    maxWidth: MAX_SHELL_WIDTH,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    overflow: 'hidden',
    ...shadows.level3,
  },
  dragHandleWrap: {
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 6,
  },
  dragHandle: {
    width: 32,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.outlineVariant,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  slotBadge: {
    backgroundColor: colors.secondaryContainer,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  slotText: {
    color: colors.onSecondaryContainer,
    fontSize: 12,
    fontWeight: '700',
  },
  costText: {
    color: colors.onSurface,
    fontSize: 15,
    fontWeight: '700',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
    minHeight: 0,
  },
  scrollContent: {
    padding: spacing.xl,
    paddingBottom: 36,
    gap: spacing.md,
  },
  title: {
    ...typography.titleLarge,
    color: colors.onSurface,
  },
  methodRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  methodChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  methodChipAirfryer: {
    backgroundColor: colors.primaryContainer,
    borderColor: colors.primary,
  },
  methodChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  methodChipTextAirfryer: {
    color: colors.onPrimaryContainer,
    fontWeight: '700',
  },
  infoRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  infoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  infoText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.onSurfaceVariant,
  },
  macroRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tag: {
    backgroundColor: colors.surfaceContainer,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  tagText: {
    fontSize: 11,
    color: colors.onSurfaceVariant,
    fontWeight: '600',
  },
  section: {
    marginTop: spacing.xs,
    gap: spacing.sm,
  },
  sectionTitle: {
    ...typography.titleMedium,
    color: colors.onSurface,
  },
  ingredientsCard: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    gap: spacing.sm,
  },
  ingredientDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  bullet: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
  },
  ingredientName: {
    flex: 1,
    fontSize: 14,
    color: colors.onSurface,
    fontWeight: '500',
  },
  ingredientAmount: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  stepsList: {
    gap: spacing.md,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  stepNum: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNumText: {
    color: colors.onPrimaryContainer,
    fontSize: 12,
    fontWeight: '700',
  },
  stepText: {
    flex: 1,
    ...typography.bodyMedium,
    color: colors.onSurfaceVariant,
  },
  footer: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surfaceContainerLow,
  },
  swapBtn: {
    flex: 1,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.full,
    backgroundColor: colors.secondaryContainer,
  },
  swapBtnText: {
    color: colors.onSecondaryContainer,
    fontSize: 14,
    fontWeight: '600',
  },
  doneBtn: {
    flex: 1,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    backgroundColor: colors.primary,
  },
  doneBtnText: {
    color: colors.onPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
});
