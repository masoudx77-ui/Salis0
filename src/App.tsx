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
    if (nextPath !== window.location.pathname) {
      window.history.pushState({}, '', nextPath);
    }
    setPath(nextPath);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const handlePop = () => {
      setPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  let content = <LandingPage onNavigate={navigate} />;

  if (
    loading &&
    (path === '/onboarding' || path === '/dashboard' || path === '/practice' || path === '/settings')
  ) {
    content = (
      <div className="mx-auto max-w-2xl px-5 py-16 text-center text-sm text-slate-500">
        در حال بارگذاری اطلاعات حساب...
      </div>
    );
  } else if (path === '/login') {
    content = <LoginPage onNavigate={navigate} />;
  } else if (path === '/signup') {
    content = <SignupPage onNavigate={navigate} />;
  } else if (path === '/onboarding') {
    content = <OnboardingPage onNavigate={navigate} />;
  } else if (path === '/practice') {
    content = <PracticePage onNavigate={navigate} />;
  } else if (path.startsWith('/report/')) {
    const sessionId = path.slice('/report/'.length).trim();
    content = <ReportPage sessionId={sessionId} onNavigate={navigate} />;
  } else if (path === '/dashboard') {
    content = <DashboardPage onNavigate={navigate} />;
  } else if (path === '/pricing') {
    content = <PricingPage onNavigate={navigate} />;
  } else if (path === '/settings') {
    content = <SettingsPage onNavigate={navigate} />;
  }

  return (
    <Layout currentPath={path} onNavigate={navigate}>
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
