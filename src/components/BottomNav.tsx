'use client';

import React from 'react';
import { Compass, Wrench, History, BarChart3 } from 'lucide-react';

export type NavTab = 'overview' | 'maintenance' | 'history' | 'stats';

interface BottomNavProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

export function BottomNav({ currentTab, onSelectTab }: BottomNavProps) {
  const tabs = [
    {
      id: 'overview' as NavTab,
      label: 'Overview',
      icon: Compass,
    },
    {
      id: 'maintenance' as NavTab,
      label: 'Maintenance',
      icon: Wrench,
    },
    {
      id: 'history' as NavTab,
      label: 'History',
      icon: History,
    },
    {
      id: 'stats' as NavTab,
      label: 'Stats',
      icon: BarChart3,
    },
  ];

  return (
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-[var(--header-bg)] backdrop-blur-md border-t border-[var(--header-border)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] pb-safe transition-colors duration-200">
        <div className="max-w-md mx-auto px-2.5 sm:px-4 flex items-center justify-around h-[76px]">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = currentTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`flex-1 min-h-[56px] flex flex-col items-center justify-center py-1.5 transition-all rounded-2xl focus:outline-none ${isActive
                      ? 'text-[#d48b38] dark:text-[#f59e0b] font-bold'
                      : 'text-[var(--text-muted)] hover:text-[var(--foreground)] font-semibold'
              }`}
                aria-label={tab.label}
                aria-current={isActive ? 'page' : undefined}
              >
                <div className="relative mb-1">
                  <Icon className={`w-6 h-6 sm:w-7 sm:h-7 transition-transform ${isActive ? 'scale-110 stroke-[2.4]' : 'stroke-[1.9]'}`} />
                  {isActive && (
                    <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 bg-[#d48b38] dark:bg-amber-400 rounded-full shadow-[0_0_6px_#f59e0b]" />
                  )}
                </div>
                <span className="text-xs sm:text-sm tracking-tight leading-tight">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
      );
}
