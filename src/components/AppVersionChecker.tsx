'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { RefreshCw, ArrowUpCircle } from 'lucide-react';

const CURRENT_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || 'dev';
const basePath =
  process.env.NEXT_PUBLIC_BASE_PATH ??
  (process.env.NODE_ENV === 'production' ? '/MYBOYS' : '');

export function AppVersionChecker() {
  const [availableVersion, setAvailableVersion] = useState<string | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const isCheckingRef = useRef(false);

  const checkForUpdate = useCallback(async () => {
    if (
      process.env.NODE_ENV !== 'production' ||
      CURRENT_VERSION === 'dev' ||
      isCheckingRef.current
    ) {
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    isCheckingRef.current = true;
    try {
      const res = await fetch(`${basePath}/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { version?: string };
      const remoteVersion = data?.version;

      if (
        remoteVersion &&
        remoteVersion !== 'dev' &&
        remoteVersion !== CURRENT_VERSION &&
        remoteVersion !== dismissedVersion
      ) {
        try {
          const attemptedVer = sessionStorage.getItem('boatlog_attempted_version');
          const attemptedTs = Number(
            sessionStorage.getItem('boatlog_attempted_version_ts') || '0'
          );
          if (attemptedVer === remoteVersion && Date.now() - attemptedTs < 120_000) {
            return;
          }
        } catch {
          // Ignore sessionStorage errors
        }
        setAvailableVersion(remoteVersion);
      }
    } catch {
      // Ignore transient offline/network errors
    } finally {
      isCheckingRef.current = false;
    }
  }, [dismissedVersion]);

  // Clean up cache-busting query params after reload
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.has('_v') || url.searchParams.has('_r')) {
      url.searchParams.delete('_v');
      url.searchParams.delete('_r');
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  useEffect(() => {
    // 1. Check immediately on app launch
    checkForUpdate();

    // 2. Check whenever the PWA / mobile app returns to foreground
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate();
      }
    };

    const handlePageShow = () => {
      checkForUpdate();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', checkForUpdate);
    window.addEventListener('online', checkForUpdate);
    window.addEventListener('app-check-update', checkForUpdate);

    // 3. Poll every 30s while app stays open in foreground
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkForUpdate();
      }
    }, 30_000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', checkForUpdate);
      window.removeEventListener('online', checkForUpdate);
      window.removeEventListener('app-check-update', checkForUpdate);
      window.clearInterval(intervalId);
    };
  }, [checkForUpdate]);

  const handleConfirmRefresh = async () => {
    setIsRefreshing(true);
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      // Force browser HTTP cache to fetch fresh HTML from server before navigating
      await fetch(window.location.pathname, {
        cache: 'reload',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });
    } catch {
      // Ignore cache/network errors and proceed with cache-busted reload
    }

    try {
      sessionStorage.setItem('boatlog_attempted_version', availableVersion || '');
      sessionStorage.setItem('boatlog_attempted_version_ts', String(Date.now()));
    } catch {
      // Ignore sessionStorage errors
    }

    const url = new URL(window.location.href);
    url.searchParams.set('_v', availableVersion || String(Date.now()));
    window.location.replace(url.toString());
  };

  const handleDismiss = () => {
    setDismissedVersion(availableVersion);
    setAvailableVersion(null);
  };

  if (!availableVersion) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-md flex items-center justify-center p-5 animate-fade-in"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="app-update-title"
      aria-describedby="app-update-desc"
    >
      <div className="helm-panel w-full max-w-sm rounded-3xl p-6 text-center space-y-4 text-[var(--foreground)]">
        <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 mx-auto shadow-[0_0_16px_rgba(245,158,11,0.2)]">
          <ArrowUpCircle className="w-6 h-6" />
        </div>

        <div className="space-y-1.5">
          <h3 id="app-update-title" className="text-lg font-black tracking-tight">
            New Version Available
          </h3>
          <p id="app-update-desc" className="text-xs sm:text-sm text-[var(--text-muted)] font-medium leading-relaxed">
            A newer version is ready. Refresh now to load the latest updates?
          </p>
        </div>

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleDismiss}
            disabled={isRefreshing}
            className="helm-btn-slate flex-1 h-11 rounded-xl text-xs sm:text-sm font-bold text-[var(--foreground)] cursor-pointer disabled:opacity-50"
          >
            Later
          </button>
          <button
            type="button"
            onClick={handleConfirmRefresh}
            disabled={isRefreshing}
            className="helm-btn-gold flex-[1.5] h-11 rounded-xl text-xs sm:text-sm font-black text-[#05080e] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 stroke-[2.5] ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'Updating…' : 'Refresh Now'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
