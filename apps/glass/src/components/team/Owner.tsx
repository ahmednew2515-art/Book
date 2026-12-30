'use client';
import Link from 'next/link';
import {
  addDays, attentionItems, dayName, duration, formatDate, formatDateTime, formatMoney, useDashboard, type Membership,
} from '@booking/features';
import { Failure, Loading } from '../ui';

export function Dashboard({ me }: { me: Membership }) {
  const d = useDashboard(me.venueId);
  if (d.loading) return <Loading />;
  if (!d.data) return <Failure message={d.error} retry={d.reload} />;
  const x = d.data;
  const max = Math.max(...x.week.map((w) => w.lostMinutes), 1);
  const total = x.week.reduce((a, w) => a + w.lostMinutes, 0);
  const maxValue = Math.max(...x.week.map((w) => w.value), 1);
  const weekValue = x.week.reduce((a, w) => a + w.value, 0);
  const todo = attentionItems(x.attention);
  return (
    <>
      {!me.setupCompleted && <p className="offline">صفحة الحجز لسه مقفولة. <Link href="/team/setup">كمّلي الإعداد</Link></p>}
      <header className="pan dash-head">
        <div>
          <p className="note">قيمة يوم {formatDate(x.date)}</p>
          <h1>{formatMoney(x.value).replace(' جنيه', '')} <small>جنيه</small></h1>
          <p data-testid="day-count">{x.count} مواعيد</p>
        </div>
        <div className="row2 noprint">
          <button type="button" className="sec" onClick={() => d.setDate(addDays(x.date, -1))}>اليوم اللي قبله</button>
          <label className="check">يوم تاني<input type="date" value={x.date} onChange={(e) => d.setDate(e.target.value || undefined)} /></label>
          <button type="button" className="sec" onClick={() => d.setDate(addDays(x.date, 1))}>اليوم اللي بعده</button>
        </div>
      </header>
      <section className="pan">
        <h2>محتاج منك دلوقتي</h2>
        {todo.length ? (
          <ul className="items todo">{todo.map((t) => <li key={t.key}><span><b>{t.count}</b> {t.text}</span><Link className="sec" href={t.href}>افتحي</Link></li>)}</ul>
        ) : <p className="note">مفيش حاجة مستنياكي.</p>}
      </section>
      <div className="stats">
        <div className="pan" data-testid="deposit-received">عربون وصل<b>{formatMoney(x.depositReceived)}</b></div>
        <div className="pan">عربون منتظر<b>{formatMoney(x.depositWaiting)}</b></div>
        <div className="pan">ما جتش<b>{x.noShowCount}</b></div>
        <div className="pan">دقايق ضاعت<b>{x.lostMinutes}</b></div>
      </div>
      <div className="dash-grid">
        <section className="pan">
          <h2>الإشغال {x.utilization}% من وقت الشيفتات</h2>
          <div className="meters">
            {x.byStaff.map((s) => (
              <div key={s.staffId}><span>{s.name}</span><i><b style={{ width: `${Math.min(100, s.utilization)}%` }} /></i><span>{s.utilization}%</span></div>
            ))}
          </div>
        </section>
        <section className="pan">
          <h2>{formatMoney(weekValue)} في آخر 7 أيام</h2>
          <div className="week" role="img" aria-label={x.week.map((w) => `${dayName(w.date)} ${formatMoney(w.value)}`).join('، ')}>
            {x.week.map((w) => (
              <div key={w.date}><span>{(w.value / 100).toLocaleString('en')}</span><u><i style={{ height: `${(w.value / maxValue) * 100}%` }} /></u><span>{dayName(w.date).replace('ال', '')}</span></div>
            ))}
          </div>
        </section>
        <section className="pan">
          <h2>{total ? `${duration(total)} ضاعت في 7 أيام` : 'مفيش دقايق ضاعت في 7 أيام'}</h2>
          <p className="note">دقايق شغل راحت بسبب مواعيد ما حضرتش.</p>
          {total > 0 && (
            <div className="week" role="img" aria-label={x.week.map((w) => `${dayName(w.date)} ${w.lostMinutes} دقيقة`).join('، ')}>
              {x.week.map((w) => (
                <div key={w.date}><span>{w.lostMinutes}</span><u><i style={{ height: `${(w.lostMinutes / max) * 100}%` }} /></u><span>{dayName(w.date).replace('ال', '')}</span></div>
              ))}
            </div>
          )}
        </section>
      </div>
      <p className="note">{d.live === 'live' ? 'الأرقام بتتحدث لوحدها' : 'التحديث المباشر مقطوع، بنحاول تاني'}{d.updatedAt ? ` · آخر تحديث ${formatDateTime(d.updatedAt)}` : ''}</p>
    </>
  );
}
