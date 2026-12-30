'use client';
import { byPeriod, dayMonth, dayName, dayNote, duration, formatDate, formatMoney, PRIVACY_NOTICE, useBookingFlow, type PublicVenue } from '@booking/features';
import { Empty, Failure, Loading, Offline, ThemeButton } from './ui';

export function Booking({ venue }: { venue: PublicVenue }) {
  return (
    <main className="wrap g-book">
      <ThemeButton />
      <header className="hero">
        <h1>{venue.name}</h1>
        {venue.area && <p>{venue.area}</p>}
      </header>
      {venue.ready ? (
        <Form venue={venue} />
      ) : (
        <div className="pan okk">
          <h2>الحجز من اللينك لسه ما اتفتحش</h2>
          {venue.phone && <a className="pri" href={`tel:${venue.phone}`}>كلمي المكان</a>}
        </div>
      )}
    </main>
  );
}

function Form({ venue }: { venue: PublicVenue }) {
  const f = useBookingFlow(venue);
  const s = f.service;
  return (
    <form
      className="pan"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const errors = await f.submit();
        const first = errors.name ? 'name' : errors.phone ? 'phone' : null;
        if (first) (form.elements.namedItem(first) as HTMLInputElement).focus();
      }}
    >
      <Offline />
      <section role="group" aria-labelledby="h-svc">
        <h2 id="h-svc">الخدمة</h2>
        <div className="list">
          {venue.services.map((x) => (
            <button type="button" key={x.id} className="opt" aria-pressed={f.serviceId === x.id} onClick={() => f.setService(x.id)}>
              <i className="rad" aria-hidden="true" />
              <span>
                <b>{x.name}</b>
                <small>{[duration(x.minutes), x.description].filter(Boolean).join('، ')}</small>
              </span>
              <em>{formatMoney(x.price)}</em>
            </button>
          ))}
        </div>
      </section>
      <section role="group" aria-labelledby="h-who">
        <h2 id="h-who">مع مين</h2>
        <div className="pers">
          {[{ id: 'any', name: 'أي حد' }, ...f.staff].map((p) => (
            <button type="button" key={p.id} className="per" aria-pressed={f.staffId === p.id} onClick={() => f.setStaff(p.id)}>
              <i aria-hidden="true">{p.id === 'any' ? '+' : p.name[0]}</i>
              <span>{p.name}</span>
            </button>
          ))}
        </div>
      </section>
      <section>
        <h2>المعاد</h2>
        <div className="days" role="group" aria-label="اليوم">
          {f.dates.map((d, i) => (
            <button type="button" key={d} data-date={d} aria-pressed={f.date === d} onClick={() => f.setDate(d)}>
              {dayNote(i) || dayName(d)}
              <small>{dayMonth(d)}</small>
            </button>
          ))}
        </div>
        <div className="periods" role="group" aria-label="المعاد" aria-busy={f.slots.loading}>
          {f.slots.loading ? (
            <Loading />
          ) : f.slots.error ? (
            <Failure message={f.slots.error} retry={f.slots.reload} />
          ) : f.slots.list.length ? (
            byPeriod(f.slots.list, venue.timezone).map((g) => (
              <div key={g.label}>
                <h3>{g.label}</h3>
                <div className="slots">
                  {g.slots.map((t) => (
                    <button type="button" key={t.start} className="slot" aria-pressed={f.start === t.start} onClick={() => f.setStart(t.start)}>
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            ))
          ) : (
            <Empty>مفيش مواعيد فاضية في اليوم ده. جربي يوم تاني أو «أي حد».</Empty>
          )}
        </div>
        {f.fields.start && <p className="err" role="alert">{f.fields.start}</p>}
        {f.alternatives.length > 0 && (
          <div className="alts" role="alert">
            <p className="warn">المعاد ده لسه متاخد. دي أقرب مواعيد فاضية:</p>
            <div className="row2">
              {f.alternatives.map((t) => (
                <button type="button" key={t.start} className="slot sec" onClick={() => f.takeAlternative(t)}>
                  {formatDate(new Intl.DateTimeFormat('en-CA', { timeZone: venue.timezone }).format(new Date(t.start)))} {t.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
      <section className="stack">
        <h2>بياناتك</h2>
        <label className="field">
          اسمك
          <input name="name" autoComplete="name" value={f.name} onChange={(e) => f.setName(e.target.value)} placeholder="مثلًا: مريم عادل" aria-invalid={!!f.fields.name} />
          {f.fields.name && <span className="err" role="alert">{f.fields.name}</span>}
        </label>
        <label className="field">
          رقم الموبايل
          <input name="phone" type="tel" inputMode="tel" dir="ltr" autoComplete="tel" value={f.phone} onChange={(e) => f.setPhone(e.target.value)} placeholder="01xxxxxxxxx" aria-invalid={!!f.fields.phone} />
          {f.fields.phone && <span className="err" role="alert">{f.fields.phone}</span>}
        </label>
        <p className="note">{PRIVACY_NOTICE}</p>
        <p className="note">{venue.policyText} مهلة الإلغاء {venue.cancelWindowHours} ساعة قبل المعاد.</p>
      </section>
      {f.error && <p className="err" role="alert">{f.error}</p>}
      {s && (
        <div className="bar lq">
          <p>
            <b>{formatMoney(s.price)}</b>
            <small>{s.deposit ? `العربون ${formatMoney(s.deposit)}` : 'الدفع في المكان'}{f.selected ? ` · ${f.selected.label}` : ''}</small>
          </p>
          <button type="submit" className="pri" disabled={f.busy}>
            {f.busy ? 'لحظة…' : s.deposit ? 'احجزي بالعربون' : 'أكدي الحجز'}
          </button>
        </div>
      )}
    </form>
  );
}
