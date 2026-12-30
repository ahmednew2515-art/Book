'use client';
import { useState, type ReactNode } from 'react';
import {
  AUDIT_LABEL, duration, formatDate, formatDateTime, formatMoney, minutesToTime, ROLE_LABEL, STAGE_LABEL, useAudit, useCustomers, useDialog,
  useInviteMember, useOverrideForm, useProfile, useServiceEditor, useSetup, useWeekEditor, useWizard, WEEKDAYS, WIZARD_STEPS,
  type Membership, type Role, type SetupState,
} from '@booking/features';
import { Empty, Failure, Feedback, Loading } from '../ui';

/** يحمّل الإعدادات ويعرض الحالة المشتركة */
function WithSetup({ me, title, hint, children }: { me: Membership; title: string; hint: string; children: (s: SetupState) => ReactNode }) {
  const s = useSetup(me.venueId);
  return (
    <>
      <header className="top"><div><h1>{title}</h1><p className="muted">{hint}</p></div></header>
      {s.loading ? <Loading /> : !s.data ? <Failure message={s.error} retry={s.reload} /> : (
        <>
          <Status s={s} />
          {children(s)}
        </>
      )}
    </>
  );
}
function Status({ s }: { s: SetupState }) {
  if (!s.actionError && !s.success && !s.affected.length) return null;
  return (
    <div className="card">
      <Feedback error={s.actionError} success={s.success} />
      {s.affected.length > 0 && (
        <>
          <p className="warn">حجوزات متأثرة، انقليها من الجدول (ما اتلغاش حاجة):</p>
          <ul>{s.affected.map((b) => <li key={b.id}>{b.customerName}، {formatDateTime(Date.parse(b.startsAt))}</li>)}</ul>
        </>
      )}
    </div>
  );
}

