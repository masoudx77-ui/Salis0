import { useState } from 'react';
import {
  ChevronDown,
  Clock,
  Headphones,
  Mic,
  Play,
  Square,
  Target,
  TrendingUp,
} from 'lucide-react';
import { PRICING_PLANS } from '../../shared/constants';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { formatBand, toPersianDigits } from '../lib/persian';
import { browserTTS } from '../lib/tts';

const IS_BAZAAR_CHANNEL = import.meta.env.VITE_CHANNEL === 'bazaar';

interface LandingPageProps {
  onNavigate: (path: string) => void;
}

const DEMO_QUESTION =
  'Do you prefer spending your free time indoors or outdoors? Why?';

const DEMO_CRITERIA = [
  { label: 'روانی و پیوستگی (Fluency)', score: 6.5 },
  { label: 'دایره لغات (Lexical)', score: 6.5 },
  { label: 'گرامر و دقت (Grammar)', score: 6.0 },
  { label: 'تلفظ (Pronunciation)', score: 7.0 },
];

const FAQ_ITEMS = [
  {
    q: 'آیا نمره‌ای که Spexa می‌دهد رسمی است؟',
    a: 'خیر. تمام نمرات تحت عنوان «نمره تخمینی» محاسبه می‌شوند تا دید دقیقی از سطح فعلی و خطاهای تکرارشونده به شما بدهند و جایگزین آزمون رسمی آیلتس نیستند.',
  },
  {
    q: 'تلفظ من از روی متن بررسی می‌شود یا از روی خود صدا؟',
    a: 'در حالت اصلی، فایل صوتی شما مستقیماً به مدل صوتی ارسال می‌شود تا مکث‌ها، ریتم و تلفظ از روی خود صدا ارزیابی شوند. در صورت نبود صدا، بخش تلفظ خالی و بدون نمره نمایش داده می‌شود.',
  },
  {
    q: 'در پلن رایگان چه امکاناتی دارم؟',
    a: 'با حساب رایگان می‌توانید هفته‌ای ۳ جلسه در بخش ۱ (سوالات شخصی) تمرین کنید. اولین جلسه تکمیل‌شده شما گزارش کامل ۴ معیار به همراه ۳ خطا و تمرین فردا را دریافت می‌کند؛ جلسات رایگان بعدی گزارش پایه (نمره تخمینی کل + ۱ خطای مهم) دارند.',
  },
  {
    q: 'آیا روی گوشی اندروید و بدون نیاز به لپ‌تاپ کار می‌کند؟',
    a: IS_BAZAAR_CHANNEL
      ? 'بله. رابط کاربری با تمرکز روی موبایل و دکمه نگهداشتنی (Push-to-Talk) طراحی شده و مستقیماً روی گوشی اندروید اجرا می‌شود.'
      : 'بله. رابط کاربری با تمرکز روی موبایل و دکمه نگهداشتنی (Push-to-Talk) طراحی شده و می‌توانید آن را به‌صورت اپلیکیشن وب (PWA) روی صفحه اصلی گوشی نصب کنید.',
  },
];

