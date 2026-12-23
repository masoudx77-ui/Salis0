export type PlanId = 'free' | 'pro_monthly' | 'pro_yearly' | 'exam_sprint';
export type PaidPlanId = Exclude<PlanId, 'free'>;

export interface PricingPlan {
  id: PlanId;
  sku: string;
  nameFa: string;
  priceToman: number;
  priceLabelFa: string;
  billingPeriodFa: string;
  summaryFa: string;
  featuresFa: string[];
  highlighted?: boolean;
  durationDays: number;
  consumable?: boolean;
}

export const FREE_WEEKLY_SESSION_LIMIT = 3;
export const PRO_MONTHLY_FAIR_USE_LIMIT = 80;
export const EXAM_SPRINT_SESSION_LIMIT = 40;
export const MAX_AUDIO_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_AUDIO_DURATION_SECONDS = 150; // 2.5 minutes
export const DAILY_AI_CALL_LIMIT_FREE = 25;
export const DAILY_AI_CALL_LIMIT_PRO = 200;

export const ALLOWED_AUDIO_MIME_TYPES = [
  'audio/webm',
  'audio/webm;codecs=opus',
  'audio/ogg',
  'audio/ogg;codecs=opus',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
];

export const PRICING_PLANS: PricingPlan[] = [
  {
    id: 'free',
    sku: 'spexa_free',
    nameFa: 'رایگان',
    priceToman: 0,
    priceLabelFa: '۰ تومان',
    billingPeriodFa: 'همیشگی',
    summaryFa: 'اولین جلسه با گزارش کامل (لحظه آشنایی) و تمرین بخش ۱.',
    durationDays: 0,
    featuresFa: [
      '۳ جلسه تمرین در هفته (فقط بخش ۱)',
      'گزارش کامل در اولین جلسه شما',
      'جلسات بعدی: نمره تخمینی کل + ۱ خطای مهم',
      'بدون تاریخچه و نمودار روند پیشرفت',
    ],
  },
  {
    id: 'exam_sprint',
    sku: 'spexa_exam_sprint_14d',
    nameFa: 'پاس ۱۴ روزه آزمون',
    priceToman: 149000,
    priceLabelFa: '۱۴۹,۰۰۰ تومان',
    billingPeriodFa: '۱۴ روز (مصرفی)',
    summaryFa: 'مناسب مرور فشرده دو هفته آخر پیش از روز آزمون.',
    durationDays: 14,
    consumable: true,
    featuresFa: [
      'دسترسی کامل به بخش‌های ۱، ۲ و ۳',
      'گزارش کامل ۴ معیار شامل تلفظ از روی صدا',
      'تاریخچه خطاها، نمودار روند و برنامه روزانه',
      'سقف مصرف منصفانه تا ۴۰ جلسه در ۱۴ روز',
    ],
  },
  {
    id: 'pro_monthly',
    sku: 'spexa_pro_monthly',
    nameFa: 'حرفه‌ای ماهانه',
    priceToman: 290000,
    priceLabelFa: '۲۹۰,۰۰۰ تومان',
    billingPeriodFa: 'ماهانه',
    summaryFa: 'برای داوطلبانی که در ۱ تا ۳ ماه آینده آزمون دارند.',
    highlighted: true,
    durationDays: 30,
    featuresFa: [
      'دسترسی کامل به بخش‌های ۱، ۲ و ۳',
      'گزارش کامل ۴ معیار شامل تلفظ از روی صدا',
      'تاریخچه خطاها، نمودار روند و برنامه مبتنی بر تاریخ آزمون',
      'سقف مصرف منصفانه ۸۰ جلسه در ماه',
    ],
  },
  {
    id: 'pro_yearly',
    sku: 'spexa_pro_yearly',
    nameFa: 'حرفه‌ای سالانه',
    priceToman: 2900000,
    priceLabelFa: '۲,۹۰۰,۰۰۰ تومان',
    billingPeriodFa: 'سالانه',
    summaryFa: '۲ ماه صرفه‌جویی نسبت به پرداخت ماهانه برای آمادگی پیوسته.',
    durationDays: 365,
    featuresFa: [
      'همه امکانات طرح حرفه‌ای ماهانه',
      '۲ ماه هزینه کمتر در طول سال',
      'همگام‌سازی اشتراک بین وب و نسخه اندروید',
      'سقف مصرف منصفانه ۸۰ جلسه در ماه',
    ],
  },
];

export const IELTS_PART_META = {
  1: {
    part: 1 as const,
    titleFa: 'بخش ۱ — سوالات شخصی',
    shortFa: 'بخش ۱',
    durationFa: '۴ تا ۵ دقیقه',
    descriptionFa: 'پرسش‌های آشنا درباره زندگی روزمره، تحصیل، کار و علاقه‌مندی‌ها.',
    freeAllowed: true,
  },
  2: {
    part: 2 as const,
    titleFa: 'بخش ۲ — کیوکارت (Cue Card)',
    shortFa: 'بخش ۲',
    durationFa: '۱ دقیقه آماده‌سازی + ۲ دقیقه صحبت',
    descriptionFa: 'یک موضوع مشخص همراه با راهنمای نکات کلیدی و تایمرهای رسمی.',
    freeAllowed: false,
  },
  3: {
    part: 3 as const,
    titleFa: 'بخش ۳ — بحث عمیق',
    shortFa: 'بخش ۳',
    durationFa: '۴ تا ۵ دقیقه',
    descriptionFa: 'پرسش‌های تحلیلی و پیگیری‌های چالشی متناسب با نمره هدف شما.',
    freeAllowed: false,
  },
};

export const SELF_LEVEL_OPTIONS = [
  {
    id: 'beginner' as const,
    labelFa: 'مبتدی (حدود ۴ تا ۵)',
    descriptionFa: 'درک جملات ساده خوب است اما هنگام صحبت کردن مکث زیاد دارم.',
  },
  {
    id: 'intermediate' as const,
    labelFa: 'متوسط (حدود ۵.۵ تا ۶)',
    descriptionFa: 'می‌توانم درباره موضوعات روزمره صحبت کنم اما دایره لغات محدود است.',
  },
  {
    id: 'upper_intermediate' as const,
    labelFa: 'نسبتاً مسلط (حدود ۶.۵ تا ۷)',
    descriptionFa: 'راحت صحبت می‌کنم اما برای ساختارهای پیچیده و تلفظ دقیق نیاز به تمرین دارم.',
  },
  {
    id: 'advanced' as const,
    labelFa: 'پیشرفته (۷.۵ و بالاتر)',
    descriptionFa: 'می‌خواهم ظرافت‌های استدلال و اصطلاحات طبیعی را صیقل دهم.',
  },
];
