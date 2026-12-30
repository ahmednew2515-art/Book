'use client';
import { useState, type ReactNode } from 'react';
import {
  AUDIT_LABEL, duration, formatDate, formatDateTime, formatMoney, minutesToTime, ROLE_LABEL, STAGE_LABEL, useAudit, useCustomers, useDialog,
  useInviteMember, useOverrideForm, useProfile, useServiceEditor, useSetup, useWeekEditor, useWizard, WEEKDAYS, WIZARD_STEPS,
  type Membership, type Role, type SetupState,
} from '@booking/features';
import { Empty, Failure, Feedback, Loading } from '../ui';

function Status({ s }: { s: SetupState }) {
  if (!s.actionError && !s.success && !s.affected.length) return null;
  return (
    <div className="stack">
      <Feedback error={s.actionError} success={s.success} />
      {s.affected.length > 0 && (
        <div className="alts">
          <p className="warn">حجوزات متأثرة، انقليها من الجدول (ما اتلغاش حاجة):</p>
          <ul>{s.affected.map((b) => <li key={b.id}>{b.customerName}، {formatDateTime(Date.parse(b.startsAt))}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

// ---------- الخدمات: بلاطات، والتعديل في ورقة ----------
function Services({ s }: { s: SetupState }) {
  const e = useServiceEditor(s);
  const dialog = useDialog<HTMLDivElement>(!!e.editing, e.close);
  const d = s.data!;
  const pill = (on: boolean, label: string, toggle: () => void, key: string) => <button type="button" key={key} aria-pressed={on} onClick={toggle}>{label}</button>;
  return (
    <>
      <div className="row2"><button type="button" className="pri" onClick={() => e.open()}>خدمة جديدة</button></div>
      {!d.services.length ? <Empty>مفيش خدمات لسه.</Empty> : (
        <ul className="tiles-list">
          {d.services.map((x) => (
            <li key={x.id} className="tile">
              <h2>{x.name}{!x.active && <small> (متوقفة)</small>}</h2>
              <p>{formatMoney(x.price)}، عربون {formatMoney(x.deposit)}</p>
              <div className="bar-stages" aria-hidden="true">{x.stages.map((st, i) => <i key={i} className={st.needsStaff ? '' : 'w'} style={{ flex: st.minutes }} />)}</div>
              <p className="note">{duration(x.stages.reduce((a, b) => a + b.minutes, 0))}: {x.stages.map((st) => `${STAGE_LABEL[st.kind]} ${st.minutes}`).join(' ← ')}</p>
              <button type="button" className="sec" onClick={() => e.open(x)} aria-label={`تعديل ${x.name}`}>تعديل</button>
            </li>
          ))}
        </ul>
      )}
      {e.editing && (
        <div className="sheet" role="dialog" aria-modal="true" aria-label="بيانات الخدمة" ref={dialog}>
          <form className="form" onSubmit={(ev) => { ev.preventDefault(); void e.save(); }}>
            <h2>{e.editing === 'new' ? 'خدمة جديدة' : 'تعديل الخدمة'}</h2>
            <label className="field">اسم الخدمة<input required minLength={2} value={e.draft.name} onChange={(ev) => e.set({ name: ev.target.value })} /></label>
            <label className="field">وصف قصير<input value={e.draft.description} onChange={(ev) => e.set({ description: ev.target.value })} /></label>
            <div className="duo">
              <label className="field">السعر (جنيه)<input required inputMode="decimal" dir="ltr" value={e.draft.price} onChange={(ev) => e.set({ price: ev.target.value })} /></label>
              <label className="field">العربون (جنيه)<input inputMode="decimal" dir="ltr" value={e.draft.deposit} onChange={(ev) => e.set({ deposit: ev.target.value })} /></label>
            </div>
            <h3>المراحل</h3>
            {e.draft.stages.map((st, i) => (
              <fieldset key={i} className="tile"><legend>المرحلة {i + 1}</legend>
                <div className="pills">{Object.entries(STAGE_LABEL).map(([k, v]) => pill(st.kind === k, v, () => e.setStage(i, { kind: k as 'work', needsStaff: k !== 'wait' }), k))}</div>
                <label className="field">دقايق<input type="number" min={5} step={5} required value={st.minutes} onChange={(ev) => e.setStage(i, { minutes: ev.target.value })} /></label>
                <label className="check"><input type="checkbox" checked={st.needsStaff} onChange={(ev) => e.setStage(i, { needsStaff: ev.target.checked })} />محتاجة الموظفة</label>
                {e.draft.stages.length > 1 && <button type="button" className="sec danger" onClick={() => e.removeStage(i)}>شيلي المرحلة</button>}
              </fieldset>
            ))}
            <button type="button" className="sec" onClick={e.addStage}>ضيفي مرحلة</button>
            <fieldset><legend>مين بتعملها</legend>
              <div className="pills">{d.staff.filter((p) => p.active).map((p) => pill(e.draft.staffIds.includes(p.id), p.name, () => e.toggleStaff(p.id), p.id))}</div>
            </fieldset>
            <fieldset><legend>محتاجة (طول الزيارة)</legend>
              {!d.resourceTypes.length && <small>ضيفي أنواع من «الكراسي والأجهزة».</small>}
              <div className="pills">{d.resourceTypes.map((t) => pill(e.draft.resourceTypeIds.includes(t.id), t.name, () => e.toggleType(t.id), t.id))}</div>
            </fieldset>
            <label className="check"><input type="checkbox" checked={e.draft.active} onChange={(ev) => e.set({ active: ev.target.checked })} />متاحة للحجز</label>
            <Feedback error={s.actionError} />
            <div className="row2"><button type="submit" className="pri" disabled={s.busy}>احفظي الخدمة</button><button type="button" className="sec" onClick={e.close}>إلغاء</button></div>
          </form>
        </div>
      )}
    </>
  );
}

// ---------- الفريق ----------
function Team({ s }: { s: SetupState }) {
  const d = s.data!;
  const inv = useInviteMember(s);
  const [role, setRole] = useState<Role>('staff');
  const [staffId, setStaffId] = useState('');
  return (
    <>
      <section className="stack">
        <h2>الموظفات</h2>
        {d.staff.map((p) => (
          <details key={p.id} className="fold">
            <summary>{p.name}{p.title ? ` · ${p.title}` : ''}{p.active ? '' : ' (متوقفة)'}</summary>
            <form className="inner" onSubmit={(ev) => { ev.preventDefault(); const f = new FormData(ev.currentTarget); void s.save((c) => c.saveStaff({ name: String(f.get('name')), title: String(f.get('title')), active: f.has('active') }, p.id)); }}>
              <label className="field">الاسم<input name="name" defaultValue={p.name} required /></label>
              <label className="field">التخصص<input name="title" defaultValue={p.title} /></label>
              <label className="check"><input type="checkbox" name="active" defaultChecked={p.active} />شغالة</label>
              <button type="submit" className="sec" aria-label={`احفظي ${p.name}`}>احفظي</button>
            </form>
          </details>
        ))}
        <form className="soft form" aria-label="موظفة جديدة" onSubmit={(ev) => { ev.preventDefault(); const form = ev.currentTarget; const f = new FormData(form); void s.save((c) => c.saveStaff({ name: String(f.get('name')), title: String(f.get('title')) })).then((r) => r && form.reset()); }}>
          <label className="field">اسم الموظفة الجديدة<input name="name" required minLength={2} /></label>
          <label className="field">التخصص<input name="title" /></label>
          <button type="submit" className="pri" disabled={s.busy}>ضيفي</button>
        </form>
      </section>
      <section className="stack">
        <h2>حسابات الدخول</h2>
        <ul className="flat">
          {d.members.map((m) => (
            <li key={m.id}>
              <span><b>{m.displayName}</b> <small dir="ltr">{m.username}</small> · {ROLE_LABEL[m.role]}</span>
              {m.role !== 'owner' && <button type="button" className="sec danger" onClick={() => s.save((c) => c.removeMember(m.id), 'اتشالت وجلساتها اتقفلت')}>شيلي من الفريق</button>}
            </li>
          ))}
        </ul>
        <form className="soft form" aria-label="دعوة" onSubmit={(ev) => { ev.preventDefault(); const f = new FormData(ev.currentTarget); void inv.invite({ displayName: String(f.get('displayName')), role, staffId: role === 'staff' ? staffId : '' }); }}>
          <h3>دعوة بلينك (صالح مرة واحدة، 7 أيام)</h3>
          <label className="field">الاسم<input name="displayName" required minLength={2} /></label>
          <div className="pills" role="group" aria-label="الصلاحية">
            {(['staff', 'reception', 'owner'] as const).map((r) => <button type="button" key={r} aria-pressed={role === r} onClick={() => setRole(r)}>{ROLE_LABEL[r]}</button>)}
          </div>
          {role === 'staff' && (
            <div className="pills" role="group" aria-label="الموظفة">
              {d.staff.filter((p) => p.active).map((p) => <button type="button" key={p.id} aria-pressed={staffId === p.id} onClick={() => setStaffId(p.id)}>{p.name}</button>)}
            </div>
          )}
          <button type="submit" className="pri" disabled={s.busy || (role === 'staff' && !staffId)}>اعملي لينك دعوة</button>
          {inv.url && <label className="field">لينك الدعوة (ابعتيه لها)<input readOnly dir="ltr" value={inv.url} onFocus={(ev) => ev.target.select()} /></label>}
        </form>
      </section>
      <Profile />
    </>
  );
}
function Profile() {
  const profile = useProfile();
  return (
    <form className="soft form" onSubmit={(ev) => { ev.preventDefault(); void profile.save(String(new FormData(ev.currentTarget).get('phone'))); }}>
      <h2>الملخص اليومي على واتساب</h2>
      <label className="field">موبايلك (فاضي = من غير رسالة)<input key={profile.phone} name="phone" type="tel" dir="ltr" defaultValue={profile.phone} /></label>
      <button type="submit" className="sec" disabled={profile.busy}>احفظي الرقم</button>
      <Feedback error={profile.error} success={profile.success} />
    </form>
  );
}

// ---------- الكراسي والغرف والأجهزة ----------
function Resources({ s }: { s: SetupState }) {
  const d = s.data!;
  return (
    <>
      {d.resourceTypes.map((t) => (
        <section key={t.id} className="stack">
          <h2>{t.name}</h2>
          <div className="pills" role="group" aria-label={`وحدات ${t.name}`}>
            {d.resources.filter((r) => r.typeId === t.id).map((r) => (
              <button type="button" key={r.id} aria-pressed={r.active} title={r.active ? 'دوسي عشان توقفيه' : 'دوسي عشان تشغليه'} onClick={() => s.save((c) => c.saveResource({ name: r.name, typeId: t.id, active: !r.active }, r.id))}>{r.name}{r.active ? '' : ' (متوقف)'}</button>
            ))}
          </div>
          <form className="row2" onSubmit={(ev) => { ev.preventDefault(); const form = ev.currentTarget; void s.save((c) => c.saveResource({ name: String(new FormData(form).get('name')), typeId: t.id })).then((r) => r && form.reset()); }}>
            <label className="field">وحدة جديدة<input name="name" required placeholder="مثلًا: كرسي 4" /></label>
            <button type="submit" className="sec">ضيفي</button>
          </form>
        </section>
      ))}
      <form className="soft row2" onSubmit={(ev) => { ev.preventDefault(); const form = ev.currentTarget; void s.save((c) => c.addResourceType({ name: String(new FormData(form).get('name')) })).then((r) => r && form.reset()); }}>
        <label className="field">نوع جديد<input name="name" required minLength={2} placeholder="كرسي، غرفة، جهاز" /></label>
        <button type="submit" className="pri">ضيفي النوع</button>
      </form>
    </>
  );
}

// ---------- المواعيد: يوم في كل طية ----------
function Hours({ s }: { s: SetupState }) {
  const w = useWeekEditor(s);
  const o = useOverrideForm(s);
  const d = s.data!;
  return (
    <div className="duo" style={{ alignItems: 'start' }}>
      <section className="stack">
        <h2>المواعيد الأسبوعية</h2>
        <div className="pills" role="group" aria-label="لمين">
          <button type="button" aria-pressed={!w.staffId} onClick={() => w.setStaffId(null)}>المكان كله</button>
          {d.staff.filter((p) => p.active).map((p) => <button type="button" key={p.id} aria-pressed={w.staffId === p.id} onClick={() => w.setStaffId(p.id)}>{p.name}</button>)}
        </div>
        {w.staffId && <p className="note">لو سيبتيها فاضية خالص، هتمشي على مواعيد المكان.</p>}
        {w.days.map((day) => (
          <details key={day.weekday} className="fold">
            <summary>{WEEKDAYS[day.weekday]}: {day.shifts.length ? day.shifts.map((sh) => `${sh.start} – ${sh.end}`).join('، ') : 'إجازة'}</summary>
            <div className="inner" role="group" aria-label={WEEKDAYS[day.weekday]}>
              {day.shifts.map((sh, i) => (
                <div key={i} className="shiftrow">
                  <label>من <input type="time" value={sh.start} onChange={(ev) => w.setShift(day.weekday, i, { start: ev.target.value })} /></label>
                  <label>لـ <input type="time" value={sh.end} onChange={(ev) => w.setShift(day.weekday, i, { end: ev.target.value })} /></label>
                  <button type="button" className="sec danger" onClick={() => w.removeShift(day.weekday, i)}>شيلي</button>
                </div>
              ))}
              <button type="button" className="sec" onClick={() => w.addShift(day.weekday)}>ضيفي شيفت</button>
            </div>
          </details>
        ))}
        <p className="note">لو النهاية قبل البداية، الشيفت بيعدي نص الليل.</p>
        <button type="button" className="pri" disabled={s.busy} onClick={w.save}>احفظي المواعيد</button>
      </section>
      <div className="stack">
        <form className="soft form" aria-label="مواعيد خاصة" onSubmit={(ev) => { ev.preventDefault(); void o.submit(); }}>
          <h2>رمضان والأعياد والمواعيد الخاصة</h2>
          <label className="field">الاسم<input required minLength={2} value={o.form.name} onChange={(ev) => o.set({ name: ev.target.value })} placeholder="رمضان" /></label>
          <div className="duo">
            <label className="field">من يوم<input type="date" required value={o.form.dateFrom} onChange={(ev) => o.set({ dateFrom: ev.target.value })} /></label>
            <label className="field">لـ يوم<input type="date" value={o.form.dateTo} onChange={(ev) => o.set({ dateTo: ev.target.value })} /></label>
          </div>
          <label className="field">لمين
            <select value={o.form.staffId} onChange={(ev) => o.set({ staffId: ev.target.value })}>
              <option value="">المكان كله</option>
              {d.staff.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="check"><input type="checkbox" checked={o.form.closed} onChange={(ev) => o.set({ closed: ev.target.checked })} />مقفول</label>
          {!o.form.closed && (
            <div className="duo">
              <label className="field">من الساعة<input type="time" value={o.form.start} onChange={(ev) => o.set({ start: ev.target.value })} /></label>
              <label className="field">لحد الساعة<input type="time" value={o.form.end} onChange={(ev) => o.set({ end: ev.target.value })} /></label>
            </div>
          )}
          <button type="submit" className="pri" disabled={s.busy}>ضيفي الفترة</button>
        </form>
        {!d.overrides.length ? <Empty>مفيش فترات خاصة.</Empty> : (
          <ul className="flat">
            {d.overrides.map((x) => (
              <li key={x.id}>
                <div><b>{x.name}</b><small style={{ display: 'block' }}>{formatDate(x.dateFrom)} – {formatDate(x.dateTo)}، {x.closed ? 'مقفول' : x.shifts.map((sh) => `${minutesToTime(sh.start)}–${minutesToTime(sh.end)}`).join('، ')}{x.staffId ? `، ${d.staff.find((p) => p.id === x.staffId)?.name}` : ''}</small></div>
                <button type="button" className="sec danger" onClick={() => s.save((c) => c.removeOverride(x.id), 'اتشالت')}>شيلي</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ---------- الإعدادات ----------
function Settings({ s }: { s: SetupState }) {
  const v = s.data!.settings;
  const text = (name: keyof typeof v, label: string, extra: object = {}) => (
    <label className="field">{label}<input name={name} defaultValue={String(v[name])} {...extra} /></label>
  );
  const num = (name: keyof typeof v, label: string, min: number, max: number) => text(name, label, { type: 'number', min, max, required: true });
  const [site, setSite] = useState(v.primarySite);
  return (
    <form className="form" aria-label="الإعدادات" onSubmit={(ev) => {
      ev.preventDefault();
      const f = new FormData(ev.currentTarget);
      const str = (k: string) => String(f.get(k));
      const n = (k: string) => Number(f.get(k));
      void s.save((c) => c.saveSettings({
        name: str('name'), area: str('area'), phone: str('phone'), instapayAddress: str('instapayAddress'), policyText: str('policyText'),
        slotMinutes: n('slotMinutes'), holdMinutes: n('holdMinutes'), holdExtendMinutes: n('holdExtendMinutes'), cancelWindowHours: n('cancelWindowHours'),
        bookingWindowDays: n('bookingWindowDays'), maxPendingPerPhone: n('maxPendingPerPhone'),
        primarySite: site, summaryEnabled: f.has('summaryEnabled'),
      }));
    }}>
      <p>لينك الحجز: <a href={`/${v.slug}`} dir="ltr">/{v.slug}</a></p>
      <section className="soft form">
        <h2>المكان</h2>
        <div className="duo">
          {text('name', 'اسم المكان', { required: true })}
          {text('area', 'المنطقة')}
          {text('phone', 'رقم المكان', { dir: 'ltr', type: 'tel' })}
          {text('instapayAddress', 'عنوان إنستاباي', { dir: 'ltr' })}
        </div>
      </section>
      <section className="soft form">
        <h2>قواعد الحجز</h2>
        <div className="duo">
          {num('slotMinutes', 'المواعيد كل كام دقيقة', 5, 120)}
          {num('holdMinutes', 'مدة حفظ العربون (دقيقة)', 5, 1440)}
          {num('holdExtendMinutes', 'مد الحفظ بعد «حوّلت» (دقيقة)', 5, 1440)}
          {num('cancelWindowHours', 'مهلة الإلغاء (ساعة)', 0, 336)}
          {num('bookingWindowDays', 'الحجز لقدام كام يوم', 1, 90)}
          {num('maxPendingPerPhone', 'أقصى حجوزات منتظرة للرقم', 1, 10)}
        </div>
        <label className="field">سياسة العربون والإلغاء<textarea name="policyText" defaultValue={v.policyText} required minLength={10} /></label>
      </section>
      <section className="soft form">
        <h2>الرسايل</h2>
        <div className="pills" role="group" aria-label="الموقع الأساسي (لينكات الرسايل)">
          {([['glass', 'زجاج'], ['soft', 'طري'], ['safi', 'صافي']] as const).map(([k, label]) => <button type="button" key={k} aria-pressed={site === k} onClick={() => setSite(k)}>{label}</button>)}
        </div>
        <label className="check"><input type="checkbox" name="summaryEnabled" defaultChecked={v.summaryEnabled} />ملخص يومي على واتساب بعد القفل</label>
      </section>
      <button type="submit" className="pri" disabled={s.busy}>احفظي الإعدادات</button>
    </form>
  );
}

// ---------- السجل: خط زمني ----------
export function Log({ me }: { me: Membership }) {
  const a = useAudit(me.venueId);
  return (
    <>
      <div className="title"><h1>سجل التعديلات</h1></div>
      {a.loading ? <Loading /> : a.error ? <Failure message={a.error} /> : !a.data?.items.length ? <Empty>السجل فاضي.</Empty> : (
        <ol className="timeline">{a.data.items.map((r) => <li key={r.id}><b>{AUDIT_LABEL[r.action] ?? r.action}</b><small>{r.actor} · {formatDateTime(Date.parse(r.at))}</small></li>)}</ol>
      )}
      <div className="row2">
        {a.canNewer && <button type="button" className="sec" onClick={a.newer}>الأحدث</button>}
        {a.data?.next && <button type="button" className="sec" onClick={a.older}>الأقدم</button>}
      </div>
    </>
  );
}

// ---------- التصدير وبيانات العميلات ----------
function Export({ s, me }: { s: SetupState; me: Membership }) {
  const c = useCustomers(me.venueId);
  const d = s.data!;
  const [ask, setAsk] = useState<string | null>(null);
  return (
    <>
      <section className="soft stack">
        <h2>تصدير CSV (بيفتح في Excel)</h2>
        <div className="row2">
          {([['bookings', 'الحجوزات'], ['customers', 'العميلات'], ['deposits', 'العربونات'], ['services', 'الخدمات']] as const).map(([k, label]) => (
            <a key={k} className="sec" href={s.client!.exportUrl(k)} download>{label}</a>
          ))}
        </div>
      </section>
      <section className="stack">
        <h2>العميلات</h2>
        <label className="field">دوري بالاسم أو الرقم<input value={c.search} onChange={(e) => c.setSearch(e.target.value)} /></label>
        <Feedback error={c.error} success={c.success} />
        {c.loading ? <Loading /> : !c.items?.length ? <Empty>مفيش نتايج.</Empty> : (
          <ul className="flat">
            {c.items.map((x) => (
              <li key={x.id}>
                <span><b>{x.name}</b> <span dir="ltr">{x.phone}</span> · {x.bookings} حجز</span>
                {!x.anonymized && (ask === x.id ? (
                  <span className="row2">
                    <button type="button" className="pri" onClick={() => { void c.anonymize(x.id); setAsk(null); }}>أيوه، امسحي</button>
                    <button type="button" className="sec" onClick={() => setAsk(null)}>لأ</button>
                  </span>
                ) : <button type="button" className="sec danger" onClick={() => setAsk(x.id)}>إخفاء الهوية</button>)}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="soft stack">
        <h2>قايمة المنع</h2>
        <ul className="flat">{d.blockedPhones.map((p) => <li key={p}><span dir="ltr">{p}</span><button type="button" className="sec" onClick={() => s.save((cl) => cl.unblockPhone(p), 'اتشال')}>شيلي</button></li>)}</ul>
        <form className="row2" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; void s.save((cl) => cl.blockPhone(String(new FormData(form).get('phone')))).then((r) => r && form.reset()); }}>
          <label className="field">رقم<input name="phone" type="tel" dir="ltr" required /></label>
          <button type="submit" className="sec">امنعي الحجز من اللينك</button>
        </form>
      </section>
    </>
  );
}

// ---------- معالج الإعداد ----------
function Wizard({ s }: { s: SetupState }) {
  const w = useWizard(s);
  return (
    <div className="stack">
      <ol className="pills" aria-label="خطوات الإعداد">
        {WIZARD_STEPS.map((label, i) => <li key={label}><button type="button" aria-pressed={w.step === i} onClick={() => w.setStep(i)} className="sec">{i + 1}. {label}</button></li>)}
      </ol>
      {w.step === 0 && <Settings s={s} />}
      {w.step === 1 && <Hours s={s} />}
      {w.step === 2 && <Team s={s} />}
      {w.step === 3 && <Resources s={s} />}
      {w.step === 4 && <Services s={s} />}
      {w.step === 5 && (
        <section className="soft stack">
          <h2>كله جاهز؟</h2>
          <p>لما تفتحي صفحة الحجز، اللينك <span dir="ltr">/{s.data!.settings.slug}</span> هيستقبل حجوزات.</p>
          <button type="button" className="pri" disabled={s.busy} onClick={w.finish}>افتحي صفحة الحجز</button>
        </section>
      )}
      <div className="row2">
        {w.step > 0 && <button type="button" className="sec" onClick={w.back}>السابق</button>}
        {w.step < 5 && <button type="button" className="pri" onClick={w.next}>التالي</button>}
      </div>
    </div>
  );
}

export function AdminPage({ me, view }: { me: Membership; view: 'services' | 'staff' | 'resources' | 'hours' | 'settings' | 'export' | 'setup' }) {
  const titles = { services: 'الخدمات ومراحلها', staff: 'الفريق', resources: 'الكراسي والغرف والأجهزة', hours: 'المواعيد', settings: 'الإعدادات', export: 'التصدير والبيانات', setup: 'إعداد المكان' };
  const s = useSetup(me.venueId);
  const views: Record<typeof view, () => ReactNode> = {
    services: () => <Services s={s} />, staff: () => <Team s={s} />, resources: () => <Resources s={s} />, hours: () => <Hours s={s} />,
    settings: () => <Settings s={s} />, export: () => <Export s={s} me={me} />, setup: () => <Wizard s={s} />,
  };
  return (
    <>
      <div className="title"><h1>{titles[view]}</h1></div>
      {s.loading ? <Loading /> : !s.data ? <Failure message={s.error} retry={s.reload} /> : (
        <>
          <Status s={s} />
          {views[view]()}
        </>
      )}
    </>
  );
}
