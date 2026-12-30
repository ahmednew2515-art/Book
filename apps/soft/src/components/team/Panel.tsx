'use client';
import { useState } from 'react';
import {
  actionsFor, addDays, canWaive, DEPOSIT_LABEL, formatMoney, formatTime, MESSAGE_LABEL, MESSAGE_STATUS, STAGE_LABEL, STATUS_LABEL,
  stageTimes, type BookingPanel, type DaySchedule, type Membership, type PanelAction,
} from '@booking/features';
import { Dial } from '../Dial';
import { Empty, Failure, Feedback, Loading } from '../ui';

export function Panel({ panel: p, day, me, readOnly, onSelect }: { panel: BookingPanel; day: DaySchedule; me: Membership; readOnly: boolean; onSelect: (id: string) => void }) {
  const [ask, setAsk] = useState<PanelAction | null>(null);
  const [waiving, setWaiving] = useState(false);
  const b = p.booking;
  if (p.loading) return <Loading />;
  if (p.loadError) return <Failure message={p.loadError} />;
  if (!b) return <Empty>اختاري معاد عشان تشوفي تفاصيله.</Empty>;
  const tz = day.timezone;
  const actions = actionsFor(b, me.role, p);
  return (
    <>
      <header className="stack">
        <h2>{b.customerName}</h2>
        <p>
          <span className={`stt ${b.status}`}>{STATUS_LABEL[b.status]}</span> · {b.serviceName} مع {day.staff.find((s) => s.id === b.staffId)?.name}
        </p>
        <p><b>{formatTime(Date.parse(b.startsAt), tz)} لـ {formatTime(Date.parse(b.endsAt), tz)}</b></p>
      </header>
      <Feedback error={p.error} success={p.success} />
      {ask ? (
        <div className="alts" role="alertdialog" aria-label="تأكيد">
          <p>{ask.confirm}</p>
          <div className="row2">
            <button type="button" className="pri" disabled={p.busy} onClick={() => { void ask.run(); setAsk(null); }}>أيوه، {ask.label}</button>
            <button type="button" className="sec" onClick={() => setAsk(null)}>لأ</button>
          </div>
        </div>
      ) : (
        <div className="row2">
          {actions.map((a) => (
            <button type="button" key={a.key} className={`${a.primary ? 'pri' : 'sec'} ${a.danger ? 'danger' : ''}`} disabled={p.busy || readOnly}
              onClick={() => (a.confirm ? setAsk(a) : void a.run())}>
              {a.label}
            </button>
          ))}
          {canWaive(b, me.role) && <button type="button" className="sec" disabled={readOnly} onClick={() => setWaiving(!waiving)}>إعفاء من العربون</button>}
        </div>
      )}
      {waiving && canWaive(b, me.role) && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); void p.deposit({ action: 'waive', reason: String(new FormData(e.currentTarget).get('reason')) }); setWaiving(false); }}>
          <label className="field">سبب الإعفاء<input name="reason" required minLength={3} /></label>
          <button type="submit" className="sec">تأكيد الإعفاء</button>
        </form>
      )}
      {p.affected.length > 0 && (
        <div className="alts">
          <p className="warn">الحجوزات المتأثرة (انقليها الأول):</p>
          <ul>{p.affected.map((x) => <li key={x.id}><button type="button" className="sec" onClick={() => onSelect(x.id)}>افتحي حجز {x.customerName}، {formatTime(Date.parse(x.startsAt), tz)}</button></li>)}</ul>
        </div>
      )}
      {p.alternatives.length > 0 && <p className="warn">الوقت اتاخد، فالعربون اتسجل «مستحق الرد». مواعيد بديلة: {p.alternatives.map((s) => s.label).join('، ')}</p>}
      {p.move.state && (
        <div className="stack alts">
          <h3>تغيير المعاد</h3>
          <div className="daybar">
            <button type="button" className="sec" onClick={() => p.move.set({ date: addDays(p.move.state!.date, -1) })}>اليوم اللي قبله</button>
            <input type="date" className="date" aria-label="التاريخ الجديد" value={p.move.state.date} onChange={(e) => e.target.value && p.move.set({ date: e.target.value })} />
            <button type="button" className="sec" onClick={() => p.move.set({ date: addDays(p.move.state!.date, 1) })}>اليوم اللي بعده</button>
          </div>
          <div className="pills" role="group" aria-label="الموظفة">
            {(day.services.find((s) => s.id === b.serviceId)?.staffIds ?? []).map((id) => (
              <button type="button" key={id} aria-pressed={p.move.state!.staffId === id} onClick={() => p.move.set({ staffId: id })}>{day.staff.find((s) => s.id === id)?.name}</button>
            ))}
          </div>
          {p.move.loading ? <Loading /> : <Dial key={p.move.state.date + p.move.state.staffId} slots={p.move.slots} value={p.move.state.start} onChange={(start) => p.move.set({ start })} timeZone={tz} />}
          <div className="row2">
            <button type="button" className="pri" disabled={!p.move.state.start || p.busy} onClick={p.move.submit}>انقلي المعاد</button>
            <button type="button" className="sec" onClick={p.move.close}>رجوع</button>
          </div>
        </div>
      )}
      <div className="bar-stages" aria-hidden="true">{b.stages.map((s, i) => <i key={i} className={s.needsStaff ? '' : 'w'} style={{ flex: s.minutes }} />)}</div>
      <ol className="stages">
        {stageTimes(b).map((s, i) => (
          <li key={i}><span>{formatTime(s.at, tz)} {STAGE_LABEL[s.kind]}{s.needsStaff ? '' : ' (الموظفة فاضية)'}</span><small>{s.minutes} دقيقة</small></li>
        ))}
      </ol>
      <dl className="tiles">
        <div><dt>السعر</dt><dd>{formatMoney(b.price)}</dd></div>
        <div><dt>كود</dt><dd dir="ltr">{b.code}</dd></div>
        {b.deposit && (
          <div className="wide">
            <dt>العربون {formatMoney(b.deposit.amount)}</dt>
            <dd>{DEPOSIT_LABEL[b.deposit.status]}{b.deposit.claimedAt && b.deposit.status === 'waiting' ? ' (قالت حوّلت)' : ''}{b.deposit.waiveReason ? ` — ${b.deposit.waiveReason}` : ''}</dd>
          </div>
        )}
        {b.phone && <div className="wide"><dt>الموبايل</dt><dd><a href={`tel:${b.phone}`} dir="ltr">{b.phone}</a></dd></div>}
      </dl>
      {(b.resources.length > 0 || b.source === 'phone') && <p className="note">{[...b.resources, b.source === 'phone' ? 'حجز تليفون' : ''].filter(Boolean).join('، ')}</p>}
      {b.status === 'pending_deposit' && b.holdExpiresAt && <p className="warn">محفوظ لحد {formatTime(Date.parse(b.holdExpiresAt), tz)}</p>}
      {b.messages.length > 0 && (
        <details className="fold" open={b.messages.some((m) => m.waUrl)}>
          <summary>الرسايل ({b.messages.length})</summary>
          <div className="inner">
            {b.messages.map((m) => (
              <div key={m.id} className="msg">
                <span>{MESSAGE_LABEL[m.kind]} · <b className={m.status === 'failed' ? 'err' : ''}>{MESSAGE_STATUS[m.status]}</b></span>
                {m.error && <span className="err">{m.error}</span>}
                {m.waUrl && (
                  <div className="row2">
                    <a className="sec" href={m.waUrl} target="_blank" rel="noopener noreferrer">ابعتيها على واتساب</a>
                    <button type="button" className="sec" onClick={() => p.sent(m.id)}>اتبعتت</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </details>
      )}
    </>
  );
}
