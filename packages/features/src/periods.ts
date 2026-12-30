import { hourIn } from './booking';

/** المواعيد مقسومة على أجزاء اليوم، أسهل للعين من قايمة طويلة */
export function byPeriod<T extends { start: string }>(slots: T[], timeZone: string) {
  const groups = [
    { label: 'الصبح', match: (h: number) => h >= 5 && h < 12 },
    { label: 'بعد الضهر', match: (h: number) => h >= 12 && h < 17 },
    { label: 'المغرب وبالليل', match: (h: number) => h >= 17 || h < 5 },
  ];
  // بالترتيب الزمني: اللي بعد نص الليل بييجي في الآخر ضمن «المغرب وبالليل»
  return groups.map((g) => ({ label: g.label, slots: slots.filter((s) => g.match(hourIn(s.start, timeZone))) })).filter((g) => g.slots.length);
}

export function attentionItems(a: { claimed: number; waiting: number; refunds: number; failedMessages: number }) {
  return [
    a.claimed > 0 && { key: 'claimed', count: a.claimed, text: 'قالت «حوّلت» ومستنية تأكيدك', href: '/team/deposits' },
    a.waiting - a.claimed > 0 && { key: 'waiting', count: a.waiting - a.claimed, text: 'حجز لسه ما وصلش عربونه', href: '/team/deposits' },
    a.refunds > 0 && { key: 'refunds', count: a.refunds, text: 'عربون لازم يترد', href: '/team/deposits' },
    a.failedMessages > 0 && { key: 'failed', count: a.failedMessages, text: 'رسالة ما وصلتش، ابعتيها من تفاصيل الحجز', href: '/team' },
  ].filter((x) => !!x);
}
