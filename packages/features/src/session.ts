import { useEffect } from 'react';
import { ApiError, type Me, type Membership } from '@booking/contracts';
import { api } from './api';
import { messageOf, useAction, useQuery } from './query';
import { clearDevice, readSession, saveSession } from './offline';

/** الحساب الحالي. من غير نت بيستخدم النسخة المحفوظة على الجهاز */
export function useSession() {
  const q = useQuery('me', async () => {
    try {
      const me = await api.auth.me();
      saveSession(me);
      return me;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        await clearDevice();
        return null;
      }
      const cached = readSession();
      if (cached) return cached;
      throw e;
    }
  });
  const me: Me | null | undefined = q.data;
  useEffect(() => {
    if (me === null && !window.location.pathname.startsWith('/team/login')) window.location.replace('/team/login');
  }, [me]);
  const membership: Membership | undefined = me?.memberships[0];
  return {
    me, membership, loading: q.loading, error: q.error ? messageOf(q.error) : '', reload: q.reload,
    async logout() {
      await api.auth.logout().catch(() => {});
      await clearDevice();
      window.location.assign('/team/login');
    },
  };
}

export function useLogin() {
  const action = useAction();
  return {
    busy: action.busy,
    error: action.message,
    async submit(username: string, password: string) {
      const me = await action.run(() => api.auth.login({ username, password }));
      if (me) {
        await clearDevice();
        saveSession(me);
        window.location.assign('/team');
      }
    },
  };
}

export function useInvite(token: string) {
  const q = useQuery(`invite:${token}`, () => api.auth.invite(token));
  const action = useAction();
  return {
    invite: q.data,
    loading: q.loading,
    loadError: q.error ? messageOf(q.error) : '',
    busy: action.busy,
    error: action.message,
    fields: action.error instanceof ApiError ? action.error.details.fields ?? {} : {},
    async submit(username: string, password: string) {
      const me = await action.run(() => api.auth.accept(token, { username, password }));
      if (me) {
        await clearDevice();
        saveSession(me);
        const m = me.memberships[0];
        window.location.assign(m?.role === 'owner' && !m.setupCompleted ? '/team/setup' : '/team');
      }
    },
  };
}
