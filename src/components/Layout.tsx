import React from 'react';
import { BarChart3, CreditCard, Home, Mic, Settings } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { PWAInstallButton } from './PWAInstallButton';

interface LayoutProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
}

export function Layout({ currentPath, onNavigate, children }: LayoutProps) {
  const { user, logout } = useAuth();
  const { showToast } = useToast();

  const handleLink = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (path.startsWith('#')) return;
    e.preventDefault();
    onNavigate(path);
  };

  const handleLogout = async () => {
    await logout();
    showToast('با موفقیت از حساب کاربری خارج شدید.', 'info');
    onNavigate('/');
  };

  const isLanding = currentPath === '/';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-zone top bar contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-5 sm:h-16 sm:px-8">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="/"
            onClick={(e) => handleLink(e, '/')}
            className="whitespace-nowrap shrink-0 text-xl font-bold tracking-tight text-slate-900"
          >
            Spexa
          </a>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="منوی اصلی"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            {isLanding ? (
              <>
                <a
                  href="#how-it-works"
                  className="whitespace-nowrap shrink-0 hover:text-slate-900 transition-colors"
                >
                  نحوه کار
                </a>
                <a
                  href="#pricing"
                  className="whitespace-nowrap shrink-0 hover:text-slate-900 transition-colors"
                >
                  تعرفه‌ها
                </a>
                <a
                  href="#faq"
                  className="whitespace-nowrap shrink-0 hover:text-slate-900 transition-colors"
                >
                  سوالات متداول
                </a>
                <a
                  href="/practice"
                  onClick={(e) => handleLink(e, '/practice')}
                  className="whitespace-nowrap shrink-0 hover:text-slate-900 transition-colors"
                >
                  تمرین
                </a>
              </>
            ) : (
              <>
                <a
                  href="/practice"
                  onClick={(e) => handleLink(e, '/practice')}
                  className={`whitespace-nowrap shrink-0 transition-colors ${
                    currentPath === '/practice'
                      ? 'text-teal-700 font-semibold'
                      : 'hover:text-slate-900'
                  }`}
                >
                  تمرین
                </a>
                <a
                  href="/dashboard"
                  onClick={(e) => handleLink(e, '/dashboard')}
                  className={`whitespace-nowrap shrink-0 transition-colors ${
                    currentPath === '/dashboard'
                      ? 'text-teal-700 font-semibold'
                      : 'hover:text-slate-900'
                  }`}
                >
                  داشبورد
                </a>
                <a
                  href="/pricing"
                  onClick={(e) => handleLink(e, '/pricing')}
                  className={`whitespace-nowrap shrink-0 transition-colors ${
                    currentPath === '/pricing'
                      ? 'text-teal-700 font-semibold'
                      : 'hover:text-slate-900'
                  }`}
                >
                  تعرفه‌ها
                </a>
                {user && (
                  <a
                    href="/settings"
                    onClick={(e) => handleLink(e, '/settings')}
                    className={`whitespace-nowrap shrink-0 transition-colors ${
                      currentPath === '/settings'
                        ? 'text-teal-700 font-semibold'
                        : 'hover:text-slate-900'
                    }`}
                  >
                    تنظیمات
                  </a>
                )}
              </>
            )}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            {user ? (
              isLanding ? (
                <button
                  type="button"
                  onClick={() => onNavigate('/practice')}
                  className="min-h-[40px] whitespace-nowrap shrink-0 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800"
                >
                  ادامه تمرین
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="min-h-[40px] whitespace-nowrap shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
                >
                  خروج
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="min-h-[40px] whitespace-nowrap shrink-0 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800"
              >
                ورود
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 pb-20 md:pb-0">{children}</main>

      {/* Quiet footer */}
      <footer className="hidden md:block border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-8 py-8 text-sm text-slate-500">
          <div className="flex items-center gap-4">
            <span className="font-semibold text-slate-900">Spexa</span>
            <span aria-hidden="true">·</span>
            <span>تمام نمرات به‌صورت «نمره تخمینی» ارائه می‌شوند و جایگزین آزمون رسمی نیستند.</span>
          </div>
          <div className="flex items-center gap-6 whitespace-nowrap">
            <PWAInstallButton />
            <a href="/pricing" onClick={(e) => handleLink(e, '/pricing')} className="hover:text-slate-900">
              تعرفه‌ها
            </a>
            <a href="/settings" onClick={(e) => handleLink(e, '/settings')} className="hover:text-slate-900">
              تنظیمات
            </a>
            <a href="/login" onClick={(e) => handleLink(e, '/login')} className="hover:text-slate-900">
              حساب کاربری
            </a>
          </div>
        </div>
      </footer>

      {/* Mobile bottom tab navigation (compact, stays well within 15% viewport cap) */}
      <nav
        aria-label="ناوبری موبایل"
        className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
      >
        <div className="grid h-15 grid-cols-5 items-center">
          {[
            { path: '/', label: 'خانه', Icon: Home },
            { path: '/practice', label: 'تمرین', Icon: Mic },
            { path: '/dashboard', label: 'داشبورد', Icon: BarChart3 },
            { path: '/pricing', label: 'تعرفه‌ها', Icon: CreditCard },
            { path: '/settings', label: 'تنظیمات', Icon: Settings },
          ].map(({ path, label, Icon }) => {
            const active = currentPath === path;
            return (
              <button
                key={path}
                type="button"
                onClick={() => onNavigate(path)}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active ? 'text-teal-700' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
