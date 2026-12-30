'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { allowed, useSession, type Membership } from '@booking/features';
import { Failure, Loading, Offline, ThemeButton } from '../ui';

const GROUPS = [
  ['الشغل', [['/team', 'الجدول', 'schedule.own'], ['/team/deposits', 'العربونات', 'deposit.manage'], ['/team/timeoff', 'الإجازات', 'timeoff.view_own'], ['/team/owner', 'اللوحة', 'reports.view']]],
  ['المكان', [['/team/services', 'الخدمات', 'venue.manage'], ['/team/staff', 'الفريق', 'venue.manage'], ['/team/resources', 'الكراسي والأجهزة', 'venue.manage'], ['/team/hours', 'المواعيد', 'venue.manage'], ['/team/settings', 'الإعدادات', 'venue.manage']]],
  ['البيانات', [['/team/log', 'السجل', 'reports.view'], ['/team/export', 'التصدير', 'reports.view']]],
] as const;
type Need = (typeof GROUPS)[number][1][number][2];

export function Shell({ children, need }: { children: (m: Membership) => ReactNode; need?: Need }) {
  const session = useSession();
  const path = usePathname();
  const m = session.membership;
  useEffect(() => {
    document.querySelector('.side [aria-current=page]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [path, m?.role]);
  if (session.loading) return <Loading />;
  if (!m) return session.error ? <Failure message={session.error} retry={session.reload} /> : <Loading />;
  return (
    <div className="app">
      <nav className="side" aria-label="القايمة">
        {GROUPS.map(([title, links]) => {
          const mine = links.filter(([, , p]) => allowed(m.role, p));
          return !mine.length ? null : (
            <div key={title} className="group">
              <p aria-hidden="true">{title}</p>
              {mine.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>{label}</Link>)}
            </div>
          );
        })}
        <div className="group end">
          <ThemeButton className="navbtn" />
          <button type="button" className="navbtn" onClick={session.logout}>خروج</button>
        </div>
      </nav>
      <main className="page">
        <Offline />
        {need && !allowed(m.role, need) ? <Failure message="الصفحة دي مش متاحة لحسابك" /> : children(m)}
      </main>
    </div>
  );
}
