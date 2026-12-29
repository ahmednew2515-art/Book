'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { allowed, useSession, useTheme, type Membership } from '@booking/features';
import { Failure, Loading, Offline } from '../ui';

const LINKS = [
  ['/team', 'الجدول', 'schedule.own'],
  ['/team/deposits', 'العربونات', 'deposit.manage'],
  ['/team/timeoff', 'الإجازات', 'timeoff.view_own'],
  ['/team/owner', 'اللوحة', 'reports.view'],
  ['/team/services', 'الخدمات', 'venue.manage'],
  ['/team/staff', 'الفريق', 'venue.manage'],
  ['/team/resources', 'الكراسي والأجهزة', 'venue.manage'],
  ['/team/hours', 'المواعيد', 'venue.manage'],
  ['/team/settings', 'الإعدادات', 'venue.manage'],
  ['/team/log', 'السجل', 'reports.view'],
  ['/team/export', 'التصدير', 'reports.view'],
] as const;

export function Shell({ children, need }: { children: (m: Membership) => ReactNode; need?: (typeof LINKS)[number][2] }) {
  const session = useSession();
  const theme = useTheme();
  const path = usePathname();
  const m = session.membership;
  useEffect(() => {
    document.querySelector('.teamnav [aria-current=page]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [path, m?.role]);
  if (session.loading) return <Loading />;
  if (!m) return session.error ? <Failure message={session.error} retry={session.reload} /> : <Loading />;
  return (
    <>
      <nav className="teamnav lq" aria-label="القايمة">
        {LINKS.filter(([, , p]) => allowed(m.role, p)).map(([href, label]) => (
          <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>{label}</Link>
        ))}
        <button type="button" className="end" onClick={theme.toggle} suppressHydrationWarning>{theme.label}</button>
        <button type="button" onClick={session.logout}>خروج</button>
      </nav>
      <main className="page">
        <Offline />
        {need && !allowed(m.role, need) ? <Failure message="الصفحة دي مش متاحة لحسابك" /> : children(m)}
      </main>
    </>
  );
}
