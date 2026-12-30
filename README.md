# لينك حجز المواعيد

حجز مواعيد للصالونات ومراكز التجميل الحريمي في مصر، من PlusAxis. اسم المنتج لسه ما اتحددش (إعداد `PRODUCT_NAME`).

- العميلة بتحجز من الموبايل على `/{slug}` من غير تطبيق ولا كلمة سر.
- العربون بإنستاباي لحساب المكان مباشرة. الفلوس ما بتعديش على المنصة.
- الجدول فاهم مراحل الخدمة: وقت الانتظار الموظفة فاضية والكرسي مشغول.
- تلات مواقع على باك إند واحد: «زجاج» (`apps/glass`) و«طري» (`apps/soft`) و«صافي» (`apps/safi`).

## التشغيل محليًا

محتاج Node 22 وpnpm (`corepack enable`) وDocker.

```bash
cp .env.example .env
docker compose up -d db
pnpm install
pnpm db:migrate
DEMO_PASSWORD='اختاري-كلمة-سر' pnpm db:seed
pnpm dev
```

| | |
|---|---|
| زجاج | http://localhost:3001/beit-nour |
| طري | http://localhost:3002/beit-nour |
| صافي | http://localhost:3003/beit-nour |
| دخول الفريق | `/team/login` على أي موقع |
| الـAPI | http://localhost:4000 |

حسابات التجربة (محلي بس): `owner` و`reception` و`mona`، وكلمة السر هي `DEMO_PASSWORD`. لو سبتيها فاضية، الأمر بيطبع كلمة عشوائية.

مكان جديد: `pnpm venue:create --slug my-salon --name "اسم المكان" --owner "اسم صاحبة المكان"`، وبيطبع لينك دعوة لمرة واحدة يفتح معالج الإعداد.

## الفحوصات

```bash
pnpm lint && pnpm typecheck
pnpm test                     # محتاج قاعدة booking_test (Compose بيعملها)
pnpm build
pnpm --filter @booking/e2e exec playwright install chromium   # أول مرة بس
pnpm e2e                      # نسخة الإنتاج على بورتات 4100 و3101 و3102 و3103
pnpm --filter @booking/e2e shots   # صور كل الشاشات في e2e/shots/out
```

مستخدم القاعدة محتاج صلاحية `CREATEDB` عشان E2E يعمل `booking_e2e_test`.

## المستندات

[المميزات واختباراتها](docs/FEATURES.md) · [النشر والنسخ الاحتياطي](docs/DEPLOY.md) · [واتساب](docs/WHATSAPP.md) · [القرارات](docs/DECISIONS.md) · [أسئلة قانونية](docs/LEGAL.md) · [التقدم](docs/PROGRESS.md)
