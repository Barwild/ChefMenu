import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppTab } from '../types/api';
import { colors, radius, spacing } from '../theme/tokens';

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
            style={({ pressed }) => [styles.tabItem, pressed && styles.tabPressed]}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={tab.label}
          >
            <View
              style={[
                styles.indicatorPill,
                active && styles.indicatorPillActive,
              ]}
            >
              <Ionicons
                name={active ? tab.activeIcon : tab.icon}
                size={22}
                color={active ? colors.onSecondaryContainer : colors.onSurfaceVariant}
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
            <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 76,
    backgroundColor: colors.surfaceContainer,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.sm,
    paddingTop: 6,
    paddingBottom: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: '100%',
  },
  tabPressed: {
    opacity: 0.8,
  },
  indicatorPill: {
    width: 64,
    height: 32,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  indicatorPillActive: {
    backgroundColor: colors.secondaryContainer,
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: 8,
    backgroundColor: colors.error,
    borderRadius: radius.full,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.surfaceContainer,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.onError,
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.onSurfaceVariant,
    letterSpacing: 0.2,
  },
  labelActive: {
    color: colors.onSurface,
    fontWeight: '700',
  },
});
