'use client';
import { dayMonth, dayName, dayNote, duration, formatDate, formatMoney, PRIVACY_NOTICE, useBookingFlow, type PublicVenue } from '@booking/features';
import { Dial } from './Dial';
import { Failure, Loading, Offline, ThemeButton } from './ui';

export function Booking({ venue }: { venue: PublicVenue }) {
  return (
    <main className="wrap">
      <ThemeButton />
      <header className="head">
        <h1>{venue.name}</h1>
        {venue.area && <p>{venue.area}</p>}
      </header>
      {venue.ready ? (
        <Form venue={venue} />
      ) : (
        <div className="soft okk">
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
      className="s-book"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const errors = await f.submit();
        const first = errors.name ? 'name' : errors.phone ? 'phone' : null;
        if (first) (form.elements.namedItem(first) as HTMLInputElement).focus();
      }}
    >
      <div className="s-a">
        <Offline />
        <section role="group" aria-labelledby="h-svc">
          <h2 id="h-svc">عايزة تعملي إيه؟</h2>
          <div className="chips">
            {venue.services.map((x) => (
              <button type="button" key={x.id} className="chip" aria-pressed={f.serviceId === x.id} onClick={() => f.setService(x.id)}>
                <b>{x.name}</b>
                <small>{formatMoney(x.price)}، {duration(x.minutes)}</small>
              </button>
            ))}
          </div>
        </section>
        <section role="group" aria-labelledby="h-who">
          <h2 id="h-who">مع مين؟</h2>
          <div className="pers">
            {[{ id: 'any', name: 'أي حد' }, ...f.staff].map((p) => (
              <button type="button" key={p.id} className="per" aria-pressed={f.staffId === p.id} onClick={() => f.setStaff(p.id)}>
                <i aria-hidden="true">{p.id === 'any' ? '+' : p.name[0]}</i>
                <span>{p.name}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="stack s-details">
          <h2>باسم مين؟</h2>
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
      </div>
      <div className="soft s-b">
        <h2>إمتى؟</h2>
        <div className="days" role="group" aria-label="اليوم">
          {f.dates.map((d, i) => (
            <button type="button" key={d} data-date={d} aria-pressed={f.date === d} onClick={() => f.setDate(d)}>
              {dayNote(i) || dayName(d)}
              <small>{dayMonth(d)}</small>
            </button>
          ))}
        </div>
        {f.slots.loading ? (
          <Loading />
        ) : f.slots.error ? (
          <Failure message={f.slots.error} retry={f.slots.reload} />
        ) : (
          <Dial key={f.date} slots={f.slots.list} value={f.start} onChange={f.setStart} timeZone={venue.timezone} />
        )}
        {f.fields.start && <p className="err" role="alert">{f.fields.start}</p>}
        {f.alternatives.length > 0 && (
          <div className="alts" role="alert">
            <p className="warn">المعاد ده لسه متاخد. دي أقرب مواعيد فاضية:</p>
            <div className="row2">
              {f.alternatives.map((t) => (
                <button type="button" key={t.start} className="slot" onClick={() => f.takeAlternative(t)}>
                  {formatDate(new Intl.DateTimeFormat('en-CA', { timeZone: venue.timezone }).format(new Date(t.start)))} {t.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="s-go">
        {f.error && <p className="err" role="alert">{f.error}</p>}
        {s && (
          <div className="go">
            <p>
              <b>{formatMoney(s.price)}</b>
              <small>{s.deposit ? `العربون ${formatMoney(s.deposit)}` : 'الدفع في المكان'}{f.selected ? ` · ${f.selected.label}` : ''}</small>
            </p>
            <button type="submit" className="pri" disabled={f.busy}>
              {f.busy ? 'لحظة…' : s.deposit ? 'احجزي بالعربون' : 'أكدي الحجز'}
            </button>
          </div>
        )}
      </div>
    </form>
  );
}
