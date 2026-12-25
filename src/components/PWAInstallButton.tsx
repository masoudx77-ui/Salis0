import { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { IS_STORE_CHANNEL } from '../lib/channel';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (IS_STORE_CHANNEL || isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
      >
        <Download className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
        نصب اپلیکیشن
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
          نصب روی آیفون
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          >
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
              <h3 id="ios-install-title" className="text-base font-bold text-slate-900">
                نصب Spexa روی آیفون و آیپد
              </h3>
              <ol className="mt-3 space-y-2 text-sm leading-relaxed text-slate-600">
                <li>۱. در نوار پایین مرورگر Safari روی دکمه <strong>Share</strong> بزنید.</li>
                <li>۲. صفحه را پایین بیاورید و گزینه <strong>Add to Home Screen</strong> را انتخاب کنید.</li>
                <li>۳. در نهایت روی <strong>Add</strong> بزنید.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 min-h-[42px] w-full rounded-lg bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800"
              >
                متوجه شدم
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
