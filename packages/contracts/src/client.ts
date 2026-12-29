import type { z } from 'zod';
import type * as req from './requests';
import type * as res from './responses';

type In<K extends keyof typeof req> = z.input<(typeof req)[K]>;
type Out<K extends keyof typeof res> = z.infer<(typeof res)[K]>;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: { alternatives?: Out<'slots'>['slots']; affected?: Out<'teamBooking'>[]; fields?: Record<string, string> } = {},
  ) {
    super(message);
  }
}
/** فشل الشبكة نفسها (مفيش رد) */
export class NetworkError extends Error {}

export function createClient(base = '/api', fetcher: typeof fetch = (...a) => fetch(...a)) {
  async function call<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    let r: Response;
    try {
      r = await fetcher(base + path, {
        method,
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'x-requested-with': 'booking', ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new NetworkError('مفيش اتصال بالإنترنت');
    }
    const data: unknown = await r.json().catch(() => null);
    if (!r.ok) {
      const e = (data ?? {}) as { error?: string; message?: string };
      if (r.status >= 502 && !e.error) throw new NetworkError('السيرفر مش متاح دلوقتي');
      throw new ApiError(r.status, e.error ?? 'error', e.message ?? 'حصلت مشكلة. جربي تاني.', data as ApiError['details']);
    }
    return data as T;
  }
  const q = (o: Record<string, string | number | undefined>) => {
    const s = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])).toString();
    return s ? `?${s}` : '';
  };
  const get = <T>(p: string) => call<T>('GET', p);
  const post = <T>(p: string, b: unknown = {}, h?: Record<string, string>) => call<T>('POST', p, b, h);
  const put = <T>(p: string, b: unknown) => call<T>('PUT', p, b);
  const del = <T>(p: string) => call<T>('DELETE', p);

  return {
    public: {
      venue: (slug: string) => get<Out<'publicVenue'>>(`/public/venues/${slug}`),
      slots: (slug: string, p: { serviceId: string; staffId: string; date: string }) => get<Out<'slots'>>(`/public/venues/${slug}/availability${q(p)}`),
      book: (slug: string, body: In<'createBooking'>, key: string) => post<Out<'createdBooking'>>(`/public/venues/${slug}/bookings`, body, { 'idempotency-key': key }),
      booking: (token: string) => get<Out<'manageBooking'>>(`/public/manage/${token}`),
      manageSlots: (token: string, p: { date: string; staffId: string }) => get<Out<'slots'>>(`/public/manage/${token}/availability${q(p)}`),
      claim: (token: string) => post<Out<'manageBooking'>>(`/public/manage/${token}/claim`),
      cancel: (token: string) => post<Out<'manageBooking'>>(`/public/manage/${token}/cancel`),
      reschedule: (token: string, body: In<'reschedule'>) => post<Out<'manageBooking'>>(`/public/manage/${token}/reschedule`, body),
    },
    auth: {
      login: (body: In<'login'>) => post<Out<'me'>>('/auth/login', body),
      logout: () => post<Out<'ok'>>('/auth/logout'),
      me: () => get<Out<'me'>>('/auth/me'),
      invite: (token: string) => get<Out<'invitePreview'>>(`/auth/invite/${token}`),
      accept: (token: string, body: In<'acceptInvite'>) => post<Out<'me'>>(`/auth/invite/${token}`, body),
      profile: (body: In<'myProfileInput'>) => put<Out<'ok'>>('/auth/me', body),
    },
    venue(venueId: string) {
      const v = `/venues/${venueId}`;
      return {
        eventsUrl: `${base}${v}/events`,
        day: (date?: string) => get<Out<'daySchedule'>>(`${v}/day${q({ date })}`),
        slots: (p: { serviceId: string; staffId: string; date: string; bookingId?: string }) => get<Out<'slots'>>(`${v}/availability${q(p)}`),
        booking: (id: string) => get<Out<'bookingDetails'>>(`${v}/bookings/${id}`),
        createBooking: (body: In<'phoneBooking'>, key: string) => post<Out<'teamBooking'>>(`${v}/bookings`, body, { 'idempotency-key': key }),
        action: (id: string, action: In<'bookingAction'>['action']) => post<Out<'teamBooking'>>(`${v}/bookings/${id}/status`, { action }),
        reschedule: (id: string, body: In<'reschedule'>) => post<Out<'teamBooking'>>(`${v}/bookings/${id}/reschedule`, body),
        extend: (id: string, minutes: number) => post<Out<'teamBooking'>>(`${v}/bookings/${id}/extend`, { minutes }),
        deposit: (id: string, body: In<'depositAction'>) => post<Out<'teamBooking'> & { alternatives?: Out<'slots'>['slots'] }>(`${v}/bookings/${id}/deposit`, body),
        deposits: () => get<Out<'depositQueue'>>(`${v}/deposits`),
        messageSent: (id: string) => post<Out<'ok'>>(`${v}/messages/${id}/manual-sent`),
        timeOff: () => get<Out<'timeOffList'>>(`${v}/time-off`),
        addTimeOff: (body: In<'timeOffInput'>) => post<Out<'timeOffCreated'>>(`${v}/time-off`, body),
        removeTimeOff: (id: string) => del<Out<'ok'>>(`${v}/time-off/${id}`),
        dashboard: (date?: string) => get<Out<'dashboard'>>(`${v}/dashboard${q({ date })}`),
        setup: () => get<Out<'setup'>>(`${v}/setup`),
        saveSettings: (body: In<'settingsInput'>) => put<Out<'ok'>>(`${v}/settings`, body),
        completeSetup: () => post<Out<'ok'>>(`${v}/setup/complete`),
        saveService: (body: In<'serviceInput'>, id?: string) => (id ? put<Out<'ok'>>(`${v}/services/${id}`, body) : post<Out<'ok'>>(`${v}/services`, body)),
        saveStaff: (body: In<'staffInput'>, id?: string) => (id ? put<Out<'ok'>>(`${v}/staff/${id}`, body) : post<Out<'ok'>>(`${v}/staff`, body)),
        addResourceType: (body: In<'resourceTypeInput'>) => post<Out<'ok'>>(`${v}/resource-types`, body),
        saveResource: (body: In<'resourceInput'>, id?: string) => (id ? put<Out<'ok'>>(`${v}/resources/${id}`, body) : post<Out<'ok'>>(`${v}/resources`, body)),
        saveSchedule: (body: In<'scheduleInput'>) => put<Out<'ok'>>(`${v}/schedules`, body),
        addOverride: (body: In<'overrideInput'>) => post<Out<'ok'> & { affected: Out<'teamBooking'>[] }>(`${v}/overrides`, body),
        removeOverride: (id: string) => del<Out<'ok'>>(`${v}/overrides/${id}`),
        invite: (body: In<'inviteInput'>) => post<Out<'invited'>>(`${v}/invites`, body),
        removeMember: (id: string) => del<Out<'ok'>>(`${v}/members/${id}`),
        audit: (before?: number) => get<Out<'audit'>>(`${v}/audit${q({ before })}`),
        customers: (search: string) => get<Out<'customers'>>(`${v}/customers${q({ search })}`),
        anonymize: (id: string) => post<Out<'ok'>>(`${v}/customers/${id}/anonymize`),
        blockPhone: (phone: string) => post<Out<'ok'>>(`${v}/blocked-phones`, { phone }),
        unblockPhone: (phone: string) => del<Out<'ok'>>(`${v}/blocked-phones/${phone}`),
        exportUrl: (kind: 'bookings' | 'customers' | 'deposits' | 'services') => `${base}${v}/export/${kind}.csv`,
      };
    },
  };
}
export type Client = ReturnType<typeof createClient>;
export type VenueClient = ReturnType<Client['venue']>;
