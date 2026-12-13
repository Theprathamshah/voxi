'use client';

import { useEffect, useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'theme';
const CHANGE_EVENT = 'voxi-theme-change';

function readTheme(): Theme {
  const saved = localStorage.getItem(STORAGE_KEY) as Theme | null;
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** Light/dark theme, persisted in localStorage, defaulting to the OS preference. */
export function useTheme() {
  // Server render (and hydration) uses 'dark'; the client then reads the real value.
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'dark' as Theme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const toggleTheme = () => {
    localStorage.setItem(STORAGE_KEY, theme === 'dark' ? 'light' : 'dark');
    window.dispatchEvent(new Event(CHANGE_EVENT));
  };

  return { theme, toggleTheme };
}
