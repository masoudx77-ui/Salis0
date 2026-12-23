import { useCallback, useEffect, useState } from 'react';
import { Layout } from './components/Layout';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ToastViewport } from './components/ToastViewport';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { ToastProvider } from './hooks/useToast';
import { DashboardPage } from './pages/DashboardPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { PracticePage } from './pages/PracticePage';
import { PricingPage } from './pages/PricingPage';
import { ReportPage } from './pages/ReportPage';
import { SettingsPage } from './pages/SettingsPage';
import { SignupPage } from './pages/SignupPage';

function SpexaRouter() {
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');
  const { loading } = useAuth();

  const navigate = useCallback((nextPath: string) => {
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (nextPath !== currentFull) {
      window.history.pushState({}, '', nextPath);
    }
    setPath(nextPath.split('?')[0] || '/');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const handlePop = () => {
      setPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  const pathname = path.split('?')[0] || '/';
  let content = <LandingPage onNavigate={navigate} />;

  if (
    loading &&
    (pathname === '/onboarding' ||
      pathname === '/dashboard' ||
      pathname === '/practice' ||
      pathname === '/settings')
  ) {
    content = (
      <div className="mx-auto max-w-2xl px-5 py-16 text-center text-sm text-slate-500">
        در حال بارگذاری اطلاعات حساب...
      </div>
    );
  } else if (pathname === '/login') {
    content = <LoginPage onNavigate={navigate} />;
  } else if (pathname === '/signup') {
    content = <SignupPage onNavigate={navigate} />;
  } else if (pathname === '/onboarding') {
    content = <OnboardingPage onNavigate={navigate} />;
  } else if (pathname === '/practice') {
    content = <PracticePage onNavigate={navigate} />;
  } else if (pathname.startsWith('/report/')) {
    const sessionId = pathname.slice('/report/'.length).trim();
    content = <ReportPage sessionId={sessionId} onNavigate={navigate} />;
  } else if (pathname === '/dashboard') {
    content = <DashboardPage onNavigate={navigate} />;
  } else if (pathname === '/pricing') {
    content = <PricingPage onNavigate={navigate} />;
  } else if (pathname === '/settings') {
    content = <SettingsPage onNavigate={navigate} />;
  }

  return (
    <Layout currentPath={pathname} onNavigate={navigate}>
      {content}
    </Layout>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <SpexaRouter />
        <OfflineIndicator />
        <ToastViewport />
      </AuthProvider>
    </ToastProvider>
  );
}
