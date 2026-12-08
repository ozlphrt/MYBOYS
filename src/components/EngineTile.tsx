'use client';

import React from 'react';
import { formatTurkishDate, StatusColorInfo } from '@/lib/calculations';

interface EngineTileProps {
  currentHours: number | null;
  readingDate: string | null;
  targetHours?: number | null;
  targetJobName?: string | null;
  gaugePercent?: number | null;
  gaugeColor?: StatusColorInfo;
}

export function EngineTile({
  currentHours,
  readingDate,
}: EngineTileProps) {
  const displayHours =
    currentHours !== null ? Number(currentHours).toFixed(2) : '—';

  return (
    <div className="helm-panel w-full rounded-2xl relative overflow-hidden transition-colors duration-200">
      <div className="flex items-stretch">
        {/* Left Engine Block Outline Icon */}
        <div className="w-[108px] sm:w-[126px] shrink-0 flex items-center justify-center py-4 px-3 border-r border-slate-900/15 dark:border-white/10 bg-black/[0.03] dark:bg-black/20">
          <svg
            viewBox="0 0 64 44"
            className="w-12 h-8 text-[var(--foreground)] opacity-85"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {/* Top intake / valve cover */}
            <path d="M22 8h18M28 8v5M35 8v5" />
            {/* Main engine block */}
            <path d="M16 14h24l5 5h6v13h-6l-4 5H22l-5-5H12V19l4-5z" />
            {/* Side pulley / flywheel */}
            <path d="M6 19v13M6 25.5h6" />
            {/* Exhaust / rear */}
            <path d="M51 22h5v7h-5" />
          </svg>
        </div>

        {/* Right Readout */}
        <div className="flex-1 flex items-center justify-between px-4 sm:px-5 py-3.5 min-w-0">
          <div>
            <span className="block text-[11px] font-black uppercase tracking-[0.18em] text-[var(--text-muted)]">
              Engine Hours
            </span>
            <div className="flex items-baseline gap-1.5 mt-1">
              <span className="text-2xl sm:text-[32px] font-black font-mono tabular-nums text-[var(--foreground)] tracking-tight leading-none">
                {displayHours}
              </span>
              {currentHours !== null && (
                <span className="text-lg sm:text-xl font-black text-[var(--foreground)] leading-none">
                  h
                </span>
              )}
            </div>
          </div>

          {readingDate && (
            <div className="text-right shrink-0 pl-2">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Logged
              </span>
              <span className="block text-xs font-bold text-[var(--foreground)]/85 mt-0.5">
                {formatTurkishDate(readingDate)}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
