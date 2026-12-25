import { useState } from 'react';
import { AlertTriangle, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { ApiError, apiRequest } from '../lib/api';
import { formatBand, formatPersianDate, toPersianDigits } from '../lib/persian';
import { STORE_PROVIDER } from '../lib/channel';
import {
  consumeStorePurchase,
  getOwnedStorePurchases,
  isNativeBillingReady,
} from '../lib/storeBilling';

interface SettingsPageProps {
  onNavigate: (path: string) => void;
}

const PLAN_LABELS: Record<string, string> = {
  free: 'رایگان',
  exam_sprint: 'پاس ۱۴ روزه آزمون',
  pro_monthly: 'حرفه‌ای ماهانه',
  pro_yearly: 'حرفه‌ای سالانه',
};

export function SettingsPage({ onNavigate }: SettingsPageProps) {
  const { user, refreshUser, deleteAccount } = useAuth();
  const { showToast } = useToast();
  const [restoring, setRestoring] = useState(false);

  // Two-step inline account deletion state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-5 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8">
          <h1 className="text-xl font-bold text-slate-900">تنظیمات و حریم خصوصی</h1>
          <p className="mt-3 text-sm text-slate-600">
            برای مدیریت تنظیمات نگهداری فایل صوتی، اشتراک و حذف حساب وارد شوید.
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

  const handleRestorePurchases = async () => {
    setRestoring(true);
    try {
      const payload: {
        provider?: 'bazaar_iab' | 'myket_iab';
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
      await refreshUser();
      showToast(res.messageFa, 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'بازیابی خریدها انجام نشد.', 'error');
    } finally {
      setRestoring(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    if (!deletePassword.trim()) {
      setDeleteError('لطفاً برای تایید حذف حساب، رمز عبور فعلی خود را وارد کنید.');
      return;
    }
    setDeleting(true);
    try {
      await deleteAccount(deletePassword);
      showToast('حساب کاربری و تمام داده‌های شما با موفقیت حذف شد.', 'info');
      onNavigate('/');
    } catch (err) {
      setDeleteError(
        err instanceof ApiError ? err.message : 'حذف حساب انجام نشد. لطفاً دوباره تلاش کنید.'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-12 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">تنظیمات و حریم خصوصی</h1>
        <p className="mt-1.5 text-sm text-slate-600">
          کنترل شفاف نحوه پردازش فایل صوتی، رونوشت جلسات، وضعیت اشتراک و حذف کامل حساب.
        </p>
      </div>

      {/* Honest audio privacy status */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-slate-900">نگهداری فایل‌های صوتی</h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              برای ارزیابی تلفظ، صدای شما موقتاً به سرویس ابری ارسال می‌شود و{' '}
              <strong>بلافاصله پس از پایان ارزیابی به‌صورت خودکار حذف می‌شود</strong>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              حذف خودکار پس از ارزیابی فعال است
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              ذخیره‌سازی دائمی فایل صوتی برای مرور در تاریخچه فعلاً غیرفعال است و پس از اتصال فضای ذخیره‌سازی ابری (R2) در دسترس قرار می‌گیرد.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={false}
            disabled
            title="ذخیره‌سازی دائمی صوت هنوز فعال نیست"
            className="relative inline-flex h-7 w-12 shrink-0 cursor-not-allowed items-center rounded-full bg-slate-200 opacity-70"
          >
            <span className="inline-block h-5 w-5 -translate-x-1 transform rounded-full bg-white shadow" />
          </button>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
          <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <p>
            <strong>سیاست نگهداری رونوشت:</strong> متن پاسخ‌ها (رونوشت) و گزارش‌های خطا جهت نمایش روند پیشرفت و برنامه تمرین روزانه در حساب کاربری شما نگهداری می‌شوند و با حذف حساب به‌طور کامل پاک می‌شوند.
          </p>
        </div>
      </div>

      {/* Account & subscription */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
        <h2 className="text-base font-bold text-slate-900">حساب کاربری و اشتراک</h2>

        <div className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs text-slate-500">ایمیل</p>
            <p dir="ltr" className="mt-1 text-right font-medium text-slate-900">
              {user.email}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">نمره هدف</p>
            <p className="mt-1 font-bold text-teal-700 tabular-nums">
              {formatBand(user.targetBand)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">اشتراک فعلی</p>
            <p className="mt-1 font-semibold text-slate-900">
              {PLAN_LABELS[user.activePlan] || user.activePlan}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">اعتبار اشتراک</p>
            <p className="mt-1 font-medium text-slate-900">
              {user.activePlan === 'free'
                ? 'رایگان (۳ جلسه هفتگی، بخش ۱)'
                : formatPersianDate(user.subscriptionExpiresAt)}
            </p>
          </div>
          {user.monthlySessionLimit !== null && (
            <div className="sm:col-span-2">
              <p className="text-xs text-slate-500">
                {user.activePlan === 'exam_sprint'
                  ? 'سقف مصرف منصفانه پاس ۱۴ روزه'
                  : 'سقف مصرف منصفانه ماهانه'}
              </p>
              <p className="mt-1 font-semibold text-slate-900 tabular-nums">
                {toPersianDigits(user.monthlySessionsUsed)} از{' '}
                {toPersianDigits(user.monthlySessionLimit)} جلسه
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => onNavigate('/onboarding')}
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            ویرایش نمره هدف و تاریخ آزمون
          </button>
          <button
            type="button"
            onClick={handleRestorePurchases}
            disabled={restoring}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${restoring ? 'animate-spin' : ''}`} aria-hidden="true" />
            بازیابی خریدها
          </button>
        </div>
      </div>

      {/* Self-service account deletion */}
      <div className="rounded-2xl border border-rose-200 bg-white p-6 space-y-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-rose-900">حذف کامل حساب و داده‌ها</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              با حذف حساب، تمامی جلسات، رونوشت‌ها، گزارش‌ها، برنامه‌های تمرین و اطلاعات کاربری شما برای همیشه پاک می‌شوند و این عمل قابل بازگشت نیست.
            </p>
          </div>
        </div>

        {!showDeleteConfirm ? (
          <button
            type="button"
            onClick={() => {
              setDeleteError(null);
              setDeletePassword('');
              setShowDeleteConfirm(true);
            }}
            className="min-h-[42px] rounded-lg border border-rose-300 bg-rose-50 px-4 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            درخواست حذف حساب کاربری
          </button>
        ) : (
          <form
            onSubmit={handleDeleteAccount}
            className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/50 p-4"
            noValidate
          >
            <label htmlFor="delete-account-password" className="block text-xs font-semibold text-rose-900">
              برای تایید نهایی، رمز عبور فعلی خود را وارد کنید:
            </label>
            <input
              id="delete-account-password"
              type="password"
              dir="ltr"
              autoComplete="current-password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="••••••••"
              className="min-h-[42px] w-full rounded-lg border border-rose-300 bg-white px-3 text-left text-sm text-slate-900 focus:border-rose-600"
            />
            {deleteError && (
              <p role="alert" className="text-xs font-medium text-rose-700">
                {deleteError}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={deleting}
                className="min-h-[40px] rounded-lg bg-rose-700 px-4 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
              >
                {deleting ? 'در حال حذف...' : 'بله، حساب من را کامل حذف کن'}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setShowDeleteConfirm(false);
                  setDeletePassword('');
                  setDeleteError(null);
                }}
                className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                انصراف
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
