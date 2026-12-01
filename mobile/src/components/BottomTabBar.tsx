import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppTab } from '../types/api';
import { colors, radius, shadows, spacing } from '../theme/tokens';

interface BottomTabBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  shoppingBadgeCount?: number;
}

const TABS: {
  id: AppTab;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}[] = [
  { id: 'plan', label: 'Mi Menú', icon: 'restaurant-outline', activeIcon: 'restaurant' },
  { id: 'comparator', label: 'Súpers IE', icon: 'storefront-outline', activeIcon: 'storefront' },
  { id: 'shopping', label: 'Compra', icon: 'cart-outline', activeIcon: 'cart' },
  { id: 'prices', label: 'Precios', icon: 'pricetag-outline', activeIcon: 'pricetag' },
];

export const BottomTabBar: React.FC<BottomTabBarProps> = ({
  activeTab,
  onSelectTab,
  shoppingBadgeCount,
}) => {
  return (
    <View style={styles.container}>
      {TABS.map((tab) => {
        const active = activeTab === tab.id;
        return (
          <Pressable
            key={tab.id}
            onPress={() => onSelectTab(tab.id)}
            style={({ pressed }) => [
              styles.tabItem,
              active && styles.tabItemActive,
              pressed && styles.tabPressed,
            ]}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            <View style={styles.iconWrap}>
              <Ionicons
                name={active ? tab.activeIcon : tab.icon}
                size={21}
                color={active ? colors.primary : colors.textMuted}
              />
              {tab.id === 'shopping' &&
              typeof shoppingBadgeCount === 'number' &&
              shoppingBadgeCount > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {shoppingBadgeCount > 99 ? '99+' : shoppingBadgeCount}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.label, active && styles.labelActive]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs + 2,
    paddingBottom: spacing.sm + 2,
    ...shadows.elevated,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.md,
    gap: 2,
  },
  tabItemActive: {
    backgroundColor: colors.primarySoft,
  },
  tabPressed: {
    opacity: 0.75,
  },
  iconWrap: {
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: -11,
    backgroundColor: colors.mint,
    borderRadius: radius.full,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.textInverse,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  labelActive: {
    color: colors.primary,
    fontWeight: '700',
  },
});
