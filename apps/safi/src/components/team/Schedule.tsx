'use client';
import { useState } from 'react';
import Link from 'next/link';
import {
  allowed, formatDate, formatTime, isVisible, STATUS_LABEL, useBookingPanel, usePhoneBooking, useSchedule,
  type Membership,
} from '@booking/features';
import { Empty, Failure, Loading } from '../ui';
import { Panel } from './Panel';
import { PhoneForm } from './PhoneForm';

/** جدول اليوم كقايمة بالترتيب، أسهل للعين من الأعمدة، مع فلتر بالموظفة */
export function Schedule({ me }: { me: Membership }) {
  const s = useSchedule(me.venueId);
  const [selected, setSelected] = useState<string | null>(null);
  const [who, setWho] = useState('');
  const panel = useBookingPanel(me.venueId, selected, s.data, s.reload);
  const phone = usePhoneBooking(me.venueId, s.data, (b) => {
    setSelected(b.id);
    s.setDate(b.businessDate);
    s.reload();
  });
  if (s.loading) return <Loading />;
  if (!s.data) return <Failure message={s.error} retry={s.reload} />;
  const day = s.data;
  const tz = day.timezone;
  const list = day.bookings
    .filter((b) => isVisible(b) && (!who || b.staffId === who))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const off = day.timeOff.filter((o) => !who || o.staffId === who);
  const name = (id: string) => day.staff.find((p) => p.id === id)?.name ?? '';
  const now = Date.parse(day.serverNow);
  return (
    <>
      <header className="top">
        <div>
          <h1>{day.date === day.today ? 'النهارده' : 'جدول يوم'}</h1>
          <p className="muted" aria-live="polite">{formatDate(day.date)} · {list.length} مواعيد</p>
        </div>
        <div className="actions">
          <span className={`live ${s.live}`} role="status">{s.live === 'live' ? 'مباشر' : s.live === 'polling' ? 'تحديث كل 15 ثانية' : 'من غير نت'}</span>
          <Link className="btn" href={`/team/print?date=${day.date}`}>طباعة</Link>
          {allowed(me.role, 'booking.write') && <button type="button" className="btn main" disabled={s.readOnly} onClick={() => phone.show()}>حجز تليفون</button>}
        </div>
      </header>
      <div className="actions">
        <button type="button" className="btn" onClick={() => s.move(-1)}>السابق</button>
        <button type="button" className="btn" onClick={() => s.move(1)}>التالي</button>
        {day.date !== day.today && <button type="button" className="btn ghost" onClick={s.goToday}>ارجعي للنهارده</button>}
      </div>
      {s.updatedAt && <p className="notice">نسخة محفوظة على الجهاز، آخر تحديث {formatTime(s.updatedAt, tz)}. التعديل متوقف لحد ما النت يرجع.</p>}
      {day.staff.length > 1 && (
        <div className="chips" role="group" aria-label="الموظفة">
          {[{ id: '', name: 'الكل' }, ...day.staff].map((p) => <button type="button" key={p.id} className="chip" aria-pressed={who === p.id} onClick={() => setWho(p.id)}>{p.name}</button>)}
        </div>
      )}
      <div className={`work ${selected ? 'open' : ''}`}>
        <section className="card agenda">
          {off.map((o) => <p key={o.id} className="off">{name(o.staffId)} في إجازة من {formatTime(Date.parse(o.start), tz)} لـ {formatTime(Date.parse(o.end), tz)}</p>)}
          {!list.length ? <Empty>مفيش مواعيد في اليوم ده.</Empty> : (
            <ul>
              {list.map((b) => {
                const start = Date.parse(b.startsAt);
                const past = Date.parse(b.endsAt) < now;
                return (
                  <li key={b.id}>
                    <button type="button" className={`appt ${past ? 'past' : ''}`} aria-pressed={selected === b.id} onClick={() => setSelected(b.id)}>
                      <time>{formatTime(start, tz)}<small>{formatTime(Date.parse(b.endsAt), tz)}</small></time>
                      <span className="who">
                        <b>{b.customerName}</b>
                        <small>{b.serviceName} · {name(b.staffId)}</small>
                        <span className="stagebar" aria-hidden="true">{b.stages.map((x, i) => <i key={i} className={x.needsStaff ? '' : 'w'} style={{ flexGrow: x.minutes }} />)}</span>
                        {b.deposit?.claimedAt && b.deposit.status === 'waiting' && <small className="warn">قالت حوّلت</small>}
                        {b.failedMessages > 0 && <small className="err">رسالة ما وصلتش</small>}
                      </span>
                      <span className={`tag ${b.status}`}>{STATUS_LABEL[b.status]}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <aside className="card detail" aria-label="تفاصيل الحجز">
          {selected && <button type="button" className="btn ghost close" onClick={() => setSelected(null)}>رجوع للقايمة</button>}
          <Panel key={selected} panel={panel} day={day} me={me} readOnly={s.readOnly} onSelect={setSelected} />
        </aside>
      </div>
      <PhoneForm f={phone} />
    </>
  );
}
