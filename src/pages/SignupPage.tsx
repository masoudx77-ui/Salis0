import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { signupSchema, type SignupInput } from '../../shared/schemas';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../lib/api';

interface SignupPageProps {
  onNavigate: (path: string) => void;
}

export function SignupPage({ onNavigate }: SignupPageProps) {
  const { signup } = useAuth();
  const { showToast } = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: { name: '', email: '', password: '' },
  });

  const onSubmit = async (values: SignupInput) => {
    setServerError(null);
    try {
      await signup(values.name, values.email, values.password);
      showToast('حساب کاربری شما ساخته شد.', 'success');
      onNavigate('/onboarding');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'ثبت‌نام انجام نشد. لطفاً دوباره تلاش کنید.';
      setServerError(msg);
      showToast(msg, 'error');
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-5 py-14 sm:py-20">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <h1 className="text-2xl font-bold text-slate-900">ساخت حساب کاربری</h1>
        <p className="mt-2 text-sm text-slate-600">
          شروع رایگان با ۳ جلسه تمرین هفتگی در بخش ۱.
        </p>

        {serverError && (
          <div
            role="alert"
            className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-5" noValidate>
          <div>
            <label htmlFor="signup-name" className="mb-1.5 block text-sm font-medium text-slate-800">
              نام
            </label>
            <input
              id="signup-name"
              type="text"
              autoComplete="name"
              placeholder="مثلاً سارا محمدی"
              className="min-h-[46px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700"
              {...register('name')}
            />
            {errors.name && (
              <p className="mt-1.5 text-xs text-rose-600">{errors.name.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="signup-email" className="mb-1.5 block text-sm font-medium text-slate-800">
              ایمیل
            </label>
            <input
              id="signup-email"
              type="email"
              dir="ltr"
              autoComplete="email"
              placeholder="name@example.com"
              className="min-h-[46px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-left text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700"
              {...register('email')}
            />
            {errors.email && (
              <p className="mt-1.5 text-xs text-rose-600">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="signup-password"
              className="mb-1.5 block text-sm font-medium text-slate-800"
            >
              رمز عبور (حداقل ۸ کاراکتر)
            </label>
            <input
              id="signup-password"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              placeholder="••••••••"
              className="min-h-[46px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-left text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700"
              {...register('password')}
            />
            {errors.password && (
              <p className="mt-1.5 text-xs text-rose-600">{errors.password.message}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="min-h-[48px] w-full rounded-lg bg-teal-700 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60"
          >
            {isSubmitting ? 'در حال ثبت‌نام...' : 'ایجاد حساب و تنظیم هدف'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          قبلاً ثبت‌نام کرده‌اید؟{' '}
          <button
            type="button"
            onClick={() => onNavigate('/login')}
            className="font-semibold text-teal-700 hover:underline"
          >
            ورود به حساب
          </button>
        </p>
      </div>
    </div>
  );
}
