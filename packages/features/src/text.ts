export { formatDate, dayName, dayMonth, formatMoney, STATUS_LABEL, DEPOSIT_LABEL, addDays, weekdayOf, toLatinDigits, can } from '@booking/core';
import { toLatinDigits, type Role, type Permission, can } from '@booking/core';

export const duration = (m: number) => {
  if (m < 60) return `${m} دقيقة`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  const hours = h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : h <= 10 ? `${h} ساعات` : `${h} ساعة`;
  return rest ? `${hours} و${rest} دقيقة` : hours;
};

export const STAGE_LABEL = { work: 'شغل', wait: 'انتظار', finish: 'تشطيب' } as const;
export const ROLE_LABEL: Record<Role, string> = { owner: 'صاحبة المكان', reception: 'استقبال', staff: 'موظفة' };
export const WEEKDAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
export const MESSAGE_LABEL: Record<string, string> = {
  hold: 'طلب العربون', confirmed: 'تأكيد', reminder_24h: 'تذكير قبلها بيوم', reminder_3h: 'تذكير قبلها بـ3 ساعات', rescheduled: 'تغيير المعاد', cancelled: 'إلغاء',
};
export const MESSAGE_STATUS: Record<string, string> = {
  pending: 'مستنية وقتها', sending: 'بتتبعت', sent: 'اتبعتت', delivered: 'وصلت', read: 'اتقرت', failed: 'ما وصلتش', logged: 'ما اتبعتتش (واتساب مش متوصل)', sent_manually: 'اتبعتت يدوي',
};
export const AUDIT_LABEL: Record<string, string> = {
  'booking.created': 'حجز جديد', 'booking.cancelled': 'إلغاء حجز', 'booking.rescheduled': 'تغيير معاد', 'booking.extended': 'مد معاد', 'booking.arrived': 'وصلت',
  'booking.completed': 'خلصت', 'booking.no_show': 'ما جتش', 'booking.expired': 'انتهى الحفظ', 'booking.undo': 'تراجع', 'deposit.claimed': 'قالت حوّلت',
  'deposit.received': 'تأكيد عربون', 'deposit.refunded': 'رد عربون', 'deposit.kept': 'احتفاظ بالعربون', 'deposit.waive': 'إعفاء من العربون',
  'service.created': 'خدمة جديدة', 'service.updated': 'تعديل خدمة', 'staff.created': 'موظفة جديدة', 'staff.updated': 'تعديل موظفة',
  'resource_type.created': 'نوع مورد جديد', 'resource.created': 'مورد جديد', 'resource.updated': 'تعديل مورد', 'schedule.updated': 'تعديل المواعيد',
  'override.created': 'مواعيد خاصة', 'override.removed': 'حذف مواعيد خاصة', 'timeoff.created': 'إجازة', 'timeoff.removed': 'حذف إجازة',
  'member.invited': 'دعوة', 'member.joined': 'انضمام', 'member.removed': 'إزالة من الفريق', 'settings.updated': 'تعديل الإعدادات', 'setup.completed': 'تم الإعداد',
  'customer.anonymized': 'إخفاء هوية عميلة', 'blocklist.added': 'إضافة لقايمة المنع', 'blocklist.removed': 'إزالة من قايمة المنع', export: 'تصدير',
};

export const PRIVACY_NOTICE = 'بناخد اسمك ورقم موبايلك بس، عشان المكان يأكد معادك ويفكرك بيه. تقدري تطلبي من المكان يمسح بياناتك.';

export const priceToInput = (piasters: number) => String(piasters / 100);
export const inputToPiasters = (v: string) => Math.round(Number(toLatinDigits(v) || 0) * 100);
export const minutesToTime = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const timeToMinutes = (t: string) => {
  const [h = 0, m = 0] = t.split(':').map(Number);
  return h * 60 + m;
};
export const allowed = (role: Role | undefined, p: Permission) => !!role && can(role, p);
