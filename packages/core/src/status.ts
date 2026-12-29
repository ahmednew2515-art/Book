export const BOOKING_STATUSES = ['pending_deposit', 'confirmed', 'arrived', 'completed', 'no_show', 'cancelled', 'expired'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

const NEXT: Record<BookingStatus, readonly BookingStatus[]> = {
  pending_deposit: ['confirmed', 'expired', 'cancelled'],
  confirmed: ['arrived', 'no_show', 'cancelled'],
  arrived: ['completed'],
  completed: [],
  no_show: [],
  cancelled: [],
  expired: [],
};

export const canTransition = (from: BookingStatus, to: BookingStatus) => NEXT[from].includes(to);

/** التراجع عن تسجيل بالغلط، بشرط الوقت لسه فاضي (بيتفحص في الخدمة) */
export const UNDO: Partial<Record<BookingStatus, BookingStatus>> = { no_show: 'confirmed', completed: 'arrived' };

/** الحالات اللي الوقت فيها محجوز */
export const holdsTime = (s: BookingStatus) => s === 'pending_deposit' || s === 'confirmed' || s === 'arrived' || s === 'completed';
/** حجوزات بتتحسب في قيمة اليوم */
export const countsInValue = holdsTime;

export const STATUS_LABEL: Record<BookingStatus, string> = {
  pending_deposit: 'مستني العربون',
  confirmed: 'مؤكد',
  arrived: 'في المكان',
  completed: 'خلصت',
  no_show: 'ما جتش',
  cancelled: 'ملغي',
  expired: 'انتهى الحفظ',
};
