/** نصوص الرسائل. ترتيب المتغيرات هو ترتيب متغيرات قالب WhatsApp (docs/WHATSAPP.md) */
export const TEMPLATES = {
  hold: {
    name: 'booking_hold',
    vars: ['name', 'venue', 'service', 'when', 'amount', 'instapay', 'code', 'link'],
    text: 'أهلًا {name}، معادك في {venue} متحفوظ: {service}، {when}. حوّلي عربون {amount} على إنستاباي {instapay} واكتبي الكود {code}. تفاصيل الحجز: {link} ومستنيينك.',
  },
  confirmed: {
    name: 'booking_confirmed',
    vars: ['name', 'venue', 'service', 'when', 'link'],
    text: 'أهلًا {name}، معادك في {venue} اتأكد: {service}، {when}. للتغيير أو الإلغاء: {link} ومستنيينك.',
  },
  reminder_24h: {
    name: 'booking_reminder_day',
    vars: ['name', 'venue', 'service', 'when', 'link'],
    text: 'فاكرينك يا {name}: معادك في {venue} بكرة. {service}، {when}. التفاصيل: {link} ومستنيينك.',
  },
  reminder_3h: {
    name: 'booking_reminder_soon',
    vars: ['name', 'venue', 'service', 'when', 'link'],
    text: 'يا {name}، معادك في {venue} كمان 3 ساعات: {service}، {when}. التفاصيل: {link} ومستنيينك.',
  },
  rescheduled: {
    name: 'booking_rescheduled',
    vars: ['name', 'venue', 'service', 'when', 'link'],
    text: 'أهلًا {name}، معادك في {venue} اتغير: {service}، {when}. التفاصيل: {link} ومستنيينك.',
  },
  cancelled: {
    name: 'booking_cancelled',
    vars: ['name', 'venue', 'service', 'when'],
    text: 'أهلًا {name}، معادك في {venue} ({service}، {when}) اتلغى.',
  },
  daily_summary: {
    name: 'daily_summary',
    vars: ['venue', 'date', 'count', 'value', 'deposits', 'noshow', 'usage'],
    text: 'ملخص {venue}، {date}: {count} مواعيد بقيمة {value}. عربون وصل {deposits}. ما جتش: {noshow}. الإشغال {usage}.',
  },
} as const;

export type TemplateKind = keyof typeof TEMPLATES;

export const renderMessage = (kind: TemplateKind, params: Record<string, string>) =>
  TEMPLATES[kind].text.replace(/\{(\w+)\}/g, (_, k: string) => params[k] ?? '');
