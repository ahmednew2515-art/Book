'use client';
import Link from 'next/link';
import { addDays, attentionItems, dayName, duration, formatDate, formatDateTime, formatMoney, useDashboard, type Membership } from '@booking/features';
import { Failure, Loading } from '../ui';

function Columns({ title, data }: { title: string; data: { date: string; value: number; label: string }[] }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <section className="card">
      <h2>{title}</h2>
      <div className="week" role="img" aria-label={data.map((d) => `${dayName(d.date)} ${d.label}`).join('، ')}>
        {data.map((d) => (
          <div key={d.date}><span>{d.label}</span><u><i style={{ height: `${(d.value / max) * 100}%` }} /></u><span>{dayName(d.date).replace('ال', '')}</span></div>
        ))}
      </div>
    </section>
  );
}

export function Dashboard({ me }: { me: Membership }) {
  const d = useDashboard(me.venueId);
  if (d.loading) return <Loading />;
  if (!d.data) return <Failure message={d.error} retry={d.reload} />;
  const x = d.data;
  const todo = attentionItems(x.attention);
  const weekValue = x.week.reduce((a, w) => a + w.value, 0);
  const lost = x.week.reduce((a, w) => a + w.lostMinutes, 0);
  return (
    <>
      <header className="top">
        <div><h1>اللوحة</h1><p className="muted">{formatDate(x.date)}</p></div>
        <div className="actions noprint">
          <button type="button" className="btn" onClick={() => d.setDate(addDays(x.date, -1))}>اللي قبله</button>
          <input type="date" className="input" aria-label="يوم تاني" value={x.date} onChange={(e) => d.setDate(e.target.value || undefined)} />
          <button type="button" className="btn" onClick={() => d.setDate(addDays(x.date, 1))}>اللي بعده</button>
        </div>
      </header>
      {!me.setupCompleted && <p className="notice">صفحة الحجز لسه مقفولة. <Link href="/team/setup">كمّلي الإعداد</Link></p>}
      <section className={`card ${todo.length ? 'warnbox' : ''}`}>
        <h2>محتاج منك دلوقتي</h2>
        {todo.length ? (
          <ul className="rows">{todo.map((t) => <li key={t.key}><span><b>{t.count}</b> {t.text}</span><Link className="btn" href={t.href}>افتحي</Link></li>)}</ul>
        ) : <p className="muted">مفيش حاجة مستنياكي.</p>}
      </section>
      <div className="stats">
        <div className="card"><small>قيمة اليوم</small><b>{formatMoney(x.value)}</b><p className="muted" data-testid="day-count">{x.count} مواعيد</p></div>
        <div className="card" data-testid="deposit-received"><small>عربون وصل</small><b>{formatMoney(x.depositReceived)}</b></div>
        <div className="card"><small>عربون منتظر</small><b>{formatMoney(x.depositWaiting)}</b></div>
        <div className="card"><small>الإشغال</small><b>{x.utilization}%</b></div>
        <div className="card"><small>ما جتش</small><b>{x.noShowCount}</b></div>
        <div className="card"><small>دقايق ضاعت</small><b>{x.lostMinutes}</b></div>
      </div>
      <div className="cols">
        <section className="card">
          <h2>الفريق</h2>
          {x.byStaff.map((s) => (
            <div key={s.staffId} className="meter"><span>{s.name}</span><i><b style={{ width: `${Math.min(100, s.utilization)}%` }} /></i><span>{s.utilization}%</span></div>
          ))}
        </section>
        <Columns title={`${formatMoney(weekValue)} في آخر 7 أيام`} data={x.week.map((w) => ({ date: w.date, value: w.value, label: (w.value / 100).toLocaleString('en') }))} />
        {lost > 0 && <Columns title={`${duration(lost)} ضاعت في 7 أيام`} data={x.week.map((w) => ({ date: w.date, value: w.lostMinutes, label: String(w.lostMinutes) }))} />}
      </div>
      <p className="muted">{d.live === 'live' ? 'الأرقام بتتحدث لوحدها' : 'التحديث المباشر مقطوع، بنحاول تاني'}{d.updatedAt ? ` · آخر تحديث ${formatDateTime(d.updatedAt)}` : ''}</p>
    </>
  );
}
