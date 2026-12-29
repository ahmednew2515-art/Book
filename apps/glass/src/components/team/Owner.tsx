'use client';
import Link from 'next/link';
import {
  dayName, duration, formatDate, formatDateTime, formatMoney, useDashboard, type Membership,
} from '@booking/features';
import { Failure, Loading } from '../ui';

export function Dashboard({ me }: { me: Membership }) {
  const d = useDashboard(me.venueId);
  if (d.loading) return <Loading />;
  if (!d.data) return <Failure message={d.error} retry={d.reload} />;
  const x = d.data;
  const max = Math.max(...x.week.map((w) => w.lostMinutes), 1);
  const total = x.week.reduce((a, w) => a + w.lostMinutes, 0);
  return (
    <>
      {!me.setupCompleted && <p className="offline">صفحة الحجز لسه مقفولة. <Link href="/team/setup">كمّلي الإعداد</Link></p>}
      <header className="hero-num">
        <p>قيمة يوم {formatDate(x.date)}</p>
        <h1>{formatMoney(x.value).replace(' جنيه', '')} <small>جنيه</small></h1>
        <p data-testid="day-count">{x.count} مواعيد</p>
        <label className="check noprint">يوم تاني<input type="date" value={x.date} onChange={(e) => d.setDate(e.target.value || undefined)} /></label>
      </header>
      <div className="stats">
        <div className="pan" data-testid="deposit-received">عربون وصل<b>{formatMoney(x.depositReceived)}</b></div>
        <div className="pan">عربون منتظر<b>{formatMoney(x.depositWaiting)}</b>{x.depositWaiting > 0 && <Link href="/team/deposits">راجعي العربون</Link>}</div>
        <div className="pan">ما جتش<b>{x.noShowCount}</b></div>
        <div className="pan">دقايق ضاعت<b>{x.lostMinutes}</b></div>
      </div>
      <section className="pan">
        <h2>الإشغال {x.utilization}% من وقت الشيفتات</h2>
        <div className="rings">
          {x.byStaff.map((s) => (
            <div key={s.staffId}>
              <span className="ring">
                <svg viewBox="0 0 100 100" aria-hidden="true">
                  <circle cx="50" cy="50" r="42" />
                  <circle className="f" cx="50" cy="50" r="42" pathLength={100} strokeDasharray={`${Math.min(100, s.utilization)} 100`} />
                </svg>
                <b>{s.utilization}%</b>
              </span>
              <span>{s.name}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="pan">
        <h2>{total ? `${duration(total)} ضاعت في 7 أيام` : 'مفيش دقايق ضاعت في 7 أيام'}</h2>
        <p className="note">دقايق شغل راحت بسبب مواعيد ما حضرتش.</p>
        <div className="week" role="img" aria-label={x.week.map((w) => `${dayName(w.date)} ${w.lostMinutes} دقيقة`).join('، ')}>
          {x.week.map((w) => (
            <div key={w.date}>
              <span>{w.lostMinutes}</span>
              <u><i style={{ height: `${(w.lostMinutes / max) * 100}%` }} /></u>
              <span>{dayName(w.date).replace('ال', '')}</span>
            </div>
          ))}
        </div>
      </section>
      <p className="note">آخر تحديث {formatDateTime(Date.now())}</p>
    </>
  );
}
