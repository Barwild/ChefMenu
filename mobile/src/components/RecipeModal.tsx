import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PlannedMeal } from '../types/api';
import { colors, MAX_SHELL_WIDTH, radius, shadows, spacing } from '../theme/tokens';
import { formatEur } from '../services/api';
import { MacroPill } from './MacroPill';

interface RecipeModalProps {
  meal: PlannedMeal | null;
  visible: boolean;
  onClose: () => void;
  onSwapMeal?: () => void;
  swapping?: boolean;
}

export const RecipeModal: React.FC<RecipeModalProps> = ({
  meal,
  visible,
  onClose,
  onSwapMeal,
  swapping = false,
}) => {
  if (!meal) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerMeta}>
              <View style={styles.slotBadge}>
                <Text style={styles.slotText}>{meal.slot_label}</Text>
              </View>
              <Text style={styles.costText}>{formatEur(meal.estimated_cost_eur)}</Text>
            </View>
            <Pressable
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityLabel="Cerrar receta"
            >
              <Ionicons name="close" size={22} color={colors.text} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.title}>{meal.title}</Text>

            <View style={styles.infoRow}>
              <View style={styles.infoChip}>
                <Ionicons name="time-outline" size={14} color={colors.primary} />
                <Text style={styles.infoText}>{meal.prep_minutes} min</Text>
              </View>
              <View style={styles.infoChip}>
                <Ionicons name="people-outline" size={14} color={colors.primary} />
                <Text style={styles.infoText}>
                  {meal.servings} {meal.servings === 1 ? 'ración' : 'raciones'}
                </Text>
              </View>
            </View>

            <View style={styles.macroRow}>
              <MacroPill label="Kcal" value={meal.kcal_per_serving} variant="kcal" />
              <MacroPill label="P" value={`${meal.protein_g}g`} variant="protein" />
              <MacroPill label="C" value={`${meal.carbs_g}g`} variant="carbs" />
              <MacroPill label="G" value={`${meal.fat_g}g`} variant="fat" />
            </View>

            {meal.tags.length > 0 ? (
              <View style={styles.tagsRow}>
                {meal.tags.map((tag) => (
                  <View key={tag} style={styles.tag}>
                    <Text style={styles.tagText}>#{tag}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                Ingredientes exactos ({meal.servings}{' '}
                {meal.servings === 1 ? 'persona' : 'personas'})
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
                    <Text style={styles.ingredientName}>{ing.name}</Text>
                    <Text style={styles.ingredientAmount}>{ing.display_measure}</Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Preparación paso a paso</Text>
              <View style={styles.stepsList}>
                {meal.steps.map((step, index) => (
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
                style={({ pressed }) => [
                  styles.swapBtn,
                  pressed && { opacity: 0.85 },
                  swapping && { opacity: 0.6 },
                ]}
              >
                <Ionicons name="shuffle" size={16} color={colors.primary} />
                <Text style={styles.swapBtnText}>
                  {swapping ? 'Cambiando plato...' : 'Cambiar este plato'}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.doneBtn, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.doneBtnText}>Entendido</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    maxWidth: MAX_SHELL_WIDTH,
    maxHeight: '88%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    overflow: 'hidden',
    ...shadows.elevated,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  slotBadge: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  slotText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  costText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    padding: spacing.xl,
    gap: spacing.md,
  },
  title: {
    fontSize: 21,
    fontWeight: '800',
    color: colors.text,
    lineHeight: 27,
  },
  infoRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  infoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.background,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  infoText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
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
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  tagText: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '600',
  },
  section: {
    marginTop: spacing.xs,
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  ingredientsCard: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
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
    backgroundColor: colors.mint,
  },
  ingredientName: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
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
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNumText: {
    color: colors.textInverse,
    fontSize: 12,
    fontWeight: '800',
  },
  stepText: {
    flex: 1,
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  footer: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  swapBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  swapBtnText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  doneBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  doneBtnText: {
    color: colors.textInverse,
    fontSize: 14,
    fontWeight: '700',
  },
});
