import type { DaySchedule, Me } from '@booking/contracts';

const PREFIX = 'bk:';
const read = <T>(key: string): T | null => {
  try {
    const v = localStorage.getItem(PREFIX + key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* المساحة مليانة أو التخزين مقفول */
  }
};

export const saveSession = (me: Me) => write('me', me);
export const readSession = () => read<Me>('me');

export interface Snapshot { savedAt: number; days: Record<string, DaySchedule>; today: string }
export const readSnapshot = (venueId: string) => read<Snapshot>(`day:${venueId}`);
export const saveSnapshot = (venueId: string, today: DaySchedule, tomorrow: DaySchedule) =>
  write(`day:${venueId}`, { savedAt: Date.now(), today: today.date, days: { [today.date]: today, [tomorrow.date]: tomorrow } } satisfies Snapshot);

/** عند تسجيل الخروج أو انتهاء الجلسة: كل البيانات تتمسح من الجهاز */
export async function clearDevice() {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
    if ('caches' in window) await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  } catch {
    /* مفيش حاجة تتمسح */
  }
}

export function registerServiceWorker() {
  if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') void navigator.serviceWorker.register('/sw.js').catch(() => {});
}
