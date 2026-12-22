import { useEffect, useState } from 'react';
import { RefreshCw, Smartphone } from 'lucide-react';
import {
  PRICING_PLANS,
  PRO_MONTHLY_FAIR_USE_LIMIT,
  type PaidPlanId,
  type PlanId,
} from '../../shared/constants';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { ApiError, apiRequest } from '../lib/api';
import { formatPersianDate, formatToman, toPersianDigits } from '../lib/persian';

interface PricingPageProps {
  onNavigate: (path: string) => void;
}

interface PendingSandbox {
  authority: string;
  plan: PlanId;
  amountToman: number;
  messageFa?: string;
}

const isBazaarChannel = import.meta.env.VITE_CHANNEL === 'bazaar';

export function PricingPage({ onNavigate }: PricingPageProps) {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [sandbox, setSandbox] = useState<PendingSandbox | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [restoring, setRestoring] = useState(false);

  // Support ZarinPal callback query params on web channel
  useEffect(() => {
    if (isBazaarChannel) return;
    const params = new URLSearchParams(window.location.search);
    const authority = params.get('Authority');
    const status = params.get('Status');
    if (authority && user) {
      const normalized = status === 'OK' ? 'OK' : 'NOK';
      setVerifying(true);
      apiRequest<{ verified: boolean; messageFa: string }>('/api/billing/verify', {
        method: 'POST',
        body: JSON.stringify({ token: authority, status: normalized, provider: 'zarinpal' }),
      })
        .then((res) => {
          showToast(res.messageFa, res.verified ? 'success' : 'info');
          void refreshUser();
        })
        .catch((err) => {
          showToast(err instanceof ApiError ? err.message : 'بررسی پرداخت انجام نشد.', 'error');
        })
        .finally(() => {
          setVerifying(false);
          window.history.replaceState({}, '', '/pricing');
        });
    }
  }, [user, refreshUser, showToast]);

  const startCheckout = async (planId: PaidPlanId) => {
    if (!user) {
      showToast('برای خرید اشتراک ابتدا وارد حساب کاربری شوید.', 'info');
      onNavigate('/login');
      return;
    }

    setBusyPlan(planId);
    try {
      const provider = isBazaarChannel ? 'bazaar_iab' : 'zarinpal';
      const res = await apiRequest<{
        mode: string;
        authority: string;
        amountToman?: number;
        paymentUrl: string;
        messageFa?: string;
      }>('/api/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan: planId, provider }),
      });

      if (res.mode === 'bazaar_iab_stub') {
        showToast(
          res.messageFa || 'پرداخت درون‌برنامه‌ای از طریق کافه‌بازار انجام می‌شود.',
          'info'
        );
        return;
      }

      if (res.mode === 'zarinpal_sandbox_live') {
        window.location.href = res.paymentUrl;
        return;
      }

      setSandbox({
        authority: res.authority,
        plan: planId,
        amountToman: res.amountToman || 0,
        messageFa: res.messageFa,
      });
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'ایجاد تراکنش انجام نشد.', 'error');
    } finally {
      setBusyPlan(null);
    }
  };

  const handleSandboxVerify = async (status: 'OK' | 'NOK') => {
    if (!sandbox) return;
    setVerifying(true);
    try {
      const res = await apiRequest<{ verified: boolean; messageFa: string }>(
        '/api/billing/verify',
        {
          method: 'POST',
          body: JSON.stringify({ token: sandbox.authority, status, provider: 'zarinpal' }),
        }
      );
      showToast(res.messageFa, res.verified ? 'success' : 'info');
      setSandbox(null);
      await refreshUser();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'تایید تراکنش ناموفق بود.', 'error');
    } finally {
      setVerifying(false);
    }
  };

  const handleDevActivate = async (plan: PaidPlanId) => {
    if (!user || isBazaarChannel) return;
    setBusyPlan(`manual-${plan}`);
    try {
      const res = await apiRequest<{ messageFa: string }>('/api/billing/admin/activate', {
        method: 'POST',
        body: JSON.stringify({ plan }),
      });
      showToast(res.messageFa, 'success');
      await refreshUser();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'فعال‌سازی دستی انجام نشد.', 'error');
    } finally {
      setBusyPlan(null);
    }
  };

  const handleRestorePurchases = async () => {
    if (!user) {
      onNavigate('/login');
      return;
    }
    setRestoring(true);
    try {
      const res = await apiRequest<{ messageFa: string; purchases: unknown[] }>(
        '/api/billing/restore',
        { method: 'POST' }
      );
      showToast(res.messageFa, res.purchases.length > 0 ? 'success' : 'info');
      await refreshUser();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'بازیابی خریدها انجام نشد.', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const handleBazaarStatus = async () => {
    if (!user) {
      onNavigate('/login');
      return;
    }
    try {
      const res = await apiRequest<{ messageFa: string }>('/api/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan: 'pro_monthly', provider: 'bazaar_iab' }),
      });
      showToast(res.messageFa, 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'خطا در بررسی کافه‌بازار.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-5 py-10 sm:px-8 sm:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
            تعرفه‌ها و اشتراک
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {user && user.activePlan !== 'free'
              ? `اشتراک فعال فعلی شما: ${
                  user.activePlan === 'pro_yearly'
                    ? 'حرفه‌ای سالانه'
                    : user.activePlan === 'exam_sprint'
                      ? 'پاس ۱۴ روزه آزمون'
                      : 'حرفه‌ای ماهانه'
                } · اعتبار تا ${formatPersianDate(user.subscriptionExpiresAt)}`
              : `با طرح رایگان هفته\u200cای ۳ جلسه در بخش ۱ تمرین کنید و اولین گزارش خود را کامل ببینید. تمام طرح\u200cهای حرفه\u200cای شامل سقف مصرف منصفانه ${toPersianDigits(PRO_MONTHLY_FAIR_USE_LIMIT)} جلسه در ماه هستند.`}
          </p>
        </div>

        <button
          type="button"
          disabled={restoring}
          onClick={() => void handleRestorePurchases()}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${restoring ? 'animate-spin' : ''}`} aria-hidden="true" />
          {restoring ? 'در حال بررسی...' : 'بازیابی خریدهای قبلی'}
        </button>
      </div>

      {/* Interactive sandbox callback simulator (web channel only) */}
      {!isBazaarChannel && sandbox && (
        <div className="rounded-2xl border border-teal-700 bg-teal-50/60 p-6">
          <h2 className="text-base font-bold text-slate-900">
            شبیه‌ساز درگاه آزمایشی زرین‌پال (Sandbox)
          </h2>
          <p className="mt-1.5 text-sm text-slate-700">{sandbox.messageFa}</p>
          <p className="mt-2 text-xs text-slate-600 tabular-nums">
            کد پیگیری آزمایشی: <span dir="ltr">{sandbox.authority}</span> · مبلغ:{' '}
            {formatToman(sandbox.amountToman)}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleSandboxVerify('OK')}
              className="min-h-[42px] rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {verifying ? 'در حال بررسی...' : 'تایید پرداخت موفق (OK)'}
            </button>
            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleSandboxVerify('NOK')}
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              شبیه‌سازی لغو پرداخت
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {PRICING_PLANS.map((plan) => {
          const isCurrent = user?.activePlan === plan.id;
          return (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-2xl border p-6 ${
                plan.highlighted ? 'border-teal-700 bg-teal-50/30' : 'border-slate-200 bg-white'
              }`}
            >
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900">{plan.nameFa}</h2>
                  <span className="text-[11px] text-slate-500">
                    {isCurrent ? 'طرح فعلی' : plan.billingPeriodFa}
                  </span>
                </div>
                <p className="mt-3 text-xl font-bold text-slate-900 tabular-nums">
                  {plan.priceLabelFa}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{plan.summaryFa}</p>

                <ul className="mt-5 space-y-2 border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-700">
                  {plan.featuresFa.map((f) => (
                    <li key={f}>— {f}</li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 space-y-2">
                {plan.id === 'free' ? (
                  <button
                    type="button"
                    onClick={() => onNavigate(user ? '/practice' : '/signup')}
                    className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    {user ? 'شروع تمرین رایگان' : 'ساخت حساب رایگان'}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busyPlan === plan.id || isCurrent}
                      onClick={() => void startCheckout(plan.id as PaidPlanId)}
                      className={`min-h-[44px] w-full rounded-lg px-4 text-sm font-semibold transition-colors disabled:opacity-60 ${
                        plan.highlighted
                          ? 'bg-teal-700 text-white hover:bg-teal-800'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {isCurrent
                        ? 'اشتراک فعال است'
                        : busyPlan === plan.id
                          ? 'در حال اتصال...'
                          : isBazaarChannel
                            ? 'خرید از کافه‌بازار'
                            : 'پرداخت با زرین‌پال'}
                    </button>
                    {!isBazaarChannel && user && !isCurrent && (
                      <button
                        type="button"
                        disabled={busyPlan === `manual-${plan.id}`}
                        onClick={() => void handleDevActivate(plan.id as PaidPlanId)}
                        className="min-h-[36px] w-full rounded-lg text-xs font-medium text-slate-500 underline-offset-4 hover:text-slate-900 hover:underline"
                      >
                        فعال‌سازی دستی (محیط توسعه)
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Transparent fair-use & estimate note */}
      <p className="text-center text-xs leading-relaxed text-slate-500">
        تمام نمره‌ها در Spexa به‌عنوان «نمره تخمینی» برای تمرین محاسبه می‌شوند و جایگزین نمره رسمی آزمون آیلتس نیستند.
      </p>

      {/* Cafe Bazaar APK section (only show web info card on non-bazaar builds) */}
      {!isBazaarChannel && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-start gap-3">
            <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-slate-600" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                پرداخت درون‌برنامه‌ای کافه‌بازار (نسخه اندروید APK)
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                آداپتور تایید سرور کافه‌بازار آماده است. در بیلد اندروید با متغیر{' '}
                <code dir="ltr" className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px]">
                  VITE_CHANNEL=bazaar
                </code>{' '}
                لینک‌های پرداخت خارجی به‌صورت خودکار مخفی می‌شوند.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleBazaarStatus()}
            className="min-h-[40px] whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            بررسی وضعیت کافه‌بازار
          </button>
        </div>
      )}
    </div>
  );
}
