import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AppAccessAdminConfig,
  AppAccessAdminUpdate,
  AppAccessVerifyRequest,
  AppAccessVerifyResponse,
  ChecklistState,
  CountryCode,
  CountryInfo,
  HealthResponse,
  IngredientMeta,
  LlmProvider,
  PlanRequest,
  PlanResponse,
  RefreshReport,
  RefreshRequest,
  RuntimeSettings,
  StoreId,
  StoreInfo,
  StoreProductPrice,
  SubstituteIngredientRequest,
  SubstituteOption,
  SwapMealRequest,
  SwitchStoreRequest,
  UpdateSettingsRequest,
} from '../types/api';

export const PRODUCTION_API_BASE_URL = 'https://opdm0kwt41.execute-api.eu-west-1.amazonaws.com';

function resolveDefaultApiBaseUrl(): string {
  const envUrl =
    typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_URL
      ? process.env.EXPO_PUBLIC_API_URL.trim().replace(/\/+$/, '')
      : '';
  if (envUrl) return envUrl;

  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
    const { hostname, port, origin } = window.location;
    const isLocal =
      hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
    if (!isLocal) {
      return PRODUCTION_API_BASE_URL;
    }
    if (port === '8000') {
      return origin.replace(/\/+$/, '');
    }
    return 'http://localhost:8000';
  }
  // Native Android / iOS builds connect directly to the live AWS API Gateway
  return PRODUCTION_API_BASE_URL;
}

export const DEFAULT_API_BASE_URL = resolveDefaultApiBaseUrl();
const REQUEST_TIMEOUT_MS = 18000;

const STORAGE_KEYS = {
  API_URL: '@chefmenu:api_url',
  ADMIN_KEY: '@chefmenu:admin_key',
  CURRENT_PLAN: '@chefmenu:current_plan',
  CHECKED_ITEMS: '@chefmenu:checked_items',
  PANTRY_OVERRIDES: '@chefmenu:pantry_overrides',
  DEVICE_ID: '@chefmenu:device_id',
} as const;

export class ApiError extends Error {
  status?: number;
  isNetworkError: boolean;

  constructor(message: string, status?: number, isNetworkError = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_API_BASE_URL;
  return trimmed.replace(/\/+$/, '');
}

let cachedBaseUrl: string = DEFAULT_API_BASE_URL;
let cachedAdminKey: string = '';
let currentLang: 'es' | 'en' = 'es';

export function setApiLanguage(lang: 'es' | 'en'): void {
  currentLang = lang === 'en' ? 'en' : 'es';
}

export function getApiLanguage(): 'es' | 'en' {
  return currentLang;
}

export async function loadAdminKey(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEYS.ADMIN_KEY);
    if (saved) {
      cachedAdminKey = saved.trim();
    }
  } catch {
    // Ignore
  }
  return cachedAdminKey;
}

export async function saveAdminKey(key: string): Promise<string> {
  const clean = key.trim();
  cachedAdminKey = clean;
  try {
    if (clean) {
      await AsyncStorage.setItem(STORAGE_KEYS.ADMIN_KEY, clean);
    } else {
      await AsyncStorage.removeItem(STORAGE_KEYS.ADMIN_KEY);
    }
  } catch {
    // Ignore
  }
  return clean;
}

export async function clearAdminKey(): Promise<void> {
  cachedAdminKey = '';
  try {
    await AsyncStorage.removeItem(STORAGE_KEYS.ADMIN_KEY);
  } catch {
    // Ignore
  }
}

export function getAdminKey(): string {
  return cachedAdminKey;
}

function adminHeaders(overrideKey?: string): Record<string, string> {
  const key = (overrideKey ?? cachedAdminKey).trim();
  return key ? { 'X-Admin-Key': key } : {};
}

export async function loadApiBaseUrl(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEYS.API_URL);
    if (saved) {
      const normalized = normalizeBaseUrl(saved);
      // Avoid stale localhost URL when running on a deployed HTTPS origin
      if (
        Platform.OS === 'web' &&
        typeof window !== 'undefined' &&
        window.location &&
        window.location.hostname !== 'localhost' &&
        window.location.hostname !== '127.0.0.1' &&
        /^http:\/\/(localhost|127\.0\.0\.1)/i.test(normalized)
      ) {
        cachedBaseUrl = DEFAULT_API_BASE_URL;
      } else {
        cachedBaseUrl = normalized;
      }
    }
  } catch {
    // Fallback to default
  }
  return cachedBaseUrl;
}

