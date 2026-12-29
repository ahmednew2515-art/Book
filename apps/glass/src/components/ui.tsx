'use client';
import type { ReactNode } from 'react';
import { useOnline, useTheme } from '@booking/features';

export function ThemeButton() {
  const theme = useTheme();
  return (
    <button type="button" className="themebtn lq" onClick={theme.toggle} suppressHydrationWarning>
      {theme.label}
    </button>
  );
}

export const Loading = ({ label = 'بنحمّل…' }: { label?: string }) => (
  <div className="state" role="status">
    <div className="spin" aria-hidden="true" />
    <p>{label}</p>
  </div>
);
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;
export const Failure = ({ message, retry }: { message: string; retry?: () => void }) => (
  <div className="state">
    <p className="err" role="alert">{message}</p>
    {retry && <button type="button" className="sec" onClick={retry}>حاولي تاني</button>}
  </div>
);
export function Offline() {
  return useOnline() ? null : <p className="offline" role="status">مفيش اتصال بالإنترنت.</p>;
}
/** رسالة نجاح/خطأ لعملية */
export const Feedback = ({ error, success }: { error?: string; success?: string }) => (
  <>
    {error ? <p className="err" role="alert">{error}</p> : null}
    {success ? <p className="okmsg" role="status">{success}</p> : null}
  </>
);
