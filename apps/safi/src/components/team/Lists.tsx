'use client';
import { useState } from 'react';
import {
  allowed, DEPOSIT_LABEL, formatDateTime, formatMoney, STATUS_LABEL, useDeposits, useSchedule, useTimeOff, isVisible, formatDate, formatTime,
  type Membership,
} from '@booking/features';
import { Empty, Failure, Feedback, Loading } from '../ui';

export function Deposits({ me }: { me: Membership }) {
  const d = useDeposits(me.venueId);
  return (
    <>
      <header className="top"><div><h1>العربونات</h1><p className="muted">اللي مستني تأكيدك أو لازم يترد</p></div></header>
      <Feedback error={d.actionError} success={d.success} />
      {d.loading ? <Loading /> : d.error ? <Failure message={d.error} /> : !d.items?.length ? <div className="card"><Empty>مفيش عربون مستني.</Empty></div> : (
        <ul className="tiles">
          {d.items.map((b) => (
            <li key={b.id} className="card">
              <div className="split"><b>{b.customerName}</b><strong>{formatMoney(b.deposit!.amount)}</strong></div>
              <p className="muted">{b.serviceName}، {formatDateTime(Date.parse(b.startsAt))} · كود <span dir="ltr">{b.code}</span></p>
              <p>{DEPOSIT_LABEL[b.deposit!.status]}، {STATUS_LABEL[b.status]}{b.deposit!.claimedAt ? <b className="warn"> · قالت حوّلت</b> : null}</p>
              <div className="actions">
                {b.deposit!.status === 'waiting' && <button type="button" className="btn main" disabled={d.busy} onClick={() => d.resolve(b.id, 'received')}>العربون وصل</button>}
                {b.deposit!.status === 'refund_due' && (
                  <>
                    <button type="button" className="btn main" disabled={d.busy} onClick={() => d.resolve(b.id, 'refunded')}>اترد العربون</button>
                    <button type="button" className="btn" disabled={d.busy} onClick={() => d.resolve(b.id, 'kept')}>محتفظين بيه</button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function TimeOff({ me }: { me: Membership }) {
  const manage = allowed(me.role, 'timeoff.manage');
  const t = useTimeOff(me.venueId);
  const day = useSchedule(manage ? me.venueId : undefined);
  const [form, setForm] = useState({ staffId: '', from: '', to: '', reason: '' });
  const set = (p: Partial<typeof form>) => setForm({ ...form, ...p });
  return (
    <>
      <header className="top"><div><h1>الإجازات</h1><p className="muted">الحجوزات ما بتتلغيش لوحدها</p></div></header>
      <div className={manage ? 'cols' : ''}>
        {manage && (
          <form className="card stack" onSubmit={(e) => { e.preventDefault(); void t.add(form); }}>
            <h2>إجازة أو غياب جديد</h2>
            <div>
              <p className="muted">الموظفة</p>
              <div className="chips" role="group" aria-label="الموظفة">
                {day.data?.staff.map((s) => <button type="button" key={s.id} className="chip" aria-pressed={form.staffId === s.id} onClick={() => set({ staffId: s.id })}>{s.name}</button>)}
              </div>
            </div>
            <div className="two">
              <label className="field">من<input type="datetime-local" required value={form.from} onChange={(e) => set({ from: e.target.value })} /></label>
              <label className="field">لـ<input type="datetime-local" required value={form.to} onChange={(e) => set({ to: e.target.value })} /></label>
            </div>
            <label className="field">السبب (اختياري)<input value={form.reason} onChange={(e) => set({ reason: e.target.value })} /></label>
            <Feedback error={t.actionError} success={t.success} />
            <button type="submit" className="btn main" disabled={t.busy || !form.staffId}>سجلي الإجازة</button>
            {t.affected.length > 0 && (
              <div className="box warnbox">
                <p>فيه حجوزات فوق الإجازة. انقليها من الجدول (ما اتلغاش حاجة):</p>
                <ul>{t.affected.map((b) => <li key={b.id}>{b.customerName}، {formatDateTime(Date.parse(b.startsAt))}</li>)}</ul>
              </div>
            )}
          </form>
        )}
        <section className="card">
          <h2>الجاية</h2>
          {t.loading ? <Loading /> : t.error ? <Failure message={t.error} /> : !t.items?.length ? <Empty>مفيش إجازات جاية.</Empty> : (
            <ul className="rows">
              {t.items.map((o) => (
                <li key={o.id}>
                  <div><b>{o.staffName}</b><small>من {formatDateTime(Date.parse(o.start))}</small><small>لـ {formatDateTime(Date.parse(o.end))}{o.reason ? ` · ${o.reason}` : ''}</small></div>
                  {manage && <button type="button" className="btn danger" onClick={() => t.remove(o.id)}>شيلي</button>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

export function Print({ me, date }: { me: Membership; date?: string }) {
  const s = useSchedule(me.venueId);
  const [set, setDone] = useState(false);
  if (date && !set && s.data) {
    s.setDate(date);
    setDone(true);
  }
  if (s.loading || !s.data) return <Loading />;
  const day = s.data;
  const list = day.bookings.filter(isVisible).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  return (
    <section className="card print">
      <div className="split">
        <h1>{day.venueName} — {formatDate(day.date)}</h1>
        <button type="button" className="btn main noprint" onClick={() => window.print()}>اطبعي</button>
      </div>
      {s.updatedAt && <p>آخر تحديث {formatTime(s.updatedAt, day.timezone)}</p>}
      {!list.length ? <p>مفيش مواعيد.</p> : (
        <div className="scroll-x">
          <table>
            <thead><tr><th>من</th><th>لـ</th><th>العميلة</th><th>الخدمة</th><th>الموظفة</th>{me.role !== 'staff' && <th>الموبايل</th>}<th>الحالة</th></tr></thead>
            <tbody>
              {list.map((b) => (
                <tr key={b.id}>
                  <td>{formatTime(Date.parse(b.startsAt), day.timezone)}</td><td>{formatTime(Date.parse(b.endsAt), day.timezone)}</td>
                  <td>{b.customerName}</td><td>{b.serviceName}</td><td>{day.staff.find((p) => p.id === b.staffId)?.name}</td>
                  {me.role !== 'staff' && <td dir="ltr">{b.phone}</td>}<td>{STATUS_LABEL[b.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
