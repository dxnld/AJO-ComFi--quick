import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  Moon,
  Shield,
  Sun,
} from 'lucide-react';
import { apiCall, setAuthToken } from '../api';
import { User } from '../types';
import { AjoLogo } from './AjoLogo';

interface Props {
  dark: boolean;
  onToggleTheme: () => void;
  onSuccess: (user: User) => Promise<void> | void;
  onNotify: (msg: string, bad?: boolean) => void;
  onOpenLegal: (kind: 'terms' | 'privacy') => void;
}

export const AuthView: React.FC<Props> = ({
  dark,
  onToggleTheme,
  onSuccess,
  onNotify,
  onOpenLegal,
}) => {
  const [view, setView] = useState<'login' | 'join1' | 'join2' | 'join3' | 'reset'>('login');
  const [loginId, setLoginId] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [otpSent, setOtpSent] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [resendSec, setResendSec] = useState(0);
  const [pin, setPin] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPin, setShowPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (resendSec <= 0) return;
    const id = setInterval(() => {
      setResendSec((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [resendSec]);

  const normalizedEmail = () => email.trim().toLowerCase();

  const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

  const resetAuth = (nextView: typeof view) => {
    setOtpDigits(['', '', '', '', '', '']);
    setDevOtpHint(null);
    setOtpSent(false);
    setOtpVerified(false);
    setPin('');
    setView(nextView);
  };

  const handleSendOtp = async (nextStep?: 'join2') => {
    const cleanEmail = normalizedEmail();
    if (!isValidEmail(cleanEmail)) {
      return onNotify('Enter a valid email address', true);
    }
    setBusy(true);
    try {
      const res = await apiCall<{ sent: boolean; demoCode?: string }>(
        '/auth/send-otp',
        {
          method: 'POST',
          body: JSON.stringify({ email: cleanEmail }),
        },
      );
      setDevOtpHint(res.demoCode || null);
      setOtpSent(true);
      setOtpVerified(false);
      setResendSec(60);
      setOtpDigits(['', '', '', '', '', '']);
      if (nextStep) setView(nextStep);
      onNotify(
        res.demoCode
          ? `Verification code sent (preview code: ${res.demoCode})`
          : 'Verification code sent to your email',
      );
    } catch (e: any) {
      onNotify(e.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (codeOverride?: string) => {
    const code = codeOverride || otpDigits.join('');
    if (code.length !== 6) {
      return onNotify('Enter the 6-digit code', true);
    }
    setBusy(true);
    try {
      await apiCall('/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ email: normalizedEmail(), code }),
      });
      setOtpVerified(true);
      onNotify('Email verified');
      if (view === 'join2') setView('join3');
    } catch (e: any) {
      onNotify(e.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleOtpBox = (idx: number, val: string) => {
    const clean = val.replace(/\D/g, '');
    if (clean.length > 1) {
      const arr = clean.slice(0, 6).split('');
      const filled = Array.from({ length: 6 }, (_, i) => arr[i] || '');
      setOtpDigits(filled);
      const lastIdx = Math.min(5, arr.length - 1);
      otpRefs.current[lastIdx]?.focus();
      return;
    }
    const next = [...otpDigits];
    next[idx] = clean;
    setOtpDigits(next);
    if (clean && idx < 5) {
      otpRefs.current[idx + 1]?.focus();
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginId.trim()) {
      return onNotify('Enter your email or username', true);
    }
    if (!/^\d{6}$/.test(pin)) {
      return onNotify('PIN must be exactly 6 digits', true);
    }
    setBusy(true);
    try {
      const cleanId = loginId.trim();
      const res = await apiCall<{ accessToken: string; user: User }>(
        '/auth/login',
        {
          method: 'POST',
          body: JSON.stringify(
            cleanId.includes('@')
              ? { email: cleanId, pin, rememberMe }
              : { username: cleanId, pin, rememberMe },
          ),
        },
      );
      setAuthToken(res.accessToken);
      const user = res.user || (await apiCall<User>('/auth/me'));
      if (!user || !user.id) {
        throw new Error('Unexpected login response. Please try again.');
      }
      await onSuccess(user);
    } catch (e: any) {
      onNotify(e.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(pin)) {
      return onNotify('PIN must be exactly 6 digits', true);
    }
    setBusy(true);
    try {
      const res = await apiCall<{ accessToken: string; user: User }>(
        '/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            email: normalizedEmail(),
            username: username.trim(),
            displayName: displayName.trim(),
            pin,
          }),
        },
      );
      setAuthToken(res.accessToken);
      const user = res.user || (await apiCall<User>('/auth/me'));
      if (!user || !user.id) {
        throw new Error('Unexpected registration response. Please try again.');
      }
      onNotify('Welcome to AJO ComFi');
      await onSuccess(user);
    } catch (e: any) {
      onNotify(e.message, true);
    } finally {
      setBusy(false);
    }
  };

  const handleResetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpVerified) {
      return onNotify('Verify your email first', true);
    }
    if (!/^\d{6}$/.test(pin)) {
      return onNotify('New PIN must be exactly 6 digits', true);
    }
    setBusy(true);
    try {
      await apiCall('/auth/reset-pin', {
        method: 'POST',
        body: JSON.stringify({ email: normalizedEmail(), newPin: pin }),
      });
      onNotify('PIN reset successfully. Log in with your new PIN.');
      resetAuth('login');
    } catch (e: any) {
      onNotify(e.message, true);
    } finally {
      setBusy(false);
    }
  };

  const stepNum = view === 'join1' ? 1 : view === 'join2' ? 2 : view === 'join3' ? 3 : 0;

  return (
    <div className="min-h-screen flex flex-col justify-between px-4 py-5">
      <div className="w-full max-w-md mx-auto flex items-center justify-between gap-3">
        {view === 'login' ? (
          <div className="flex items-center gap-2.5">
            <AjoLogo size={38} />
            <span className="font-display text-base font-extrabold tracking-tight">
              AJO ComFi
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-3 flex-1">
            <button
              type="button"
              onClick={() => {
                if (view === 'join1' || view === 'reset') resetAuth('login');
                else if (view === 'join2') setView('join1');
                else if (view === 'join3') setView('join2');
              }}
              className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)] shrink-0"
              aria-label="Back"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            {stepNum > 0 ? (
              <div className="flex-1 space-y-1.5">
                <div className="text-xs text-[var(--c-muted)] font-medium">
                  Step {stepNum} of 3
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[1, 2, 3].map((n) => (
                    <span
                      key={n}
                      className={`h-1 rounded-full ${
                        n <= stepNum ? 'bg-[var(--c-text)]' : 'bg-[var(--c-border)]'
                      }`}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <span className="font-display text-base font-bold">Reset PIN</span>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          className="w-10 h-10 rounded-full surface-card flex items-center justify-center hover:bg-[var(--c-surface-2)] shrink-0"
          aria-label="Toggle theme"
        >
          {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      <main className="w-full max-w-md mx-auto my-auto py-8">
        {view === 'login' && (
          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <h1 className="font-display text-3xl font-extrabold tracking-tight">
                Welcome back
              </h1>
              <p className="text-sm text-[var(--c-muted)] mt-1">
                Log in with your email and PIN to open your wallet.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--c-muted)] mb-1.5">
                Email or username
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[var(--c-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  placeholder="you@example.com or username"
                  className="w-full min-h-[48px] rounded-xl surface-card pl-10 pr-3.5 text-sm outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[var(--c-muted)]">
                  Login PIN (6 digits)
                </label>
                <button
                  type="button"
                  onClick={() => resetAuth('reset')}
                  className="text-xs font-semibold text-[var(--c-lilac)] hover:underline"
                >
                  Forgot login PIN?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[var(--c-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="6 digits"
                  className="w-full min-h-[48px] rounded-xl surface-card pl-10 pr-11 text-sm num tracking-[0.2em] outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((s) => !s)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-[var(--c-muted)]"
                  aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 py-1 cursor-pointer select-none min-h-[44px]">
              <span className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  data-testid="remember-me-checkbox"
                  className="w-4 h-4 rounded border-[var(--c-border)] accent-[var(--c-accent)] cursor-pointer"
                />
                <span className="text-xs font-medium text-[var(--c-text)]">
                  Remember me
                </span>
              </span>
              <span className="text-[11px] text-[var(--c-muted)]">
                Stay signed in on this device
              </span>
            </label>

            <button
              type="submit"
              disabled={busy}
              className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <LogIn className="w-4 h-4" />
              {busy ? 'Logging in...' : 'Log in'}
            </button>

            {import.meta.env.VITE_DEMO_LOGIN_ENABLED === 'true' && (
              <div className="surface-card rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">
                    Reviewer / Judge quick access
                  </span>
                  <span className="text-[11px] text-[var(--c-muted)] num">
                    Login: 246810 · Tx: 1357
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await apiCall<{
                        accessToken: string;
                        user: User;
                      }>('/auth/demo-login', { method: 'POST' });
                      setAuthToken(res.accessToken);
                      onSuccess(res.user);
                      onNotify('Signed in to Judge Demo (Login: 246810 · Tx PIN: 1357)');
                    } catch (err: any) {
                      onNotify(err.message || 'Demo login unavailable', true);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="btn-lilac w-full min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Shield className="w-4 h-4" />
                  Try Judge Demo (1-Click, No OTP)
                </button>
                <p className="text-[11px] text-[var(--c-muted)] leading-relaxed">
                  Pre-loaded with ₦250,000 + 150 USDC · username{' '}
                  <span className="num text-[var(--c-text)] font-medium">
                    judgedemo
                  </span>
                </p>
              </div>
            )}
          </form>
        )}

        {view === 'join1' && (
          <div className="space-y-6">
            <div>
              <h1 className="font-display text-3xl font-extrabold tracking-tight">
                Create your account
              </h1>
              <p className="text-sm text-[var(--c-muted)] mt-1.5 leading-relaxed">
                Enter your email address. We will send you a 6-digit verification code.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--c-muted)] mb-1.5">
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[var(--c-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[48px] rounded-xl surface-card pl-10 pr-3.5 text-sm outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
                />
              </div>
              <p className="text-[11px] text-[var(--c-muted)] mt-1.5">
                You can add your phone number later inside Account &gt; Profile.
              </p>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => handleSendOtp('join2')}
              className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Mail className="w-4 h-4" />
              {busy ? 'Sending...' : 'Send code'}
            </button>
          </div>
        )}

        {view === 'join2' && (
          <div className="space-y-6">
            <div>
              <h1 className="font-display text-3xl font-extrabold tracking-tight">
                Enter the code
              </h1>
              <p className="text-sm text-[var(--c-muted)] mt-1.5">
                We sent a 6-digit code to {normalizedEmail()}.
              </p>
              {devOtpHint && (
                <p className="mt-2 text-xs font-semibold text-[var(--c-lilac)] num">
                  Preview code: {devOtpHint}
                </p>
              )}
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-medium text-[var(--c-muted)]">
                6-digit code
              </label>
              <div className="grid grid-cols-6 gap-2">
                {otpDigits.map((d, i) => (
                  <input
                    key={i}
                    ref={(el) => {
                      otpRefs.current[i] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={d}
                    onChange={(e) => handleOtpBox(i, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Backspace' && !d && i > 0) {
                        otpRefs.current[i - 1]?.focus();
                      }
                    }}
                    className="h-14 rounded-xl surface-card text-center text-xl font-bold num outline-none focus:ring-2 focus:ring-[var(--c-lilac)]"
                  />
                ))}
              </div>
              <div className="flex items-center justify-between text-xs pt-1">
                {resendSec > 0 ? (
                  <span className="text-[var(--c-muted)] num">
                    Resend code in 0:{String(resendSec).padStart(2, '0')}
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSendOtp()}
                    className="font-semibold text-[var(--c-lilac)] hover:underline"
                  >
                    Resend code
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setView('join1')}
                  className="font-semibold text-[var(--c-lilac)] hover:underline"
                >
                  Change email
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={busy || otpDigits.join('').length !== 6}
              onClick={() => handleVerifyOtp()}
              className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {busy ? 'Verifying...' : 'Verify'}
            </button>

            <div className="surface-card rounded-2xl p-4 text-xs text-[var(--c-muted)] leading-relaxed">
              Check your inbox or spam folder, then wait a minute before asking
              for a new code. Never share this code with anyone.
            </div>
          </div>
        )}

        {view === 'join3' && (
          <form onSubmit={handleCompleteRegistration} className="space-y-5">
            <div>
              <h1 className="font-display text-3xl font-extrabold tracking-tight">
                Set up your profile
              </h1>
              <p className="text-sm text-[var(--c-muted)] mt-1">
                Email verified. Last step.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--c-muted)] mb-1.5">
                Full name
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="As on your bank account"
                className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
              />
              <p className="text-[11px] text-[var(--c-muted)] mt-1">
                Withdrawals only go to a bank account in this name.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--c-muted)] mb-1.5">
                Username
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. amina_k"
                className="w-full min-h-[48px] rounded-xl surface-card px-3.5 text-sm outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
              />
              <p className="text-[11px] text-[var(--c-muted)] mt-1">
                Friends use this to send you money.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--c-muted)] mb-1.5">
                6-digit login PIN
              </label>
              <div className="relative">
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="6 digits"
                  className="w-full min-h-[48px] rounded-xl surface-card px-3.5 pr-11 text-sm num tracking-[0.2em] outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((s) => !s)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-[var(--c-muted)]"
                  aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="surface-card rounded-2xl p-4 flex items-start gap-3 text-xs text-[var(--c-muted)] leading-relaxed">
              <Shield className="w-4 h-4 text-[var(--c-lilac)] shrink-0 mt-0.5" />
              <span>
                You start on <strong className="text-[var(--c-text)]">Tier 1</strong>:
                up to ₦50,000 per transfer. Add your phone number or BVN/NIN later
                to raise your limits.
              </span>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold disabled:opacity-50"
            >
              {busy ? 'Creating...' : 'Create account'}
            </button>
          </form>
        )}

        {view === 'reset' && (
          <form onSubmit={handleResetPin} className="space-y-5">
            <div>
              <h1 className="font-display text-2xl font-extrabold tracking-tight">
                Reset your PIN
              </h1>
              <p className="text-sm text-[var(--c-muted)] mt-1">
                Verify your email address, then pick a new 6-digit PIN.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--c-muted)] mb-1.5">
                Email address
              </label>
              <div className="flex gap-2">
                <input
                  type="email"
                  disabled={otpVerified}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (otpSent) setOtpSent(false);
                  }}
                  placeholder="you@example.com"
                  className="flex-1 min-h-[46px] rounded-xl surface-card px-3.5 text-sm outline-none disabled:opacity-60"
                />
                {!otpVerified && (
                  <button
                    type="button"
                    disabled={busy || (otpSent && resendSec > 0)}
                    onClick={() => handleSendOtp()}
                    className="btn-primary min-h-[46px] rounded-xl px-4 text-xs font-semibold shrink-0 disabled:opacity-50"
                  >
                    {busy
                      ? 'Sending...'
                      : otpSent && resendSec > 0
                        ? `0:${String(resendSec).padStart(2, '0')}`
                        : otpSent
                          ? 'Resend'
                          : 'Send code'}
                  </button>
                )}
              </div>
              {otpVerified && (
                <p className="mt-1.5 text-xs font-semibold text-emerald-400 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Email verified
                </p>
              )}
            </div>

            {!otpVerified && otpSent && (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-[var(--c-muted)]">
                  6-digit verification code
                </label>
                {devOtpHint && (
                  <p className="text-xs text-[var(--c-lilac)] num">
                    Preview code: {devOtpHint}
                  </p>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpDigits.join('')}
                    onChange={(e) =>
                      setOtpDigits(
                        Array.from(
                          { length: 6 },
                          (_, i) => e.target.value.replace(/\D/g, '')[i] || '',
                        ),
                      )
                    }
                    placeholder="Enter 6-digit code"
                    className="flex-1 min-h-[46px] rounded-xl surface-card px-3.5 text-sm num tracking-[0.2em] outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
                  />
                  <button
                    type="button"
                    disabled={busy || otpDigits.join('').length !== 6}
                    onClick={() => handleVerifyOtp()}
                    className="btn-primary min-h-[46px] rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
                  >
                    {busy ? 'Verifying...' : 'Verify'}
                  </button>
                </div>
                <p className="text-[11px] text-[var(--c-muted)]">
                  Check your inbox or spam folder for the 6-digit code.
                </p>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[var(--c-muted)] mb-1.5">
                New 6-digit login PIN
              </label>
              <div className="relative">
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  placeholder="6 digits"
                  className="w-full min-h-[46px] rounded-xl surface-card px-3.5 pr-11 text-sm num tracking-[0.2em] outline-none focus:ring-2 focus:ring-[var(--c-accent)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((s) => !s)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-[var(--c-muted)]"
                  aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy || !otpVerified || pin.length !== 6}
              className="btn-primary w-full min-h-[48px] rounded-xl text-sm font-semibold disabled:opacity-50"
            >
              {busy ? 'Resetting...' : 'Reset PIN'}
            </button>
          </form>
        )}
      </main>

      <footer className="w-full max-w-md mx-auto text-center space-y-2 pt-2">
        {view === 'login' ? (
          <p className="text-xs text-[var(--c-muted)]">
            New to AJO ComFi?{' '}
            <button
              type="button"
              onClick={() => resetAuth('join1')}
              className="font-semibold text-[var(--c-lilac)] hover:underline"
            >
              Create an account
            </button>
          </p>
        ) : (
          <p className="text-xs text-[var(--c-muted)]">
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => resetAuth('login')}
              className="font-semibold text-[var(--c-lilac)] hover:underline"
            >
              Log in
            </button>
          </p>
        )}
        <p className="text-[11px] text-[var(--c-muted)]">
          By continuing you agree to the{' '}
          <button
            type="button"
            onClick={() => onOpenLegal('terms')}
            className="text-[var(--c-lilac)] hover:underline"
          >
            Terms
          </button>{' '}
          and{' '}
          <button
            type="button"
            onClick={() => onOpenLegal('privacy')}
            className="text-[var(--c-lilac)] hover:underline"
          >
            Privacy Policy
          </button>
          .
        </p>
      </footer>
    </div>
  );
};
