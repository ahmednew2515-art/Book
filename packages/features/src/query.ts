import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ApiError, NetworkError } from '@booking/contracts';

export const messageOf = (e: unknown) => (e instanceof ApiError || e instanceof NetworkError ? e.message : 'حصلت مشكلة. جربي تاني.');

const subscribe = (cb: () => void) => {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
};
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine, () => true);

/** تحميل / خطأ / بيانات. بيعيد التحميل لما المفتاح يتغير، وبيحتفظ بالبيانات القديمة أثناء التحديث */
export function useQuery<T>(key: string | null, fn: () => Promise<T>) {
  const [state, setState] = useState<{ key: string | null; data?: T; error?: unknown; loading: boolean }>({ key, loading: !!key });
  const [tick, setTick] = useState(0);
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  useEffect(() => {
    if (!key) return;
    let alive = true;
    setState((s) => ({ key, data: s.key === key ? s.data : undefined, loading: true }));
    ref.current().then(
      (data) => alive && setState({ key, data, loading: false }),
      (error: unknown) => alive && setState((s) => ({ key, data: s.data, error, loading: false })),
    );
    return () => {
      alive = false;
    };
  }, [key, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const current = state.key === key;
  return {
    data: current ? state.data : undefined,
    error: current ? state.error : undefined,
    loading: current ? state.loading : !!key,
    reload,
  };
}

/** عملية تعديل: مشغولة / خطأ / نجحت. بتمنع الضغط المزدوج */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [success, setSuccess] = useState('');
  const lock = useRef(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>, done = ''): Promise<T | undefined> => {
    if (lock.current) return undefined;
    lock.current = true;
    setBusy(true);
    setError(null);
    setSuccess('');
    try {
      const out = await fn();
      setSuccess(done);
      return out;
    } catch (e) {
      setError(e);
      return undefined;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, []);
  const clear = useCallback(() => {
    setError(null);
    setSuccess('');
  }, []);
  return { busy, error, message: error ? messageOf(error) : '', success, run, clear };
}
export type Action = ReturnType<typeof useAction>;

/** ساعة بتتحدث، ومتظبطة على وقت السيرفر */
export function useNow(serverNow?: string, everyMs = 1000) {
  const [now, setNow] = useState(() => (serverNow ? Date.parse(serverNow) : Date.now()));
  useEffect(() => {
    const skew = serverNow ? Date.parse(serverNow) - Date.now() : 0;
    const tick = () => setNow(Date.now() + skew);
    tick();
    const t = setInterval(tick, everyMs);
    return () => clearInterval(t);
  }, [serverNow, everyMs]);
  return now;
}

export const countdown = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};
