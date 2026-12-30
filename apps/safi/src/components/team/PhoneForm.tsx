'use client';
import { formatMoney, useDialog, type PhoneBooking } from '@booking/features';
import { Empty, Loading } from '../ui';

export function PhoneForm({ f }: { f: PhoneBooking }) {
  const ref = useDialog<HTMLDivElement>(f.open, f.close);
  if (!f.open) return null;
  return (
    <div className="veil" role="dialog" aria-modal="true" aria-label="حجز تليفون" ref={ref}>
      <form className="drawer stack" noValidate onSubmit={(e) => { e.preventDefault(); void f.submit(); }}>
        <div className="split"><h2>حجز تليفون</h2><button type="button" className="btn ghost" onClick={f.close}>إغلاق</button></div>
        <label className="field">الخدمة
          <select value={f.serviceId} onChange={(e) => f.setServiceId(e.target.value)}>
            {f.services.map((s) => <option key={s.id} value={s.id}>{s.name} — {formatMoney(s.price)}</option>)}
          </select>
        </label>
        <div className="two">
          <label className="field">الموظفة
            <select value={f.staffId} onChange={(e) => f.setStaffId(e.target.value)}>
              <option value="any">أي حد فاضي</option>
              {f.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="field">اليوم<input type="date" value={f.date} onChange={(e) => f.setDate(e.target.value)} /></label>
        </div>
        <div className="times scroll" role="group" aria-label="المعاد">
          {f.loading ? <Loading /> : f.slots.length ? f.slots.map((s) => (
            <button type="button" key={s.start} className="chip slot" aria-pressed={f.start === s.start} onClick={() => f.setStart(s.start)}>{s.label}</button>
          )) : <Empty>مفيش مواعيد فاضية في اليوم ده.</Empty>}
        </div>
        <div className="two">
          <label className="field">اسم العميلة<input value={f.name} onChange={(e) => f.setName(e.target.value)} /></label>
          <label className="field">موبايل العميلة<input type="tel" inputMode="tel" dir="ltr" value={f.phone} onChange={(e) => f.setPhone(e.target.value)} /></label>
        </div>
        {!!f.service?.deposit && (
          <>
            <label className="field">العربون ({formatMoney(f.service.deposit)})
              <select value={f.deposit} onChange={(e) => f.setDeposit(e.target.value as 'wait')}>
                <option value="wait">هتحوّله</option>
                <option value="received">وصل</option>
                <option value="waive">إعفاء بسبب مكتوب</option>
              </select>
            </label>
            {f.deposit === 'waive' && <label className="field">سبب الإعفاء<input value={f.reason} onChange={(e) => f.setReason(e.target.value)} /></label>}
          </>
        )}
        {f.error && <p className="err" role="alert">{f.error}</p>}
        <button type="submit" className="btn main" disabled={f.busy}>احجزي</button>
      </form>
    </div>
  );
}
