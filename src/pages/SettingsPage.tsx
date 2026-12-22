import { useState } from 'react';
import { RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { ApiError, apiRequest } from '../lib/api';
import { formatBand, formatPersianDate, toPersianDigits } from '../lib/persian';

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
  const { user, updateSettings, refreshUser } = useAuth();
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-5 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8">
          <h1 className="text-xl font-bold text-slate-900">تنظیمات و حریم خصوصی</h1>
          <p className="mt-3 text-sm text-slate-600">
            برای مدیریت تنظیمات نگهداری فایل صوتی و اشتراک خود وارد حساب کاربری شوید.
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

  const handleToggleAudioRetention = async () => {
    setSaving(true);
    try {
      const nextValue = !user.keepAudioHistory;
      await updateSettings({ keepAudioHistory: nextValue });
      showToast(
        nextValue
          ? 'نگهداری فایل صوتی برای تاریخچه فعال شد.'
          : 'فایل‌های صوتی بلافاصله پس از ارزیابی حذف خواهند شد.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'ذخیره تنظیمات انجام نشد.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRestorePurchases = async () => {
    setRestoring(true);
    try {
      const res = await apiRequest<{ messageFa: string }>('/api/billing/restore', {
        method: 'POST',
      });
      await refreshUser();
      showToast(res.messageFa, 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'بازیابی خریدها انجام نشد.', 'error');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-12 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">تنظیمات و حریم خصوصی</h1>
        <p className="mt-1.5 text-sm text-slate-600">
          کنترل نحوه پردازش و نگهداری فایل صوتی، رونوشت جلسات و وضعیت اشتراک.
        </p>
      </div>

      {/* Audio privacy & retention */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-slate-900">نگهداری فایل‌های صوتی</h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              برای ارزیابی دقیق تلفظ، صدای شما به سرویس ابری ارسال می‌شود. به‌صورت پیش‌فرض پس از پایان ارزیابی، فایل صوتی فوراً حذف می‌شود.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              نگهداری صوت برای مرور در تاریخچه
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {user.keepAudioHistory
                ? 'فعال: فایل‌های صوتی جدید همراه گزارش شما ذخیره می‌شوند.'
                : 'غیرفعال (پیش‌فرض): فایل صوتی پس از ارزیابی حذف می‌شود.'}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={user.keepAudioHistory}
            disabled={saving}
            onClick={handleToggleAudioRetention}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${
              user.keepAudioHistory ? 'bg-teal-700' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                user.keepAudioHistory ? '-translate-x-6' : '-translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
          <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <p>
            <strong>سیاست نگهداری رونوشت:</strong> متن پاسخ‌ها (رونوشت) و گزارش‌های خطا جهت نمایش روند پیشرفت و برنامه تمرین روزانه در حساب کاربری شما نگهداری می‌شوند.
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
              <p className="text-xs text-slate-500">مصرف منصفانه ماهانه</p>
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
    </div>
  );
}
