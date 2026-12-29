# النشر

ما اتنشرش على أي سيرفر. اللي اتجرّب: بناء الصور الأربعة وتشغيلها محليًا بـ`docker-compose.apps.yml`.

## المطلوب
- PostgreSQL 16 (امتداد `btree_gist`، والـmigration بيفعّله).
- 4 خدمات: `api` و`worker` من `docker/node.Dockerfile` (`APP=api|worker`)، و`glass` و`soft` من `docker/web.Dockerfile` (`SITE=glass|soft`).
- دومين لكل موقع بـHTTPS.

## متغيرات البيئة
راجعي `.env.example`. في الإنتاج:
- `LINK_SECRET`: عشوائي 32 حرف على الأقل (`openssl rand -base64 48`). تغييره بيبطّل كل لينكات الحجوزات القديمة.
- `COOKIE_SECURE=true`.
- `GLASS_URL` و`SOFT_URL`: الدومينات الحقيقية (بتتستخدم في الرسايل وفي فحص Origin).
- `API_INTERNAL_URL`: عنوان الـAPI على الشبكة الداخلية.

## الشبكة (مهم)
- الـAPI ما يبقاش مفتوح للإنترنت. الوحيد اللي يتفتح: `GET/POST /webhooks/whatsapp` من الوسيط (الموقعين بيرفضوه).
- قدام كل موقع وسيط (nginx أو load balancer) **يكتب** `X-Forwarded-For` من عنده ويمسح اللي جاي من الزائر. من غير كده حد الطلبات ممكن يتخطى.
- الوسيط ما يعملش buffering لـ`/api/venues/*/events` (الجدول المباشر).

## أول تشغيل
```bash
npm --prefix packages/db run migrate     # من صورة api، قبل تشغيل الخدمات
npm --prefix packages/db run venue:create -- --slug ... --name "..." --owner "..."
```
الـseed مقفول مع `NODE_ENV=production` عن قصد.

## النسخ الاحتياطي والاسترجاع
```bash
pg_dump -Fc "$DATABASE_URL" > booking-$(date +%F).dump
# استرجاع في قاعدة فاضية جديدة:
createdb booking_restore
pg_restore --no-owner -d booking_restore booking-2027-01-01.dump
```
- نسخة يومية على الأقل، مشفّرة، ومخزنة بعيد عن السيرفر (فيها أسماء وأرقام عميلات).
- جرّبي الاسترجاع دوريًا. احتفظي بـ`LINK_SECRET` منفصل: من غيره اللينكات القديمة ما تشتغلش.

## قبل الإطلاق
- إجابات [LEGAL.md](LEGAL.md).
- توثيق حساب Meta، واعتماد القوالب ([WHATSAPP.md](WHATSAPP.md))، وتجربة إرسال حقيقية.
- تجربة على موبايلات حقيقية (iPhone Safari وAndroid ضعيف).
- مراقبة وتنبيهات للـworker والقاعدة (مش موجودة في المشروع).
- CSP فيها `'unsafe-inline'` للسكربتات (بسبب Next وسكربت الثيم). تشديدها بـnonce خطوة لاحقة.
