import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import "./globals.css";
import { AppVersionChecker } from "@/components/AppVersionChecker";

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  weight: ["400", "500", "600", "700", "800"],
});

const isProd = process.env.NODE_ENV === 'production';
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? (isProd ? '/MYBOYS' : '');

export const metadata: Metadata = {
  title: "Boat Log · Vessel Tracker",
  description: "Shared vessel log, telemetry, and maintenance tracking for boat owners",
  applicationName: "Boat Log",
  manifest: `${basePath}/manifest.json`,
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Boat Log",
  },
  icons: {
    icon: [
      { url: `${basePath}/favicon.ico` },
      { url: `${basePath}/icons/icon-192.png`, sizes: "192x192", type: "image/png" },
    ],
    shortcut: `${basePath}/favicon.ico`,
    apple: `${basePath}/icons/apple-icon.png`,
  },
};

export const viewport: Viewport = {
  themeColor: "#080E1E",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

const CHUNK_RECOVERY_SCRIPT = `
(function() {
  var KEY = 'boatlog_chunk_reload';
  function recover() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      var prev = Number(sessionStorage.getItem(KEY) || '0');
      if (Date.now() - prev < 15000) return;
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch (e) {}
    var go = function() {
      var u = new URL(window.location.href);
      u.searchParams.set('_r', String(Date.now()));
      window.location.replace(u.toString());
    };
    var cleanCaches = function() {
      if (typeof caches !== 'undefined') {
        return caches.keys().then(function(keys) {
          return Promise.all(keys.map(function(k) { return caches.delete(k); }));
        }).catch(function() {});
      }
      return Promise.resolve();
    };
    cleanCaches().then(function() {
      return fetch(window.location.pathname, {
        cache: 'reload',
        headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache' }
      }).catch(function() {});
    }).then(go, go);
  }
  window.addEventListener('error', function(ev) {
    var t = ev && ev.target;
    if (!t || (t.tagName !== 'SCRIPT' && t.tagName !== 'LINK')) return;
    var url = t.src || t.href || '';
    if (url.indexOf('/_next/static/') !== -1) recover();
  }, true);
  window.addEventListener('unhandledrejection', function(ev) {
    var msg = String((ev && ev.reason && (ev.reason.message || ev.reason)) || '');
    if (msg.indexOf('ChunkLoadError') !== -1 || msg.indexOf('Loading chunk') !== -1) recover();
  });
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${manrope.variable} h-full antialiased dark`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: CHUNK_RECOVERY_SCRIPT }} />
      </head>
      <body className="min-h-full bg-[#080E1E] text-slate-100 flex flex-col font-sans select-none sm:select-auto">
        <AppVersionChecker />
        {children}
      </body>
    </html>
  );
}
