import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLanguage } from '../i18n';
import { radius, ThemeColors } from '../theme/tokens';
import { useTheme } from '../theme/ThemeContext';

export const LanguageToggle: React.FC = () => {
  const { lang, setLang } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel="Language">
      <Pressable
        onPress={() => setLang('es')}
        style={[styles.pill, lang === 'es' && styles.pillActive]}
        accessibilityRole="radio"
        accessibilityState={{ selected: lang === 'es' }}
      >
        <Text style={[styles.text, lang === 'es' && styles.textActive]}>ES</Text>
      </Pressable>
      <Pressable
        onPress={() => setLang('en')}
        style={[styles.pill, lang === 'en' && styles.pillActive]}
        accessibilityRole="radio"
        accessibilityState={{ selected: lang === 'en' }}
      >
        <Text style={[styles.text, lang === 'en' && styles.textActive]}>EN</Text>
      </Pressable>
    </View>
  );
};

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerHigh,
    borderRadius: radius.full,
    padding: 2,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  pill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  pillActive: {
    backgroundColor: colors.primary,
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.onSurfaceVariant,
  },
  textActive: {
    color: colors.onPrimary,
  },
});
