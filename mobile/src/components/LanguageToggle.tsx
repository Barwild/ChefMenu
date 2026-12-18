import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLanguage } from '../i18n';
import { radius, ThemeColors } from '../theme/tokens';
import { useTheme } from '../theme/ThemeContext';

export const LanguageToggle: React.FC = () => {
  const { lang, setLang, tx } = useLanguage();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View
      style={styles.wrap}
      accessibilityRole="radiogroup"
      accessibilityLabel={tx('Idioma', 'Language')}
    >
      <Pressable
        onPress={() => setLang('es')}
        style={[styles.pill, lang === 'es' && styles.pillActive]}
        hitSlop={{ top: 8, bottom: 8, left: 4, right: 2 }}
        accessibilityRole="radio"
        accessibilityState={{ selected: lang === 'es' }}
        accessibilityLabel="Español"
      >
        <Text style={[styles.text, lang === 'es' && styles.textActive]}>ES</Text>
      </Pressable>
      <Pressable
        onPress={() => setLang('en')}
        style={[styles.pill, lang === 'en' && styles.pillActive]}
        hitSlop={{ top: 8, bottom: 8, left: 2, right: 4 }}
        accessibilityRole="radio"
        accessibilityState={{ selected: lang === 'en' }}
        accessibilityLabel="English"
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
    paddingHorizontal: 10,
    minHeight: 30,
    minWidth: 34,
    alignItems: 'center',
    justifyContent: 'center',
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
