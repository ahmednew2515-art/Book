import { MINUTE } from './time';

export const DEPOSIT_STATUSES = ['waiting', 'received', 'refund_due', 'refunded', 'kept', 'waived'] as const;
export type DepositStatus = (typeof DEPOSIT_STATUSES)[number];

export const DEPOSIT_LABEL: Record<DepositStatus, string> = {
  waiting: 'منتظر',
  received: 'وصل',
  refund_due: 'مستحق الرد',
  refunded: 'اترد',
  kept: 'محتفظ بيه',
  waived: 'معفي',
};

export const holdExpired = (holdExpiresAt: number | null, now: number) => holdExpiresAt !== null && holdExpiresAt <= now;

/** «حوّلت»: مد مرة واحدة بس، وللحجز اللي لسه محفوظ */
export function extendHold(input: { holdExpiresAt: number; extended: boolean; extendMinutes: number; now: number }) {
  if (input.extended || holdExpired(input.holdExpiresAt, input.now)) return null;
  return input.holdExpiresAt + input.extendMinutes * MINUTE;
}

/** هل العميلة لسه تقدر تغيّر أو تلغي من اللينك؟ */
export const customerCanChange = (startsAt: number, windowHours: number, now: number) => now <= startsAt - windowHours * 60 * MINUTE;

/** مصير العربون اللي وصل لما الحجز يتلغي */
export function depositAfterCancel(current: DepositStatus, by: 'venue' | 'customer', insideWindow: boolean): DepositStatus {
  if (current !== 'received') return current;
  if (by === 'venue') return 'refund_due';
  return insideWindow ? 'refund_due' : 'kept';
}
