import { useEffect, useState } from 'react';
import { CheckSquare, Lock, Square } from 'lucide-react';
import type { PracticePlanRecord } from '../../shared/types';
import { BandTrendChart } from '../components/BandChart';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { ApiError, apiRequest } from '../lib/api';
import { formatBand, formatPersianDate, toPersianDigits } from '../lib/persian';

interface DashboardData {
  isPro: boolean;
  historyLocked: boolean;
  firstCompletedSessionId: string | null;
  monthlySessionsUsed: number;
  monthlyFairUseLimit: number | null;
  summary: {
    streakDays: number;
    totalCompleted: number;
    averageEstimatedBand: number | null;
    targetBand: number;
  };
  bandTrend: Array<{
    sessionId: string;
    date: string;
    band: number;
    part: 1 | 2 | 3;
    topicLabelFa: string;
  }>;
  errorCounts: Record<'grammar' | 'vocabulary' | 'fluency' | 'pronunciation', number>;
  recentErrors: Array<{
    id: string;
    type: string;
    userSaid: string | null;
    better: string;
    explanationFa: string;
    createdAt: string;
  }>;
  practicePlans: PracticePlanRecord[];
  activeSessions?: Array<{
    id: string;
    part: 1 | 2 | 3;
    topicLabelFa: string;
    startedAt: string;
    answeredCount: number;
  }>;
  history: Array<{
    id: string;
    part: 1 | 2 | 3;
    topicLabelFa: string;
    startedAt: string;
    finishedAt: string | null;
    status: 'active' | 'completed';
    overallBand: number | null;
    audioAvailable?: boolean;
    provisional?: boolean;
    reportTier?: 'full' | 'basic';
  }>;
}

const ERROR_LABELS_FA: Record<string, string> = {
  grammar: 'گرامر',
  vocabulary: 'واژگان',
  fluency: 'روانی و پیوستگی',
  pronunciation: 'تلفظ',
};

interface DashboardPageProps {
  onNavigate: (path: string) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    let mounted = true;
    apiRequest<DashboardData>('/api/dashboard')
      .then((res) => {
        if (mounted) setData(res);
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof ApiError ? err.message : 'دریافت اطلاعات داشبورد انجام نشد.');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [user]);

