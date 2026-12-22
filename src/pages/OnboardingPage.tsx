import { useState } from 'react';
import { SELF_LEVEL_OPTIONS } from '../../shared/constants';
import type { SelfLevel } from '../../shared/types';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../lib/api';
import { formatBand } from '../lib/persian';

interface OnboardingPageProps {
  onNavigate: (path: string) => void;
}

const TARGET_BANDS = [5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5];

export function OnboardingPage({ onNavigate }: OnboardingPageProps) {
  const { user, saveOnboarding } = useAuth();
  const { showToast } = useToast();

  const [targetBand, setTargetBand] = useState<number>(user?.targetBand || 6.5);
  const [examDate, setExamDate] = useState<string>(user?.examDate?.slice(0, 10) || '');
  const [selfLevel, setSelfLevel] = useState<SelfLevel>(user?.selfLevel || 'intermediate');
  const [saving, setSaving] = useState(false);

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-5 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8">
          <h1 className="text-xl font-bold text-slate-900">تنظیم هدف آزمون</h1>
          <p className="mt-3 text-sm text-slate-600">
            برای ذخیره نمره هدف و تاریخ آزمون خود لطفاً ابتدا وارد حساب کاربری شوید.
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveOnboarding({
        targetBand,
        examDate: examDate ? examDate : null,
        selfLevel,
      });
      showToast('هدف آزمون شما با موفقیت ذخیره شد.', 'success');
      onNavigate('/practice');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'ذخیره اطلاعات انجام نشد.';
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-5 py-10 sm:py-14">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <h1 className="text-2xl font-bold text-slate-900">تنظیم هدف و سطح فعلی</h1>
        <p className="mt-2 text-sm text-slate-600">
          آزمون‌گیرنده هوش مصنوعی سطح دشواری سوالات پیگیری را بر اساس این اطلاعات تنظیم می‌کند.
        </p>

        <form onSubmit={handleSave} className="mt-8 space-y-8">
          {/* Target band */}
          <div>
            <label className="mb-3 block text-sm font-semibold text-slate-900">
              نمره هدف شما در اسپیکینگ
            </label>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
              {TARGET_BANDS.map((band) => {
                const active = targetBand === band;
                return (
                  <button
                    key={band}
                    type="button"
                    onClick={() => setTargetBand(band)}
                    className={`min-h-[46px] rounded-lg border text-sm font-semibold tabular-nums transition-colors ${
                      active
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    {formatBand(band)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Exam date */}
          <div>
            <label
              htmlFor="exam-date"
              className="mb-2 block text-sm font-semibold text-slate-900"
            >
              تاریخ احتمالی آزمون (اختیاری)
            </label>
            <input
              id="exam-date"
              type="date"
              dir="ltr"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="min-h-[46px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-left text-sm text-slate-900 focus:border-teal-700 sm:max-w-xs"
            />
          </div>

          {/* Self level */}
          <div>
            <span className="mb-3 block text-sm font-semibold text-slate-900">
              خودارزیابی سریع سطح فعلی
            </span>
            <div className="space-y-2.5">
              {SELF_LEVEL_OPTIONS.map((option) => {
                const active = selfLevel === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setSelfLevel(option.id)}
                    className={`w-full rounded-xl border p-4 text-right transition-colors ${
                      active
                        ? 'border-teal-700 bg-teal-50/60'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <p className="text-sm font-semibold text-slate-900">{option.labelFa}</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {option.descriptionFa}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-6">
            <button
              type="button"
              onClick={() => onNavigate('/practice')}
              className="min-h-[46px] rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              بعداً تنظیم می‌کنم
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[46px] rounded-lg bg-teal-700 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? 'در حال ذخیره...' : 'ذخیره و ورود به تمرین'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
