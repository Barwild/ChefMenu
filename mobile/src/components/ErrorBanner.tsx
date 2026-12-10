import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.container}>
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
              <Pressable onPress={onRetry} style={styles.retryBtn}>
                <Text style={styles.retryText}>Reintentar</Text>
              </Pressable>
            ) : null}
            {onDismiss ? (
              <Pressable onPress={onDismiss} style={styles.dismissBtn}>
                <Text style={styles.dismissText}>Cerrar</Text>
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
    fontWeight: '500',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: 4,
  },
  retryBtn: {
    backgroundColor: colors.error,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  retryText: {
    color: colors.onError,
    fontSize: 12,
    fontWeight: '600',
  },
  dismissBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radius.full,
  },
  dismissText: {
    color: colors.onErrorContainer,
    fontSize: 12,
    fontWeight: '700',
  },
});
