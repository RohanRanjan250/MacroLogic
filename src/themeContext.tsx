import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { darkColors, lightColors, darkGradients, lightGradients, ColorPalette, GradientSet } from './theme';

export type ThemeMode = 'light' | 'dark';

interface ThemeContextValue {
  mode: ThemeMode;
  colors: ColorPalette;
  gradients: GradientSet;
  toggleMode: () => void;
  setMode: (m: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const STORAGE_KEY = 'aurafit_theme_mode';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Default light — the app's aesthetic now, dark is the opt-in switch in Settings.
  const [mode, setModeState] = useState<ThemeMode>('light');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then(saved => {
      if (saved === 'light' || saved === 'dark') setModeState(saved);
    });
  }, []);

  const setMode = useCallback((m: ThemeMode) => {
    setModeState(m);
    AsyncStorage.setItem(STORAGE_KEY, m);
  }, []);

  const toggleMode = useCallback(() => {
    setModeState(prev => {
      const next: ThemeMode = prev === 'light' ? 'dark' : 'light';
      AsyncStorage.setItem(STORAGE_KEY, next);
      return next;
    });
  }, []);

  const colors = mode === 'light' ? lightColors : darkColors;
  const gradients = mode === 'light' ? lightGradients : darkGradients;

  return (
    <ThemeContext.Provider value={{ mode, colors, gradients, toggleMode, setMode }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be inside ThemeProvider');
  return ctx;
}

/** Shortcut for the common case of just needing the current palette. */
export function useThemeColors(): ColorPalette {
  return useTheme().colors;
}

export function useGradients(): GradientSet {
  return useTheme().gradients;
}
