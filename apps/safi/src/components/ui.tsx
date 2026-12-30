'use client';
import type { ReactNode } from 'react';
import { useOnline, useTheme } from '@booking/features';

export function ThemeButton({ className = 'btn ghost theme' }: { className?: string }) {
  const theme = useTheme();
  return (
    <button type="button" className={className} onClick={theme.toggle} suppressHydrationWarning>
      {theme.label}
    </button>
  );
}
export const Loading = ({ label = 'بنحمّل…' }: { label?: string }) => (
  <div className="state" role="status">
    <span className="pulse" aria-hidden="true" />
    <p>{label}</p>
  </div>
);
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;
export const Failure = ({ message, retry }: { message: string; retry?: () => void }) => (
  <div className="state">
    <p className="err" role="alert">{message}</p>
    {retry && <button type="button" className="btn" onClick={retry}>حاولي تاني</button>}
  </div>
);
export function Offline() {
  return useOnline() ? null : <p className="notice" role="status">مفيش اتصال بالإنترنت.</p>;
}
export const Feedback = ({ error, success }: { error?: string; success?: string }) => (
  <>
    {error ? <p className="err" role="alert">{error}</p> : null}
    {success ? <p className="good" role="status">{success}</p> : null}
  </>
);
