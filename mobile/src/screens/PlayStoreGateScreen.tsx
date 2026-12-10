import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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

export const PlayStoreGateScreen: React.FC<PlayStoreGateScreenProps> = ({
  deviceId,
  checking,
  errorMessage,
  onRetryVerify,
}) => {
  const { tx, appName } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [passcode, setPasscode] = useState('');
  const [copied, setCopied] = useState(false);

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
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.topRow}>
        <LanguageToggle />
      </View>

      <View style={styles.card}>
        <View style={styles.logoWrap}>
          <AppLogo size={68} elevated />
          <View style={styles.lockBadge}>
            <Ionicons name="lock-closed" size={16} color={colors.onError} />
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
            <Text style={styles.deviceCode}>{deviceId}</Text>
            <Pressable
              onPress={handleCopyDeviceId}
              style={({ pressed }) => [styles.copyBtn, pressed && { opacity: 0.8 }]}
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
              style={styles.passcodeInput}
              value={passcode}
              onChangeText={setPasscode}
              placeholder={tx('Introduce tu clave...', 'Enter access code...')}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
            />
            <Pressable
              onPress={() => onRetryVerify(passcode.trim() || undefined)}
              disabled={checking || !passcode.trim()}
              style={({ pressed }) => [
                styles.unlockBtn,
                (!passcode.trim() || checking) && { opacity: 0.55 },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text style={styles.unlockBtnText}>{tx('Validar', 'Unlock')}</Text>
            </Pressable>
          </View>
        </View>

        {errorMessage ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={16} color={colors.error} />
            <Text style={styles.errorText}>{errorMessage}</Text>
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
        >
          <Ionicons name="logo-google-playstore" size={18} color={colors.onPrimary} />
          <Text style={styles.playBtnText}>
            {tx('Descargar en Google Play', 'Get it on Google Play')}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    padding: spacing.lg,
    justifyContent: 'center',
    gap: spacing.md,
  },
  topRow: {
    alignItems: 'flex-end',
  },
  card: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: radius.xxl,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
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
    backgroundColor: colors.error,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.surfaceContainerLow,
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
    borderColor: colors.border,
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
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: colors.onSurface,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.secondaryContainer,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  copyBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onSecondaryContainer,
  },
  deviceHint: {
    fontSize: 11,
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
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    color: colors.onSurface,
    fontSize: 14,
  },
  unlockBtn: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: radius.md,
    backgroundColor: colors.tertiaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unlockBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.onTertiaryContainer,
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
    height: 46,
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
    height: 48,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
  },
  playBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onPrimary,
  },
});
