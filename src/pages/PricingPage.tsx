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
import {
  ACTIVE_STORE_NAME_FA,
  IS_STORE_CHANNEL,
  STORE_PROVIDER,
  type StoreProviderId,
} from '../lib/channel';
import { formatPersianDate, formatToman, toPersianDigits } from '../lib/persian';
import {
  consumeStorePurchase,
  getOwnedStorePurchases,
  isNativeBillingReady,
  launchStorePurchase,
} from '../lib/storeBilling';

interface PricingPageProps {
  onNavigate: (path: string) => void;
}

interface PendingSandbox {
  authority: string;
  plan: PlanId;
  amountToman: number;
  messageFa?: string;
}

export function PricingPage({ onNavigate }: PricingPageProps) {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [sandbox, setSandbox] = useState<PendingSandbox | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [restoring, setRestoring] = useState(false);

  // Support ZarinPal callback query params on web channel only
  useEffect(() => {
    if (IS_STORE_CHANNEL) return;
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
      const provider = STORE_PROVIDER ?? 'zarinpal';
      const res = await apiRequest<{
        mode: string;
        configured?: boolean;
        authority: string;
        sku?: string;
        consumable?: boolean;
        developerPayload?: string;
        amountToman?: number;
        paymentUrl: string;
        messageFa?: string;
      }>('/api/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan: planId, provider }),
      });

      // Android Store In-App Billing flow (Cafe Bazaar / Myket)
      if (
        (res.mode === 'bazaar_iab_stub' || res.mode === 'myket_iab_stub') &&
        STORE_PROVIDER
      ) {
        if (!isNativeBillingReady()) {
          showToast(
            res.messageFa ||
              `پرداخت درون‌برنامه‌ای از طریق اپلیکیشن اندروید ${ACTIVE_STORE_NAME_FA} انجام می‌شود.`,
            'info'
          );
          return;
        }

        if (!res.configured || !res.sku || !res.developerPayload) {
          showToast(
            res.messageFa ||
              `سرویس تایید خرید ${ACTIVE_STORE_NAME_FA} هنوز روی سرور پیکربندی نشده است.`,
            'error'
          );
          return;
        }

        const purchase = await launchStorePurchase({
          provider: STORE_PROVIDER,
          sku: res.sku,
          developerPayload: res.developerPayload,
          consumable: Boolean(res.consumable),
        });

        setVerifying(true);
        const verifyRes = await apiRequest<{
          verified: boolean;
          shouldConsume?: boolean;
          sku?: string;
          messageFa: string;
        }>('/api/billing/verify', {
          method: 'POST',
          body: JSON.stringify({
            provider: STORE_PROVIDER,
            token: purchase.purchaseToken,
            productId: planId,
            developerPayload: purchase.developerPayload || res.developerPayload,
            status: 'OK',
          }),
        });

        if (verifyRes.verified && verifyRes.shouldConsume && (verifyRes.sku || res.sku)) {
          await consumeStorePurchase({
            provider: STORE_PROVIDER,
            sku: verifyRes.sku || res.sku,
            purchaseToken: purchase.purchaseToken,
          });
        }

        showToast(verifyRes.messageFa, verifyRes.verified ? 'success' : 'error');
        await refreshUser();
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
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'ایجاد تراکنش انجام نشد.';
      showToast(msg, 'error');
    } finally {
      setBusyPlan(null);
      setVerifying(false);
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
    if (!user || IS_STORE_CHANNEL) return;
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
      const payload: {
        provider?: StoreProviderId;
        purchases?: Array<{ token: string; sku: string; developerPayload?: string }>;
      } = {};

      if (STORE_PROVIDER && isNativeBillingReady()) {
        const owned = await getOwnedStorePurchases(STORE_PROVIDER);
        if (owned.length > 0) {
          payload.provider = STORE_PROVIDER;
          payload.purchases = owned;
        }
      }

      const res = await apiRequest<{
        messageFa: string;
        purchases: unknown[];
        consumeTargets?: Array<{ sku: string; token: string }>;
      }>('/api/billing/restore', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (STORE_PROVIDER && isNativeBillingReady() && res.consumeTargets?.length) {
        for (const target of res.consumeTargets) {
          await consumeStorePurchase({
            provider: STORE_PROVIDER,
            sku: target.sku,
            purchaseToken: target.token,
          });
        }
      }

      showToast(res.messageFa, res.purchases.length > 0 ? 'success' : 'info');
      await refreshUser();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'بازیابی خریدها انجام نشد.', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const handleStoreStatusCheck = async (provider: StoreProviderId) => {
    if (!user) {
      onNavigate('/login');
      return;
    }
    try {
      const res = await apiRequest<{ messageFa: string }>('/api/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan: 'pro_monthly', provider }),
      });
      showToast(res.messageFa, 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'خطا در بررسی وضعیت فروشگاه.', 'error');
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
      {!IS_STORE_CHANNEL && sandbox && (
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
                      disabled={busyPlan === plan.id || verifying || isCurrent}
                      onClick={() => void startCheckout(plan.id as PaidPlanId)}
                      className={`min-h-[44px] w-full rounded-lg px-4 text-sm font-semibold transition-colors disabled:opacity-60 ${
                        plan.highlighted
                          ? 'bg-teal-700 text-white hover:bg-teal-800'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {isCurrent
                        ? 'اشتراک فعال است'
                        : busyPlan === plan.id || verifying
                          ? 'در حال اتصال...'
                          : IS_STORE_CHANNEL
                            ? `خرید از ${ACTIVE_STORE_NAME_FA}`
                            : 'پرداخت با زرین‌پال'}
                    </button>
                    {!IS_STORE_CHANNEL && user && !isCurrent && (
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

      {/* Android store adapters info card (shown on web build only) */}
      {!IS_STORE_CHANNEL && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex items-start gap-3">
            <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-slate-600" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                پرداخت درون‌برنامه‌ای کافه‌بازار و مایکت (نسخه اندروید APK)
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                آداپتور تایید سرور هر دو فروشگاه آماده است. در بیلد اندروید با{' '}
                <code dir="ltr" className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px]">
                  VITE_CHANNEL=bazaar
                </code>{' '}
                یا{' '}
                <code dir="ltr" className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px]">
                  VITE_CHANNEL=myket
                </code>{' '}
                لینک‌های پرداخت خارجی به‌صورت خودکار مخفی می‌شوند.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleStoreStatusCheck('bazaar_iab')}
              className="min-h-[40px] whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              بررسی کافه‌بازار
            </button>
            <button
              type="button"
              onClick={() => void handleStoreStatusCheck('myket_iab')}
              className="min-h-[40px] whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              بررسی مایکت
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
