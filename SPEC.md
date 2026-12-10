# SPEC.md — دستیار شخصی هوشمند برنامه‌ریزی و پیگیری (Personal AI Planning & Accountability Assistant)

## ۱. چشم‌انداز و هدف محصول

این اپلیکیشن یک **لیست کار (To-Do List) ساده نیست**؛ بلکه یک دستیار شخصی هوشمند برای برنامه‌ریزی واقع‌بینانه و پیگیری مستمر با حافظه بلندمدت است که به صورت وب‌اپلیکیشن موبایل‌فرندلی (**PWA**) و با رابط کاربری **فارسی (راست‌به‌چپ / RTL)** طراحی می‌شود.

### اصول کلیدی رفتار دستیار
1. **برنامه‌ریزی واقع‌بینانه مبتنی بر انرژی و زمان**: بر اساس اهداف فعال کاربر، ساعت‌های اوج انرژی (`peak_energy_hours`)، میزان انرژی امروز (`energy_score`) و زمان آزاد واقعی (`available_minutes`) برنامه روزانه می‌چیند.
2. **بازچینی بدون سرزنش از «همین لحظه» (Zero-Guilt Replanning)**: اگر برنامه در میانه روز به هم خورد (دیر بیدار شدن، افت انرژی، کار فوری)، سیستم بدون قضاوت یا سرزنش، از همین لحظه به بعد برنامه را مجدداً اولویت‌بندی و بازچینی می‌کند.
3. **حافظه لایه‌ای (Layered Memory)**:
   - **لایه ۱ — پروفایل و الگوهای پایدار**: تنظیمات کاربر (`preferences`) و یادداشت‌های نوع `pattern` و `rule` (مثلاً «کارهای عمیق صبح‌ها بهتر انجام می‌شوند»).
   - **لایه ۲ — وضعیت زنده روزانه**: اهداف فعال (`goals`)، کارهای امروز و تعداد تعویق هر کار (`tasks.postpone_count`) و گزارش روزانه (`daily_logs`).
   - **لایه ۳ — حافظه تجربی بلندمدت**: تصمیم‌های کلیدی (`decision`) و جمع‌بندی‌های هفتگی (`weekly_summary`) در جدول `memory_notes` با امتیاز اهمیت (`importance` از ۱ تا ۵).
4. **معماری Multi-Tenant از روز اول (B2B2C Ready)**: تمام موجودیت‌ها به یک `tenant` و `user` متصل هستند تا در آینده لایف‌کوچ‌ها و مدرسان بتوانند با شخصیت (`persona_prompt`) و تنظیمات اختصاصی خود (`config`) این دستیار را به مخاطبانشان ارائه دهند. در فاز اول، سیستم با یک Tenant و User پیش‌فرض برای استفاده شخصی کار می‌کند.

---

## ۲. پشته فناوری (Tech Stack)

- **Framework**: Next.js (App Router) + React + TypeScript
- **Styling & RTL**: Tailwind CSS (طراحی Mobile-First، راست‌به‌چپ `dir="rtl"`، فونت فارسی `Vazirmatn`)
- **PWA**: Web App Manifest (`app/manifest.ts`)، متادیتای موبایل (viewport, theme-color, apple-web-app) و آیکون‌های استاندارد
- **Database**: PostgreSQL
- **ORM & Migrations**: Drizzle ORM (`drizzle-orm`, `drizzle-kit`, `pg`) با تایپ‌سیفتی کامل برای ستون‌های `jsonb` و `enum`
- **Validation**: Zod (برای اعتبارسنجی ورودی‌ها و ساختارهای JSONB)

---

## ۳. معماری Multi-Tenant

- هر **Tenant** نماینده یک برند، لایف‌کوچ یا فضای کاری مستقل است و دارای `persona_prompt` (لحن و روش مربی‌گری دستیار) و `config` (تنظیمات برندینگ، زبان پیش‌فرض، محدودیت‌ها و ویژگی‌های فعال) است.
- هر **User** متعلق به یک `tenant_id` است و داده‌های عملیاتی (`goals`, `tasks`, `daily_logs`, `memory_notes`) به `user_id` متصل هستند.
- تمام کوئری‌های لایه سرویس باید با کانتکست `(tenantId, userId)` فیلتر شوند تا جداسازی داده (Tenant Isolation) در سطح منطق برنامه تضمین شود.
- در فاز MVP، یک کانتکست پیش‌فرض (`DEFAULT_TENANT_ID` / `DEFAULT_USER_ID` یا واکشی اولین کاربر Seedشده) استفاده می‌شود و در فازهای بعدی با احراز هویت جایگزین خواهد شد.

---

## ۴. اسکیمای دیتابیس (PostgreSQL)

### ۱. `tenants`
نگهداری اطلاعات فضاهای کاری / مربیان (Multi-Tenant).
- `id`: `uuid` (PK, default random)
- `name`: `text` (NOT NULL)
- `persona_prompt`: `text` (NOT NULL) — پرامپت شخصیتی و لحن پاسخ‌گویی دستیار
- `config`: `jsonb` (NOT NULL, default `{}`) — تنظیمات اختصاصی Tenant (زبان، برندینگ، قوانین پیش‌فرض)
- `created_at`: `timestamp with time zone` (NOT NULL, default now)

