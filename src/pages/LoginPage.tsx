import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { loginSchema, type LoginInput } from '../../shared/schemas';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { ApiError, apiRequest } from '../lib/api';

interface LoginPageProps {
  onNavigate: (path: string) => void;
}

type AuthView = 'login' | 'forgot' | 'reset';

export function LoginPage({ onNavigate }: LoginPageProps) {
  const { login } = useAuth();
  const { showToast } = useToast();
  const [view, setView] = useState<AuthView>('login');
  const [serverError, setServerError] = useState<string | null>(null);

  // Forgot / Reset password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);
  const [devResetToken, setDevResetToken] = useState<string | null>(null);

  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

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

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setForgotMessage(null);
    if (!forgotEmail.trim()) {
      setServerError('لطفاً ایمیل خود را وارد کنید.');
      return;
    }
    setForgotBusy(true);
    try {
      const res = await apiRequest<{ messageFa: string; devResetToken?: string }>(
        '/api/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ email: forgotEmail.trim() }),
        }
      );
      setForgotMessage(res.messageFa);
      if (res.devResetToken) {
        setDevResetToken(res.devResetToken);
        setResetToken(res.devResetToken);
      }
      setView('reset');
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : 'ارسال درخواست بازیابی رمز انجام نشد.'
      );
    } finally {
      setForgotBusy(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    if (!resetToken.trim() || newPassword.length < 8) {
      setServerError('کد بازیابی و رمز عبور جدید (حداقل ۸ کاراکتر) الزامی است.');
      return;
    }
    setResetBusy(true);
    try {
      await apiRequest<{ ok: boolean }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken.trim(), newPassword }),
      });
      showToast('رمز عبور با موفقیت تغییر کرد. اکنون وارد شوید.', 'success');
      setView('login');
      setResetToken('');
      setNewPassword('');
      setDevResetToken(null);
      setForgotMessage(null);
    } catch (err) {
      setServerError(
        err instanceof ApiError ? err.message : 'تغییر رمز عبور انجام نشد. لطفاً دوباره تلاش کنید.'
      );
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col justify-center px-5 py-14 sm:py-20">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        {view === 'login' && (
          <>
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
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="login-password" className="block text-sm font-medium text-slate-800">
                    رمز عبور
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setServerError(null);
                      setView('forgot');
                    }}
                    className="text-xs font-medium text-teal-700 hover:underline"
                  >
                    فراموشی رمز عبور؟
                  </button>
                </div>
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
          </>
        )}

        {view === 'forgot' && (
          <>
            <h1 className="text-2xl font-bold text-slate-900">بازیابی رمز عبور</h1>
            <p className="mt-2 text-sm text-slate-600">
              ایمیل ثبت‌نام‌شده خود را وارد کنید تا کد یک‌بارمصرف تغییر رمز صادر شود.
            </p>

            {serverError && (
              <div
                role="alert"
                className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                {serverError}
              </div>
            )}

            <form onSubmit={handleForgotSubmit} className="mt-6 space-y-5" noValidate>
              <div>
                <label htmlFor="forgot-email" className="mb-1.5 block text-sm font-medium text-slate-800">
                  ایمیل
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  dir="ltr"
                  autoComplete="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="min-h-[46px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-left text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700"
                />
              </div>

              <button
                type="submit"
                disabled={forgotBusy}
                className="min-h-[48px] w-full rounded-lg bg-teal-700 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60"
              >
                {forgotBusy ? 'در حال ثبت درخواست...' : 'دریافت کد بازیابی'}
              </button>
            </form>

            <div className="mt-5 flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  setServerError(null);
                  setView('login');
                }}
                className="font-medium text-slate-600 hover:text-slate-900"
              >
                بازگشت به ورود
              </button>
              <button
                type="button"
                onClick={() => {
                  setServerError(null);
                  setView('reset');
                }}
                className="font-medium text-teal-700 hover:underline"
              >
                کد بازیابی دارم
              </button>
            </div>
          </>
        )}

        {view === 'reset' && (
          <>
            <h1 className="text-2xl font-bold text-slate-900">تنظیم رمز عبور جدید</h1>
            {forgotMessage && (
              <p className="mt-2 text-xs leading-relaxed text-teal-800">{forgotMessage}</p>
            )}
            {devResetToken && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                <strong>حالت پیش‌نمایش توسعه:</strong> سرویس ایمیل متصل نیست؛ کد بازیابی به‌صورت خودکار وارد شده است.
              </div>
            )}

            {serverError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                {serverError}
              </div>
            )}

            <form onSubmit={handleResetSubmit} className="mt-6 space-y-5" noValidate>
              <div>
                <label htmlFor="reset-token" className="mb-1.5 block text-sm font-medium text-slate-800">
                  کد بازیابی
                </label>
                <input
                  id="reset-token"
                  type="text"
                  dir="ltr"
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="کد یک‌بارمصرف"
                  className="min-h-[46px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-left text-sm text-slate-900 focus:border-teal-700"
                />
              </div>

              <div>
                <label htmlFor="reset-password" className="mb-1.5 block text-sm font-medium text-slate-800">
                  رمز عبور جدید (حداقل ۸ کاراکتر)
                </label>
                <input
                  id="reset-password"
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="min-h-[46px] w-full rounded-lg border border-slate-300 bg-white px-3.5 text-left text-sm text-slate-900 focus:border-teal-700"
                />
              </div>

              <button
                type="submit"
                disabled={resetBusy}
                className="min-h-[48px] w-full rounded-lg bg-teal-700 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:opacity-60"
              >
                {resetBusy ? 'در حال ذخیره...' : 'ثبت رمز عبور جدید'}
              </button>
            </form>

            <button
              type="button"
              onClick={() => {
                setServerError(null);
                setView('login');
              }}
              className="mt-5 block w-full text-center text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              بازگشت به صفحه ورود
            </button>
          </>
        )}
      </div>
    </div>
  );
}
