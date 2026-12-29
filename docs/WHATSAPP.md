# واتساب

## التشغيل
- الافتراضي `WHATSAPP_PROVIDER=log`: مفيش إرسال، والاستقبال بيلاقي زر `wa.me` بالرسالة جاهزة.
- للإرسال الحقيقي: `WHATSAPP_PROVIDER=cloud` ومعاه `WHATSAPP_TOKEN` و`WHATSAPP_PHONE_NUMBER_ID`.
  اختياري: `WHATSAPP_GRAPH_VERSION` (الافتراضي v26.0) و`WHATSAPP_TEMPLATE_LANGUAGE` (الافتراضي ar_EG).
- الـwebhook: `https://<api>/webhooks/whatsapp` ومعاه `WHATSAPP_VERIFY_TOKEN` و`WHATSAPP_APP_SECRET` (توقيع `X-Hub-Signature-256`).

> **لم يُجرَّب مع Meta.** صفحات developers.facebook.com محجوبة من بيئة التطوير، والتكامل مكتوب على الشكل المعروف للـCloud API
> وملخصات بحث (29/12/2026). قبل التشغيل راجعي: رقم الإصدار، وكود لغة القالب، وشكل الـwebhook، وقواعد قوالب Utility.

## القوالب المطلوب اعتمادها (فئة Utility)
المتغيرات بالترتيب تتحول لـ`{{1}}`، `{{2}}`...

| اسم القالب | المتغيرات | النص |
|---|---|---|
| `booking_hold` | name، venue، service، when، amount، instapay، code، link | أهلًا {{1}}، معادك في {{2}} متحفوظ: {{3}}، {{4}}. حوّلي عربون {{5}} على إنستاباي {{6}} واكتبي الكود {{7}}. تفاصيل الحجز: {{8}} ومستنيينك. |
| `booking_confirmed` | name، venue، service، when، link | أهلًا {{1}}، معادك في {{2}} اتأكد: {{3}}، {{4}}. للتغيير أو الإلغاء: {{5}} ومستنيينك. |
| `booking_reminder_day` | name، venue، service، when، link | فاكرينك يا {{1}}: معادك في {{2}} بكرة. {{3}}، {{4}}. التفاصيل: {{5}} ومستنيينك. |
| `booking_reminder_soon` | name، venue، service، when، link | يا {{1}}، معادك في {{2}} كمان 3 ساعات: {{3}}، {{4}}. التفاصيل: {{5}} ومستنيينك. |
| `booking_rescheduled` | name، venue، service، when، link | أهلًا {{1}}، معادك في {{2}} اتغير: {{3}}، {{4}}. التفاصيل: {{5}} ومستنيينك. |
| `booking_cancelled` | name، venue، service، when | أهلًا {{1}}، معادك في {{2}} ({{3}}، {{4}}) اتلغى. |
| `daily_summary` | venue، date، count، value، deposits، noshow، usage | ملخص {{1}}، {{2}}: {{3}} مواعيد بقيمة {{4}}. عربون وصل {{5}}. ما جتش: {{6}}. الإشغال {{7}}. |