### ۲. `users`
پروفایل کاربران هر Tenant.
- `id`: `uuid` (PK, default random)
- `tenant_id`: `uuid` (FK -> `tenants.id`, ON DELETE CASCADE, NOT NULL)
- `name`: `text` (NOT NULL)
- `timezone`: `text` (NOT NULL, default `'Asia/Tehran'`)
- `preferences`: `jsonb` (NOT NULL) شامل:
  - `peak_energy_hours`: `string[]` (مثلاً `["09:00-12:00", "16:00-18:00"]`)
  - `strictness_level`: `'gentle' | 'balanced' | 'firm'`
  - `off_days`: `string[]` (مثلاً `["friday"]`)
- `created_at`: `timestamp with time zone` (NOT NULL, default now)

### ۳. `goals`
اهداف کلان و فعال کاربر.
- `id`: `uuid` (PK, default random)
- `user_id`: `uuid` (FK -> `users.id`, ON DELETE CASCADE, NOT NULL)
- `title`: `text` (NOT NULL)
- `category`: `text` (NOT NULL) — مثلاً `کار`، `سلامتی`، `یادگیری`، `شخصی`
- `priority`: `smallint` (NOT NULL, CHECK 1..5)
- `why_it_matters`: `text` (NOT NULL) — انگیزه عمیق برای یادآوری در لحظات افت انگیزه
- `status`: `enum('active', 'paused', 'completed')` (NOT NULL, default `'active'`)
- `created_at`: `timestamp with time zone` (NOT NULL, default now)

### ۴. `tasks`
کارهای قابل زمان‌بندی متصل به کاربر و (اختیاری) به یک هدف.
- `id`: `uuid` (PK, default random)
- `user_id`: `uuid` (FK -> `users.id`, ON DELETE CASCADE, NOT NULL)
- `goal_id`: `uuid` (FK -> `goals.id`, ON DELETE SET NULL, nullable)
- `title`: `text` (NOT NULL)
- `scheduled_date`: `date` (NOT NULL)
- `start_time`: `time` (nullable)
- `estimated_minutes`: `integer` (NOT NULL, CHECK > 0)
- `energy_level`: `enum('low', 'medium', 'high')` (NOT NULL, default `'medium'`)
- `status`: `enum('pending', 'done', 'postponed', 'dropped')` (NOT NULL, default `'pending'`)
- `postpone_count`: `integer` (NOT NULL, default `0`)
- `created_at`: `timestamp with time zone` (NOT NULL, default now)

### ۵. `daily_logs`
ثبت وضعیت روزانه، انرژی، زمان آزاد و علت انحراف از برنامه.
- `id`: `uuid` (PK, default random)
- `user_id`: `uuid` (FK -> `users.id`, ON DELETE CASCADE, NOT NULL)
- `date`: `date` (NOT NULL) — یکتا به ازای هر `(user_id, date)`
- `wake_up_time`: `time` (nullable)
- `energy_score`: `smallint` (NOT NULL, CHECK 1..10)
- `available_minutes`: `integer` (NOT NULL, CHECK >= 0)
- `summary`: `text` (nullable)
- `deviation_reason`: `text` (nullable)
- `created_at`: `timestamp with time zone` (NOT NULL, default now)

### ۶. `memory_notes`
حافظه بلندمدت و لایه‌ای دستیار.
- `id`: `uuid` (PK, default random)
- `user_id`: `uuid` (FK -> `users.id`, ON DELETE CASCADE, NOT NULL)
- `memory_type`: `enum('pattern', 'rule', 'decision', 'weekly_summary')` (NOT NULL)
- `content`: `text` (NOT NULL)
- `importance`: `smallint` (NOT NULL, CHECK 1..5, default `3`)
- `created_at`: `timestamp with time zone` (NOT NULL, default now)

---

## ۵. ساختار پوشه‌های پروژه

```text
.
├── SPEC.md                    # سند معماری و مشخصات محصول
├── drizzle.config.ts          # پیکربندی Drizzle Kit
├── .env.example               # نمونه متغیرهای محیطی
├── public/
│   └── icons/                 # آیکون‌های PWA
└── src/
    ├── app/
    │   ├── layout.tsx         # لایه اصلی فارسی (dir="rtl") و فونت Vazirmatn
    │   ├── globals.css        # استایل‌های Tailwind و متغیرهای تم
    │   ├── manifest.ts        # Web App Manifest برای PWA
    │   └── page.tsx           # داشبورد اولیه موبایل‌فرندلی دستیار
    ├── db/
    │   ├── index.ts           # اتصال PostgreSQL و نمونه Drizzle
    │   ├── schema.ts          # تعریف کامل جداول، اینام‌ها و روابط
    │   └── seed.ts            # اسکریپت Seed برای Tenant و User پیش‌فرض
    └── lib/
        └── defaults.ts        # ثابت‌های پیش‌فرض فارسی و پیام‌های نمونه دستیار
```

---

## ۶. نقشه راه توسعه (Roadmap)

- **فاز ۱ (فعلی)**: تعریف معماری (`SPEC.md`)، راه‌اندازی Next.js App Router + Tailwind RTL + PWA، طراحی اسکیمای دیتابیس PostgreSQL و اسکریپت Seed پیش‌فرض.
- **فاز ۲**: فرم چک‌این صبحگاهی (انرژی، زمان بیداری، زمان آزاد)، موتور هوش مصنوعی برنامه‌ریزی روزانه و قابلیت «بازچینی از همین لحظه» (Replan from Now).
- **فاز ۳**: مدیریت کامل اهداف و کارها، استخراج خودکار حافظه بلندمدت (`memory_notes`)، و مرور شبانه/هفتگی.
- **فاز ۴**: احراز هویت، پنل مدیریت Tenant برای لایف‌کوچ‌ها و شخصی‌سازی کامل `persona_prompt`.
