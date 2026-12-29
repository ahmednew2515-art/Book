'use client';
import { countdown, dayMonth, dayName, formatDate, formatMoney, useManage, type Manage as M, type ManageBooking } from '@booking/features';
import { Dial } from './Dial';
import { Failure, Feedback, Loading, Offline, Ring, ThemeButton } from './ui';

export function Manage({ token }: { token: string }) {
  const m = useManage(token);
  const b = m.booking;
  return (
    <main className="wrap">
      <ThemeButton />
      <div className="soft narrow stack">
        <Offline />
        {m.loading ? (
          <Loading />
        ) : m.notFound ? (
          <div className="okk">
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
            <a className="sec" href={`/${b.venue.slug}`}>حجز تاني</a>
          </>
        )}
      </div>
    </main>
  );
}

function Waiting({ m, b }: { m: M; b: ManageBooking }) {
  const total = b.holdExtended ? 90 : 30;
  return (
    <div className="okk">
      <h1>المعاد محفوظ ليكي</h1>
      <Ring part={(m.remaining ?? 0) / (total * 60_000)} label="الوقت الباقي">
        <b>{countdown(m.remaining ?? 0)}</b>
        <small>باقي على الحفظ</small>
      </Ring>
      <p>حوّلي العربون على إنستاباي {b.venue.name} قبل ما العداد يخلص.</p>
      <dl className="tiles">
        <div><dt>المبلغ</dt><dd>{formatMoney(b.deposit!.amount)}</dd></div>
        <div><dt>كود الحجز</dt><dd dir="ltr" data-testid="code">{b.code}</dd></div>
        <div className="wide"><dt>إنستاباي</dt><dd dir="ltr">{b.venue.instapayAddress}</dd></div>
      </dl>
      <button type="button" className="sec" onClick={() => m.copy(b.venue.instapayAddress)}>{m.copied ? 'اتنسخ' : 'نسخ'}</button>
      <p className="note">اكتبي الكود في ملاحظة التحويل.</p>
      {b.deposit!.claimed ? (
        <p className="okmsg" role="status">الاستقبال اتبلغ. هيتأكد معادك أول ما الفلوس توصل.</p>
      ) : (
        <button type="button" className="pri" disabled={m.busy} onClick={m.claim}>حوّلت</button>
      )}
    </div>
  );
}

const TITLES: Record<string, string> = {
  confirmed: 'معادك اتأكد', arrived: 'نورتي المكان', completed: 'معادك خلص', no_show: 'المعاد ده عدى', cancelled: 'الحجز ده اتلغى', expired: 'وقت الحفظ خلص',
};

function Status({ b }: { b: ManageBooking }) {
  return (
    <div className="okk">
      {b.status === 'confirmed' && (
        <svg className="tick" viewBox="0 0 48 48" aria-hidden="true"><path d="M13 25l8 8 15-18" /></svg>
      )}
      <h1>{TITLES[b.status]}</h1>
      {b.status === 'expired' && <p>المعاد اتفضى لأن العربون ما اتأكدش في الوقت. لو حوّلتي فعلًا كلمي المكان على <a href={`tel:${b.venue.phone}`} dir="ltr">{b.venue.phone}</a>.</p>}
      {b.deposit?.status === 'refund_due' && <p className="warn">العربون {formatMoney(b.deposit.amount)} مستحق يترد ليكي.</p>}
      {b.deposit?.status === 'refunded' && <p>العربون اترد.</p>}
    </div>
  );
}

function Details({ b }: { b: ManageBooking }) {
  return (
    <dl className="tiles">
      <div className="wide"><dt>المعاد</dt><dd>{b.when}</dd></div>
      <div className="wide"><dt>الخدمة</dt><dd>{b.serviceName} مع {b.staffName}</dd></div>
      <div><dt>المكان</dt><dd>{b.venue.name}</dd></div>
      <div><dt>السعر</dt><dd>{formatMoney(b.price)}</dd></div>
      <div className="wide"><dt>الاسم</dt><dd>{b.customerName}</dd></div>
    </dl>
  );
}

function Changes({ m, b }: { m: M; b: ManageBooking }) {
  if (!b.canChange)
    return (
      <div className="okk">
        <p>مهلة التغيير من اللينك ({b.cancelWindowHours} ساعة) خلصت. {b.policyText}</p>
        <a className="sec" href={`tel:${b.venue.phone}`}>كلمي المكان <span dir="ltr">{b.venue.phone}</span></a>
      </div>
    );
  const c = m.change;
  if (m.confirmingCancel)
    return (
      <div className="alts" role="alertdialog" aria-label="تأكيد الإلغاء">
        <p>متأكدة إنك عايزة تلغي المعاد؟ {b.deposit?.status === 'received' ? 'العربون هيترد.' : ''}</p>
        <div className="row2">
          <button type="button" className="pri" disabled={m.busy} onClick={m.cancel}>أيوه، الغي المعاد</button>
          <button type="button" className="sec" onClick={() => m.setConfirmingCancel(false)}>لأ، خليه</button>
        </div>
      </div>
    );
  return (
    <div className="stack">
      {c.open ? (
        <>
          <h2>اختاري المعاد الجديد</h2>
          <div className="days" role="group" aria-label="اليوم">
            {c.dates.map((d) => (
              <button type="button" key={d} data-date={d} aria-pressed={c.date === d} onClick={() => c.setDate(d)}>
                {dayName(d)}<small>{dayMonth(d)}</small>
              </button>
            ))}
          </div>
          {c.loading ? <Loading /> : c.slots.length ? (
            <Dial key={c.date} slots={c.slots} value={c.start} onChange={c.setStart} timeZone={b.venue.timezone} />
          ) : <p className="empty">مفيش مواعيد في {formatDate(c.date)}.</p>}
          <div className="row2">
            <button type="button" className="pri" disabled={!c.start || m.busy} onClick={c.submit}>أكدي المعاد الجديد</button>
            <button type="button" className="sec" onClick={() => c.setOpen(false)}>رجوع</button>
          </div>
        </>
      ) : (
        <div className="row2">
          <button type="button" className="sec" onClick={() => c.setOpen(true)}>تغيير المعاد</button>
          <button type="button" className="sec danger" onClick={() => m.setConfirmingCancel(true)}>إلغاء الحجز</button>
        </div>
      )}
      <p className="note">ينفع تغيري أو تلغي لحد {b.cancelWindowHours} ساعة قبل المعاد. {b.policyText}</p>
    </div>
  );
}
