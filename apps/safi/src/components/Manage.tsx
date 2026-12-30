'use client';
import { countdown, dayMonth, dayName, formatDate, formatMoney, useManage, type Manage as M, type ManageBooking } from '@booking/features';
import { Empty, Failure, Feedback, Loading, Offline, ThemeButton } from './ui';

export function Manage({ token }: { token: string }) {
  const m = useManage(token);
  const b = m.booking;
  return (
    <main className="solo">
      <ThemeButton />
      <Offline />
      {m.loading ? (
        <Loading />
      ) : m.notFound ? (
        <div className="card center">
          <h1>اللينك ده غلط أو منتهي</h1>
          <p>اتأكدي إنك فاتحة اللينك كامل، أو كلمي المكان.</p>
        </div>
      ) : !b ? (
        <Failure message={m.loadError} retry={m.reload} />
      ) : (
        <>
          {b.status === 'pending_deposit' ? <Waiting m={m} b={b} /> : <Status b={b} />}
          <Feedback error={m.error} success={m.success} />
          <Details b={b} />
          {(b.status === 'confirmed' || b.status === 'pending_deposit') && <Changes m={m} b={b} />}
          <a className="btn ghost" href={`/${b.venue.slug}`}>حجز تاني</a>
        </>
      )}
    </main>
  );
}

function Waiting({ m, b }: { m: M; b: ManageBooking }) {
  return (
    <section className="card">
      <h1>المعاد محفوظ ليكي</h1>
      <div className="clock">
        <span>الوقت الباقي للتحويل</span>
        <b role="timer" aria-label="الوقت الباقي">{countdown(m.remaining ?? 0)}</b>
      </div>
      <ol className="howto">
        <li>
          انسخي عنوان إنستاباي {b.venue.name}
          <span className="copyline">
            <span dir="ltr">{b.venue.instapayAddress}</span>
            <button type="button" className="btn" onClick={() => m.copy(b.venue.instapayAddress)}>{m.copied ? 'اتنسخ' : 'نسخ'}</button>
          </span>
        </li>
        <li>حوّلي <b>{formatMoney(b.deposit!.amount)}</b> واكتبي الكود <b dir="ltr" data-testid="code">{b.code}</b> في ملاحظة التحويل</li>
        <li>دوسي «حوّلت» عشان الاستقبال يتأكد</li>
      </ol>
      {b.deposit!.claimed ? (
        <p className="good" role="status">الاستقبال اتبلغ. هيتأكد معادك أول ما الفلوس توصل.</p>
      ) : (
        <button type="button" className="btn main" disabled={m.busy} onClick={m.claim}>حوّلت</button>
      )}
    </section>
  );
}

const TITLES: Record<string, string> = {
  confirmed: 'معادك اتأكد', arrived: 'نورتي المكان', completed: 'معادك خلص', no_show: 'المعاد ده عدى', cancelled: 'الحجز ده اتلغى', expired: 'وقت الحفظ خلص',
};

function Status({ b }: { b: ManageBooking }) {
  const good = b.status === 'confirmed' || b.status === 'arrived' || b.status === 'completed';
  return (
    <section className={`card center banner ${good ? 'ok' : ''}`}>
      <h1>{TITLES[b.status]}</h1>
      {b.status === 'expired' && <p>المعاد اتفضى لأن العربون ما اتأكدش في الوقت. لو حوّلتي فعلًا كلمي المكان على <a href={`tel:${b.venue.phone}`} dir="ltr">{b.venue.phone}</a>.</p>}
      {b.deposit?.status === 'refund_due' && <p>العربون {formatMoney(b.deposit.amount)} مستحق يترد ليكي.</p>}
      {b.deposit?.status === 'refunded' && <p>العربون اترد.</p>}
    </section>
  );
}

function Details({ b }: { b: ManageBooking }) {
  return (
    <dl className="card facts">
      <div><dt>المعاد</dt><dd className="big">{b.when}</dd></div>
      <div><dt>الخدمة</dt><dd>{b.serviceName} مع {b.staffName}</dd></div>
      <div><dt>المكان</dt><dd>{b.venue.name}</dd></div>
      <div><dt>الاسم</dt><dd>{b.customerName}</dd></div>
      <div><dt>السعر</dt><dd>{formatMoney(b.price)}</dd></div>
    </dl>
  );
}

function Changes({ m, b }: { m: M; b: ManageBooking }) {
  if (!b.canChange)
    return (
      <section className="card center">
        <p>مهلة التغيير من اللينك ({b.cancelWindowHours} ساعة) خلصت. {b.policyText}</p>
        <a className="btn" href={`tel:${b.venue.phone}`}>كلمي المكان <span dir="ltr">{b.venue.phone}</span></a>
      </section>
    );
  const c = m.change;
  if (m.confirmingCancel)
    return (
      <section className="card warnbox" role="alertdialog" aria-label="تأكيد الإلغاء">
        <p>متأكدة إنك عايزة تلغي المعاد؟ {b.deposit?.status === 'received' ? 'العربون هيترد.' : ''}</p>
        <div className="actions">
          <button type="button" className="btn main" disabled={m.busy} onClick={m.cancel}>أيوه، الغي المعاد</button>
          <button type="button" className="btn" onClick={() => m.setConfirmingCancel(false)}>لأ، خليه</button>
        </div>
      </section>
    );
  return (
    <section className="card">
      {c.open ? (
        <>
          <h2>اختاري المعاد الجديد</h2>
          <div className="days" role="group" aria-label="اليوم">
            {c.dates.map((d) => (
              <button type="button" key={d} data-date={d} className="day" aria-pressed={c.date === d} onClick={() => c.setDate(d)}>
                {dayName(d)}<small>{dayMonth(d)}</small>
              </button>
            ))}
          </div>
          <div className="times" role="group" aria-label="المعاد">
            {c.loading ? <Loading /> : c.slots.length ? c.slots.map((t) => (
              <button type="button" key={t.start} className="chip slot" aria-pressed={c.start === t.start} onClick={() => c.setStart(t.start)}>{t.label}</button>
            )) : <Empty>مفيش مواعيد في {formatDate(c.date)}.</Empty>}
          </div>
          <div className="actions">
            <button type="button" className="btn main" disabled={!c.start || m.busy} onClick={c.submit}>أكدي المعاد الجديد</button>
            <button type="button" className="btn" onClick={() => c.setOpen(false)}>رجوع</button>
          </div>
        </>
      ) : (
        <div className="actions">
          <button type="button" className="btn" onClick={() => c.setOpen(true)}>تغيير المعاد</button>
          <button type="button" className="btn danger" onClick={() => m.setConfirmingCancel(true)}>إلغاء الحجز</button>
        </div>
      )}
      <p className="muted">ينفع تغيري أو تلغي لحد {b.cancelWindowHours} ساعة قبل المعاد. {b.policyText}</p>
    </section>
  );
}