// ---------- الخدمات ----------
export function Services({ s }: { s: SetupState }) {
  const e = useServiceEditor(s);
  const d = s.data!;
  const dialog = useDialog<HTMLDivElement>(!!e.editing, e.close);
  return (
    <>
      <div className="actions"><button type="button" className="btn main" onClick={() => e.open()}>خدمة جديدة</button></div>
        {!d.services.length ? <Empty>مفيش خدمات لسه.</Empty> : (
          <ul className="tiles">
            {d.services.map((x) => (
              <li key={x.id} className="card">
                <div className="split"><b>{x.name}{!x.active && <small> (متوقفة)</small>}</b><strong>{formatMoney(x.price)}</strong></div>
                <p className="muted">عربون {formatMoney(x.deposit)} · {duration(x.stages.reduce((a, b) => a + b.minutes, 0))}</p>
                <span className="stagebar" aria-hidden="true">{x.stages.map((st, i) => <i key={i} className={st.needsStaff ? '' : 'w'} style={{ flexGrow: st.minutes }} />)}</span>
                <small>{x.stages.map((st) => `${STAGE_LABEL[st.kind]} ${st.minutes}`).join(' ← ')}</small>
                <button type="button" className="btn" onClick={() => e.open(x)} aria-label={`تعديل ${x.name}`}>تعديل</button>
              </li>
            ))}
          </ul>
        )}
      {e.editing && (
        <div className="veil" role="dialog" aria-modal="true" aria-label="بيانات الخدمة" ref={dialog}>
        <form className="drawer stack" aria-label="بيانات الخدمة" onSubmit={(ev) => { ev.preventDefault(); void e.save(); }}>
          <h2>{e.editing === 'new' ? 'خدمة جديدة' : 'تعديل الخدمة'}</h2>
          <label className="field">اسم الخدمة<input required minLength={2} value={e.draft.name} onChange={(ev) => e.set({ name: ev.target.value })} /></label>
          <label className="field">وصف قصير<input value={e.draft.description} onChange={(ev) => e.set({ description: ev.target.value })} /></label>
          <div className="two">
            <label className="field">السعر (جنيه)<input required inputMode="decimal" dir="ltr" value={e.draft.price} onChange={(ev) => e.set({ price: ev.target.value })} /></label>
            <label className="field">العربون (جنيه)<input inputMode="decimal" dir="ltr" value={e.draft.deposit} onChange={(ev) => e.set({ deposit: ev.target.value })} /></label>
          </div>
          <h3>المراحل</h3>
          {e.draft.stages.map((st, i) => (
            <div key={i} className="box stage-row">
              <label className="field">المرحلة {i + 1}
                <select value={st.kind} onChange={(ev) => e.setStage(i, { kind: ev.target.value as 'work', needsStaff: ev.target.value !== 'wait' })}>
                  {Object.entries(STAGE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              <label className="field">دقايق<input type="number" min={5} step={5} required value={st.minutes} onChange={(ev) => e.setStage(i, { minutes: ev.target.value })} /></label>
              <label className="check"><input type="checkbox" checked={st.needsStaff} onChange={(ev) => e.setStage(i, { needsStaff: ev.target.checked })} />محتاجة الموظفة</label>
              {e.draft.stages.length > 1 && <button type="button" className="btn danger" onClick={() => e.removeStage(i)}>شيلي</button>}
            </div>
          ))}
          <button type="button" className="btn" onClick={e.addStage}>ضيفي مرحلة</button>
          <fieldset><legend>مين بتعملها</legend>
            {d.staff.filter((p) => p.active).map((p) => <label key={p.id} className="check"><input type="checkbox" checked={e.draft.staffIds.includes(p.id)} onChange={() => e.toggleStaff(p.id)} />{p.name}</label>)}
          </fieldset>
          <fieldset><legend>محتاجة (طول الزيارة)</legend>
            {!d.resourceTypes.length && <small>ضيفي أنواع من «الكراسي والأجهزة».</small>}
            {d.resourceTypes.map((t) => <label key={t.id} className="check"><input type="checkbox" checked={e.draft.resourceTypeIds.includes(t.id)} onChange={() => e.toggleType(t.id)} />{t.name}</label>)}
          </fieldset>
          <label className="check"><input type="checkbox" checked={e.draft.active} onChange={(ev) => e.set({ active: ev.target.checked })} />متاحة للحجز</label>
          <div className="actions"><button type="submit" className="btn main" disabled={s.busy}>احفظي الخدمة</button><button type="button" className="btn" onClick={e.close}>إلغاء</button></div>
        </form>
        </div>
      )}
    </>
  );
}

// ---------- الفريق ----------
export function Team({ s }: { s: SetupState }) {
  const d = s.data!;
  const inv = useInviteMember(s);
  const [role, setRole] = useState<Role>('staff');
  return (
    <div className="stack">
      <section className="card stack">
        <h2>الموظفات</h2>
        <ul className="rows">
          {d.staff.map((p) => (
            <li key={p.id}>
              <form className="actions" onSubmit={(ev) => { ev.preventDefault(); const f = new FormData(ev.currentTarget); void s.save((c) => c.saveStaff({ name: String(f.get('name')), title: String(f.get('title')), active: f.has('active') }, p.id)); }}>
                <label className="field">الاسم<input name="name" defaultValue={p.name} required /></label>
                <label className="field">التخصص<input name="title" defaultValue={p.title} /></label>
                <label className="check"><input type="checkbox" name="active" defaultChecked={p.active} />شغالة</label>
                <button type="submit" className="btn" aria-label={`احفظي ${p.name}`}>احفظي</button>
              </form>
            </li>
          ))}
        </ul>
        <form className="actions" aria-label="موظفة جديدة" onSubmit={(ev) => { ev.preventDefault(); const form = ev.currentTarget; const f = new FormData(form); void s.save((c) => c.saveStaff({ name: String(f.get('name')), title: String(f.get('title')) })).then((r) => r && form.reset()); }}>
          <label className="field">اسم الموظفة الجديدة<input name="name" required minLength={2} /></label>
          <label className="field">التخصص<input name="title" /></label>
          <button type="submit" className="btn main" disabled={s.busy}>ضيفي</button>
        </form>
      </section>
      <section className="card stack">
        <h2>حسابات الدخول</h2>
        <ul className="rows">
          {d.members.map((m) => (
            <li key={m.id}>
              <span><b>{m.displayName}</b> <small dir="ltr">{m.username}</small> · {ROLE_LABEL[m.role]}</span>
              {m.role !== 'owner' && <button type="button" className="btn danger" onClick={() => s.save((c) => c.removeMember(m.id), 'اتشالت وجلساتها اتقفلت')}>شيلي من الفريق</button>}
            </li>
          ))}
        </ul>
        <form className="stack" aria-label="دعوة" onSubmit={(ev) => { ev.preventDefault(); const f = new FormData(ev.currentTarget); void inv.invite({ displayName: String(f.get('displayName')), role, staffId: role === 'staff' ? String(f.get('staffId')) : '' }); }}>
          <h3>دعوة بلينك (صالح مرة واحدة، 7 أيام)</h3>
          <div className="two">
            <label className="field">الاسم<input name="displayName" required minLength={2} /></label>
            <label className="field">الصلاحية
              <select value={role} onChange={(ev) => setRole(ev.target.value as Role)}>
                {(['staff', 'reception', 'owner'] as const).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
            </label>
          </div>
          {role === 'staff' && <label className="field">الموظفة<select name="staffId" required>{d.staff.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
          <button type="submit" className="btn main" disabled={s.busy}>اعملي لينك دعوة</button>
          {inv.url && <label className="field">لينك الدعوة (ابعتيه لها)<input readOnly dir="ltr" value={inv.url} onFocus={(ev) => ev.target.select()} /></label>}
        </form>
      </section>
      <Profile />
    </div>
  );
}
function Profile() {
  const profile = useProfile();
  return (
    <form className="card stack" onSubmit={(ev) => { ev.preventDefault(); void profile.save(String(new FormData(ev.currentTarget).get('phone'))); }}>
      <h2>الملخص اليومي على واتساب</h2>
      <label className="field">موبايلك (فاضي = من غير رسالة)<input key={profile.phone} name="phone" type="tel" dir="ltr" defaultValue={profile.phone} /></label>
      <button type="submit" className="btn" disabled={profile.busy}>احفظي الرقم</button>
      <Feedback error={profile.error} success={profile.success} />
    </form>
  );
}

// ---------- الكراسي والغرف والأجهزة ----------
export function Resources({ s }: { s: SetupState }) {
  const d = s.data!;
  return (
    <div className="stack">
      {d.resourceTypes.map((t) => (
        <section key={t.id} className="card stack">
          <h2>{t.name}</h2>
          <ul className="rows">
            {d.resources.filter((r) => r.typeId === t.id).map((r) => (
              <li key={r.id}>
                <span>{r.name}{!r.active && <small> (متوقف)</small>}</span>
                <button type="button" className="btn" onClick={() => s.save((c) => c.saveResource({ name: r.name, typeId: t.id, active: !r.active }, r.id))}>{r.active ? 'وقفيه' : 'شغليه'}</button>
              </li>
            ))}
          </ul>
          <form className="actions" onSubmit={(ev) => { ev.preventDefault(); const form = ev.currentTarget; void s.save((c) => c.saveResource({ name: String(new FormData(form).get('name')), typeId: t.id })).then((r) => r && form.reset()); }}>
            <label className="field">وحدة جديدة<input name="name" required placeholder="مثلًا: كرسي 4" /></label>
            <button type="submit" className="btn">ضيفي</button>
          </form>
        </section>
      ))}
      <form className="card actions" onSubmit={(ev) => { ev.preventDefault(); const form = ev.currentTarget; void s.save((c) => c.addResourceType({ name: String(new FormData(form).get('name')) })).then((r) => r && form.reset()); }}>
        <label className="field">نوع جديد<input name="name" required minLength={2} placeholder="كرسي، غرفة، جهاز" /></label>
        <button type="submit" className="btn main">ضيفي النوع</button>
      </form>
    </div>
  );
}

// ---------- المواعيد ----------
export function Hours({ s }: { s: SetupState }) {
  const w = useWeekEditor(s);
  const o = useOverrideForm(s);
  const d = s.data!;
  return (
    <div className="cols">
      <section className="card stack">
        <h2>المواعيد الأسبوعية</h2>
        <label className="field">لمين
          <select value={w.staffId ?? ''} onChange={(ev) => w.setStaffId(ev.target.value || null)}>
            <option value="">المكان كله</option>
            {d.staff.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        {w.staffId && <p className="muted">لو سيبتيها فاضية خالص، هتمشي على مواعيد المكان.</p>}
        <div>
          {w.days.map((day) => (
            <div key={day.weekday} className="dayrow" role="group" aria-label={WEEKDAYS[day.weekday]}>
              <div className="split"><b>{WEEKDAYS[day.weekday]}</b>{!day.shifts.length && <small>إجازة</small>}<button type="button" className="btn" onClick={() => w.addShift(day.weekday)}>ضيفي شيفت</button></div>
              {day.shifts.map((sh, i) => (
                <div key={i} className="shiftrow">
                  <label>من <input type="time" value={sh.start} onChange={(ev) => w.setShift(day.weekday, i, { start: ev.target.value })} /></label>
                  <label>لـ <input type="time" value={sh.end} onChange={(ev) => w.setShift(day.weekday, i, { end: ev.target.value })} /></label>
                  <button type="button" className="btn danger" onClick={() => w.removeShift(day.weekday, i)}>شيلي</button>
                </div>
              ))}
            </div>
          ))}
        </div>
        <p className="muted">لو النهاية قبل البداية، الشيفت بيعدي نص الليل.</p>
        <button type="button" className="btn main" disabled={s.busy} onClick={w.save}>احفظي المواعيد</button>
      </section>
      <div className="stack">
        <form className="card stack" aria-label="مواعيد خاصة" onSubmit={(ev) => { ev.preventDefault(); void o.submit(); }}>
          <h2>رمضان والأعياد والمواعيد الخاصة</h2>
          <label className="field">الاسم<input required minLength={2} value={o.form.name} onChange={(ev) => o.set({ name: ev.target.value })} placeholder="رمضان" /></label>
          <div className="two">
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
            <div className="two">
              <label className="field">من الساعة<input type="time" value={o.form.start} onChange={(ev) => o.set({ start: ev.target.value })} /></label>
              <label className="field">لحد الساعة<input type="time" value={o.form.end} onChange={(ev) => o.set({ end: ev.target.value })} /></label>
            </div>
          )}
          <button type="submit" className="btn main" disabled={s.busy}>ضيفي الفترة</button>
        </form>
        <section className="card">
          {!d.overrides.length ? <Empty>مفيش فترات خاصة.</Empty> : (
            <ul className="rows">
              {d.overrides.map((x) => (
                <li key={x.id}>
                  <div><b>{x.name}</b><small style={{ display: 'block' }}>{formatDate(x.dateFrom)} – {formatDate(x.dateTo)}، {x.closed ? 'مقفول' : x.shifts.map((sh) => `${minutesToTime(sh.start)}–${minutesToTime(sh.end)}`).join('، ')}{x.staffId ? `، ${d.staff.find((p) => p.id === x.staffId)?.name}` : ''}</small></div>
                  <button type="button" className="btn danger" onClick={() => s.save((c) => c.removeOverride(x.id), 'اتشالت')}>شيلي</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

// ---------- الإعدادات ----------
export function Settings({ s }: { s: SetupState }) {
  const v = s.data!.settings;
  const text = (name: keyof typeof v, label: string, extra: object = {}) => (
    <label className="field">{label}<input name={name} defaultValue={String(v[name])} {...extra} /></label>
  );
  const num = (name: keyof typeof v, label: string, min: number, max: number) => text(name, label, { type: 'number', min, max, required: true });
  return (
    <form className="card stack" aria-label="الإعدادات" onSubmit={(ev) => {
      ev.preventDefault();
      const f = new FormData(ev.currentTarget);
      const str = (k: string) => String(f.get(k));
      const n = (k: string) => Number(f.get(k));
      void s.save((c) => c.saveSettings({
        name: str('name'), area: str('area'), phone: str('phone'), instapayAddress: str('instapayAddress'), policyText: str('policyText'),
        slotMinutes: n('slotMinutes'), holdMinutes: n('holdMinutes'), holdExtendMinutes: n('holdExtendMinutes'), cancelWindowHours: n('cancelWindowHours'),
        bookingWindowDays: n('bookingWindowDays'), maxPendingPerPhone: n('maxPendingPerPhone'),
        primarySite: str('primarySite') as 'glass', summaryEnabled: f.has('summaryEnabled'),
      }));
    }}>
      <p>لينك الحجز: <a href={`/${v.slug}`} dir="ltr">/{v.slug}</a></p>
      <div className="two">
        {text('name', 'اسم المكان', { required: true })}
        {text('area', 'المنطقة')}
        {text('phone', 'رقم المكان', { dir: 'ltr', type: 'tel' })}
        {text('instapayAddress', 'عنوان إنستاباي', { dir: 'ltr' })}
        {num('slotMinutes', 'المواعيد كل كام دقيقة', 5, 120)}
        {num('holdMinutes', 'مدة حفظ العربون (دقيقة)', 5, 1440)}
        {num('holdExtendMinutes', 'مد الحفظ بعد «حوّلت» (دقيقة)', 5, 1440)}
        {num('cancelWindowHours', 'مهلة الإلغاء (ساعة)', 0, 336)}
        {num('bookingWindowDays', 'الحجز لقدام كام يوم', 1, 90)}
        {num('maxPendingPerPhone', 'أقصى حجوزات منتظرة للرقم', 1, 10)}
      </div>
      <label className="field">سياسة العربون والإلغاء<textarea name="policyText" defaultValue={v.policyText} required minLength={10} /></label>
      <label className="field">الموقع الأساسي (لينكات الرسايل)
        <select name="primarySite" defaultValue={v.primarySite}><option value="glass">زجاج</option><option value="soft">طري</option><option value="safi">صافي</option></select>
      </label>
      <label className="check"><input type="checkbox" name="summaryEnabled" defaultChecked={v.summaryEnabled} />ملخص يومي على واتساب بعد القفل</label>
      <button type="submit" className="btn main" disabled={s.busy}>احفظي الإعدادات</button>
    </form>
  );
}

// ---------- السجل ----------
export function Log({ me }: { me: Membership }) {
  const a = useAudit(me.venueId);
  return (
    <>
      <h1>سجل التعديلات</h1>
      <section className="card stack">
        {a.loading ? <Loading /> : a.error ? <Failure message={a.error} /> : !a.data?.items.length ? <Empty>السجل فاضي.</Empty> : (
          <div className="scroll-x">
            <table>
              <thead><tr><th>امتى</th><th>مين</th><th>عمل إيه</th></tr></thead>
              <tbody>{a.data.items.map((r) => <tr key={r.id}><td>{formatDateTime(Date.parse(r.at))}</td><td>{r.actor}</td><td>{AUDIT_LABEL[r.action] ?? r.action}</td></tr>)}</tbody>
            </table>
          </div>
        )}
        <div className="actions">
          {a.canNewer && <button type="button" className="btn" onClick={a.newer}>الأحدث</button>}
          {a.data?.next && <button type="button" className="btn" onClick={a.older}>الأقدم</button>}
        </div>
      </section>
    </>
  );
}

// ---------- التصدير وبيانات العميلات ----------
export function Export({ s, me }: { s: SetupState; me: Membership }) {
  const c = useCustomers(me.venueId);
  const d = s.data!;
  const [ask, setAsk] = useState<string | null>(null);
  return (
    <div className="stack">
      <section className="card stack">
        <h2>تصدير CSV (بيفتح في Excel)</h2>
        <div className="actions">
          {([['bookings', 'الحجوزات'], ['customers', 'العميلات'], ['deposits', 'العربونات'], ['services', 'الخدمات']] as const).map(([k, label]) => (
            <a key={k} className="btn" href={s.client!.exportUrl(k)} download>{label}</a>
          ))}
        </div>
      </section>
      <section className="card stack">
        <h2>العميلات</h2>
        <label className="field">دوري بالاسم أو الرقم<input value={c.search} onChange={(e) => c.setSearch(e.target.value)} /></label>
        <Feedback error={c.error} success={c.success} />
        {c.loading ? <Loading /> : !c.items?.length ? <Empty>مفيش نتايج.</Empty> : (
          <ul className="rows">
            {c.items.map((x) => (
              <li key={x.id}>
                <span><b>{x.name}</b> <span dir="ltr">{x.phone}</span> · {x.bookings} حجز</span>
                {!x.anonymized && (ask === x.id ? (
                  <span className="actions">
                    <button type="button" className="btn main" onClick={() => { void c.anonymize(x.id); setAsk(null); }}>أيوه، امسحي</button>
                    <button type="button" className="btn" onClick={() => setAsk(null)}>لأ</button>
                  </span>
                ) : <button type="button" className="btn danger" onClick={() => setAsk(x.id)}>إخفاء الهوية</button>)}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="card stack">
        <h2>قايمة المنع</h2>
        <ul className="rows">{d.blockedPhones.map((p) => <li key={p}><span dir="ltr">{p}</span><button type="button" className="btn" onClick={() => s.save((cl) => cl.unblockPhone(p), 'اتشال')}>شيلي</button></li>)}</ul>
        <form className="actions" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; void s.save((cl) => cl.blockPhone(String(new FormData(form).get('phone')))).then((r) => r && form.reset()); }}>
          <label className="field">رقم<input name="phone" type="tel" dir="ltr" required /></label>
          <button type="submit" className="btn">امنعي الحجز من اللينك</button>
        </form>
      </section>
    </div>
  );
}

// ---------- معالج الإعداد ----------
export function Wizard({ s }: { s: SetupState }) {
  const w = useWizard(s);
  return (
    <div className="stack">
      <ol className="chips wizard" aria-label="خطوات الإعداد">
        {WIZARD_STEPS.map((label, i) => <li key={label}><button type="button" className="chip" aria-pressed={w.step === i} onClick={() => w.setStep(i)}>{i + 1}. {label}</button></li>)}
      </ol>
      {w.step === 0 && <Settings s={s} />}
      {w.step === 1 && <Hours s={s} />}
      {w.step === 2 && <Team s={s} />}
      {w.step === 3 && <Resources s={s} />}
      {w.step === 4 && <Services s={s} />}
      {w.step === 5 && (
        <section className="card stack">
          <h2>كله جاهز؟</h2>
          <p>لما تفتحي صفحة الحجز، اللينك <span dir="ltr">/{s.data!.settings.slug}</span> هيستقبل حجوزات.</p>
          <button type="button" className="btn main" disabled={s.busy} onClick={w.finish}>افتحي صفحة الحجز</button>
        </section>
      )}
      <div className="actions">
        {w.step > 0 && <button type="button" className="btn" onClick={w.back}>السابق</button>}
        {w.step < 5 && <button type="button" className="btn main" onClick={w.next}>التالي</button>}
      </div>
    </div>
  );
}

export function AdminPage({ me, view }: { me: Membership; view: 'services' | 'staff' | 'resources' | 'hours' | 'settings' | 'export' | 'setup' }) {
  const titles = { services: 'الخدمات ومراحلها', staff: 'الفريق', resources: 'الكراسي والغرف والأجهزة', hours: 'المواعيد', settings: 'الإعدادات', export: 'التصدير والبيانات', setup: 'إعداد المكان' };
  const hints = {
    services: 'المراحل بتحدد إمتى الموظفة فاضية لعميلة تانية', staff: 'الموظفات وحسابات الدخول', resources: 'أي حاجة ما تتحجزش لاتنين في نفس الوقت',
    hours: 'الأسبوع العادي، ورمضان والأعياد', settings: 'بيانات المكان وقواعد الحجز', export: 'بياناتك تنزليها في أي وقت', setup: 'خطوة بخطوة لحد ما الصفحة تفتح',
  };
  return (
    <WithSetup me={me} title={titles[view]} hint={hints[view]}>
      {(s) => ({
        services: <Services s={s} />, staff: <Team s={s} />, resources: <Resources s={s} />, hours: <Hours s={s} />,
        settings: <Settings s={s} />, export: <Export s={s} me={me} />, setup: <Wizard s={s} />,
      })[view]}
    </WithSetup>
  );
}
