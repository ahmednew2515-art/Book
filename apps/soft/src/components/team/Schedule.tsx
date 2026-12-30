'use client';
import { useState } from 'react';
import Link from 'next/link';
import {
  allowed, formatDate, formatTime, isVisible, STATUS_LABEL, staffName, useBookingPanel, usePhoneBooking, useSchedule,
  type Membership, type TeamBooking,
} from '@booking/features';
import { Empty, Failure, Loading, Ring } from '../ui';
import { Panel } from './Panel';
import { PhoneForm } from './PhoneForm';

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
  const select = (id: string) => {
    setSelected(id);
    if (window.innerWidth < 1000) requestAnimationFrame(() => document.getElementById('details')?.scrollIntoView({ block: 'start' }));
  };
  const all = day.bookings.filter((b) => isVisible(b) && (!who || b.staffId === who));
  const here = all.filter((b) => b.status === 'arrived');
  const next = all.filter((b) => b.status === 'pending_deposit' || b.status === 'confirmed');
  const done = all.filter((b) => b.status === 'completed' || b.status === 'no_show');
  const label = (b: TeamBooking) => `${b.customerName}، ${b.serviceName}، ${formatTime(Date.parse(b.startsAt), day.timezone)}، ${STATUS_LABEL[b.status]}`;
  const row = (b: TeamBooking) => (
    <button type="button" key={b.id} className="q" aria-label={label(b)} aria-pressed={selected === b.id} onClick={() => select(b.id)}>
      <time>{formatTime(Date.parse(b.startsAt), day.timezone)}</time>
      <span><b>{b.customerName}</b><small>{b.serviceName} مع {staffName(day, b.staffId)}</small></span>
      <span>
        <span className={`stt ${b.status}`}>{STATUS_LABEL[b.status]}</span>
        {b.deposit?.claimedAt && b.deposit.status === 'waiting' && <small className="warn">قالت حوّلت</small>}
        {b.failedMessages > 0 && <small className="err">رسالة ما وصلتش</small>}
      </span>
    </button>
  );
  return (
    <>
      <div className="title">
        <h1>الاستقبال</h1>
        <div className="row2">
          <span className={`live ${s.live}`} role="status">{s.live === 'live' ? 'مباشر' : s.live === 'polling' ? 'تحديث كل 15 ثانية' : 'من غير نت'}</span>
          <Link className="sec" href={`/team/print?date=${day.date}`}>طباعة</Link>
          {allowed(me.role, 'booking.write') && <button type="button" className="pri" disabled={s.readOnly} onClick={() => phone.show()}>حجز تليفون</button>}
        </div>
      </div>
      <div className="daybar">
        <button type="button" className="sec" onClick={() => s.move(-1)}>السابق</button>
        <b aria-live="polite">{day.date === day.today ? 'النهارده، ' : ''}{formatDate(day.date)}</b>
        <button type="button" className="sec" onClick={() => s.move(1)}>التالي</button>
        {day.date !== day.today && <button type="button" className="sec" onClick={s.goToday}>النهارده</button>}
      </div>
      {s.updatedAt && <p className="offline">نسخة محفوظة على الجهاز، آخر تحديث {formatTime(s.updatedAt, day.timezone)}. التعديل متوقف لحد ما النت يرجع.</p>}
      {day.staff.length > 1 && (
        <div className="pills" role="group" aria-label="الموظفة">
          <button type="button" aria-pressed={!who} onClick={() => setWho('')}>الكل</button>
          {day.staff.map((p) => <button type="button" key={p.id} aria-pressed={who === p.id} onClick={() => setWho(p.id)}>{p.name}</button>)}
        </div>
      )}
      {day.timeOff.length > 0 && <p className="warn">إجازة: {[...new Set(day.timeOff.map((o) => staffName(day, o.staffId)))].join('، ')}</p>}
      <div className="two-col">
        <div className="stack">
          {here.length > 0 && (
            <section>
              <h2>في المكان دلوقتي</h2>
              <div className="nows" style={{ marginTop: 14 }}>
                {here.map((b) => {
                  const start = Date.parse(b.startsAt);
                  const end = Date.parse(b.endsAt);
                  const left = Math.max(0, Math.round((end - s.now) / 60_000));
                  return (
                    <button type="button" key={b.id} className="now soft" aria-label={label(b)} aria-pressed={selected === b.id} onClick={() => select(b.id)}>
                      <Ring part={(s.now - start) / (end - start)}><b>{left}</b><small>دقيقة</small></Ring>
                      <span><b className="who">{b.customerName}</b><small>{b.serviceName} مع {staffName(day, b.staffId)}</small><small>تخلص {formatTime(end, day.timezone)}</small></span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
          <section>
            <h2>{day.date === day.today ? 'الجاي' : 'المواعيد'}</h2>
            <div style={{ marginTop: 14 }}>{next.length ? next.map(row) : <Empty>مفيش مواعيد جاية.</Empty>}</div>
          </section>
          {done.length > 0 && <section><h2>خلص</h2><div style={{ marginTop: 14 }}>{done.map(row)}</div></section>}
        </div>
        <aside className="soft detail" id="details" aria-label="تفاصيل الحجز">
          <Panel key={selected} panel={panel} day={day} me={me} readOnly={s.readOnly} onSelect={select} />
        </aside>
      </div>
      <PhoneForm f={phone} today={day.today} timeZone={day.timezone} />
    </>
  );
}