export function LandingPage({ onNavigate }: LandingPageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [deskImgFailed, setDeskImgFailed] = useState(false);
  const [isPlayingDemo, setIsPlayingDemo] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const handlePlaySample = async () => {
    if (isPlayingDemo) {
      browserTTS.stop();
      setIsPlayingDemo(false);
      return;
    }
    setIsPlayingDemo(true);
    try {
      await browserTTS.speak(DEMO_QUESTION, 'en-GB');
    } finally {
      setIsPlayingDemo(false);
    }
  };

  return (
    <div>
      {/* Hero section */}
      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto grid max-w-6xl items-stretch gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-12 lg:gap-12 lg:py-20">
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="mb-4 text-sm font-medium text-teal-700">
              تمرین روزانه ۱۰ دقیقه‌ای · ویژه فارسی‌زبانان هدف ۶ تا ۷.۵
            </p>
            <h1 className="text-3xl font-bold leading-[1.3] tracking-tight text-slate-900 sm:text-4xl lg:text-[2.75rem]">
              اسپیکینگ آیلتس را با بازخورد دقیق فارسی تمرین کنید
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
              آزمون‌گیرنده صوتی بخش‌های ۱، ۲ و ۳ را شبیه‌سازی می‌کند. پس از هر جلسه، نمره تخمینی در ۴ معیار رسمی، توضیح فارسی ۳ خطای مهم و برنامه تمرین فردا را دریافت می‌کنید.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('/signup')}
                className="min-h-[48px] rounded-lg bg-teal-700 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
              >
                شروع رایگان تمرین
              </button>
              <a
                href="#how-it-works"
                className="min-h-[48px] inline-flex items-center rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
              >
                مشاهده روند تمرین
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[260px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/hero_speaking_coach_1797934422579.jpg"
                  alt="داوطلب فارسی‌زبان در حال تمرین اسپیکینگ آیلتس با هدفون"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-cover lg:h-full"
                />
              ) : (
                <div className="flex h-full min-h-[280px] flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-teal-50 p-8 text-center">
                  <Headphones className="mb-3 h-10 w-10 text-teal-700" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-700">شبیه‌ساز صوتی اسپیکینگ آیلتس</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Full-width summary strip below hero split */}
        <div className="border-t border-slate-200 bg-slate-50">
          <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-5 py-6 sm:px-8 lg:grid-cols-4">
            <div>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{toPersianDigits(10)} دقیقه</p>
              <p className="mt-1 text-xs text-slate-600">چرخه روزانه مصاحبه و بازخورد</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{toPersianDigits(50)} سناریو</p>
              <p className="mt-1 text-xs text-slate-600">سوالات بخش ۱، کیوکارت ۲ و بحث ۳</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{toPersianDigits(4)} معیار</p>
              <p className="mt-1 text-xs text-slate-600">نمره تخمینی مطابق ساختار رسمی</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-900 tabular-nums">{toPersianDigits(3)} خطا</p>
              <p className="mt-1 text-xs text-slate-600">اصلاح مستقیم با توضیح شفاف فارسی</p>
            </div>
          </div>
        </div>
      </section>

      {/* How it works + interactive demo preview */}
      <section id="how-it-works" className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-24">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">
            چطور در سه گام کوتاه آماده آزمون می‌شوید
          </h2>
          <p className="mt-3 text-base text-slate-600">
            طراحی‌شده برای تمرین مستمر با گوشی بدون نیاز به هماهنگی کلاس یا زمان‌بندی ثابت.
          </p>
        </div>

        <div className="mt-10 grid gap-8 lg:grid-cols-12 lg:items-stretch">
          <div className="flex flex-col divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white lg:col-span-7">
            <div className="flex gap-4 p-6">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-teal-700">
                <Target className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">۱. انتخاب بخش و موضوع</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  از میان سوالات شخصی بخش ۱، کیوکارت‌های بخش ۲ با تایمر ۱ و ۲ دقیقه‌ای یا بحث‌های تحلیلی بخش ۳ موضوع مورد نظر را انتخاب کنید.
                </p>
              </div>
            </div>

            <div className="flex gap-4 p-6">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-teal-700">
                <Mic className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">۲. پاسخ صوتی با نگهداشتن دکمه</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  سوال را با صدای آزمون‌گیرنده بشنوید، دکمه میکروفون را نگه دارید و پاسخ دهید. صدای شما برای بررسی تلفظ و روانی ارسال می‌شود.
                </p>
              </div>
            </div>

            <div className="flex gap-4 p-6">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-teal-700">
                <TrendingUp className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">۳. گزارش فارسی و برنامه فردا</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  بلافاصله نمره تخمینی هر معیار، دلیل فارسی اشتباهات گرامری یا واژگانی، نسخه بهتر پاسخ خودتان و تمرین کوتاه روز بعد را می‌بینید.
                </p>
              </div>
            </div>
          </div>

          {/* Demo preview card */}
          <div className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-5">
            <div className="h-44 overflow-hidden bg-slate-100">
              {!deskImgFailed ? (
                <img
                  src="/src/assets/images/practice_session_desk_1797934423933.jpg"
                  alt="میز تمرین اسپیکینگ با میکروفون و دفترچه یادداشت"
                  referrerPolicy="no-referrer"
                  onError={() => setDeskImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center bg-slate-100 text-slate-500">
                  <Clock className="h-8 w-8" aria-hidden="true" />
                </div>
              )}
            </div>

            <div className="flex flex-1 flex-col justify-between p-6">
              <div>
                <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
                  <span>نمونه سوال بخش ۱ · اوقات فراغت</span>
                  <span>پیش‌نمایش صوتی</span>
                </div>
                <p dir="ltr" className="mt-3 text-left text-base font-medium leading-relaxed text-slate-900">
                  “{DEMO_QUESTION}”
                </p>

                <button
                  type="button"
                  onClick={handlePlaySample}
                  className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50"
                >
                  {isPlayingDemo ? (
                    <>
                      <Square className="h-4 w-4 text-teal-700" aria-hidden="true" />
                      توقف پخش نمونه
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 text-teal-700" aria-hidden="true" />
                      شنیدن صدای آزمون‌گیرنده
                    </>
                  )}
                </button>
              </div>

              <div className="mt-6 border-t border-slate-200 pt-5">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-medium text-slate-700">نمره تخمینی نمونه</span>
                  <span className="text-xl font-bold text-teal-700 tabular-nums">{formatBand(6.5)}</span>
                </div>
                <div className="mt-3 space-y-2">
                  {DEMO_CRITERIA.map((item) => (
                    <div key={item.label} className="flex items-center gap-3 text-xs">
                      <span className="w-40 shrink-0 text-slate-600">{item.label}</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-teal-700"
                          style={{ width: `${(item.score / 9) * 100}%` }}
                        />
                      </div>
                      <span className="w-7 text-left font-medium text-slate-900 tabular-nums">
                        {formatBand(item.score)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-24">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">تعرفه‌های شفاف و ساده</h2>
            <p className="mt-3 text-base text-slate-600">
              با طرح رایگان شروع کنید و هر زمان برای بخش‌های ۲ و ۳ آماده بودید ارتقا دهید.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {PRICING_PLANS.map((plan) => (
              <div
                key={plan.id}
                className={`flex flex-col justify-between rounded-2xl border p-6 ${
                  plan.highlighted
                    ? 'border-teal-700 bg-teal-50/40'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-lg font-bold text-slate-900">{plan.nameFa}</h3>
                    <span className="text-xs font-medium text-slate-500">{plan.billingPeriodFa}</span>
                  </div>
                  <p className="mt-3 text-2xl font-bold text-slate-900 tabular-nums">
                    {plan.priceLabelFa}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{plan.summaryFa}</p>

                  <ul className="mt-6 space-y-2.5 border-t border-slate-200 pt-5 text-sm text-slate-700">
                    {plan.featuresFa.map((feat) => (
                      <li key={feat} className="leading-relaxed">
                        — {feat}
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(plan.id === 'free' ? '/signup' : '/pricing')}
                  className={`mt-8 min-h-[44px] w-full rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
                    plan.highlighted
                      ? 'bg-teal-700 text-white hover:bg-teal-800'
                      : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {plan.id === 'free' ? 'ساخت حساب رایگان' : 'مشاهده جزئیات طرح'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-4xl px-5 py-16 sm:px-8 lg:py-24">
        <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">سوالات متداول</h2>
        <div className="mt-8 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex min-h-[56px] w-full items-center justify-between gap-4 px-6 py-4 text-right text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 sm:text-base"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-slate-500 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <p className="px-6 pb-5 text-sm leading-relaxed text-slate-600">{item.a}</p>
                )}
              </div>
            );
          })}
        </div>

        {/* Final CTA */}
        <div className="mt-12 rounded-2xl border border-slate-200 bg-white p-8 text-center sm:p-10">
          <h3 className="text-xl font-bold text-slate-900 sm:text-2xl">
            اولین جلسه ۱۰ دقیقه‌ای خود را امروز شروع کنید
          </h3>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-600">
            ثبت‌نام سریع است و با ۳ جلسه رایگان هفتگی در بخش ۱ می‌توانید بلافاصله بازخورد تخمینی فارسی خود را ببینید.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/signup')}
              className="min-h-[48px] rounded-lg bg-teal-700 px-7 py-3 text-sm font-semibold text-white transition-colors hover:bg-teal-800"
            >
              ساخت حساب کاربری رایگان
            </button>
            <PWAInstallButton />
          </div>
        </div>
      </section>
    </div>
  );
}
