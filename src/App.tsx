import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NeonBackdrop } from './components/NeonBackdrop';
import { ToastProvider, useToast } from './components/Toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ADMIN_EMAIL } from './lib/firebase';
import { AdminDashboard } from './pages/AdminDashboard';
import { AuthPage } from './pages/AuthPage';
import { CustomerDashboard } from './pages/CustomerDashboard';
import { HomePage } from './pages/HomePage';
import type { VpsPackage } from './types';

type AppRoute = 'home' | 'auth' | 'customer' | 'admin';

function readInitialRoute(): { route: AppRoute; authMode: 'login' | 'signup' } {
  if (typeof window === 'undefined') return { route: 'home', authMode: 'login' };
  const hash = window.location.hash.toLowerCase();
  const path = window.location.pathname.toLowerCase();
  if (hash === '#/signup' || path === '/signup') return { route: 'auth', authMode: 'signup' };
  if (hash === '#/login' || path === '/login') return { route: 'auth', authMode: 'login' };
  if (hash === '#/admin' || path === '/admin') return { route: 'admin', authMode: 'login' };
  if (hash === '#/dashboard' || path === '/dashboard') return { route: 'customer', authMode: 'login' };
  return { route: 'home', authMode: 'login' };
}

function AppRouter() {
  const { authReady, firebaseUser, isAdmin, loading, logout } = useAuth();
  const { notify } = useToast();
  const initial = readInitialRoute();
  const [route, setRoute] = useState<AppRoute>(initial.route);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>(initial.authMode);
  const [preselectedPkg, setPreselectedPkg] = useState<VpsPackage | null>(null);

  const strictIsAdmin =
    isAdmin &&
    !!firebaseUser?.email &&
    firebaseUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
    firebaseUser.emailVerified;

  // Listen for browser hash navigation (#/login, #/signup, #/dashboard, #/admin)
  useEffect(() => {
    function onHashChange() {
      const h = window.location.hash.toLowerCase();
      if (h === '#/login') {
        setAuthMode('login');
        setRoute('auth');
      } else if (h === '#/signup') {
        setAuthMode('signup');
        setRoute('auth');
      } else if (h === '#/dashboard') {
        setRoute('customer');
      } else if (h === '#/admin') {
        setRoute('admin');
      } else if (h === '#/' || h === '') {
        setRoute('home');
      }
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Keep app hash synced cleanly when switching views
  useEffect(() => {
    const targetHash =
      route === 'auth'
        ? authMode === 'signup'
          ? '#/signup'
          : '#/login'
        : route === 'customer'
        ? '#/dashboard'
        : route === 'admin'
        ? '#/admin'
        : '';

    if (route === 'home') {
      if (window.location.hash.startsWith('#/')) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } else if (window.location.hash !== targetHash) {
      window.history.replaceState(null, '', targetHash);
    }
  }, [route, authMode]);

  // Protect Admin, Customer & Auth routes strictly
  useEffect(() => {
    if (!authReady || loading) return;
    if (route === 'admin' && (!firebaseUser || !strictIsAdmin)) {
      setAuthMode('login');
      setRoute(firebaseUser ? 'customer' : 'auth');
    } else if (route === 'customer' && !firebaseUser) {
      setAuthMode('login');
      setRoute('auth');
    } else if (route === 'auth' && firebaseUser) {
      setRoute(strictIsAdmin ? 'admin' : 'customer');
    }
  }, [authReady, loading, firebaseUser, strictIsAdmin, route]);

  if (!authReady || (firebaseUser && loading && route !== 'home')) {
    return (
      <div className="relative min-h-screen text-slate-200 flex items-center justify-center p-6">
        <NeonBackdrop />
        <div className="relative z-10 dc-glass-elevated dc-neon-border rounded-2xl px-7 py-5 flex items-center gap-3.5">
          <Loader2 className="w-5 h-5 animate-spin text-cyan-400" />
          <p className="text-sm font-medium text-slate-200">Initializing USA Residential Cloud...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen">
      <NeonBackdrop />
      <div className="relative z-10">
        {route === 'auth' && !firebaseUser ? (
          <div key="route-auth" className="dc-panel-enter">
            <AuthPage
              initialMode={authMode}
              onModeChange={(nextMode) => setAuthMode(nextMode)}
              onBackHome={() => setRoute('home')}
              onSuccessRedirect={(isAdminUser) => {
                if (preselectedPkg && !isAdminUser) {
                  setRoute('customer');
                } else {
                  setRoute(isAdminUser ? 'admin' : 'customer');
                }
              }}
            />
          </div>
        ) : route === 'admin' && firebaseUser && strictIsAdmin ? (
          <div key="route-admin" className="dc-panel-enter">
            <AdminDashboard
              onGoHome={() => setRoute('home')}
              onGoCustomerView={() => setRoute('customer')}
            />
          </div>
        ) : route === 'customer' && firebaseUser ? (
          <div key="route-customer" className="dc-panel-enter">
            <CustomerDashboard
              initialTab={preselectedPkg ? 'buy-vps' : 'overview'}
              preselectedPackage={preselectedPkg}
              onGoHome={() => {
                setPreselectedPkg(null);
                setRoute('home');
              }}
              onGoAdmin={strictIsAdmin ? () => setRoute('admin') : undefined}
            />
          </div>
        ) : (
          <div key="route-home" className="dc-panel-enter">
            <HomePage
              isAuthenticated={!!firebaseUser}
              isAdmin={strictIsAdmin}
              onOpenAuth={(mode = 'login') => {
                setAuthMode(mode);
                setRoute('auth');
              }}
              onOpenDashboard={() => setRoute(strictIsAdmin ? 'admin' : 'customer')}
              onLogout={() => {
                logout()
                  .then(() => {
                    setPreselectedPkg(null);
                    setRoute('home');
                    notify('Signed out successfully.', 'info');
                  })
                  .catch((err) => {
                    notify(err instanceof Error ? err.message : 'Logout failed.', 'error');
                  });
              }}
              onSelectPackageForOrder={(pkg) => {
                setPreselectedPkg(pkg);
                if (firebaseUser) {
                  setRoute('customer');
                } else {
                  setAuthMode('signup');
                  setRoute('auth');
                }
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AppRouter />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
