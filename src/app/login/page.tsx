'use client';

import { useState, useEffect } from 'react';
import { createClient, getSupabaseCredentials } from '@/lib/supabase/client';
import { GullukChartBackground } from '@/components/GullukChartBackground';
import {
  Mail,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Sun,
  Moon,
  KeyRound,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';

type AuthStep = 'email' | 'verify';

const basePath =
  process.env.NEXT_PUBLIC_BASE_PATH ??
  (process.env.NODE_ENV === 'production' ? '/MYBOYS' : '');

export default function LoginPage() {
  const [step, setStep] = useState<AuthStep>('email');
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('myboys_theme') as 'dark' | 'light' | null;
      if (savedTheme) {
        setTheme(savedTheme);
        document.documentElement.setAttribute('data-theme', savedTheme);
      }
      const savedEmail = localStorage.getItem('MYBOYS_LAST_EMAIL');
      if (savedEmail) {
        setEmail(savedEmail);
      }
    }
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem('myboys_theme', next);
      document.documentElement.setAttribute('data-theme', next);
    }
  };

  const handleSuccessRedirect = (cleanEmail: string) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('MYBOYS_LAST_EMAIL', cleanEmail);
    }
    window.location.href = `${basePath}/`;
  };

  const sendOtpEmail = async (cleanEmail: string) => {
    const creds = getSupabaseCredentials();
    if (!creds.isConfigured) {
      setStatusMessage({
        type: 'error',
        text: 'Supabase configuration is missing from environment.',
      });
      return false;
    }

    setIsLoading(true);
    setStatusMessage(null);

    try {
      const supabase = createClient();
      const redirectUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}${basePath}/auth/callback`
          : undefined;

      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          emailRedirectTo: redirectUrl,
          shouldCreateUser: true,
        },
      });

      if (error) {
        setStatusMessage({ type: 'error', text: error.message });
        return false;
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('MYBOYS_LAST_EMAIL', cleanEmail);
      }

      setStep('verify');
      setResendCooldown(30);
      setStatusMessage({
        type: 'success',
        text: `Sign-in email sent to ${cleanEmail}. Click the link in your inbox or enter the verification code below.`,
      });
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not send sign-in email.';
      setStatusMessage({ type: 'error', text: msg });
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setStatusMessage({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }
    await sendOtpEmail(cleanEmail);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = otpCode.trim();

    if (cleanCode.length < 6) {
      setStatusMessage({
        type: 'error',
        text: 'Please enter the verification code from your email.',
      });
      return;
    }

    setIsLoading(true);
    setStatusMessage(null);

    try {
      const supabase = createClient();

      // Try standard 'email' OTP type first, then fallback to 'magiclink' / 'signup'
      let verifyRes = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanCode,
        type: 'email',
      });

      if (verifyRes.error) {
        verifyRes = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token: cleanCode,
          type: 'magiclink',
        });
      }

      if (verifyRes.error) {
        verifyRes = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token: cleanCode,
          type: 'signup',
        });
      }

      if (verifyRes.error || !verifyRes.data?.session) {
        setStatusMessage({
          type: 'error',
          text:
            verifyRes.error?.message ||
            'Invalid or expired code. Please check your email or request a new code.',
        });
        return;
      }

      handleSuccessRedirect(cleanEmail);
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Verification failed.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between text-[var(--foreground)] px-4 py-8 relative overflow-x-hidden transition-colors duration-200">
      <GullukChartBackground />

      {/* Header */}
      <header className="w-full max-w-md mx-auto pt-2 flex items-center justify-between z-10">
        <div className="flex items-center space-x-3">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-black tracking-wider uppercase text-[var(--foreground)]">
              BOAT
            </h1>
            <span className="text-xs font-mono font-bold text-[#c4863e] px-1.5 py-0.5 rounded bg-[#c4863e]/10 border border-[#c4863e]/25">
              LOG
            </span>
          </div>
        </div>

        {/* Day / Night Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          className="helm-panel p-2.5 rounded-xl text-[var(--text-muted)] hover:text-amber-500 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
          title={theme === 'dark' ? 'Day Mode' : 'Night Mode'}
          aria-label="Toggle Theme"
        >
          {theme === 'dark' ? (
            <Sun className="w-5 h-5 text-amber-400" />
          ) : (
            <Moon className="w-5 h-5 text-indigo-600" />
          )}
        </button>
      </header>

      {/* Main Card */}
      <main className="w-full max-w-md mx-auto my-auto z-10 py-4">
        <div className="helm-panel rounded-3xl p-6 sm:p-7 relative text-[var(--foreground)]">
          {/* Passwordless Badge */}
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 text-[11px] font-extrabold uppercase tracking-wider mb-4">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Passwordless Sign-In</span>
          </div>

          {/* Title */}
          <h2 className="text-2xl font-black text-[var(--foreground)] mb-1.5">
            {step === 'email' ? 'Sign In or Join' : 'Check Your Email'}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] font-medium mb-5 leading-relaxed">
            {step === 'email'
              ? 'No password required. Enter your email to receive a one-time sign-in link and code.'
              : `We sent a sign-in email to ${email.trim().toLowerCase()}.`}
          </p>

          {/* Alert Message */}
          {statusMessage && (
            <div
              className={`p-3.5 rounded-2xl border text-sm flex items-start gap-2.5 mb-5 ${
                statusMessage.type === 'error'
                  ? 'bg-rose-950/30 border-rose-500/40 text-rose-300'
                  : statusMessage.type === 'success'
                    ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-300'
                    : 'bg-[var(--subcard-bg)] border-[var(--card-border)] text-[var(--foreground)]'
              }`}
            >
              {statusMessage.type === 'error' ? (
                <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed font-medium">{statusMessage.text}</span>
            </div>
          )}

          {step === 'email' ? (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div>
                <label
                  htmlFor="email"
                  className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5"
                >
                  Email Address
                </label>
                <div className="relative">
                  <input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    autoComplete="email"
                    className="w-full h-13 px-4 pl-11 rounded-2xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500 text-base transition-colors"
                  />
                  <Mail className="w-5 h-5 text-[var(--text-muted)] absolute left-3.5 top-4 pointer-events-none" />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="helm-btn-gold w-full h-14 mt-2 rounded-2xl active:scale-[0.98] text-[#05080e] font-black text-base transition-all flex items-center justify-center gap-2 disabled:opacity-50 min-h-[48px] cursor-pointer"
              >
                {isLoading ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="w-5 h-5 border-2 border-[#05080e] border-t-transparent rounded-full animate-spin" />
                    Sending…
                  </span>
                ) : (
                  <>
                    <span>Send Sign-In Link / Code</span>
                    <ArrowRight className="w-5 h-5 stroke-[2.5]" />
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div>
                <label
                  htmlFor="otp-code"
                  className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5 flex items-center gap-1.5"
                >
                  <KeyRound className="w-4 h-4 text-amber-500" />
                  <span>One-Time Verification Code</span>
                </label>
                <input
                  id="otp-code"
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={8}
                  autoComplete="one-time-code"
                  placeholder="000000"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  className="w-full h-14 px-4 rounded-2xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500 text-2xl font-mono tracking-widest text-center"
                />
                <p className="text-[11px] text-[var(--text-muted)] mt-1.5 text-center">
                  You can either tap the link in your email or enter the code here.
                </p>
              </div>

              <button
                type="submit"
                disabled={isLoading || otpCode.trim().length < 6}
                className="helm-btn-gold w-full h-14 rounded-2xl active:scale-[0.98] text-[#05080e] font-black text-base transition-all flex items-center justify-center gap-2 disabled:opacity-50 min-h-[48px] cursor-pointer"
              >
                {isLoading ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="w-5 h-5 border-2 border-[#05080e] border-t-transparent rounded-full animate-spin" />
                    Verifying…
                  </span>
                ) : (
                  <span>Verify & Sign In</span>
                )}
              </button>

              <div className="pt-2 flex items-center justify-between gap-2 text-xs sm:text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setStep('email');
                    setOtpCode('');
                    setStatusMessage(null);
                  }}
                  className="font-semibold text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                >
                  ← Different email
                </button>

                <button
                  type="button"
                  disabled={isLoading || resendCooldown > 0}
                  onClick={() => sendOtpEmail(email.trim().toLowerCase())}
                  className="font-bold text-amber-500 hover:text-amber-400 disabled:opacity-45 flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>
                    {resendCooldown > 0 ? `Resend (${resendCooldown}s)` : 'Resend email'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-md mx-auto text-center text-xs text-[var(--text-muted)] z-10 py-1">
        <p>Boat Log · Secure Passwordless Access</p>
      </footer>
    </div>
  );
}
