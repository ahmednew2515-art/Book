# التقدم

## خلص
- [x] 1 الأساس: monorepo، Docker Compose، CI
- [x] 2 `packages/core` (66 اختبار)
- [x] 3 قاعدة البيانات والـmigrations وقيود التعارض والـseed
- [x] 4 الـAPI والدخول والصلاحيات (42 اختبار على Postgres حقيقي)
- [x] 5 الـworker: outbox وتذكيرات وانتهاء حفظ وملخص (8 اختبارات؛ الإرسال الحقيقي على واتساب ما اتجربش)
- [x] 6 `features` وصفحة الحجز وإدارة الحجز في الموقعين
- [x] 7 الاستقبال والموظفة في الموقعين
- [x] 8 صاحبة المكان والإعدادات ومعالج الإعداد (المعالج من غير اختبار E2E)
- [x] 9 من غير نت والطباعة والتصدير
- E2E: ‏62 ناجح على glass وsoft بمقاس 390 و1440 (و2 متسابين عمدًا: «بين الموقعين» على 1440 بس)، ومعاهم axe

## الجاي (المرحلة 10)
- [ ] صور كل الشاشات ليل ونهار موبايل وكمبيوتر ومراجعتها
- [ ] Lighthouse لصفحة الحجز
- [ ] Dockerfiles
- [ ] README وDEPLOY.md وFEATURES.md وLEGAL.md
- [ ] مراجعة أمان
- [ ] CI أخضر (محتاج push)

## معلّق
الـpush بيرجع 403 (الحساب المربوط فقد صلاحية الكتابة على الريبو). آخر commit على GitHub: شاشات زجاج.

## أوامر
```
cp .env.example .env
docker compose up -d db
pnpm install
pnpm test
pnpm build && pnpm e2e
```
بيئة الجلسة السحابية من غير Docker daemon: `pg_ctlcluster 16 main start`، ومستخدم `booking` (CREATEDB) وقاعدتين `booking` و`booking_test`.

الفرع: `claude/adoring-maxwell-142umx`
