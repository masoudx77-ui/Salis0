import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { loginSchema, type LoginInput } from '../../shared/schemas';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../lib/api';

interface LoginPageProps {
  onNavigate: (path: string) => void;
}

export function LoginPage({ onNavigate }: LoginPageProps) {
  const { login } = useAuth();
  const { showToast } = useToast();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    try {
      const user = await login(values.email, values.password);
      showToast('خوش آمدید! با موفقیت وارد شدید.', 'success');
      onNavigate(user.onboardedAt ? '/practice' : '/onboarding');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'ورود انجام نشد. لطفاً دوباره تلاش کنید.';
      setServerError(msg);
      showToast(msg, 'error');
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-5 py-14 sm:py-20">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <h1 className="text-2xl font-bold text-slate-900">ورود به حساب Spexa</h1>
        <p className="mt-2 text-sm text-slate-600">
          برای ادامه جلسات تمرین و مشاهده گزارش‌های خود وارد شوید.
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
            <label htmlFor="login-email" className="mb-1.5 block text-sm font-medium text-slate-800">
              ایمیل
            </label>
            <input
              id="login-email"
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
              htmlFor="login-password"
              className="mb-1.5 block text-sm font-medium text-slate-800"
            >
              رمز عبور
            </label>
            <input
              id="login-password"
              type="password"
              dir="ltr"
              autoComplete="current-password"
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
            {isSubmitting ? 'در حال ورود...' : 'ورود به حساب'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          حساب کاربری ندارید؟{' '}
          <button
            type="button"
            onClick={() => onNavigate('/signup')}
            className="font-semibold text-teal-700 hover:underline"
          >
            ثبت‌نام رایگان
          </button>
        </p>
      </div>
    </div>
  );
}
