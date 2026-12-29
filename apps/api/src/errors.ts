export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}
export const notFound = (message = 'مش موجود') => new HttpError(404, 'not_found', message);
export const forbidden = () => new HttpError(403, 'forbidden', 'مش مسموحلك تعملي ده');
export const conflict = (code: string, message: string, extra?: Record<string, unknown>) => new HttpError(409, code, message, extra);
export const invalidState = () => conflict('invalid_state', 'حالة الحجز اتغيرت. حدّثي الصفحة.');

export function pgCode(e: unknown): string | undefined {
  let x = e as { code?: string; cause?: unknown } | undefined;
  for (let i = 0; x && i < 4; i++, x = x.cause as typeof x) if (typeof x.code === 'string') return x.code;
  return undefined;
}
