'use client';
import { useState } from 'react';
import Link from 'next/link';
import {
  allowed, bookingsOf, dayBounds, formatDate, formatTime, isVisible, STATUS_LABEL, useBookingPanel, usePhoneBooking, useSchedule,
  type DaySchedule, type Membership, type TeamBooking,
} from '@booking/features';
import { Empty, Failure, Loading } from '../ui';
import { Panel } from './Panel';
import { PhoneForm } from './PhoneForm';

const PX_PER_HOUR = 92;

export function Schedule({ me }: { me: Membership }) {
  const s = useSchedule(me.venueId);
  const [selected, setSelected] = useState<string | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const panel = useBookingPanel(me.venueId, selected, s.data, s.reload);
  const phone = usePhoneBooking(me.venueId, s.data, (b) => {
    setSelected(b.id);
    s.setDate(b.businessDate);
    s.reload();
  });
  if (s.loading) return <Loading />;
  if (!s.data) return <Failure message={s.error} retry={s.reload} />;
  const day = s.data;
  const current = who && day.staff.some((p) => p.id === who) ? who : day.staff[0]?.id;
  const select = (id: string) => {
    setSelected(id);
    if (window.innerWidth < 1000) requestAnimationFrame(() => document.getElementById('details')?.scrollIntoView({ block: 'nearest' }));
  };
  return (
    <div className="g-rec">
      <h1 className="sr">جدول الاستقبال</h1>
      <div className="toolbar lq">
        <div className="row2">
          <button type="button" className="sec" onClick={() => s.move(-1)}>السابق</button>
          <b aria-live="polite">{day.date === day.today ? 'النهارده، ' : ''}{formatDate(day.date)}</b>
          <button type="button" className="sec" onClick={() => s.move(1)}>التالي</button>
          {day.date !== day.today && <button type="button" className="sec" onClick={s.goToday}>النهارده</button>}
        </div>
        <div className="row2">
          <span className={`live ${s.live}`} role="status">{s.live === 'live' ? 'مباشر' : s.live === 'polling' ? 'تحديث كل 15 ثانية' : 'من غير نت'}</span>
          <Link className="sec" href={`/team/print?date=${day.date}`}>طباعة</Link>
          {allowed(me.role, 'booking.write') && <button type="button" className="pri" disabled={s.readOnly} onClick={() => phone.show()}>حجز تليفون</button>}
        </div>
      </div>
      {s.updatedAt && <p className="offline" style={{ gridColumn: '1/-1' }}>نسخة محفوظة على الجهاز، آخر تحديث {formatTime(s.updatedAt, day.timezone)}. التعديل متوقف لحد ما النت يرجع.</p>}
      <div className="pan">
        {!day.staff.length ? <Empty>مفيش موظفات لسه.</Empty> : (
          <>
            <div className="pick" role="group" aria-label="الموظفة">
              {day.staff.map((p) => <button type="button" key={p.id} aria-pressed={current === p.id} onClick={() => setWho(p.id)}>{p.name}</button>)}
            </div>
            <Columns day={day} current={current!} selected={selected} onSelect={select} />
          </>
        )}
      </div>
      <aside className="float lq" id="details" aria-label="تفاصيل الحجز">
        <Panel key={selected} panel={panel} day={day} me={me} readOnly={s.readOnly} onSelect={select} />
      </aside>
      <PhoneForm f={phone} />
    </div>
  );
}

function Columns({ day, current, selected, onSelect }: { day: DaySchedule; current: string; selected: string | null; onSelect: (id: string) => void }) {
  const bounds = dayBounds(day);
  if (!bounds) return <Empty>المكان مقفول في اليوم ده ومفيش حجوزات.</Empty>;
  const span = bounds.end - bounds.start;
  const height = (span / 3_600_000) * PX_PER_HOUR;
  const top = (t: number) => `${((t - bounds.start) / span) * 100}%`;
  const size = (a: number, b: number) => `${((b - a) / span) * 100}%`;
  const now = Date.parse(day.serverNow);
  const card = (b: TeamBooking, list: TeamBooking[]) => {
    const start = Date.parse(b.startsAt);
    const end = Date.parse(b.endsAt);
    const inner = list.some((q) => q.id !== b.id && Date.parse(q.startsAt) < start && Date.parse(q.endsAt) > start);
    let at = 0;
    const total = b.stages.reduce((a, x) => a + x.minutes, 0);
    return (
      <button type="button" key={b.id} className={`ev ${b.status} ${inner ? 'inn' : ''}`} aria-pressed={selected === b.id}
        aria-label={`${b.customerName}، ${b.serviceName}، ${formatTime(start, day.timezone)}، ${STATUS_LABEL[b.status]}`}
        style={{ top: top(start), height: size(start, end) }} onClick={() => onSelect(b.id)}>
        {b.stages.map((x, i) => {
          const style = { top: `${(at / total) * 100}%`, height: `${(x.minutes / total) * 100}%` };
          at += x.minutes;
          return <i key={i} className={x.needsStaff ? '' : 'w'} style={style} />;
        })}
        <span>
          <b>{b.customerName}</b>
          <small>{formatTime(start, day.timezone)} · {b.serviceName}</small>
          {b.deposit?.claimedAt && b.deposit.status === 'waiting' && <small className="warn">قالت حوّلت</small>}
          {b.failedMessages > 0 && <small className="err">رسالة ما وصلتش</small>}
        </span>
      </button>
    );
  };
  return (
    <div className="cols" style={{ '--n': day.staff.length } as React.CSSProperties}>
      <div className="axis">
        <div className="colhead" />
        <div className="track" style={{ height }}>
          {bounds.hours.map((h) => <time key={h} style={{ top: top(h) }}>{formatTime(h, day.timezone)}</time>)}
        </div>
      </div>
      {day.staff.map((p) => {
        const list = bookingsOf(day, p.id).filter(isVisible);
        const off = day.timeOff.filter((o) => o.staffId === p.id);
        return (
          <div key={p.id} className={`col ${current === p.id ? 'on' : ''}`}>
            <div className="colhead">{p.name}</div>
            <div className="track lane" style={{ height }}>
              {p.shifts.map((x) => <div key={x.start} className="shift" style={{ top: top(Date.parse(x.start)), height: size(Date.parse(x.start), Date.parse(x.end)) }} />)}
              {off.map((o) => {
                const a = Math.max(Date.parse(o.start), bounds.start);
                const b = Math.min(Date.parse(o.end), bounds.end);
                return b > a ? <div key={o.id} className="shift lane off" style={{ top: top(a), height: size(a, b) }} title="إجازة"><span className="sr">إجازة</span></div> : null;
              })}
              {list.map((b) => card(b, list))}
              {now > bounds.start && now < bounds.end && day.date === day.today && <hr className="nowline" style={{ top: top(now), margin: 0, border: 0 }} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}
