import type { BookingDetails } from '@booking/contracts';
import { can, utcToLocal, type Role } from '@booking/core';
import type { BookingPanel } from './schedule';

export interface PanelAction { key: string; label: string; primary?: boolean; danger?: boolean; confirm?: string; run: () => unknown }

/** الأزرار المتاحة حسب الحالة والدور (السيرفر بيتأكد تاني) */
export function actionsFor(b: BookingDetails, role: Role, p: BookingPanel): PanelAction[] {
  const out: PanelAction[] = [];
  const write = can(role, 'booking.write');
  const money = can(role, 'deposit.manage');
  if (money && b.deposit?.status === 'waiting' && (b.status === 'pending_deposit' || b.status === 'expired' || (b.status === 'cancelled' && b.deposit.claimedAt)))
    out.push({ key: 'received', label: 'العربون وصل', primary: true, run: () => p.deposit({ action: 'received' }) });
  // السيرفر بيرفضها قبل يوم المعاد، فما نعرضهاش
  const due = b.businessDate <= utcToLocal(Date.now()).date;
  if (due && b.status === 'confirmed') out.push({ key: 'arrive', label: 'وصلت', primary: true, run: () => p.act('arrive') });
  if (b.status === 'arrived') out.push({ key: 'complete', label: 'خلصت', primary: true, run: () => p.act('complete') });
  if (write && b.status === 'confirmed') out.push({ key: 'no_show', label: 'ما جتش', run: () => p.act('no_show') });
  if (write && ['pending_deposit', 'confirmed', 'arrived'].includes(b.status)) {
    out.push({ key: 'move', label: 'تغيير المعاد', run: () => p.move.open() });
    out.push({ key: 'extend', label: 'مد 15 دقيقة', run: () => p.extend(15) });
  }
  if (write && (b.status === 'no_show' || b.status === 'completed')) out.push({ key: 'undo', label: 'تراجع', run: () => p.act('undo') });
  if (money && b.deposit?.status === 'refund_due') {
    out.push({ key: 'refunded', label: 'اترد العربون', primary: true, run: () => p.deposit({ action: 'refunded' }) });
    out.push({ key: 'kept', label: 'محتفظين بيه', run: () => p.deposit({ action: 'kept' }) });
  }
  if (write && (b.status === 'pending_deposit' || b.status === 'confirmed'))
    out.push({ key: 'cancel', label: 'إلغاء الحجز', danger: true, confirm: b.deposit?.status === 'received' ? 'إلغاء من المكان: العربون يترد كامل. متأكدة؟' : 'متأكدة إنك عايزة تلغي الحجز؟', run: () => p.act('cancel') });
  return out;
}
export const canWaive = (b: BookingDetails, role: Role) => can(role, 'deposit.manage') && b.status === 'pending_deposit' && b.deposit?.status === 'waiting';
