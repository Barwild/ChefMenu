import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextStyle,
  useWindowDimensions,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '../i18n';
import { radius, shadows, spacing, ThemeColors, typography } from '../theme/tokens';
import { useTheme } from '../theme/ThemeContext';
import { AppLogo } from '../components/AppLogo';
import { LanguageToggle } from '../components/LanguageToggle';

interface PlayStoreGateScreenProps {
  deviceId: string;
  checking: boolean;
  errorMessage?: string | null;
  onRetryVerify: (passcode?: string) => Promise<boolean | void> | void;
}

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=ie.chefmenu.app';

const WEB_NO_OUTLINE: TextStyle | undefined =
  Platform.OS === 'web'
    ? ({ outlineStyle: 'none' } as unknown as TextStyle)
    : undefined;

export const PlayStoreGateScreen: React.FC<PlayStoreGateScreenProps> = ({
  deviceId,
  checking,
  errorMessage,
  onRetryVerify,
}) => {
  const { tx, appName } = useLanguage();
  const { colors, isDark } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [passcode, setPasscode] = useState('');
  const [passcodeFocused, setPasscodeFocused] = useState(false);
  const [copied, setCopied] = useState(false);

  const hasPasscode = passcode.trim().length > 0;
  const unlockDisabled = checking || !hasPasscode;

  // Balanced top padding: gently centers on standard screens without creating a huge void on tall viewports
  const balancedTopPad = Math.min(32, Math.max(12, Math.round((windowHeight - 640) * 0.22)));

  const localizedError = useMemo(() => {
    if (!errorMessage) return null;
    const lower = errorMessage.toLowerCase();
    if (
      lower.includes('conéctate a internet') ||
      lower.includes('connect to the internet')
    ) {
      return tx(
        'Conéctate a internet para verificar el permiso de acceso.',
        'Connect to the internet to verify your access permission.'
      );
    }
    if (
      lower.includes('código de permiso no válido') ||
      lower.includes('invalid access code')
    ) {
      return tx(
        'Código de permiso no válido o dispositivo aún no autorizado.',
        'Invalid access code or device not yet authorized.'
      );
    }
    return errorMessage;
  }, [errorMessage, tx]);

  const handleCopyDeviceId = async () => {
    try {
      await Clipboard.setStringAsync(deviceId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Ignore clipboard error
    }
  };

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <View style={styles.securityPill}>
          <Ionicons name="shield-checkmark-outline" size={14} color={colors.primary} />
          <Text style={styles.securityPillText}>
            {tx('Acceso verificado · Google Play', 'Verified access · Google Play')}
          </Text>
        </View>
        <LanguageToggle />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingTop: balancedTopPad }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <View style={styles.logoWrap}>
            <AppLogo size={68} elevated />
            <View style={styles.lockBadge}>
              <Ionicons name="lock-closed" size={15} color={colors.onPrimary} />
            </View>
          </View>

          <Text style={styles.title}>{appName}</Text>
          <Text style={styles.heading}>
            {tx(
              'Descarga oficial requerida',
              'Official Google Play download required'
            )}
          </Text>
          <Text style={styles.subtitle}>
            {tx(
              'Esta aplicación solo se puede usar si ha sido descargada desde Google Play Store, a menos que el administrador te haya dado permiso.',
              'This app can only be used when downloaded from Google Play Store, unless the administrator has granted you access.'
            )}
          </Text>

          <View style={styles.deviceBox}>
            <Text style={styles.deviceLabel}>
              {tx('Tu código de dispositivo', 'Your device code')}
            </Text>
            <View style={styles.deviceRow}>
              <Text style={styles.deviceCode} selectable>
                {deviceId || '—'}
              </Text>
              <Pressable
                onPress={handleCopyDeviceId}
                style={({ pressed }) => [styles.copyBtn, pressed && { opacity: 0.82 }]}
                accessibilityRole="button"
                accessibilityLabel={
                  copied
                    ? tx('Código copiado al portapapeles', 'Device code copied to clipboard')
                    : tx('Copiar código de dispositivo', 'Copy device code')
                }
              >
                <Ionicons
                  name={copied ? 'checkmark' : 'copy-outline'}
                  size={15}
                  color={colors.onSecondaryContainer}
                />
                <Text style={styles.copyBtnText}>
                  {copied ? tx('Copiado', 'Copied') : tx('Copiar', 'Copy')}
                </Text>
              </Pressable>
            </View>
            <Text style={styles.deviceHint}>
              {tx(
                'Envía este código al administrador para que autorice tu dispositivo.',
                'Send this code to the administrator so they can authorize your device.'
              )}
            </Text>
          </View>

          <View style={styles.passcodeBox}>
            <Text style={styles.passcodeLabel}>
              {tx('¿Tienes un código de permiso?', 'Have an access code?')}
            </Text>
            <View style={styles.passcodeRow}>
              <TextInput
                style={[
                  styles.passcodeInput,
                  WEB_NO_OUTLINE,
                  passcodeFocused && styles.passcodeInputFocused,
                ]}
                value={passcode}
                onChangeText={setPasscode}
                onFocus={() => setPasscodeFocused(true)}
                onBlur={() => setPasscodeFocused(false)}
                onSubmitEditing={() => {
                  if (!unlockDisabled) {
                    onRetryVerify(passcode.trim());
                  }
                }}
                returnKeyType="go"
                placeholder={tx('Introduce tu clave...', 'Enter access code...')}
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                accessibilityLabel={tx('Código de permiso', 'Access code')}
              />
              <Pressable
                onPress={() => onRetryVerify(passcode.trim() || undefined)}
                disabled={unlockDisabled}
                style={({ pressed }) => [
                  styles.unlockBtn,
                  unlockDisabled ? styles.unlockBtnDisabled : styles.unlockBtnActive,
                  pressed && !unlockDisabled && { opacity: 0.88 },
                ]}
                accessibilityRole="button"
                accessibilityLabel={tx('Validar código de permiso', 'Unlock with access code')}
                accessibilityState={{ disabled: unlockDisabled }}
              >
                <Text
                  style={[
                    styles.unlockBtnText,
                    unlockDisabled
                      ? styles.unlockBtnTextDisabled
                      : styles.unlockBtnTextActive,
                  ]}
                >
                  {tx('Validar', 'Unlock')}
                </Text>
              </Pressable>
            </View>
          </View>

          {localizedError ? (
            <View style={styles.errorBox} accessibilityRole="alert">
              <Ionicons name="alert-circle" size={16} color={colors.error} />
              <Text style={styles.errorText}>{localizedError}</Text>
            </View>
          ) : null}

          <Pressable
            onPress={() => onRetryVerify()}
            disabled={checking}
            style={({ pressed }) => [
              styles.verifyBtn,
              pressed && { opacity: 0.85 },
              checking && { opacity: 0.7 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={
              checking
                ? tx('Comprobando permiso...', 'Checking permission...')
                : tx('Ya tengo permiso, comprobar', 'I have permission, check')
            }
            accessibilityState={{ disabled: checking, busy: checking }}
          >
            {checking ? (
              <ActivityIndicator size="small" color={colors.onSecondaryContainer} />
            ) : (
              <Ionicons name="refresh-outline" size={18} color={colors.onSecondaryContainer} />
            )}
            <Text style={styles.verifyBtnText}>
              {checking
                ? tx('Comprobando permiso...', 'Checking permission...')
                : tx('Ya tengo permiso · Comprobar', 'I have permission · Check')}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => Linking.openURL(PLAY_STORE_URL).catch(() => {})}
            style={({ pressed }) => [styles.playBtn, pressed && { opacity: 0.9 }]}
            accessibilityRole="link"
            accessibilityLabel={tx(
              'Descargar en Google Play',
              'Get it on Google Play'
            )}
          >
            <Ionicons name="logo-google-playstore" size={18} color={colors.onPrimary} />
            <Text style={styles.playBtnText}>
              {tx('Descargar en Google Play', 'Get it on Google Play')}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.surfaceContainerLow,
      gap: spacing.sm,
    },
    securityPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surface,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.full,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    securityPillText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.onSurfaceVariant,
    },
    scroll: {
      flex: 1,
    },
    content: {
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.xxxl,
      alignItems: 'center',
    },
    card: {
      width: '100%',
      maxWidth: 520,
      backgroundColor: isDark ? colors.surfaceContainerLow : colors.surfaceContainerLowest,
      borderRadius: radius.xxl,
      padding: spacing.xl,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      gap: spacing.md,
      ...shadows.level2,
    },
    logoWrap: {
      alignSelf: 'center',
      position: 'relative',
      marginBottom: spacing.xs,
    },
    lockBadge: {
      position: 'absolute',
      right: -6,
      bottom: -4,
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: isDark ? colors.surfaceContainerLow : colors.surfaceContainerLowest,
    },
    title: {
      ...typography.titleLarge,
      textAlign: 'center',
      color: colors.primary,
    },
    heading: {
      ...typography.titleMedium,
      textAlign: 'center',
      color: colors.onSurface,
    },
    subtitle: {
      ...typography.bodyMedium,
      textAlign: 'center',
      color: colors.onSurfaceVariant,
      lineHeight: 20,
    },
    deviceBox: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      gap: 6,
    },
    deviceLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.onSurfaceVariant,
    },
    deviceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    deviceCode: {
      flex: 1,
      fontSize: 16,
      fontWeight: '800',
      letterSpacing: 0.8,
      color: colors.onSurface,
    },
    copyBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 44,
      backgroundColor: colors.secondaryContainer,
      paddingHorizontal: 14,
      borderRadius: radius.full,
    },
    copyBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.onSecondaryContainer,
    },
    deviceHint: {
      fontSize: 11,
      lineHeight: 16,
      color: colors.textMuted,
    },
    passcodeBox: {
      gap: 6,
    },
    passcodeLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.onSurfaceVariant,
    },
    passcodeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    passcodeInput: {
      flex: 1,
      height: 46,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
      backgroundColor: colors.surface,
      paddingHorizontal: spacing.md,
      color: colors.onSurface,
      fontSize: 14,
    },
    passcodeInputFocused: {
      borderColor: colors.primary,
      borderWidth: 1.5,
    },
    unlockBtn: {
      minHeight: 46,
      paddingHorizontal: 18,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    unlockBtnActive: {
      backgroundColor: colors.primary,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    unlockBtnDisabled: {
      backgroundColor: colors.surfaceVariant,
      borderWidth: 1,
      borderColor: colors.outlineVariant,
    },
    unlockBtnText: {
      fontSize: 13,
      fontWeight: '700',
    },
    unlockBtnTextActive: {
      color: colors.onPrimary,
    },
    unlockBtnTextDisabled: {
      color: colors.textMuted,
    },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.errorContainer,
      padding: spacing.sm,
      borderRadius: radius.md,
    },
    errorText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '600',
      color: colors.onErrorContainer,
    },
    verifyBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 48,
      borderRadius: radius.full,
      backgroundColor: colors.secondaryContainer,
    },
    verifyBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.onSecondaryContainer,
    },
    playBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 48,
      borderRadius: radius.full,
      backgroundColor: colors.primary,
    },
    playBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.onPrimary,
    },
  });
