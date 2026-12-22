import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Check, Copy, Lock, Printer } from 'lucide-react';
import type { SessionRecord } from '../../shared/types';
import { BandBadge } from '../components/BandBadge';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { ApiError, apiRequest } from '../lib/api';
import { formatBand, formatPersianDate, toPersianDigits } from '../lib/persian';

interface ReportPageProps {
  sessionId: string;
  onNavigate: (path: string) => void;
}

const ERROR_TYPE_FA: Record<string, string> = {
  grammar: 'گرامر',
  vocabulary: 'واژگان',
  fluency: 'روانی و پیوستگی',
  pronunciation: 'تلفظ',
};

const CONFIDENCE_FA: Record<'low' | 'medium' | 'high', string> = {
  low: 'پایین',
  medium: 'متوسط',
  high: 'بالا',
};

export function ReportPage({ sessionId, onNavigate }: ReportPageProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [session, setSession] = useState<SessionRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<{ session: SessionRecord }>(`/api/sessions/${sessionId}`)
      .then((res) => {
        if (active) setSession(res.session);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'دریافت گزارش امکان‌پذیر نبود.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sessionId]);

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      showToast('پاسخ نمونه در حافظه کپی شد.', 'success');
      window.setTimeout(() => setCopiedIdx(null), 1800);
    } catch {
      showToast('امکان کپی خودکار وجود نداشت.', 'info');
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-5 py-16 text-center text-sm text-slate-500">
        در حال بارگذاری گزارش ارزیابی...
      </div>
    );
  }

  if (error || !session || !session.evaluation) {
    return (
      <div className="mx-auto max-w-md px-5 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8">
          <p className="text-sm text-rose-700">{error || 'گزارش ارزیابی برای این جلسه یافت نشد.'}</p>
          <button
            type="button"
            onClick={() => onNavigate('/practice')}
            className="mt-5 min-h-[42px] rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800"
          >
            بازگشت به تمرین
          </button>
        </div>
      </div>
    );
  }

  const ev = session.evaluation;
  const isPro = Boolean(user && user.activePlan !== 'free');
  const isBasicReport = session.reportTier === 'basic' && !isPro;
  const isAhaMomentFull = session.reportTier === 'full' && !isPro;
  const isProvisional = ev.provisional || !ev.audio_available;

  const criteriaRows = [
    { label: 'روانی و پیوستگی (Fluency & Coherence)', value: ev.criteria.fluency_coherence },
    { label: 'دایره لغات (Lexical Resource)', value: ev.criteria.lexical_resource },
    { label: 'گرامر و دقت (Grammatical Range)', value: ev.criteria.grammatical_range_accuracy },
    { label: 'تلفظ (Pronunciation)', value: ev.criteria.pronunciation },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-5 py-8 sm:px-8 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onNavigate('/practice')}
          className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          شروع جلسه جدید
        </button>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-slate-500">
            بخش {toPersianDigits(session.part)} · {session.topicLabelFa} ·{' '}
            {formatPersianDate(session.finishedAt || session.startedAt)}
          </span>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 print:hidden"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            چاپ گزارش
          </button>
        </div>
      </div>

      {/* Provisional / audio-unavailable notice */}
      {isProvisional && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          <div className="space-y-1 leading-relaxed">
            <p className="font-semibold">نتیجه موقتی (بدون ارزیابی صوتی تلفظ)</p>
            <p className="text-xs text-amber-800">
              در این جلسه فایل صوتی قابل ارزیابی در دسترس نبود (مثلاً حالت متنی یا تبدیل پشتیبان).
              بنابراین معیار تلفظ «نامشخص» ثبت شده و امتیاز کل صرفاً به‌عنوان «نمره تخمینی موقتی» نمایش داده می‌شود.
            </p>
          </div>
        </div>
      )}

      {/* First free full report welcome note */}
      {isAhaMomentFull && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200 bg-teal-50/70 px-5 py-3.5 text-xs text-teal-900">
          <p className="leading-relaxed">
            این <strong>اولین گزارش کامل شما</strong> است که در طرح رایگان به‌صورت کامل باز شده تا تمام جزئیات تحلیل اسپیکینگ را تجربه کنید.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/pricing')}
            className="min-h-[34px] whitespace-nowrap font-semibold text-teal-800 underline underline-offset-4 hover:text-teal-950"
          >
            مشاهده طرح‌ها
          </button>
        </div>
      )}

      {/* Overall & criteria */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-6 border-b border-slate-200 pb-6">
          <div className="space-y-2">
            <BandBadge
              band={ev.overall_band}
              label={isProvisional ? 'نمره تخمینی موقتی کل جلسه' : 'نمره تخمینی کل جلسه'}
              size="lg"
            />
            <p className="text-xs text-slate-500">
              میزان اطمینان ارزیابی:{' '}
              <span className="font-semibold text-slate-800">
                {CONFIDENCE_FA[ev.confidence] || 'متوسط'}
              </span>
              {ev.audio_available ? ' · ارزیابی‌شده از روی فایل صوتی' : ' · فقط متن'}
            </p>
          </div>
          <p className="max-w-md text-xs leading-relaxed text-slate-500">
            تمام امتیازها به‌عنوان «نمره تخمینی» برای راهنمایی تمرین محاسبه شده‌اند و نمره رسمی آزمون آیلتس محسوب نمی‌شوند.
          </p>
        </div>

        {isBasicReport ? (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
            <div className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              <p className="leading-relaxed">
                ریزنمرات هر ۴ معیار (به‌ویژه تحلیل صوتی <strong className="font-semibold text-slate-900">تلفظ</strong>)، پاسخ‌های نمونه سطح ۷ و تمرین‌های اختصاصی فردا در گزارش کامل ارائه می‌شوند.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/pricing')}
              className="min-h-[42px] whitespace-nowrap rounded-lg bg-teal-700 px-5 text-xs font-semibold text-white hover:bg-teal-800"
            >
              باز کردن گزارش کامل
            </button>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {criteriaRows.map((row) => (
              <div key={row.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-700">{row.label}</span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    {row.value === null ? 'نامشخص (بدون صدا)' : formatBand(row.value)}
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-teal-700"
                    style={{ width: row.value === null ? '0%' : `${(row.value / 9) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {ev.summary_fa && (
          <p className="mt-5 rounded-lg bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
            {ev.summary_fa}
          </p>
        )}
      </div>

      {/* Top errors */}
      {ev.top_errors.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900">
              {isBasicReport ? '۱ خطای کلیدی این جلسه (گزارش پایه)' : 'مهم‌ترین خطاها با توضیح فارسی'}
            </h2>
            {isBasicReport && (
              <span className="text-xs text-slate-500">۲ خطای دیگر در گزارش کامل</span>
            )}
          </div>
          <div className="mt-4 divide-y divide-slate-200">
            {ev.top_errors.map((err, idx) => (
              <div key={`${err.type}-${idx}`} className="py-4 first:pt-0 last:pb-0">
                <p className="text-xs font-semibold text-teal-700">
                  {toPersianDigits(idx + 1)}. {ERROR_TYPE_FA[err.type] || err.type}
                </p>
                <div dir="ltr" className="mt-2 grid gap-2 text-left text-sm sm:grid-cols-2">
                  <div className="rounded-lg bg-rose-50 px-3 py-2 text-rose-900">
                    <span className="block text-[11px] font-medium text-rose-700">گفته شما:</span>
                    {err.user_said || 'نقل‌قول مستقیم در دسترس نبود'}
                  </div>
                  <div className="rounded-lg bg-teal-50 px-3 py-2 text-teal-900">
                    <span className="block text-[11px] font-medium text-teal-700">نسخه بهتر:</span>
                    {err.better}
                  </div>
                </div>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-700">{err.explanation_fa}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Basic report value-first upgrade card */}
      {isBasicReport ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 print:hidden">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-xl space-y-2">
              <h2 className="text-lg font-bold text-slate-900">
                تمام بازخوردهای این جلسه را آزاد کنید
              </h2>
              <p className="text-sm leading-relaxed text-slate-600">
                با ارتقا به اشتراک حرفه‌ای یا «پاس ۱۴ روزه آزمون»، همین گزارش و تمام گزارش‌های قبلی فوراً با ریزنمره هر ۴ معیار، ۳ خطای مهم، پاسخ‌های نمونه نمره ۷ و برنامه تمرین روزانه باز می‌شوند.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/pricing')}
              className="min-h-[46px] shrink-0 rounded-lg bg-teal-700 px-6 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
            >
              مشاهده تعرفه‌ها
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Improved answers */}
          {ev.improved_answers.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
              <h2 className="text-lg font-bold text-slate-900">
                نسخه بهبودیافته پاسخ‌های شما (سطح نمره ۷)
              </h2>
              <div className="mt-4 space-y-4">
                {ev.improved_answers.map((ans, idx) => (
                  <div key={idx} className="rounded-xl bg-slate-50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <p dir="ltr" className="text-left text-xs font-medium text-slate-500">
                        {ans.question}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleCopy(ans.sample_band7_answer, idx)}
                        className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 print:hidden"
                      >
                        {copiedIdx === idx ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                            کپی شد
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            کپی
                          </>
                        )}
                      </button>
                    </div>
                    <p dir="ltr" className="mt-2 text-left text-sm leading-relaxed text-slate-900">
                      {ans.sample_band7_answer}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Next practice plan */}
          {ev.next_practice.drills.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold text-slate-900">برنامه تمرین فردا</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('/dashboard')}
                  className="text-xs font-semibold text-teal-700 hover:underline print:hidden"
                >
                  مدیریت در داشبورد
                </button>
              </div>
              <p className="mt-2 text-sm font-medium text-teal-800">{ev.next_practice.focus_fa}</p>
              <ul className="mt-4 space-y-2 text-sm text-slate-700">
                {ev.next_practice.drills.map((drill, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {toPersianDigits(idx + 1)}. {drill}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
