import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
export function useTheme() {
  const mode = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => (document.documentElement.dataset.m === 'n' ? 'n' : 'd'),
    () => 'd' as const,
  );
  const toggle = () => {
    const next = mode === 'n' ? 'd' : 'n';
    document.documentElement.dataset.m = next;
    try {
      localStorage.setItem('theme', next);
    } catch {
      /* التخزين مقفول */
    }
    listeners.forEach((l) => l());
  };
  return { mode, toggle, label: mode === 'n' ? 'نهار' : 'ليل' };
}
export { themeScript } from './theme-script';
