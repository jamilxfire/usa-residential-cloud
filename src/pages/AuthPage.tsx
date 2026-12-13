import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';

type AuthMode = 'login' | 'signup' | 'forgot';

interface AuthPageProps {
  initialMode?: AuthMode;
  onModeChange?: (mode: 'login' | 'signup') => void;
  onBackHome: () => void;
  onSuccessRedirect: (isAdminUser: boolean) => void;
}

export function AuthPage({
  initialMode = 'login',
  onModeChange,
  onBackHome,
  onSuccessRedirect,
}: AuthPageProps) {
  const { loginWithEmail, signupWithEmail, loginWithGoogle, resetPassword } = useAuth();
  const { notify } = useToast();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setErrorMsg('');
    setResetSent(false);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
  }, [initialMode]);

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setErrorMsg('');
    setResetSent(false);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    if (nextMode === 'login' || nextMode === 'signup') {
      onModeChange?.(nextMode);
    }
  }

  function mapAuthError(err: unknown): string {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = err instanceof Error ? err.message : String(err);

    if (
      code === 'auth/operation-not-allowed' ||
      code === 'auth/admin-restricted-operation' ||
      msg.includes('auth/operation-not-allowed') ||
      msg.includes('PASSWORD_LOGIN_DISABLED')
    ) {
      return 'Email/Password sign-in is currently disabled on this Firebase project. Enable Email/Password in Firebase Console (Authentication -> Sign-in method -> Email/Password -> Enable), or click "Continue with Google" below.';
    }
    if (code === 'auth/invalid-email' || msg.includes('auth/invalid-email')) {
      return 'Please enter a valid email address.';
    }
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found' ||
      msg.includes('auth/invalid-credential') ||
      msg.includes('auth/wrong-password') ||
      msg.includes('auth/user-not-found')
    ) {
      return 'Invalid email address or password. Please verify your credentials and try again.';
    }
    if (code === 'auth/email-already-in-use' || msg.includes('auth/email-already-in-use')) {
      return 'An account with this email already exists. Please login instead.';
    }
    if (code === 'auth/weak-password' || msg.includes('auth/weak-password')) {
      return 'Password must be at least 6 characters long.';
    }
    if (code === 'auth/user-disabled' || msg.includes('auth/user-disabled')) {
      return 'This account has been disabled. Please contact support.';
    }
    if (code === 'auth/too-many-requests' || msg.includes('auth/too-many-requests')) {
      return 'Too many attempts detected. Please wait a moment or use Forgot Password.';
    }
    if (code === 'auth/network-request-failed' || msg.includes('auth/network-request-failed')) {
      return 'Network error while connecting to Firebase Authentication. Check your connection and retry.';
    }
    if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
      return 'This app domain is not yet allowlisted in Firebase Console -> Authentication -> Settings -> Authorized domains.';
    }
    if (code === 'auth/popup-closed-by-user' || msg.includes('auth/popup-closed-by-user')) {
      return 'Google sign-in window was closed before completing authentication.';
    }
    if (code === 'auth/popup-blocked' || msg.includes('auth/popup-blocked')) {
      return 'Sign-in popup was blocked by your browser. Please allow popups and try again.';
    }
    if (
      code === 'auth/account-exists-with-different-credential' ||
      msg.includes('auth/account-exists-with-different-credential')
    ) {
      return 'An account already exists with this email using a different sign-in provider.';
    }
    return msg;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setResetSent(false);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      const msg = 'Please enter a valid email address.';
      setErrorMsg(msg);
      notify(msg, 'error');
      return;
    }

    if (mode === 'signup') {
      if (!name.trim()) {
        const msg = 'Please enter your full name.';
        setErrorMsg(msg);
        notify(msg, 'error');
        return;
      }
      if (password.length < 6) {
        const msg = 'Password must be at least 6 characters long.';
        setErrorMsg(msg);
        notify(msg, 'error');
        return;
      }
      if (password !== confirmPassword) {
        const msg = 'Passwords do not match. Please re-enter Confirm Password.';
        setErrorMsg(msg);
        notify(msg, 'error');
        return;
      }
    }

    setSubmitting(true);

    try {
      if (mode === 'forgot') {
        await resetPassword(email);
        setResetSent(true);
        notify('Password reset email dispatched. Check your inbox.', 'success');
      } else if (mode === 'signup') {
        const isAdm = await signupWithEmail(name, email, password, rememberMe);
        notify('Account created successfully.', 'success');
        onSuccessRedirect(isAdm);
      } else {
        const isAdm = await loginWithEmail(email, password, rememberMe);
        notify('Welcome back to USA Residential Cloud.', 'success');
        onSuccessRedirect(isAdm);
      }
    } catch (err) {
      const friendly = mapAuthError(err);
      setErrorMsg(friendly);
      notify(friendly, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleLogin() {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const isAdm = await loginWithGoogle(rememberMe);
      notify('Signed in with Google.', 'success');
      onSuccessRedirect(isAdm);
    } catch (err) {
      const friendly = mapAuthError(err);
      setErrorMsg(friendly);
      notify(friendly, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-transparent flex flex-col justify-between px-4 py-8">
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-cyan-300 transition-colors mb-8"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Homepage
        </button>

        <div className="dc-glass-elevated dc-neon-border dc-light-reflection rounded-2xl p-7 sm:p-8 shadow-2xl relative overflow-hidden">
          <div className="dc-neon-line absolute inset-x-0 top-0" aria-hidden="true" />
          <div className="relative z-10">
            <div className="mb-6">
              <p className="text-xs font-medium text-cyan-300 mb-1.5">USA Residential Cloud</p>
              <h1 className="text-2xl font-bold text-white tracking-tight">
                {mode === 'login' && 'Login to your account'}
                {mode === 'signup' && 'Create your cloud account'}
                {mode === 'forgot' && 'Reset your password'}
              </h1>
              <p className="text-sm text-slate-400 mt-1">
                {mode === 'login' && 'Access your wallet, residential VPS instances, and support.'}
                {mode === 'signup' && 'Provision Windows VPS, Linux VPS, and Residential RDP nodes.'}
                {mode === 'forgot' && 'Enter your email address to receive a password reset link.'}
              </p>
            </div>

            {mode !== 'forgot' && (
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#040814]/90 rounded-xl border border-blue-900/60 mb-6">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`py-2 text-sm font-medium rounded-lg transition-all ${
                    mode === 'login' ? 'dc-btn-primary text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className={`py-2 text-sm font-medium rounded-lg transition-all ${
                    mode === 'signup' ? 'dc-btn-primary text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Create Account
                </button>
              </div>
            )}

            {errorMsg && (
              <div className="mb-5 rounded-lg border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-200 shadow-[0_0_20px_-8px_rgba(248,113,113,0.45)]">
                {errorMsg}
              </div>
            )}

            {resetSent && (
              <div className="mb-5 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200 shadow-[0_0_20px_-8px_rgba(52,211,153,0.45)]">
                Password reset instructions have been sent to {email}.
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="auth-name">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-cyan-400/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-name"
                      type="text"
                      required
                      maxLength={100}
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full rounded-lg dc-input pl-10 pr-4 py-2.5 text-sm"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="auth-email">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-cyan-400/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    maxLength={160}
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full rounded-lg dc-input pl-10 pr-4 py-2.5 text-sm"
                  />
                </div>
              </div>

              {mode !== 'forgot' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-300" htmlFor="auth-password">
                      Password
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-xs text-cyan-300 hover:text-cyan-200 transition-colors"
                      >
                        Forgot Password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-cyan-400/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg dc-input pl-10 pr-11 py-2.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-cyan-300 transition-colors"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="auth-confirm-password">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-cyan-400/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-lg dc-input pl-10 pr-11 py-2.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-cyan-300 transition-colors"
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {mode !== 'forgot' && (
                <label className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-blue-800 bg-[#040814] text-cyan-400 accent-cyan-400"
                  />
                  <span>Remember Me</span>
                </label>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg dc-btn-primary disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {mode === 'login' && 'Login'}
                {mode === 'signup' && 'Create Account'}
                {mode === 'forgot' && 'Send Reset Link'}
              </button>
            </form>

            {mode === 'forgot' ? (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="mt-4 w-full py-2 text-sm text-slate-300 hover:text-cyan-300 transition-colors flex items-center justify-center gap-1.5"
              >
                <KeyRound className="w-4 h-4" />
                Return to Login
              </button>
            ) : (
              <>
                <div className="my-5 flex items-center gap-3">
                  <div className="dc-neon-line flex-1" />
                  <span className="text-xs text-slate-400">or continue with</span>
                  <div className="dc-neon-line flex-1" />
                </div>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleGoogleLogin}
                  className="w-full py-2.5 px-4 rounded-lg dc-btn-ghost hover:shadow-[0_0_24px_-6px_rgba(34,211,238,0.45),0_0_20px_-6px_rgba(139,92,246,0.42)] text-white text-sm font-medium transition-all flex items-center justify-center gap-2.5 disabled:opacity-60"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1C3.3 21.3 7.3 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.3 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V6.6H1.3C.5 8.2 0 10.1 0 12s.5 3.8 1.3 5.4l4-3.1z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.7c1.8 0 3.4.6 4.6 1.8l3.5-3.5C18 1.1 15.2 0 12 0 7.3 0 3.3 2.7 1.3 6.6l4 3.1c.9-2.9 3.6-5 6.7-5z"
                    />
                  </svg>
                  Continue with Google
                </button>

                <p className="mt-5 text-center text-xs text-slate-400">
                  {mode === 'login' ? (
                    <>
                      Don&apos;t have an account?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('signup')}
                        className="text-cyan-300 hover:text-cyan-200 font-semibold transition-colors"
                      >
                        Create Account
                      </button>
                    </>
                  ) : (
                    <>
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="text-cyan-300 hover:text-cyan-200 font-semibold transition-colors"
                      >
                        Login
                      </button>
                    </>
                  )}
                </p>
              </>
            )}

            <div className="mt-5 pt-4 border-t border-blue-900/60 flex items-center gap-2 text-xs text-slate-400">
              <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>Protected by backend role verification and Firebase Authentication.</span>
            </div>
          </div>
        </div>
      </div>

      <p className="text-center text-xs text-slate-500 mt-8">
        © {new Date().getFullYear()} USA Residential Cloud. All rights reserved.
      </p>
    </div>
  );
}
