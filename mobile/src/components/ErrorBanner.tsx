import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '../i18n';
import { radius, spacing, ThemeColors } from '../theme/tokens';
import { useTheme } from '../theme/ThemeContext';

interface ErrorBannerProps {
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}

export const ErrorBanner: React.FC<ErrorBannerProps> = ({
  message,
  onRetry,
  onDismiss,
}) => {
  const { tx } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.container} accessibilityRole="alert">
      <Ionicons
        name="alert-circle"
        size={20}
        color={colors.error}
        style={styles.icon}
      />
      <View style={styles.content}>
        <Text style={styles.text}>{message}</Text>
        {(onRetry || onDismiss) ? (
          <View style={styles.actions}>
            {onRetry ? (
              <Pressable
                onPress={onRetry}
                style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.85 }]}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="button"
              >
                <Text style={styles.retryText}>{tx('Reintentar', 'Retry')}</Text>
              </Pressable>
            ) : null}
            {onDismiss ? (
              <Pressable
                onPress={onDismiss}
                style={({ pressed }) => [styles.dismissBtn, pressed && { opacity: 0.8 }]}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="button"
              >
                <Text style={styles.dismissText}>{tx('Cerrar', 'Dismiss')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: colors.errorContainer,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.error,
    padding: spacing.md,
    marginBottom: spacing.sm,
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  icon: {
    marginTop: 1,
  },
  content: {
    flex: 1,
    gap: spacing.xs,
  },
  text: {
    color: colors.onErrorContainer,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: 4,
  },
  retryBtn: {
    backgroundColor: colors.error,
    paddingHorizontal: 14,
    paddingVertical: 7,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
  },
  retryText: {
    color: colors.onError,
    fontSize: 12,
    fontWeight: '700',
  },
  dismissBtn: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
  },
  dismissText: {
    color: colors.onErrorContainer,
    fontSize: 12,
    fontWeight: '700',
  },
});
