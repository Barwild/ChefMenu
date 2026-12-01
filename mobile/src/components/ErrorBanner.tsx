import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '../theme/tokens';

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
  return (
    <View style={styles.container}>
      <Ionicons name="alert-circle" size={20} color={colors.danger} style={styles.icon} />
      <View style={styles.content}>
        <Text style={styles.text}>{message}</Text>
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
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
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
    color: '#991B1B',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: 2,
  },
  retryBtn: {
    backgroundColor: colors.danger,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  retryText: {
    color: colors.textInverse,
    fontSize: 12,
    fontWeight: '700',
  },
  dismissBtn: {
    paddingVertical: 5,
    paddingHorizontal: 6,
  },
  dismissText: {
    color: '#991B1B',
    fontSize: 12,
    fontWeight: '600',
  },
});
