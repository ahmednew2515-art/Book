'use client';
import Link from 'next/link';
import { dayName, duration, formatDate, formatMoney, useDashboard, type Membership } from '@booking/features';
import { Failure, Loading, Ring } from '../ui';

export function Dashboard({ me }: { me: Membership }) {
  const d = useDashboard(me.venueId);
  if (d.loading) return <Loading />;
  if (!d.data) return <Failure message={d.error} retry={d.reload} />;
  const x = d.data;
  const max = Math.max(...x.week.map((w) => w.lostMinutes), 1);
  const total = x.week.reduce((a, w) => a + w.lostMinutes, 0);
  return (
    <>
      <div className="title">
        <h1>{formatDate(x.date)}</h1>
        <input type="date" className="date" aria-label="يوم تاني" value={x.date} onChange={(e) => d.setDate(e.target.value || undefined)} />
      </div>
      {!me.setupCompleted && <p className="offline">صفحة الحجز لسه مقفولة. <Link href="/team/setup">كمّلي الإعداد</Link></p>}
      <div className="board">
        <section className="soft gauge">
          <h2>المكان مشغول قد إيه؟</h2>
          <Ring part={x.utilization / 100}><b>{x.utilization}%</b><small>من وقت الشيفتات</small></Ring>
          <p data-testid="day-count"><b>{formatMoney(x.value)}</b> قيمة {x.count} مواعيد</p>
        </section>
        <div className="stack">
          <div className="figs">
            <div data-testid="deposit-received">عربون وصل<b>{formatMoney(x.depositReceived)}</b></div>
            <div>عربون منتظر<b>{formatMoney(x.depositWaiting)}</b>{x.depositWaiting > 0 && <Link href="/team/deposits">راجعي العربون</Link>}</div>
            <div>ما جتش<b>{x.noShowCount}</b></div>
            <div>دقايق ضاعت<b>{x.lostMinutes}</b></div>
          </div>
          <section className="soft stack">
            <h2>الفريق</h2>
            {x.byStaff.map((s) => (
              <div key={s.staffId} className="meter"><span>{s.name}</span><i><b style={{ width: `${Math.min(100, s.utilization)}%` }} /></i><span>{s.utilization}%</span></div>
            ))}
          </section>
          <section className="soft stack">
            <h2>{total ? `${duration(total)} ضاعت في 7 أيام` : 'مفيش دقايق ضاعت في 7 أيام'}</h2>
            <div className="week" role="img" aria-label={x.week.map((w) => `${dayName(w.date)} ${w.lostMinutes} دقيقة`).join('، ')}>
              {x.week.map((w) => (
                <div key={w.date}><span>{w.lostMinutes}</span><u><i style={{ height: `${(w.lostMinutes / max) * 100}%` }} /></u><span>{dayName(w.date).replace('ال', '')}</span></div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
