import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { NativeModules, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CountryCode, MealSlot } from '../types/api';
import { setApiLanguage } from '../services/api';

export type AppLanguage = 'es' | 'en';

const LANGUAGE_STORAGE_KEY = '@chefmenu:language';

export function detectDeviceLanguage(): AppLanguage {
  try {
    let rawLocale = '';
    if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
      rawLocale =
        (Array.isArray(navigator.languages) && navigator.languages[0]) ||
        navigator.language ||
        '';
    } else if (Platform.OS === 'android') {
      rawLocale = NativeModules.I18nManager?.localeIdentifier || '';
    } else if (Platform.OS === 'ios') {
      const settings = NativeModules.SettingsManager?.settings;
      rawLocale =
        settings?.AppleLocale ||
        (Array.isArray(settings?.AppleLanguages) ? settings.AppleLanguages[0] : '') ||
        '';
    }
    if (!rawLocale && typeof Intl !== 'undefined') {
      rawLocale = Intl.DateTimeFormat().resolvedOptions().locale || '';
    }
    const lower = String(rawLocale).toLowerCase();
    if (lower.startsWith('es')) return 'es';
    if (lower.startsWith('en')) return 'en';
    // Non-Spanish European locales default to English
    if (lower) return 'en';
  } catch {
    // Fallback to Spanish
  }
  return 'es';
}

const COUNTRY_NAMES_ES: Record<CountryCode, string> = {
  IE: 'Irlanda',
  ES: 'España',
  GB: 'Reino Unido',
  PT: 'Portugal',
  FR: 'Francia',
  DE: 'Alemania',
  IT: 'Italia',
};

const COUNTRY_NAMES_EN: Record<CountryCode, string> = {
  IE: 'Ireland',
  ES: 'Spain',
  GB: 'United Kingdom',
  PT: 'Portugal',
  FR: 'France',
  DE: 'Germany',
  IT: 'Italy',
};

const COUNTRY_ES_TO_EN: Record<string, string> = {
  Irlanda: 'Ireland',
  España: 'Spain',
  'Reino Unido': 'United Kingdom',
  Portugal: 'Portugal',
  Francia: 'France',
  Alemania: 'Germany',
  Italia: 'Italy',
};

const COUNTRY_EN_TO_ES: Record<string, string> = {
  Ireland: 'Irlanda',
  Spain: 'España',
  'United Kingdom': 'Reino Unido',
  Portugal: 'Portugal',
  France: 'Francia',
  Germany: 'Alemania',
  Italy: 'Italia',
};

const DAY_NAMES_EN: Record<string, string> = {
  Lunes: 'Monday',
  Martes: 'Tuesday',
  Miércoles: 'Wednesday',
  Miercoles: 'Wednesday',
  Jueves: 'Thursday',
  Viernes: 'Friday',
  Sábado: 'Saturday',
  Sabado: 'Saturday',
  Domingo: 'Sunday',
};

const SLOT_LABELS_EN: Record<MealSlot, string> = {
  desayuno: 'Breakfast',
  comida: 'Lunch',
  cena: 'Dinner',
  snack: 'Snack',
};

const AISLE_NAMES_ES: Record<string, string> = {
  frutas_verduras: 'Frutas y Verduras',
  carnes_pescados: 'Carnes y Pescados',
  proteina_vegetal: 'Proteína Vegetal',
  lacteos_huevos: 'Lácteos y Huevos',
  granos_pasta: 'Arroz, Pasta y Legumbres',
  panaderia: 'Panadería y Cereales',
  despensa: 'Despensa, Aceites y Salsas',
  frutos_semillas: 'Frutos Secos y Semillas',
  congelados: 'Congelados',
};

const AISLE_NAMES_EN: Record<string, string> = {
  frutas_verduras: 'Fruit & Vegetables',
  carnes_pescados: 'Meat & Fish',
  proteina_vegetal: 'Plant Protein',
  lacteos_huevos: 'Dairy & Eggs',
  granos_pasta: 'Rice, Pasta & Pulses',
  panaderia: 'Bakery & Cereals',
  despensa: 'Pantry, Oils & Sauces',
  frutos_semillas: 'Nuts & Seeds',
  congelados: 'Frozen',
};

