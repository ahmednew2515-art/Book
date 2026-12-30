'use client';
import { useState } from 'react';
import {
  actionsFor, addDays, canWaive, DEPOSIT_LABEL, formatMoney, formatTime, MESSAGE_LABEL, MESSAGE_STATUS, STAGE_LABEL, STATUS_LABEL,
  stageTimes, type BookingPanel, type DaySchedule, type Membership, type PanelAction,
} from '@booking/features';
import { Empty, Failure, Feedback, Loading } from '../ui';

export function Panel({ panel: p, day, me, readOnly, onSelect }: { panel: BookingPanel; day: DaySchedule; me: Membership; readOnly: boolean; onSelect: (id: string) => void }) {
  const [ask, setAsk] = useState<PanelAction | null>(null);
  const [waiving, setWaiving] = useState(false);
  const b = p.booking;
  if (p.loading) return <Loading />;
  if (p.loadError) return <Failure message={p.loadError} />;
  if (!b) return <Empty>اختاري معاد عشان تشوفي تفاصيله.</Empty>;
  const tz = day.timezone;
  return (
    <div className="stack">
      <div className="split">
        <h2>{b.customerName}</h2>
        <span className={`tag ${b.status}`}>{STATUS_LABEL[b.status]}</span>
      </div>
      <p>
        {b.serviceName} مع {day.staff.find((s) => s.id === b.staffId)?.name}، {formatTime(Date.parse(b.startsAt), tz)} لـ {formatTime(Date.parse(b.endsAt), tz)}
      </p>
      <ol className="timeline">
        {stageTimes(b).map((s, i) => (
          <li key={i}>
            <span>{formatTime(s.at, tz)}</span>
            <b>{STAGE_LABEL[s.kind]}{s.needsStaff ? '' : ' (الموظفة فاضية)'}</b>
            <small>{s.minutes} دقيقة</small>
          </li>
        ))}
      </ol>
      <p>
        {formatMoney(b.price)}
        {b.deposit && <>، العربون {formatMoney(b.deposit.amount)}: <b>{DEPOSIT_LABEL[b.deposit.status]}</b>{b.deposit.claimedAt && b.deposit.status === 'waiting' ? ' (قالت حوّلت)' : ''}</>}
        {b.deposit?.waiveReason ? ` — ${b.deposit.waiveReason}` : ''}
      </p>
      <p className="muted">كود <span dir="ltr">{b.code}</span>{b.resources.length ? `، ${b.resources.join('، ')}` : ''}{b.source === 'phone' ? '، حجز تليفون' : ''}</p>
      {b.phone && <p><a href={`tel:${b.phone}`} dir="ltr">{b.phone}</a></p>}
      {b.status === 'pending_deposit' && b.holdExpiresAt && <p className="warn">محفوظ لحد {formatTime(Date.parse(b.holdExpiresAt), tz)}</p>}
      <Feedback error={p.error} success={p.success} />
      {p.affected.length > 0 && (
        <div className="box warnbox">
          <p className="warn">الحجوزات المتأثرة (انقليها الأول):</p>
          <ul>{p.affected.map((x) => <li key={x.id}><button type="button" className="btn" onClick={() => onSelect(x.id)}>افتحي حجز {x.customerName}، {formatTime(Date.parse(x.startsAt), tz)}</button></li>)}</ul>
        </div>
      )}
      {p.alternatives.length > 0 && <p className="warn">الوقت اتاخد، فالعربون اتسجل «مستحق الرد». مواعيد بديلة: {p.alternatives.map((s) => s.label).join('، ')}</p>}
      {ask ? (
        <div className="box warnbox" role="alertdialog" aria-label="تأكيد">
          <p>{ask.confirm}</p>
          <div className="actions">
            <button type="button" className="btn main" disabled={p.busy} onClick={() => { void ask.run(); setAsk(null); }}>أيوه، {ask.label}</button>
            <button type="button" className="btn" onClick={() => setAsk(null)}>لأ</button>
          </div>
        </div>
      ) : (
        <div className="actions">
          {actionsFor(b, me.role, p).map((a) => (
            <button type="button" key={a.key} className={`btn ${a.primary ? 'main' : ''} ${a.danger ? 'danger' : ''}`} disabled={p.busy || readOnly}
              onClick={() => (a.confirm ? setAsk(a) : void a.run())}>
              {a.label}
            </button>
          ))}
          {canWaive(b, me.role) && <button type="button" className="btn" disabled={readOnly} onClick={() => setWaiving(!waiving)}>إعفاء من العربون</button>}
        </div>
      )}
      {waiving && canWaive(b, me.role) && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); void p.deposit({ action: 'waive', reason: String(new FormData(e.currentTarget).get('reason')) }); setWaiving(false); }}>
          <label className="field">سبب الإعفاء<input name="reason" required minLength={3} /></label>
          <button type="submit" className="btn">تأكيد الإعفاء</button>
        </form>
      )}
      {p.move.state && (
        <div className="box stack">
          <h3>تغيير المعاد</h3>
          <div className="actions">
            <button type="button" className="btn" onClick={() => p.move.set({ date: addDays(p.move.state!.date, -1) })}>اليوم اللي قبله</button>
            <input type="date" aria-label="التاريخ الجديد" value={p.move.state.date} onChange={(e) => e.target.value && p.move.set({ date: e.target.value })} />
            <button type="button" className="btn" onClick={() => p.move.set({ date: addDays(p.move.state!.date, 1) })}>اليوم اللي بعده</button>
          </div>
          <label className="field">الموظفة
            <select value={p.move.state.staffId} onChange={(e) => p.move.set({ staffId: e.target.value })}>
              {(day.services.find((s) => s.id === b.serviceId)?.staffIds ?? []).map((id) => <option key={id} value={id}>{day.staff.find((s) => s.id === id)?.name}</option>)}
            </select>
          </label>
          <div className="times" role="group" aria-label="مواعيد النقل">
            {p.move.loading ? <Loading /> : p.move.slots.length ? p.move.slots.map((s) => (
              <button type="button" key={s.start} className="chip slot" aria-pressed={p.move.state!.start === s.start} onClick={() => p.move.set({ start: s.start })}>{s.label}</button>
            )) : <Empty>مفيش مواعيد فاضية.</Empty>}
          </div>
          <div className="actions">
            <button type="button" className="btn main" disabled={!p.move.state.start || p.busy} onClick={p.move.submit}>انقلي المعاد</button>
            <button type="button" className="btn" onClick={p.move.close}>رجوع</button>
          </div>
        </div>
      )}
      {b.messages.length > 0 && (
        <div>
          <h3>الرسايل</h3>
          {b.messages.map((m) => (
            <div key={m.id} className="msg">
              <span>{MESSAGE_LABEL[m.kind]} · <b className={m.status === 'failed' ? 'err' : ''}>{MESSAGE_STATUS[m.status]}</b></span>
              {m.error && <span className="err">{m.error}</span>}
              {m.waUrl && (
                <div className="actions">
                  <a className="btn" href={m.waUrl} target="_blank" rel="noopener noreferrer">ابعتيها على واتساب</a>
                  <button type="button" className="btn" onClick={() => p.sent(m.id)}>اتبعتت</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