  const handleTogglePlan = async (planId: string) => {
    try {
      const res = await apiRequest<{ plan: PracticePlanRecord }>(
        `/api/dashboard/plans/${planId}/toggle`,
        { method: 'POST' }
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              practicePlans: prev.practicePlans.map((p) =>
                p.id === planId ? res.plan : p
              ),
            }
          : prev
      );
    } catch {
      showToast('به‌روزرسانی وضعیت برنامه تمرین انجام نشد.', 'error');
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-5 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8">
          <h1 className="text-xl font-bold text-slate-900">داشبورد پیشرفت</h1>
          <p className="mt-3 text-sm text-slate-600">
            برای مشاهده پیوستگی تمرین، روند نمره تخمینی و خطاهای پرتکرار خود وارد شوید.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/login')}
            className="mt-6 min-h-[44px] rounded-lg bg-teal-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
          >
            ورود به حساب
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-5 py-16 text-center text-sm text-slate-500">
        در حال بارگذاری داشبورد...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-md px-5 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8">
          <p className="text-sm text-rose-700">{error || 'اطلاعات داشبورد در دسترس نیست.'}</p>
        </div>
      </div>
    );
  }

  const maxErrorCount = Math.max(1, ...Object.values(data.errorCounts));

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-5 py-8 sm:px-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
            داشبورد پیشرفت{user.name ? ` — ${user.name}` : ''}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            تمام امتیازها به‌صورت «نمره تخمینی» محاسبه می‌شوند · اشتراک فعلی:{' '}
            {user.activePlan === 'free'
              ? 'رایگان'
              : user.activePlan === 'pro_yearly'
                ? 'حرفه‌ای سالانه'
                : user.activePlan === 'exam_sprint'
                  ? 'اسپرینت ۱۴ روزه آزمون'
                  : 'حرفه‌ای ماهانه'}
            {data.isPro && data.monthlyFairUseLimit !== null && (
              <>
                {' '}
                ·{' '}
                {user.activePlan === 'exam_sprint'
                  ? 'مصرف پاس ۱۴ روزه:'
                  : 'مصرف ماهانه:'}{' '}
                <span className="tabular-nums">
                  {toPersianDigits(data.monthlySessionsUsed)} از{' '}
                  {toPersianDigits(data.monthlyFairUseLimit)}
                </span>{' '}
                جلسه
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/practice')}
          className="min-h-[44px] whitespace-nowrap rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800"
        >
          شروع جلسه جدید
        </button>
      </div>

      {/* KPI summary row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">پیوستگی تمرین</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {toPersianDigits(data.summary.streakDays)} روز
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">میانگین نمره تخمینی</p>
          <p className="mt-2 text-2xl font-bold text-teal-700 tabular-nums">
            {formatBand(data.summary.averageEstimatedBand)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">نمره هدف</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatBand(data.summary.targetBand)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs text-slate-500">جلسات ارزیابی‌شده</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {toPersianDigits(data.summary.totalCompleted)}
          </p>
        </div>
      </div>

      {/* Active unfinished sessions resume strip */}
      {data.activeSessions && data.activeSessions.length > 0 && (
        <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-teal-950">جلسات ناتمام آماده ادامه</h2>
              <p className="mt-0.5 text-xs text-teal-800">
                می‌توانید مصاحبه‌های نیمه‌کاره خود را دقیقاً از همان سوال ادامه دهید.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {data.activeSessions.slice(0, 3).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onNavigate(`/practice?session=${s.id}`)}
                  className="min-h-[38px] rounded-lg bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
                >
                  ادامه بخش {toPersianDigits(s.part)} · {s.topicLabelFa}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {data.historyLocked ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl space-y-2.5">
              <div className="flex items-center gap-2 text-slate-900">
                <Lock className="h-5 w-5 text-teal-700" aria-hidden="true" />
                <h2 className="text-lg font-bold">
                  تاریخچه جلسات، نمودار روند و تحلیل خطاهای پرتکرار
                </h2>
              </div>
              <p className="text-sm leading-relaxed text-slate-600">
                در طرح رایگان، اولین گزارش ارزیابی شما به‌صورت کامل نمایش داده می‌شود و تا ۳ جلسه در هفته (بخش ۱) در دسترس است.
                برای دسترسی به نمودار پیشرفت، آرشیو کامل جلسات، بخش‌های ۲ و ۳ و برنامه تمرین روزانه، طرح حرفه‌ای یا پاس ۱۴ روزه آزمون را فعال کنید.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {data.firstCompletedSessionId && (
                <button
                  type="button"
                  onClick={() => onNavigate(`/report/${data.firstCompletedSessionId}`)}
                  className="min-h-[44px] whitespace-nowrap rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-800 hover:bg-slate-50"
                >
                  اولین گزارش کامل من
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('/pricing')}
                className="min-h-[44px] whitespace-nowrap rounded-lg bg-teal-700 px-6 text-sm font-semibold text-white hover:bg-teal-800"
              >
                مشاهده طرح‌ها
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Trend & recurring errors */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7">
              <div className="mb-4 flex items-baseline justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">روند نمره تخمینی</h2>
                <span className="text-xs text-slate-500">۱۲ جلسه اخیر</span>
              </div>
              <BandTrendChart
                points={data.bandTrend}
                targetBand={data.summary.targetBand}
                onSelectSession={(id) => onNavigate(`/report/${id}`)}
              />
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5">
              <h2 className="text-base font-bold text-slate-900">خطاهای پرتکرار</h2>
              <div className="mt-5 space-y-4">
                {(['grammar', 'vocabulary', 'fluency', 'pronunciation'] as const).map((key) => {
                  const count = data.errorCounts[key] || 0;
                  return (
                    <div key={key} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">{ERROR_LABELS_FA[key]}</span>
                        <span className="font-semibold text-slate-900 tabular-nums">
                          {toPersianDigits(count)} مورد
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-teal-700"
                          style={{ width: count === 0 ? '0%' : `${(count / maxErrorCount) * 100}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Practice plans + History */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5">
              <h2 className="text-base font-bold text-slate-900">برنامه‌های تمرین روزانه</h2>
              {data.practicePlans.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500">
                  هنوز برنامه تمرینی ثبت نشده است. با اتمام اولین جلسه، تمرین فردا به‌صورت خودکار ساخته می‌شود.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {data.practicePlans.map((plan) => (
                    <div
                      key={plan.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                    >
                      <button
                        type="button"
                        onClick={() => handleTogglePlan(plan.id)}
                        className="flex w-full items-start gap-2.5 text-right"
                      >
                        {plan.completed ? (
                          <CheckSquare className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
                        ) : (
                          <Square className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
                        )}
                        <div>
                          <p
                            className={`text-sm font-semibold ${
                              plan.completed ? 'line-through text-slate-500' : 'text-slate-900'
                            }`}
                          >
                            {plan.focusFa}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            تاریخ: {formatPersianDate(plan.date)}
                          </p>
                        </div>
                      </button>
                      <ul className="mt-2.5 space-y-1 pr-7 text-xs text-slate-600">
                        {plan.drills.map((d, i) => (
                          <li key={i}>— {d}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7">
              <h2 className="text-base font-bold text-slate-900">تاریخچه جلسات</h2>
              {data.history.length === 0 ? (
                <p className="mt-4 text-sm text-slate-500">هنوز جلسه‌ای ثبت نشده است.</p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-right text-sm">
                    <thead className="border-b border-slate-200 text-xs text-slate-500">
                      <tr>
                        <th className="py-2.5 font-medium">بخش و موضوع</th>
                        <th className="py-2.5 font-medium">تاریخ</th>
                        <th className="py-2.5 font-medium">نمره تخمینی</th>
                        <th className="py-2.5 font-medium">گزارش</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.history.map((row) => (
                        <tr key={row.id}>
                          <td className="py-3">
                            <p className="font-medium text-slate-900">
                              بخش {toPersianDigits(row.part)} · {row.topicLabelFa}
                            </p>
                            {row.status === 'completed' && (
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                {row.provisional || row.audioAvailable === false
                                  ? 'موقتی (بدون صوت)'
                                  : 'ارزیابی صوتی'}{' '}
                                · {row.reportTier === 'basic' ? 'گزارش پایه' : 'گزارش کامل'}
                              </p>
                            )}
                          </td>
                          <td className="whitespace-nowrap py-3 text-xs text-slate-600">
                            {formatPersianDate(row.finishedAt || row.startedAt)}
                          </td>
                          <td className="py-3 font-bold text-teal-700 tabular-nums">
                            {row.overallBand !== null ? formatBand(row.overallBand) : 'ناتمام'}
                          </td>
                          <td className="whitespace-nowrap py-3">
                            {row.status === 'completed' ? (
                              <button
                                type="button"
                                onClick={() => onNavigate(`/report/${row.id}`)}
                                className="text-xs font-semibold text-teal-700 hover:underline"
                              >
                                مشاهده گزارش
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onNavigate(`/practice?session=${row.id}`)}
                                className="text-xs font-semibold text-slate-700 hover:underline"
                              >
                                ادامه جلسه
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
