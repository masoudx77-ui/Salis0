import { useEffect } from 'react';
import { ShieldCheck } from 'lucide-react';

interface PrivacyConsentModalProps {
  open: boolean;
  saving?: boolean;
  onAccept: () => void;
  onCancel: () => void;
}

export function PrivacyConsentModal({
  open,
  saving = false,
  onAccept,
  onCancel,
}: PrivacyConsentModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-consent-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-right shadow-xl">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 id="privacy-consent-title" className="text-lg font-bold text-slate-900">
            حریم خصوصی ضبط صدا
          </h2>
        </div>

        <div className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-600">
          <p>
            برای تبدیل دقیق گفتار به متن و ارزیابی <strong className="font-semibold text-slate-900">تلفظ، ریتم و آهنگ کلام</strong>،
            فایل صوتی شما به سرویس هوش مصنوعی ابری ارسال می‌شود.
          </p>
          <p>
            به‌صورت پیش‌فرض، فایل صوتی بلافاصله پس از پایان ارزیابی حذف می‌شود و ذخیره نمی‌گردد.
            در هر زمان می‌توانید تنظیمات نگهداری صدا را از بخش <strong className="font-semibold text-slate-900">تنظیمات</strong> تغییر دهید.
          </p>
          <p className="text-xs text-slate-500">
            توجه: Spexa از پردازش ابری استفاده می‌کند و برای ضبط و امتیازدهی نیاز به اتصال اینترنت دارد.
          </p>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            فعلاً انصراف
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onAccept}
            className="min-h-[44px] rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {saving ? 'در حال ثبت...' : 'متوجه شدم و شروع ضبط'}
          </button>
        </div>
      </div>
    </div>
  );
}
