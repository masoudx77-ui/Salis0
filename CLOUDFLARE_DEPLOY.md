# راهنمای استقرار رایگان Spexa روی Cloudflare (Workers + D1)

این پروژه طوری بازطراحی شده که **هیچ نیازی به `ffmpeg` یا سرور پولی نداشته باشد** و آماده استقرار روی لایه رایگان Cloudflare است (Cloudflare Workers + Static Assets + دیتابیس D1 با ۵ گیگابایت فضای رایگان).

> نکته مهم برای کاربران ایران: دامنه پیش‌فرض `*.workers.dev` ممکن است برای برخی اینترنت‌های ایران اختلال داشته باشد. با اتصال یک دامنه ارزان `.ir` (از طریق DNS رایگان کلادفلر) دسترسی کاربران کاملاً پایدار می‌شود.

## ۱. پیش‌نیازها
- حساب رایگان Cloudflare
- نصب Wrangler (به‌صورت موقت با `npx wrangler` یا سراسری با `npm i -g wrangler`)

## ۲. ساخت دیتابیس رایگان D1
```bash
npx wrangler login
npx wrangler d1 create spexa-db
```
مقدار `database_id` چاپ‌شده در ترمینال را در فایل `wrangler.toml` جایگزین `REPLACE_WITH_YOUR_D1_DATABASE_ID` کنید.

## ۳. اعمال ساختار جداول (Migration)
```bash
npx wrangler d1 migrations apply spexa-db --remote
```
برای تست محلی می‌توانید از پرچم `--local` استفاده کنید.

## ۴. تنظیم کلیدهای محرمانه (Secrets)
هیچ کلیدی را داخل `wrangler.toml` یا Git قرار ندهید:
```bash
npx wrangler secret put SESSION_SECRET
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put GROQ_API_KEY            # اختیاری (پشتیبان رونوشت بدون صدا)
npx wrangler secret put ZARINPAL_MERCHANT_ID    # اختیاری (برای پرداخت وب)
npx wrangler secret put ADMIN_EMAIL
```

## ۵. ساخت فرانت‌اند و استقرار
```bash
npm run build
npx wrangler deploy
```

## ۶. اتصال دامنه اختصاصی `.ir`
1. دامنه را به پنل Cloudflare اضافه و Nameserverها را تنظیم کنید.
2. در داشبورد Cloudflare به مسیر **Workers & Pages → spexa → Settings → Domains & Routes** بروید.
3. دامنه خود (مثلاً `spexa.ir` یا `app.spexa.ir`) را اضافه کنید تا گواهی SSL رایگان به‌صورت خودکار صادر شود.

## ۷. وضعیت فعلی Worker و ادامه انتقال مسیرها
- فایل `worker/index.ts` هم‌اکنون فرانت‌اند (`dist/`)، هدرهای امنیتی، `/api/health` (با بررسی اتصال D1) و `/api/seeds` را روی لبه کلادفلر سرو می‌کند.
- برای اجرای کامل احراز هویت، جلسات، هوش مصنوعی و پرداخت روی Worker به‌جای سرور Node (`server.ts`)، باید آداپتورهای D1 معادل توابع `server/db.ts` (بر اساس جداول `migrations/0001_init.sql`) و استفاده از Web Crypto به‌جای کوکی/کلیدهای Node را در `worker/` اضافه کنید.
- تا آن زمان، سرور Express (`server.ts`) برای پیش‌نمایش و توسعه کامل محلی بدون نیاز به `ffmpeg` آماده استفاده است.
