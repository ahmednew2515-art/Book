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
      <h1>العربونات</h1>
      <section className="pan stack">
        <Feedback error={d.actionError} success={d.success} />
        {d.loading ? <Loading /> : d.error ? <Failure message={d.error} /> : !d.items?.length ? <Empty>مفيش عربون مستني.</Empty> : (
          <ul className="items">
            {d.items.map((b) => (
              <li key={b.id}>
                <div>
                  <b>{b.customerName}</b> · <span dir="ltr">{b.code}</span>
                  <small style={{ display: 'block' }}>{b.serviceName}، {formatDateTime(Date.parse(b.startsAt))}</small>
                  <small style={{ display: 'block' }}>
                    {formatMoney(b.deposit!.amount)}، {DEPOSIT_LABEL[b.deposit!.status]}، {STATUS_LABEL[b.status]}
                    {b.deposit!.claimedAt ? ' · قالت حوّلت' : ''}
                  </small>
                </div>
                <div className="row2">
                  {b.deposit!.status === 'waiting' && <button type="button" className="pri" disabled={d.busy} onClick={() => d.resolve(b.id, 'received')}>العربون وصل</button>}
                  {b.deposit!.status === 'refund_due' && (
                    <>
                      <button type="button" className="pri" disabled={d.busy} onClick={() => d.resolve(b.id, 'refunded')}>اترد العربون</button>
                      <button type="button" className="sec" disabled={d.busy} onClick={() => d.resolve(b.id, 'kept')}>محتفظين بيه</button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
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
      <h1>الإجازات</h1>
      <div className={manage ? 'cards split' : 'cards'}>
        <section className="pan stack">
          {t.loading ? <Loading /> : t.error ? <Failure message={t.error} /> : !t.items?.length ? <Empty>مفيش إجازات جاية.</Empty> : (
            <ul className="items">
              {t.items.map((o) => (
                <li key={o.id}>
                  <div>
                    <b>{o.staffName}</b>
                    <small style={{ display: 'block' }}>من {formatDateTime(Date.parse(o.start))}</small>
                    <small style={{ display: 'block' }}>لـ {formatDateTime(Date.parse(o.end))}{o.reason ? ` · ${o.reason}` : ''}</small>
                  </div>
                  {manage && <button type="button" className="sec danger" onClick={() => t.remove(o.id)}>شيلي</button>}
                </li>
              ))}
            </ul>
          )}
        </section>
        {manage && (
          <form className="pan form" onSubmit={(e) => { e.preventDefault(); void t.add(form); }}>
            <h2>إضافة إجازة أو غياب</h2>
            <label className="field">الموظفة
              <select required value={form.staffId} onChange={(e) => set({ staffId: e.target.value })}>
                <option value="">اختاري</option>
                {day.data?.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className="field">من<input type="datetime-local" required value={form.from} onChange={(e) => set({ from: e.target.value })} /></label>
            <label className="field">لـ<input type="datetime-local" required value={form.to} onChange={(e) => set({ to: e.target.value })} /></label>
            <label className="field">السبب (اختياري)<input value={form.reason} onChange={(e) => set({ reason: e.target.value })} /></label>
            <Feedback error={t.actionError} success={t.success} />
            <button type="submit" className="pri" disabled={t.busy}>سجلي الإجازة</button>
            {t.affected.length > 0 && (
              <div className="alts">
                <p className="warn">فيه حجوزات فوق الإجازة. انقليها من الجدول (ما اتلغاش حاجة):</p>
                <ul>{t.affected.map((b) => <li key={b.id}>{b.customerName}، {formatDateTime(Date.parse(b.startsAt))}</li>)}</ul>
              </div>
            )}
          </form>
        )}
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
  return (
    <section className="pan stack print">
      <div className="row2 between">
        <h1>{day.venueName} — {formatDate(day.date)}</h1>
        <button type="button" className="pri noprint" onClick={() => window.print()}>اطبعي</button>
      </div>
      {s.updatedAt && <p>آخر تحديث {formatTime(s.updatedAt, day.timezone)}</p>}
      {day.staff.map((p) => {
        const list = day.bookings.filter((b) => b.staffId === p.id && isVisible(b));
        return (
          <div key={p.id} className="wide-scroll">
            <h2>{p.name}</h2>
            {!list.length ? <p>مفيش مواعيد.</p> : (
              <table>
                <thead><tr><th>من</th><th>لـ</th><th>العميلة</th><th>الخدمة</th>{me.role !== 'staff' && <th>الموبايل</th>}<th>الحالة</th></tr></thead>
                <tbody>
                  {list.map((b) => (
                    <tr key={b.id}>
                      <td>{formatTime(Date.parse(b.startsAt), day.timezone)}</td><td>{formatTime(Date.parse(b.endsAt), day.timezone)}</td>
                      <td>{b.customerName}</td><td>{b.serviceName}</td>{me.role !== 'staff' && <td dir="ltr">{b.phone}</td>}<td>{STATUS_LABEL[b.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      })}
    </section>
  );
}
