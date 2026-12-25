# راهنمای ساخت نسخه اندروید Spexa برای کافه‌بازار و مایکت

این پروژه با **Capacitor** و دو flavor کاملاً مجزا (**`bazaar`** و **`myket`**) آماده شده است تا هر فروشگاه فقط SDK، کلید و مجوزهای خودش را در APK نهایی داشته باشد و در بررسی انتشار (Review) رد نشود.

---

## ۱. شناسه‌های محصول (SKU) مشترک در کافه‌بازار و مایکت
پیش از تست پرداخت، دقیقاً این سه محصول درون‌برنامه‌ای را در پنل پیشخوان کافه‌بازار و پنل مایکت بسازید:

| نام طرح | SKU (دقیقاً حساس به حروف) | نوع | مبلغ |
| --- | --- | --- | --- |
| پاس ۱۴ روزه آزمون | `spexa_exam_sprint_14d` | مصرفی (Consumable) | ۱۴۹,۰۰۰ تومان |
| حرفه‌ای ماهانه | `spexa_pro_monthly` | غیرمصرفی / اشتراک دوره‌ای | ۲۹۰,۰۰۰ تومان |
| حرفه‌ای سالانه | `spexa_pro_yearly` | غیرمصرفی / اشتراک دوره‌ای | ۲,۹۰۰,۰۰۰ تومان |

> نکته: برای طرح مصرفی `spexa_exam_sprint_14d`، اپ فقط **پس از تایید موفق سرور** دستور `consume` را اجرا می‌کند تا در صورت قطع اینترنت خرید کاربر از بین نرود.

---

## ۲. تنظیم متغیرهای امنیتی روی سرور (Backend)
هیچ کلید خصوصی یا Access Token داخل APK قرار نمی‌گیرد:

### کافه‌بازار (Developer API v2 — OAuth2)
```env
BAZAAR_PACKAGE_NAME="ir.spexa.app"
BAZAAR_CLIENT_ID="..."
BAZAAR_CLIENT_SECRET="..."
BAZAAR_REFRESH_TOKEN="..."
```
*(در صورت تمایل می‌توانید موقتاً `BAZAAR_ACCESS_TOKEN` را هم وارد کنید، اما استفاده از `refresh_token` توصیه می‌شود تا توکن به‌صورت خودکار تمدید شود.)*

### مایکت (In-App Billing REST API)
```env
MYKET_PACKAGE_NAME="ir.spexa.app"
MYKET_ACCESS_TOKEN="..."
```

---

## ۳. ساخت پروژه Android با Capacitor (روی سیستم شما / Android Studio)

### الف) پیش‌نیازها
- Node.js 20+
- Android Studio (JDK 17 و Android SDK API 34+)

### ب) ایجاد پوشه اندروید
```bash
npm install
npm run cap:add:android
```

### پ) اتصال پلاگین بومی خرید درون‌برنامه‌ای
فایل‌های آماده در پوشه `android-billing-plugin/` را به شکل زیر در `android/app/` کپی کنید:
1. `android-billing-plugin/bazaar/java/ir/spexa/app/billing/SpexaStoreBillingPlugin.kt` → `android/app/src/bazaar/java/ir/spexa/app/billing/SpexaStoreBillingPlugin.kt`
2. `android-billing-plugin/myket/java/ir/spexa/app/billing/SpexaStoreBillingPlugin.kt` → `android/app/src/myket/java/ir/spexa/app/billing/SpexaStoreBillingPlugin.kt`
3. قوانین `android-billing-plugin/proguard-rules.pro` را به `android/app/proguard-rules.pro` اضافه کنید.
4. محتوای `android-billing-plugin/AndroidManifest.snippet.xml` را در `AndroidManifest.xml` ادغام کنید:
   - مجوز `RECORD_AUDIO` و `MODIFY_AUDIO_SETTINGS` در `src/main/AndroidManifest.xml`
   - کوئری `com.farsitel.bazaar` فقط در `src/bazaar/AndroidManifest.xml`
   - کوئری `ir.mservices.market` فقط در `src/myket/AndroidManifest.xml`
5. در `settings.gradle` مخازن زیر را اضافه کنید:
   - `maven("https://jitpack.io")`
   - `maven("https://maven.myket.ir")`
6. بلوک `productFlavors` و `dependencies` داخل `android-billing-plugin/gradle-flavors.kts.example` را در `android/app/build.gradle` قرار دهید.
7. در `MainActivity` پلاگین را پیش از `super.onCreate(savedInstanceState)` ثبت کنید:
   ```kotlin
   import ir.spexa.app.billing.SpexaStoreBillingPlugin

   class MainActivity : BridgeActivity() {
       override fun onCreate(savedInstanceState: Bundle?) {
           registerPlugin(SpexaStoreBillingPlugin::class.java)
           super.onCreate(savedInstanceState)
       }
   }
   ```

---

## ۴. بیلد خروجی مجزا برای هر فروشگاه

حتماً آدرس سرور HTTPS مستقرشده را در `VITE_API_BASE_URL` قرار دهید:

### نسخه کافه‌بازار
```bash
VITE_API_BASE_URL="https://api.spexa.ir" npm run cap:sync:bazaar
cd android && ./gradlew assembleBazaarRelease
```
کلید عمومی RSA کافه‌بازار (اختیاری، برای بررسی محلی امضا علاوه بر تایید سرور) را می‌توانید از طریق `gradle.properties` یا `-PBAZAAR_RSA_PUBLIC_KEY=...` بدهید.

### نسخه مایکت
```bash
VITE_API_BASE_URL="https://api.spexa.ir" npm run cap:sync:myket
cd android && ./gradlew assembleMyketRelease
```
کلید عمومی RSA مایکت را از طریق `gradle.properties` یا `-PMYKET_RSA_PUBLIC_KEY=...` بدهید.

> هر دو نسخه به‌صورت خودکار تمام دکمه‌های زرین‌پال، فعال‌سازی دستی و نصب PWA را مخفی می‌کنند و فقط دکمه خرید فروشگاه مربوطه را نمایش می‌دهند.

---

## ۵. نکات مهم پیش از ارسال به فروشگاه
- در بیلد نهایی، `android/app/build.gradle` را با Keystore اختصاصی خودتان امضا کنید (کلید Keystore و رمز آن را هرگز در Git قرار ندهید).
- مجوز میکروفون و ضبط صدا را روی یک گوشی اندروید واقعی با نسخه وب‌ویو به‌روز تست کنید.
- روی نسخه مایکت و کافه‌بازار، دکمه **«بازیابی خریدهای قبلی»** به طور خودکار خریدهای مالکیت‌دار دستگاه را با سرور همگام‌سازی می‌کند.
