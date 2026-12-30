'use client';
import { ROLE_LABEL, useInvite, useLogin } from '@booking/features';
import { Failure, Loading, Offline, ThemeButton } from '../ui';

export function Login() {
  const l = useLogin();
  return (
    <main className="solo">
      <ThemeButton />
      <form className="card stack" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); void l.submit(String(d.get('username')), String(d.get('password'))); }}>
        <h1>دخول الفريق</h1>
        <Offline />
        <label className="field">اسم المستخدم<input name="username" dir="ltr" autoComplete="username" required /></label>
        <label className="field">كلمة السر<input name="password" type="password" dir="ltr" autoComplete="current-password" required /></label>
        {l.error && <p className="err" role="alert">{l.error}</p>}
        <button type="submit" className="btn main" disabled={l.busy}>دخول</button>
      </form>
    </main>
  );
}

export function Invite({ token }: { token: string }) {
  const i = useInvite(token);
  return (
    <main className="solo">
      <ThemeButton />
      {i.loading ? (
        <Loading />
      ) : !i.invite ? (
        <Failure message={i.loadError} />
      ) : (
        <form className="card stack" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); void i.submit(String(d.get('username')), String(d.get('password'))); }}>
          <h1>أهلًا {i.invite.displayName}</h1>
          <p className="muted">دعوة للانضمام إلى {i.invite.venueName} ({ROLE_LABEL[i.invite.role]}). اختاري اسم مستخدم وكلمة سر.</p>
          <label className="field">اسم المستخدم (إنجليزي)<input name="username" dir="ltr" autoComplete="username" required /></label>
          <label className="field">كلمة السر (10 حروف على الأقل)<input name="password" type="password" dir="ltr" autoComplete="new-password" minLength={10} required /></label>
          {i.error && <p className="err" role="alert">{i.error}</p>}
          <button type="submit" className="btn main" disabled={i.busy}>إنشاء الحساب</button>
        </form>
      )}
    </main>
  );
}
