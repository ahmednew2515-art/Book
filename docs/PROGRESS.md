# التقدم

## خلص
- [x] المرحلة 1: monorepo، Docker Compose، CI، التوثيق الأولي (Dockerfiles بتتضاف مع التطبيقات)
- [x] المرحلة 2: `packages/core` و66 اختبار ناجح

## الجاي
- [x] 3 قاعدة البيانات (Drizzle + migrations + exclusion constraints) والـseed
- [x] 4 الـAPI والدخول والصلاحيات، و42 اختبار على Postgres حقيقي (تزامن، عزل، صلاحيات)
- [x] 5 الـworker (pg-boss): outbox، تذكيرات، انتهاء الحفظ، ملخص يومي، مزود log وCloud API (8 اختبارات؛ الإرسال الحقيقي ما اتجربش)
- [x] 6 `features` وصفحة الحجز وإدارة الحجز في الموقعين (لسه من غير اختبارات E2E)
- [ ] 7 الاستقبال والموظفة
- [ ] 8 صاحبة المكان والإعدادات
- [ ] 9 من غير نت والطباعة والتصدير
- [ ] 10 المراجعة الكاملة

## أوامر
```
cp .env.example .env
docker compose up -d db
pnpm install
pnpm test
```
بيئة الجلسة السحابية من غير Docker daemon: `pg_ctlcluster 16 main start` وأنشئ مستخدم `booking` وقاعدتين `booking` و`booking_test`.

الفرع: `claude/adoring-maxwell-142umx`
