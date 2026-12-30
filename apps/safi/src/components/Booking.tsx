'use client';
import { byPeriod, dayMonth, dayName, dayNote, duration, formatDate, formatMoney, PRIVACY_NOTICE, useBookingFlow, type PublicVenue } from '@booking/features';
import { Empty, Failure, Loading, Offline, ThemeButton } from './ui';

export function Booking({ venue }: { venue: PublicVenue }) {
  return (
    <main className="shop">
      <header className="shop-head">
        <div>
          <h1>{venue.name}</h1>
          {venue.area && <p>{venue.area}</p>}
        </div>
        <ThemeButton />
      </header>
      {venue.ready ? (
        <Form venue={venue} />
      ) : (
        <div className="card center">
          <h2>الحجز من اللينك لسه ما اتفتحش</h2>
          {venue.phone && <a className="btn main" href={`tel:${venue.phone}`}>كلمي المكان</a>}
        </div>
      )}
    </main>
  );
}

function Form({ venue }: { venue: PublicVenue }) {
  const f = useBookingFlow(venue);
  const s = f.service;
  const done = [!!s, !!f.start, !!f.name.trim() && !!f.phone.trim()];
  const dateOf = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: venue.timezone }).format(new Date(iso));
  return (
    <form
      className="flow"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const errors = await f.submit();
        const first = errors.name ? 'name' : errors.phone ? 'phone' : null;
        if (first) (form.elements.namedItem(first) as HTMLInputElement).focus();
      }}
    >
      <div className="steps">
        <Offline />
        <div className="progress" role="img" aria-label={`خلصتي ${done.filter(Boolean).length} من 3 خطوات`}>
          {done.map((d, i) => <i key={i} className={d ? 'on' : ''} />)}
        </div>
        <section className="card" aria-labelledby="h1">
          <h2 id="h1"><em>1</em> تعملي إيه؟</h2>
          <div className="services">
            {venue.services.map((x) => (
              <button type="button" key={x.id} className="opt" aria-pressed={f.serviceId === x.id} onClick={() => f.setService(x.id)}>
                <span>
                  <b>{x.name}</b>
                  <small>{[duration(x.minutes), x.description].filter(Boolean).join('، ')}</small>
                </span>
                <strong>{formatMoney(x.price)}</strong>
              </button>
            ))}
          </div>
          <h3>مع مين؟</h3>
          <div className="chips" role="group" aria-label="مع مين">
            {[{ id: 'any', name: 'أي حد فاضي' }, ...f.staff].map((p) => (
              <button type="button" key={p.id} className="chip" aria-pressed={f.staffId === p.id} onClick={() => f.setStaff(p.id)}>{p.name}</button>
            ))}
          </div>
        </section>
        <section className="card" aria-labelledby="h2">
          <h2 id="h2"><em>2</em> إمتى؟</h2>
          <div className="days" role="group" aria-label="اليوم">
            {f.dates.map((d, i) => (
              <button type="button" key={d} data-date={d} className="day" aria-pressed={f.date === d} onClick={() => f.setDate(d)}>
                {dayNote(i) || dayName(d)}
                <small>{dayMonth(d)}</small>
              </button>
            ))}
          </div>
          <div role="group" aria-label="المعاد" aria-busy={f.slots.loading}>
            {f.slots.loading ? (
              <Loading />
            ) : f.slots.error ? (
              <Failure message={f.slots.error} retry={f.slots.reload} />
            ) : f.slots.list.length ? (
              byPeriod(f.slots.list, venue.timezone).map((g) => (
                <div key={g.label}>
                  <h3>{g.label}</h3>
                  <div className="times">
                    {g.slots.map((t) => (
                      <button type="button" key={t.start} className="chip slot" aria-pressed={f.start === t.start} onClick={() => f.setStart(t.start)}>{t.label}</button>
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
            <div className="box warnbox" role="alert">
              <p>المعاد ده لسه متاخد. دي أقرب مواعيد فاضية:</p>
              <div className="chips">
                {f.alternatives.map((t) => (
                  <button type="button" key={t.start} className="chip" onClick={() => f.takeAlternative(t)}>{formatDate(dateOf(t.start))} {t.label}</button>
                ))}
              </div>
            </div>
          )}
        </section>
        <section className="card" aria-labelledby="h3">
          <h2 id="h3"><em>3</em> باسم مين؟</h2>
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
          <p className="muted">{PRIVACY_NOTICE}</p>
          <p className="muted">{venue.policyText} مهلة الإلغاء {venue.cancelWindowHours} ساعة قبل المعاد.</p>
        </section>
        {f.error && <p className="err" role="alert">{f.error}</p>}
      </div>
      {s && (
        <aside className="summary" aria-label="ملخص الحجز">
          <p className="wide">{s.name}{f.selected ? ` · ${formatDate(f.date)}` : ''}</p>
          <p>
            <b>{formatMoney(s.price)}</b>
            <small>{s.deposit ? `العربون ${formatMoney(s.deposit)}` : 'الدفع في المكان'}{f.selected ? ` · ${f.selected.label}` : ''}</small>
          </p>
          <button type="submit" className="btn main" disabled={f.busy}>
            {f.busy ? 'لحظة…' : s.deposit ? 'احجزي بالعربون' : 'أكدي الحجز'}
          </button>
        </aside>
      )}
    </form>
  );
}