export async function saveApiBaseUrl(url: string): Promise<string> {
  const normalized = normalizeBaseUrl(url);
  if (!__DEV__) {
    const isLocal =
      normalized.startsWith('http://localhost') ||
      normalized.startsWith('http://127.0.0.1');
    if (!normalized.startsWith('https://') && !isLocal) {
      throw new Error(
        currentLang === 'en'
          ? 'In production, the server URL must use HTTPS.'
          : 'En producción la URL del servidor debe usar HTTPS.'
      );
    }
  }
  cachedBaseUrl = normalized;
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.API_URL, normalized);
  } catch {
    // Ignore storage quota errors
  }
  return normalized;
}

export function getApiBaseUrl(): string {
  return cachedBaseUrl;
}

async function fetchJson<T>(
  path: string,
  options: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const url = `${cachedBaseUrl}${path}`;

  try {
    const response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Accept-Language': currentLang,
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });

    const text = await response.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    if (!response.ok) {
      const fallbackMsg =
        currentLang === 'en'
          ? `Server error (${response.status})`
          : `Error del servidor (${response.status})`;
      const detail =
        typeof data === 'object' && data !== null && 'detail' in data
          ? String((data as { detail: unknown }).detail)
          : fallbackMsg;
      throw new ApiError(detail, response.status, false);
    }

    return data as T;
  } catch (err: unknown) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError(
        currentLang === 'en'
          ? `Connection timed out while reaching ${cachedBaseUrl}. Check that the backend is online.`
          : `Tiempo de espera agotado al conectar con ${cachedBaseUrl}. Comprueba que el backend está activo.`,
        undefined,
        true
      );
    }
    throw new ApiError(
      currentLang === 'en'
        ? `Could not connect to the server (${cachedBaseUrl}). Check the URL in Settings or start the backend.`
        : `No se pudo conectar con el servidor (${cachedBaseUrl}). Verifica la URL en Ajustes o inicia el backend.`,
      undefined,
      true
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

export const api = {
  getHealth: (): Promise<HealthResponse> => fetchJson<HealthResponse>('/api/v1/health'),

  getCountries: (): Promise<CountryInfo[]> =>
    fetchJson<CountryInfo[]>('/api/v1/countries'),

  getStores: (country?: CountryCode): Promise<StoreInfo[]> => {
    const qs = country ? `?country=${encodeURIComponent(country)}` : '';
    return fetchJson<StoreInfo[]>(`/api/v1/stores${qs}`);
  },

  getIngredients: (): Promise<IngredientMeta[]> =>
    fetchJson<IngredientMeta[]>('/api/v1/ingredients'),

  getPrices: (params?: {
    country?: CountryCode;
    store?: StoreId | 'all';
    q?: string;
    category?: string;
  }): Promise<StoreProductPrice[]> => {
    const qs = new URLSearchParams();
    if (params?.country) {
      qs.set('country', params.country);
    }
    if (params?.store && params.store !== 'all') {
      qs.set('store', params.store);
    }
    if (params?.q && params.q.trim()) {
      qs.set('q', params.q.trim());
    }
    if (params?.category && params.category !== 'all') {
      qs.set('category', params.category);
    }
    const queryString = qs.toString();
    return fetchJson<StoreProductPrice[]>(
      `/api/v1/prices${queryString ? `?${queryString}` : ''}`
    );
  },

  verifyAdmin: (adminKey: string): Promise<{ authorized: boolean }> =>
    fetchJson<{ authorized: boolean }>('/api/v1/admin/verify', {
      method: 'POST',
      headers: adminHeaders(adminKey),
    }),

  refreshPrices: (body?: RefreshRequest, adminKey?: string): Promise<RefreshReport> =>
    fetchJson<RefreshReport>(
      '/api/v1/prices/refresh',
      {
        method: 'POST',
        headers: adminHeaders(adminKey),
        body: JSON.stringify(body ?? { force: true }),
      },
      30000
    ),

  generatePlan: (request: PlanRequest): Promise<PlanResponse> =>
    fetchJson<PlanResponse>(
      '/api/v1/plans/generate',
      {
        method: 'POST',
        body: JSON.stringify(request),
      },
      30000
    ),

  getPlan: (planId: string): Promise<PlanResponse> =>
    fetchJson<PlanResponse>(`/api/v1/plans/${encodeURIComponent(planId)}`),

  getChecklist: (planId: string): Promise<ChecklistState> =>
    fetchJson<ChecklistState>(`/api/v1/plans/${encodeURIComponent(planId)}/checklist`),

  saveChecklist: (planId: string, body: ChecklistState): Promise<ChecklistState> =>
    fetchJson<ChecklistState>(`/api/v1/plans/${encodeURIComponent(planId)}/checklist`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  switchStore: (planId: string, body: SwitchStoreRequest): Promise<PlanResponse> =>
    fetchJson<PlanResponse>(`/api/v1/plans/${encodeURIComponent(planId)}/switch-store`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  swapMeal: (planId: string, body: SwapMealRequest): Promise<PlanResponse> =>
    fetchJson<PlanResponse>(`/api/v1/plans/${encodeURIComponent(planId)}/swap-meal`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  swapBetweenDays: (
    planId: string,
    body: { day_a: number; slot_a: string; day_b: number; slot_b: string }
  ): Promise<PlanResponse> =>
    fetchJson<PlanResponse>(
      `/api/v1/plans/${encodeURIComponent(planId)}/swap-between-days`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  newWeek: (planId: string, pantryItems?: string[]): Promise<PlanResponse> =>
    fetchJson<PlanResponse>(
      `/api/v1/plans/${encodeURIComponent(planId)}/new-week`,
      {
        method: 'POST',
        body: pantryItems !== undefined ? JSON.stringify({ pantry_items: pantryItems }) : undefined,
      },
      30000
    ),

  getIngredientSubstitutes: (
    planId: string,
    ingredientId: string
  ): Promise<SubstituteOption[]> =>
    fetchJson<SubstituteOption[]>(
      `/api/v1/plans/${encodeURIComponent(planId)}/substitutes?ingredient_id=${encodeURIComponent(
        ingredientId
      )}`
    ),

  substituteIngredient: (
    planId: string,
    body: SubstituteIngredientRequest
  ): Promise<PlanResponse> =>
    fetchJson<PlanResponse>(
      `/api/v1/plans/${encodeURIComponent(planId)}/substitute-ingredient`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  getSettings: (): Promise<RuntimeSettings> =>
    fetchJson<RuntimeSettings>('/api/v1/settings'),

  updateSettings: (
    body: UpdateSettingsRequest,
    adminKey?: string
  ): Promise<RuntimeSettings> =>
    fetchJson<RuntimeSettings>('/api/v1/settings', {
      method: 'PUT',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(body),
    }),

  updateAiSettings: (body: {
    llm_provider?: LlmProvider;
    llm_api_key?: string | null;
  }): Promise<RuntimeSettings> =>
    fetchJson<RuntimeSettings>('/api/v1/settings/ai', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  verifyAppAccess: (
    body: AppAccessVerifyRequest
  ): Promise<AppAccessVerifyResponse> =>
    fetchJson<AppAccessVerifyResponse>('/api/v1/app-access/verify', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getAppAccessConfig: (adminKey?: string): Promise<AppAccessAdminConfig> =>
    fetchJson<AppAccessAdminConfig>('/api/v1/app-access/config', {
      headers: adminHeaders(adminKey),
    }),

  updateAppAccessConfig: (
    body: AppAccessAdminUpdate,
    adminKey?: string
  ): Promise<AppAccessAdminConfig> =>
    fetchJson<AppAccessAdminConfig>('/api/v1/app-access/config', {
      method: 'PUT',
      headers: adminHeaders(adminKey),
      body: JSON.stringify(body),
    }),
};

export async function getOrCreateDeviceId(): Promise<string> {
  try {
    const existing = await AsyncStorage.getItem(STORAGE_KEYS.DEVICE_ID);
    if (existing && existing.trim()) {
      return existing.trim().toUpperCase();
    }
  } catch {
    // Ignore
  }
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seg = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  const created = `CM-${seg(4)}-${seg(4)}`;
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.DEVICE_ID, created);
  } catch {
    // Ignore
  }
  return created;
}

// Local AsyncStorage persistence helpers
export async function saveCurrentPlan(plan: PlanResponse | null): Promise<void> {
  try {
    if (!plan) {
      await AsyncStorage.removeItem(STORAGE_KEYS.CURRENT_PLAN);
      return;
    }
    await AsyncStorage.setItem(STORAGE_KEYS.CURRENT_PLAN, JSON.stringify(plan));
  } catch {
    // Ignore persistence failures
  }
}

export async function loadCurrentPlan(): Promise<PlanResponse | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.CURRENT_PLAN);
    if (!raw) return null;
    return JSON.parse(raw) as PlanResponse;
  } catch {
    return null;
  }
}

export async function saveCheckedItems(
  planId: string,
  checkedIds: string[]
): Promise<void> {
  try {
    await AsyncStorage.setItem(
      `${STORAGE_KEYS.CHECKED_ITEMS}:${planId}`,
      JSON.stringify(checkedIds)
    );
  } catch {
    // Ignore
  }
}

export async function loadCheckedItems(planId: string): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(`${STORAGE_KEYS.CHECKED_ITEMS}:${planId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

export async function savePantryOverrides(
  planId: string,
  pantryIds: string[]
): Promise<void> {
  try {
    await AsyncStorage.setItem(
      `${STORAGE_KEYS.PANTRY_OVERRIDES}:${planId}`,
      JSON.stringify(pantryIds)
    );
  } catch {
    // Ignore
  }
}

export async function loadPantryOverrides(planId: string): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(`${STORAGE_KEYS.PANTRY_OVERRIDES}:${planId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

export function formatEur(amount: number, symbol: string = '€'): string {
  return `${symbol}${amount.toFixed(2)}`;
}

export interface SavedDietEntry {
  id: string;
  name: string;
  savedAt: string;
  plan: PlanResponse;
}

const SAVED_DIETS_KEY = '@chefmenu:saved_diets';
const CONSUMED_MEALS_KEY = '@chefmenu:consumed_meals';

export async function loadSavedDiets(): Promise<SavedDietEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(SAVED_DIETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedDietEntry[]) : [];
  } catch {
    return [];
  }
}

export async function saveDietToLibrary(
  plan: PlanResponse,
  customName?: string
): Promise<SavedDietEntry[]> {
  const existing = await loadSavedDiets();
  const cleanName = (customName ?? '').trim();
  const fallbackName = `${plan.request?.diet_type ?? 'Dieta'} · ${plan.period_days}d · ${plan.nutrition_summary.avg_kcal_per_person_day} kcal`;
  const entry: SavedDietEntry = {
    id: `${plan.plan_id}:${Date.now()}`,
    name: cleanName || fallbackName,
    savedAt: new Date().toISOString(),
    plan,
  };
  const deduped = existing.filter((d) => d.plan?.plan_id !== plan.plan_id || d.name !== entry.name);
  const next = [entry, ...deduped].slice(0, 20);
  try {
    await AsyncStorage.setItem(SAVED_DIETS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage error
  }
  return next;
}

export async function deleteSavedDiet(id: string): Promise<SavedDietEntry[]> {
  const existing = await loadSavedDiets();
  const next = existing.filter((d) => d.id !== id);
  try {
    await AsyncStorage.setItem(SAVED_DIETS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage error
  }
  return next;
}

export async function loadConsumedMeals(planId: string): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(`${CONSUMED_MEALS_KEY}:${planId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

export async function saveConsumedMeals(
  planId: string,
  keys: string[]
): Promise<void> {
  try {
    await AsyncStorage.setItem(`${CONSUMED_MEALS_KEY}:${planId}`, JSON.stringify(keys));
  } catch {
    // Ignore storage error
  }
}

export async function clearAllAppCache(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const toRemove = keys.filter(
      (k) => k.startsWith('@chefmenu:') && k !== STORAGE_KEYS.API_URL
    );
    if (toRemove.length > 0) {
      await AsyncStorage.multiRemove(toRemove);
    }
  } catch {
    // Ignore storage error
  }
}
