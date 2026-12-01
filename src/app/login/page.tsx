'use client';

import { useState, useEffect } from 'react';
import { createClient, getSupabaseCredentials } from '@/lib/supabase/client';
import { GullukChartBackground } from '@/components/GullukChartBackground';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Sun,
  Moon,
  KeyRound,
} from 'lucide-react';

type AuthMode = 'signin' | 'signup' | 'totp';

export default function LoginPage() {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null);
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

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem('myboys_theme', next);
      document.documentElement.setAttribute('data-theme', next);
    }
  };

  const handleSuccessRedirect = async (cleanEmail: string) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('MYBOYS_LAST_EMAIL', cleanEmail);
    }
    const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === 'production' ? '/MYBOYS' : '');
    window.location.href = `${basePath}/`;
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setStatusMessage({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }
    if (!password) {
      setStatusMessage({ type: 'error', text: 'Please enter your password.' });
      return;
    }

    const creds = getSupabaseCredentials();
    if (!creds.isConfigured) {
      setStatusMessage({ type: 'error', text: 'Supabase configuration is missing from environment.' });
      return;
    }

    setIsLoading(true);

    try {
      const supabase = createClient();

      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: password,
      });

      if (!signInError && signInData?.session) {
        // Check for MFA (Google Authenticator)
        const { data: mfaData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (mfaData && mfaData.nextLevel === 'aal2' && mfaData.currentLevel !== 'aal2') {
          const factors = await supabase.auth.mfa.listFactors();
          const totpFactor = factors.data?.totp.find((f) => f.status === 'verified');
          if (totpFactor) {
            setMfaFactorId(totpFactor.id);
            setMode('totp');
            setIsLoading(false);
            setStatusMessage({
              type: 'info',
              text: 'Enter the 6-digit code from Google Authenticator.',
            });
            return;
          }
        }

        await handleSuccessRedirect(cleanEmail);
        return;
      }

      if (signInError) {
        if (signInError.message.toLowerCase().includes('email not confirmed')) {
          setStatusMessage({
            type: 'error',
            text: 'Email not confirmed yet. Disable "Confirm email" in Supabase Authentication settings for instant login.',
          });
        } else {
          setStatusMessage({
            type: 'error',
            text: 'Invalid email or password. If you haven’t set a password yet, please use Create Account.',
          });
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An unexpected error occurred';
      setStatusMessage({ type: 'error', text: msg });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setStatusMessage({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }
    if (!password || password.length < 6) {
      setStatusMessage({ type: 'error', text: 'Password must be at least 6 characters.' });
      return;
    }

    const creds = getSupabaseCredentials();
    if (!creds.isConfigured) {
      setStatusMessage({ type: 'error', text: 'Supabase configuration is missing from environment.' });
      return;
    }

    setIsLoading(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password: password,
      });

      if (error) {
        if (
          error.message.toLowerCase().includes('user already registered') ||
          (error as { code?: string }).code === 'user_already_exists'
        ) {
          setStatusMessage({
            type: 'error',
            text: 'This email is already registered. Please use Sign In.',
          });
          setMode('signin');
        } else {
          setStatusMessage({ type: 'error', text: error.message });
        }
        setIsLoading(false);
        return;
      }

      if (data.session) {
        await handleSuccessRedirect(cleanEmail);
        return;
      }

      setStatusMessage({
        type: 'success',
        text: 'Account created! Please check your email or disable "Confirm email" in Supabase for instant access.',
      });
      setIsLoading(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An error occurred during account creation';
      setStatusMessage({ type: 'error', text: msg });
      setIsLoading(false);
    }
  };

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!totpCode.trim() || !mfaFactorId) {
      setStatusMessage({ type: 'error', text: 'Please enter the 6-digit code.' });
      return;
    }

    setIsLoading(true);
    setStatusMessage(null);

    try {
      const supabase = createClient();
      const challenge = await supabase.auth.mfa.challenge({ factorId: mfaFactorId });
      if (challenge.error) throw challenge.error;

      const verify = await supabase.auth.mfa.verify({
        factorId: mfaFactorId,
        challengeId: challenge.data.id,
        code: totpCode.trim(),
      });

      if (verify.error) throw verify.error;

      await handleSuccessRedirect(email.trim().toLowerCase());
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Invalid code from Google Authenticator.',
      });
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
          {/* Tabs */}
          {mode !== 'totp' ? (
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-black/10 dark:bg-white/5 rounded-2xl border border-[var(--card-border)] mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setStatusMessage(null);
                }}
                className={`py-2.5 px-3 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                  mode === 'signin'
                    ? 'helm-btn-gold text-[#05080e] font-black'
                    : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setStatusMessage(null);
                }}
                className={`py-2.5 px-3 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                  mode === 'signup'
                    ? 'helm-btn-gold text-[#05080e] font-black'
                    : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'
                }`}
              >
                Create Account
              </button>
            </div>
          ) : (
            <div className="mb-5 flex items-center justify-between">
              <span className="text-sm font-bold text-[var(--foreground)] flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-amber-500" />
                Two-Factor Code
              </span>
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setStatusMessage(null);
                }}
                className="text-sm text-[var(--text-muted)] hover:text-[var(--foreground)]"
              >
                Back
              </button>
            </div>
          )}

          {/* Title */}
          <h2 className="text-2xl font-black text-[var(--foreground)] mb-5">
            {mode === 'totp'
              ? 'Google Authenticator'
              : mode === 'signin'
                ? 'Sign In'
                : 'Create Account'}
          </h2>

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

          {/* Sign In or Sign Up Form */}
          {mode !== 'totp' ? (
            <form onSubmit={mode === 'signin' ? handleSignIn : handleSignUp} className="space-y-4">
              <div>
                <label
                  htmlFor="email"
                  className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5"
                >
                  Email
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

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="password"
                    className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)]"
                  >
                    Password
                  </label>
                  {mode === 'signup' && (
                    <span className="text-xs text-[var(--text-muted)]">Min 6 characters</span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    className="w-full h-13 px-4 pl-11 pr-11 rounded-2xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500 text-base transition-colors"
                  />
                  <Lock className="w-5 h-5 text-[var(--text-muted)] absolute left-3.5 top-4 pointer-events-none" />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-3.5 text-[var(--text-muted)] hover:text-[var(--foreground)] p-1 cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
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
                    Please wait...
                  </span>
                ) : (
                  <>
                    <span>{mode === 'signin' ? 'Sign In' : 'Create Account'}</span>
                    <ArrowRight className="w-5 h-5 stroke-[2.5]" />
                  </>
                )}
              </button>

              <div className="pt-2 text-center">
                {mode === 'signin' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setStatusMessage(null);
                    }}
                    className="text-sm font-semibold text-[var(--text-muted)] hover:text-amber-500 transition-colors cursor-pointer"
                  >
                    Need an account? Create one
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      setStatusMessage(null);
                    }}
                    className="text-sm font-semibold text-[var(--text-muted)] hover:text-amber-500 transition-colors cursor-pointer"
                  >
                    Already have an account? Sign in
                  </button>
                )}
              </div>
            </form>
          ) : (
            /* Google Authenticator Form */
            <form onSubmit={handleVerifyTotp} className="space-y-4">
              <div>
                <label
                  htmlFor="totp"
                  className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5"
                >
                  6-Digit Authenticator Code
                </label>
                <input
                  id="totp"
                  type="text"
                  required
                  maxLength={6}
                  autoComplete="one-time-code"
                  placeholder="000000"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                  className="w-full h-14 px-4 rounded-2xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500 text-2xl font-mono tracking-widest text-center"
                />
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full h-14 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-base shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50 min-h-[48px] cursor-pointer"
              >
                {isLoading ? (
                  <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <span>Verify & Sign In</span>
                )}
              </button>
            </form>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-md mx-auto text-center text-xs text-[var(--text-muted)] z-10 py-1">
        <p>MYBOYS</p>
      </footer>
    </div>
  );
}
