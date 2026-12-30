import { countsInValue, type BookingStatus } from './status';
import type { DepositStatus } from './deposit';
import { workMinutes, type Stage } from './stages';

export interface MetricBooking {
  staffId: string;
  status: BookingStatus;
  price: number;
  stages: Stage[];
  deposit: { status: DepositStatus; amount: number } | null;
}

export function dayMetrics(bookings: MetricBooking[], shiftMinutesByStaff: Map<string, number>) {
  const live = bookings.filter((b) => countsInValue(b.status));
  const noShow = bookings.filter((b) => b.status === 'no_show');
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const depositSum = (list: MetricBooking[], status: DepositStatus) =>
    sum(list.map((b) => (b.deposit?.status === status ? b.deposit.amount : 0)));
  const byStaff = [...shiftMinutesByStaff].map(([staffId, shift]) => {
    const worked = sum(live.filter((b) => b.staffId === staffId).map((b) => workMinutes(b.stages)));
    return { staffId, workMinutes: worked, shiftMinutes: shift, utilization: shift ? Math.round((worked / shift) * 100) : 0 };
  });
  const totalShift = sum(byStaff.map((s) => s.shiftMinutes));
  return {
    count: live.length,
    value: sum(live.map((b) => b.price)),
    // «محتفظين بيه» (ما جتش) فلوس وصلت فعلًا، فما تطلعش من «اللي وصل»
    depositReceived: depositSum(bookings, 'received') + depositSum(bookings, 'kept'),
    depositWaiting: depositSum(live, 'waiting'),
    noShowCount: noShow.length,
    lostMinutes: sum(noShow.map((b) => workMinutes(b.stages))),
    utilization: totalShift ? Math.round((sum(byStaff.map((s) => s.workMinutes)) / totalShift) * 100) : 0,
    byStaff,
  };
}
