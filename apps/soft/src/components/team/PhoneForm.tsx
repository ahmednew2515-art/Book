'use client';
import { dayName, dayMonth, addDays, formatMoney, useDialog, type PhoneBooking } from '@booking/features';
import { Dial } from '../Dial';
import { Loading } from '../ui';

export function PhoneForm({ f, today, timeZone }: { f: PhoneBooking; today: string; timeZone: string }) {
  const ref = useDialog<HTMLDivElement>(f.open, f.close);
  if (!f.open) return null;
  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="حجز تليفون" ref={ref}>
      <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); void f.submit(); }}>
        <div className="row2 between"><h2>حجز تليفون</h2><button type="button" className="sec" onClick={f.close}>إغلاق</button></div>
        <fieldset><legend>الخدمة</legend>
          <div className="pills">{f.services.map((s) => <button type="button" key={s.id} aria-pressed={f.serviceId === s.id} onClick={() => f.setServiceId(s.id)}>{s.name}</button>)}</div>
        </fieldset>
        <fieldset><legend>مع مين</legend>
          <div className="pills">{[{ id: 'any', name: 'أي حد فاضي' }, ...f.staff].map((s) => <button type="button" key={s.id} aria-pressed={f.staffId === s.id} onClick={() => f.setStaffId(s.id)}>{s.name}</button>)}</div>
        </fieldset>
        <div className="days" role="group" aria-label="اليوم">
          {Array.from({ length: 14 }, (_, i) => addDays(today, i)).map((d) => (
            <button type="button" key={d} data-date={d} aria-pressed={f.date === d} onClick={() => f.setDate(d)}>{dayName(d)}<small>{dayMonth(d)}</small></button>
          ))}
        </div>
        {f.loading ? <Loading /> : <Dial key={f.date + f.staffId + f.serviceId} slots={f.slots} value={f.start} onChange={f.setStart} timeZone={timeZone} />}
        <div className="duo">
          <label className="field">اسم العميلة<input value={f.name} onChange={(e) => f.setName(e.target.value)} /></label>
          <label className="field">موبايل العميلة<input type="tel" inputMode="tel" dir="ltr" value={f.phone} onChange={(e) => f.setPhone(e.target.value)} /></label>
        </div>
        {!!f.service?.deposit && (
          <fieldset><legend>العربون ({formatMoney(f.service.deposit)})</legend>
            <div className="pills">
              {([['wait', 'هتحوّله'], ['received', 'وصل'], ['waive', 'إعفاء بسبب مكتوب']] as const).map(([v, label]) => (
                <button type="button" key={v} aria-pressed={f.deposit === v} onClick={() => f.setDeposit(v)}>{label}</button>
              ))}
            </div>
          </fieldset>
        )}
        {!!f.service?.deposit && f.deposit === 'waive' && <label className="field">سبب الإعفاء<input value={f.reason} onChange={(e) => f.setReason(e.target.value)} /></label>}
        {f.error && <p className="err" role="alert">{f.error}</p>}
        <button type="submit" className="pri" disabled={f.busy}>احجزي</button>
      </form>
    </div>
  );
}