export interface LanguageContextValue {
  lang: AppLanguage;
  isEn: boolean;
  appName: string;
  setLang: (next: AppLanguage) => void;
  toggleLang: () => void;
  tx: (es: string, en: string) => string;
  tCountry: (codeOrName?: string | null) => string;
  tDayName: (dayNameEs: string) => string;
  tSlotLabel: (slot: MealSlot | string, fallback?: string) => string;
  tAisleName: (aisleId: string, fallback?: string) => string;
  tMeasure: (measure: string) => string;
  tLeftoverNote: (note?: string | null) => string | null | undefined;
  tPriceSource: (source?: string | null) => string;
  tUnitPrice: (text: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [lang, setLangState] = useState<AppLanguage>(() => {
    const initial = detectDeviceLanguage();
    setApiLanguage(initial);
    return initial;
  });

  useEffect(() => {
    setApiLanguage(lang);
  }, [lang]);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)
      .then((saved) => {
        if (active && (saved === 'es' || saved === 'en')) {
          setApiLanguage(saved);
          setLangState(saved);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const setLang = useCallback((next: AppLanguage) => {
    setApiLanguage(next);
    setLangState(next);
    AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, next).catch(() => {});
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: AppLanguage = prev === 'es' ? 'en' : 'es';
      setApiLanguage(next);
      AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, next).catch(() => {});
      return next;
    });
  }, []);

  const value = useMemo<LanguageContextValue>(() => {
    const isEn = lang === 'en';
    const tx = (es: string, en: string) => (isEn ? en : es);
    const appName = isEn ? 'ChefMenu Europe' : 'ChefMenu Europa';

    const tCountry = (codeOrName?: string | null): string => {
      if (!codeOrName) return '';
      const trimmed = codeOrName.trim();
      const upper = trimmed.toUpperCase() as CountryCode;
      if (isEn) {
        if (upper in COUNTRY_NAMES_EN) {
          return COUNTRY_NAMES_EN[upper];
        }
        if (trimmed in COUNTRY_ES_TO_EN) {
          return COUNTRY_ES_TO_EN[trimmed];
        }
        return trimmed;
      }
      if (upper in COUNTRY_NAMES_ES) {
        return COUNTRY_NAMES_ES[upper];
      }
      if (trimmed in COUNTRY_EN_TO_ES) {
        return COUNTRY_EN_TO_ES[trimmed];
      }
      return trimmed;
    };

    const tDayName = (dayNameEs: string): string =>
      isEn ? DAY_NAMES_EN[dayNameEs] ?? dayNameEs : dayNameEs;

    const tSlotLabel = (slot: MealSlot | string, fallback?: string): string => {
      if (!isEn) return fallback ?? slot;
      return SLOT_LABELS_EN[slot as MealSlot] ?? fallback ?? slot;
    };

    const tAisleName = (aisleId: string, fallback?: string): string => {
      if (isEn) {
        return AISLE_NAMES_EN[aisleId] ?? fallback ?? aisleId;
      }
      return fallback ?? AISLE_NAMES_ES[aisleId] ?? aisleId;
    };

    const tMeasure = (measure: string): string => {
      if (!isEn || !measure) return measure;
      return measure
        .replace(/\buds\b/g, 'pcs')
        .replace(/\bud\b/g, 'pc')
        .replace(/\(aprox\./g, '(approx.');
    };

    const tLeftoverNote = (note?: string | null): string | null | undefined => {
      if (!isEn || !note) return note;
      return note
        .replace('Aprovechamiento 100% · envase exacto', '100% used · exact pack')
        .replace('Aprovechamiento ', 'Usage ')
        .replace('· sobra ~', '· ~')
        .replace(/\buds\b/g, 'pcs')
        .replace(/\bud\b/g, 'pc') + (note.includes('sobra ~') ? ' left over' : '');
    };

    const tPriceSource = (source?: string | null): string => {
      const norm = (source || 'reference').trim().toLowerCase();
      if (norm === 'live' || norm === 'en vivo') {
        return isEn ? 'Live' : 'En vivo';
      }
      if (norm === 'cached' || norm === 'cache' || norm === 'caché semanal' || norm === 'cache semanal') {
        return isEn ? 'Weekly cache' : 'Caché semanal';
      }
      if (norm === 'hybrid' || norm === 'híbrido' || norm === 'hibrido') {
        return isEn ? 'Hybrid' : 'Híbrido';
      }
      if (norm === 'reference' || norm === 'referencia') {
        return isEn ? 'Reference' : 'Referencia';
      }
      return source || (isEn ? 'Reference' : 'Referencia');
    };

    const tUnitPrice = (text: string): string => {
      if (!text) return '';
      if (!isEn) return text;
      return text.replace(/\/uds\b/g, '/pcs').replace(/\/ud\b/g, '/pc');
    };

    return {
      lang,
      isEn,
      appName,
      setLang,
      toggleLang,
      tx,
      tCountry,
      tDayName,
      tSlotLabel,
      tAisleName,
      tMeasure,
      tLeftoverNote,
      tPriceSource,
      tUnitPrice,
    };
  }, [lang, setLang, toggleLang]);

  return (
    <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
