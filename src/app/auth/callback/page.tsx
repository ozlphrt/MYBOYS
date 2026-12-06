'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Anchor } from 'lucide-react';

export default function AuthCallbackPage() {
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    async function handleAuth() {
      try {
        const supabase = createClient();
        const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === 'production' ? '/MYBOYS' : '');

        // 1. Check if hash has access_token (implicit flow)
        if (typeof window !== 'undefined' && window.location.hash.includes('access_token')) {
          const { data, error } = await supabase.auth.getSession();
          if (data?.session && !error) {
            window.location.replace(`${basePath}/`);
            return;
          }
        }

        // 2. Check if token_hash + type in query parameters (Magic Link / Email OTP)
        const params = new URLSearchParams(window.location.search);
        const tokenHash = params.get('token_hash');
        const type = params.get('type');
        if (tokenHash && type) {
          try {
            const { data, error } = await supabase.auth.verifyOtp({
              token_hash: tokenHash,
              type: type as 'email' | 'magiclink' | 'signup' | 'recovery',
            });
            if (data?.session && !error) {
              window.location.replace(`${basePath}/`);
              return;
            }
          } catch (otpErr: unknown) {
            console.warn('OTP token_hash verification warning:', otpErr);
          }
        }

        // 3. Check if code in query parameters (PKCE code exchange)
        const code = params.get('code');

        if (code) {
          try {
            const { data, error } = await supabase.auth.exchangeCodeForSession(code);
            if (data?.session && !error) {
              window.location.replace(`${basePath}/`);
              return;
            }
          } catch (codeErr: unknown) {
            console.warn('PKCE exchange error, trying session fallback:', codeErr);
          }
        }

        // 3. Check if session was already picked up by Supabase client
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session) {
          window.location.replace(`${basePath}/`);
          return;
        }

        // 4. Listen for auth state change
        const { data: authListener } = supabase.auth.onAuthStateChange(
          async (event, currentSession) => {
            if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && currentSession) {
              window.location.replace(`${basePath}/`);
            }
          }
        );

        // Fallback timeout after 3 seconds: if no session, send to login with prompt
        const timer = setTimeout(() => {
          supabase.auth.getSession().then(({ data }) => {
            if (data?.session) {
              window.location.replace(`${basePath}/`);
            } else {
              setErrorMsg('Sign-in link opened in a new browser session. Please enter the 6-digit code sent to your email on the login page.');
            }
          });
        }, 3000);

        return () => {
          clearTimeout(timer);
          authListener.subscription.unsubscribe();
        };
      } catch (err: unknown) {
        console.error('Auth error:', err);
        setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
      }
    }

    handleAuth();
  }, []);

  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === 'production' ? '/MYBOYS' : '');

  return (
    <div className="min-h-screen bg-[#080E1E] text-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-12 h-12 rounded-xl bg-[#111A33] border border-amber-500/30 flex items-center justify-center text-amber-400 mb-4 shadow-lg">
        <Anchor className="w-6 h-6 animate-pulse" />
      </div>
      {errorMsg ? (
        <div className="text-center space-y-3 max-w-sm">
          <p className="text-rose-400 font-semibold text-xs leading-relaxed">{errorMsg}</p>
          <a
            href={`${basePath}/login`}
            className="inline-block px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
          >
            Go to Sign In & Enter Code
          </a>
        </div>
      ) : (
        <div className="text-center space-y-1">
          <p className="text-base font-bold text-white">Opening Boat Log...</p>
          <p className="text-xs text-slate-400">Verifying session</p>
        </div>
      )}
    </div>
  );
}
