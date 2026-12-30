'use client';
import { useState } from 'react';
import { byPeriod, hourIn, type Slot } from '@booking/features';
import { Empty } from './ui';

const twelve = (h: number) => h % 12 || 12;
const suffix = (h: number) => (h < 12 ? 'ص' : 'م');
const long = (h: number) => (h < 12 ? 'صباحًا' : 'مساءً');

/**
 * اختيار المعاد من ساعة دايرية، صباحًا ومساءً، مع قايمة عادية كبديل.
 * الساعة 10 ص و10 م مختلفين: التبديل ظاهر، والاسم المقروء فيه «صباحًا/مساءً»
 */
export function Dial({ slots, value, onChange, timeZone }: { slots: Slot[]; value: string | null; onChange: (s: string) => void; timeZone: string }) {
  const [asList, setList] = useState(false);
  const [periodPick, setPeriod] = useState<'am' | 'pm' | null>(null);
  const [hourPick, setHour] = useState<number | null>(null);
  const hours = [...new Set(slots.map((s) => hourIn(s.start, timeZone)))];
  const selected = slots.find((s) => s.start === value);
  const hour = selected ? hourIn(selected.start, timeZone) : hourPick !== null && hours.includes(hourPick) ? hourPick : null;
  const has = { am: hours.some((h) => h < 12), pm: hours.some((h) => h >= 12) };
  const period = periodPick ?? (hour !== null ? (hour < 12 ? 'am' : 'pm') : has.pm || !has.am ? 'pm' : 'am');
  const shown = hour !== null && (hour < 12 ? 'am' : 'pm') === period ? hour : null;
  const inHour = slots.filter((s) => hourIn(s.start, timeZone) === shown);

  if (!slots.length) return <Empty>مفيش مواعيد فاضية في اليوم ده. جربي يوم تاني أو «أي حد».</Empty>;

  const slotButton = (s: Slot) => (
    <button type="button" key={s.start} className="slot" aria-pressed={value === s.start} onClick={() => onChange(s.start)}>
      {s.label}
    </button>
  );

  return (
    <div role="group" aria-label="المعاد">
      {asList ? (
        <div className="periods">{byPeriod(slots, timeZone).map((g) => <div key={g.label}><h3>{g.label}</h3><div className="slots">{g.slots.map(slotButton)}</div></div>)}</div>
      ) : (
        <>
          <div className="period" role="group" aria-label="صباحًا أو مساءً">
            {(['am', 'pm'] as const).map((p) => (
              <button type="button" key={p} aria-pressed={period === p} onClick={() => setPeriod(p)}>
                {p === 'am' ? 'صباحًا' : 'مساءً'}
              </button>
            ))}
          </div>
          <div className="dial" role="group" aria-label="الساعة">
            <div className="hub" aria-live="polite">
              <b>{selected && shown !== null ? selected.label : shown !== null ? `${twelve(shown)}:-- ${suffix(shown)}` : '--:--'}</b>
              <small>{shown !== null ? long(shown) : has[period] ? 'اختاري الساعة' : 'مفيش مواعيد'}</small>
            </div>
            {shown !== null && <i className="hand" style={{ '--a': `${(shown % 12) * 30}deg` } as React.CSSProperties} />}
            {Array.from({ length: 12 }, (_, i) => {
              const h = i + (period === 'pm' ? 12 : 0);
              return (
                <button
                  type="button" key={h} style={{ '--a': `${i * 30}deg` } as React.CSSProperties}
                  disabled={!hours.includes(h)} aria-pressed={shown === h} aria-label={`الساعة ${twelve(h)} ${long(h)}`}
                  onClick={() => {
                    setHour(h);
                    onChange(slots.find((s) => hourIn(s.start, timeZone) === h)!.start);
                  }}
                >
                  {twelve(h)}
                </button>
              );
            })}
          </div>
          <div className="slots">{shown !== null ? inHour.map(slotButton) : <p className="note">الساعات الباهتة محجوزة.</p>}</div>
        </>
      )}
      <button type="button" className="linkbtn" onClick={() => setList(!asList)}>
        {asList ? 'رجوع للساعة' : 'اختاري من قايمة'}
      </button>
    </div>
  );
}
