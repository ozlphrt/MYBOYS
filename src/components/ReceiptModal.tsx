'use client';

import React, { useState, useEffect } from 'react';
import { X, ExternalLink, Download, AlertCircle } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface ReceiptModalProps {
  receiptPath: string | null;
  onClose: () => void;
}

export function ReceiptModal({ receiptPath, onClose }: ReceiptModalProps) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!receiptPath) return;

    if (receiptPath.startsWith('data:') || receiptPath.startsWith('http')) {
      setSignedUrl(receiptPath);
      setIsLoading(false);
      return;
    }

    let isMounted = true;
    setIsLoading(true);
    setError(null);

    async function fetchSignedUrl() {
      try {
        const supabase = createClient();
        // Request signed URL valid for 60 minutes
        const { data, error: signErr } = await supabase.storage
          .from('receipts')
          .createSignedUrl(receiptPath!, 3600);

        if (signErr) {
          throw signErr;
        }

        if (isMounted && data?.signedUrl) {
          setSignedUrl(data.signedUrl);
        }
      } catch (err: unknown) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : 'Could not load private receipt.');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    fetchSignedUrl();

    return () => {
      isMounted = false;
    };
  }, [receiptPath]);

  if (!receiptPath) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
      <div className="w-full max-w-lg bg-[#0F172E] border border-slate-700 rounded-2xl shadow-2xl p-5 text-slate-100 flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            Receipt Photo
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="py-4 flex-1 flex flex-col items-center justify-center overflow-hidden min-h-[260px]">
          {isLoading && (
            <div className="flex flex-col items-center gap-2 text-slate-400 text-xs">
              <span className="w-6 h-6 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
              <span>Decrypting private receipt...</span>
            </div>
          )}

          {error && (
            <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-200 text-xs text-center flex flex-col items-center gap-2">
              <AlertCircle className="w-6 h-6 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {signedUrl && (
            <div className="w-full h-full flex flex-col items-center justify-center overflow-auto rounded-xl bg-black/40 border border-slate-800 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={signedUrl}
                alt="Maintenance Receipt"
                className="max-h-[60vh] max-w-full object-contain rounded-lg shadow-md"
              />
            </div>
          )}
        </div>

        {signedUrl && (
          <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
            <a
              href={signedUrl}
              target="_blank"
              rel="noopener noreferrer"
              download
              className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-4 h-4 text-amber-400" />
              <span>Download</span>
            </a>
            <a
              href={signedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Open Full Size</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
