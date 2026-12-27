import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  AppState,
  AppStateStatus,
  Platform,
  useColorScheme,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type * as SystemUIType from 'expo-system-ui';
import { getEdgeInset, SemanticColors, semanticColors, ThemeMode } from './tokens';

const THEME_STORAGE_KEY = 'ct-mobile-v11-theme';

interface ThemeContextValue {
  mode: ThemeMode;
  preference: ThemeMode | 'system';
  isDark: boolean;
  colors: SemanticColors;
  themeHydrated: boolean;
  reduceMotion: boolean;
  isAppActive: boolean;
  width: number;
  height: number;
  edge: number;
  isCompactWidth: boolean;
  isShortHeight: boolean;
  setMode: (mode: ThemeMode | 'system') => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [override, setOverride] = useState<ThemeMode | null>(null);
  const [themeHydrated, setThemeHydrated] = useState<boolean>(false);
  const [reduceMotion, setReduceMotion] = useState<boolean>(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }
    return false;
  });
  const [appState, setAppState] = useState<AppStateStatus>(AppState.currentState);
  const { width, height } = useWindowDimensions();

  useEffect(() => {
    let mounted = true;

    // Check web URL/storage theme hint for deterministic visual tests
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        const paramTheme = params.get('theme');
        if (paramTheme === 'dark' || paramTheme === 'light') {
          setOverride(paramTheme);
        }
      } catch {}
    }

    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((saved) => {
        if (!mounted) return;
        if (saved === 'dark' || saved === 'light') {
          setOverride(saved);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setThemeHydrated(true);
      });

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });

    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
      if (mql.matches) setReduceMotion(true);
      const onChange = (e: MediaQueryListEvent) => setReduceMotion(e.matches);
      mql.addEventListener?.('change', onChange);
      return () => {
        mounted = false;
        sub.remove();
        mql.removeEventListener?.('change', onChange);
      };
    }

    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      setAppState(nextState);
    });
    // Cold launch can become active between render and subscription.
    if (AppState.currentState) setAppState(AppState.currentState);
    return () => sub.remove();
  }, []);

  const mode: ThemeMode = override ?? (systemScheme === 'dark' ? 'dark' : 'light');
  const activeColors = semanticColors[mode];

  useEffect(() => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const SystemUI = require('expo-system-ui') as typeof SystemUIType;
      SystemUI.setBackgroundColorAsync?.(activeColors.paper)?.catch?.(() => {});
    } catch {
      // Safe fallback in Node/Jest environment where expo-system-ui ESM is unmapped
    }
  }, [activeColors.paper]);

  const setMode = useCallback((next: ThemeMode | 'system') => {
    setOverride(next === 'system' ? null : next);
    AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {});
  }, []);

  const toggleTheme = useCallback(() => {
    setOverride((prev) => {
      const current = prev ?? (systemScheme === 'dark' ? 'dark' : 'light');
      const next: ThemeMode = current === 'dark' ? 'light' : 'dark';
      AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {});
      return next;
    });
  }, [systemScheme]);

  const value = useMemo<ThemeContextValue>(() => {
    const safeWidth = width || 390;
    const safeHeight = height || 844;
    return {
      mode,
      preference: override ?? 'system',
      isDark: mode === 'dark',
      colors: activeColors,
      themeHydrated,
      reduceMotion,
      isAppActive: appState === 'active',
      width: safeWidth,
      height: safeHeight,
      edge: getEdgeInset(safeWidth),
      isCompactWidth: safeWidth <= 360,
      isShortHeight: safeHeight <= 720,
      setMode,
      toggleTheme,
    };
  }, [override, mode, activeColors, themeHydrated, reduceMotion, appState, width, height, setMode, toggleTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      mode: 'light', preference: 'system',
      isDark: false,
      colors: semanticColors.light,
      themeHydrated: true,
      reduceMotion: false,
      isAppActive: true,
      width: 390,
      height: 844,
      edge: 22,
      isCompactWidth: false,
      isShortHeight: false,
      setMode: () => {},
      toggleTheme: () => {},
    };
  }
  return ctx;
}
