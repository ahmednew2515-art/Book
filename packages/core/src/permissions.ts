export const ROLES = ['owner', 'reception', 'staff'] as const;
export type Role = (typeof ROLES)[number];

/** جدول الصلاحيات — مصدر واحد، والسيرفر هو اللي بيطبّقه */
export const PERMISSIONS = {
  'schedule.all': ['owner', 'reception'],
  'schedule.own': ['owner', 'reception', 'staff'],
  'booking.write': ['owner', 'reception'],
  'booking.attend': ['owner', 'reception', 'staff'],
  'deposit.manage': ['owner', 'reception'],
  'customer.phone': ['owner', 'reception'],
  'timeoff.manage': ['owner', 'reception'],
  'timeoff.view_own': ['owner', 'reception', 'staff'],
  'venue.manage': ['owner'],
  'reports.view': ['owner'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;
export const can = (role: Role, p: Permission) => (PERMISSIONS[p] as readonly Role[]).includes(role);
