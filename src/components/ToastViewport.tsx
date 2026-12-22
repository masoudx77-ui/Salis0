import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useToast } from '../hooks/useToast';

export function ToastViewport() {
  const { toasts, dismissToast } = useToast();
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="اعلان‌های سیستم"
      className="fixed bottom-20 left-4 right-4 z-50 flex flex-col gap-2 md:bottom-6 md:left-6 md:right-auto md:w-96"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'error'
              ? AlertCircle
              : Info;
        const toneClasses =
          toast.tone === 'success'
            ? 'border-teal-200 bg-white text-slate-900'
            : toast.tone === 'error'
              ? 'border-rose-200 bg-white text-rose-900'
              : 'border-slate-200 bg-white text-slate-900';
        const iconColor =
          toast.tone === 'success'
            ? 'text-teal-700'
            : toast.tone === 'error'
              ? 'text-rose-600'
              : 'text-slate-600';

        return (
          <div
            key={toast.id}
            role="status"
            className={`flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg transition-all ${toneClasses}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
            <p className="flex-1 text-sm leading-relaxed">{toast.message}</p>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="بستن اعلان"
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
