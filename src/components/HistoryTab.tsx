'use client';

import React, { useState, useMemo } from 'react';
import {
  Compass,
  Fuel,
  Waves,
  Wrench,
  Calendar,
  CalendarDays,
  List,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  ExternalLink,
  User,
  Filter,
  Clock,
  Pencil,
  ListTodo,
} from 'lucide-react';
import { LogEntry, LogEntryKind } from '@/lib/types';
import { formatTurkishDate, formatOwnerName, getTodayTurkey } from '@/lib/calculations';

type DisplayKind = LogEntryKind | 'task';

function isTaskEntry(entry: LogEntry): boolean {
  return (
    entry.kind === 'maintenance' &&
    !entry.schedule_id &&
    entry.engine_hours === null &&
    (!entry.items || entry.items.length === 0)
  );
}

function getDisplayKind(entry: LogEntry): DisplayKind {
  return isTaskEntry(entry) ? 'task' : entry.kind;
}

interface HistoryTabProps {
  entries: LogEntry[];
  onViewReceipt: (path: string) => void;
  onEditEntry: (entry: LogEntry) => void;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DAYS_OF_WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

const KIND_DOT_COLORS: Record<DisplayKind, string> = {
  checkin: 'bg-emerald-500',
  refill: 'bg-amber-500',
  pumpout: 'bg-sky-500',
  maintenance: 'bg-violet-500',
  task: 'bg-rose-500',
};

const KIND_CELL_HIGHLIGHT: Record<DisplayKind, string> = {
  checkin:
    'bg-emerald-100 dark:bg-emerald-500/20 border-emerald-400 dark:border-emerald-500/50 text-emerald-950 dark:text-emerald-200 font-black shadow-sm',
  refill:
    'bg-amber-100 dark:bg-amber-500/20 border-amber-400 dark:border-amber-500/50 text-amber-950 dark:text-amber-200 font-black shadow-sm',
  pumpout:
    'bg-sky-100 dark:bg-sky-500/20 border-sky-400 dark:border-sky-500/50 text-sky-950 dark:text-sky-200 font-black shadow-sm',
  maintenance:
    'bg-violet-100 dark:bg-violet-500/20 border-violet-400 dark:border-violet-500/50 text-violet-950 dark:text-violet-200 font-black shadow-sm',
  task:
    'bg-rose-100 dark:bg-rose-500/20 border-rose-400 dark:border-rose-500/50 text-rose-950 dark:text-rose-200 font-black shadow-sm',
};

const CARD_SURFACE_TINT: Record<
  DisplayKind,
  { border: string; wash: string; stripe: string }
> = {
  checkin: {
    border: 'border-emerald-500/30 hover:border-emerald-400/70',
    wash: 'from-emerald-500/[0.09] via-emerald-500/[0.02] to-transparent dark:from-emerald-500/[0.13] dark:via-emerald-500/[0.03] dark:to-transparent',
    stripe: 'bg-emerald-500',
  },
  refill: {
    border: 'border-amber-500/30 hover:border-amber-400/70',
    wash: 'from-amber-500/[0.09] via-amber-500/[0.02] to-transparent dark:from-amber-500/[0.13] dark:via-amber-500/[0.03] dark:to-transparent',
    stripe: 'bg-amber-500',
  },
  pumpout: {
    border: 'border-sky-500/30 hover:border-sky-400/70',
    wash: 'from-sky-500/[0.09] via-sky-500/[0.02] to-transparent dark:from-sky-500/[0.13] dark:via-sky-500/[0.03] dark:to-transparent',
    stripe: 'bg-sky-500',
  },
  maintenance: {
    border: 'border-violet-500/30 hover:border-violet-400/70',
    wash: 'from-violet-500/[0.09] via-violet-500/[0.02] to-transparent dark:from-violet-500/[0.13] dark:via-violet-500/[0.03] dark:to-transparent',
    stripe: 'bg-violet-500',
  },
  task: {
    border: 'border-rose-500/30 hover:border-rose-400/70',
    wash: 'from-rose-500/[0.09] via-rose-500/[0.02] to-transparent dark:from-rose-500/[0.13] dark:via-rose-500/[0.03] dark:to-transparent',
    stripe: 'bg-rose-500',
  },
};

const FILTER_ACTIVE_CLASSES: Record<DisplayKind, string> = {
  checkin:
    'bg-emerald-500 text-[#04140d] border border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.35)]',
  refill:
    'bg-amber-500 text-[#05080e] border border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.35)]',
  pumpout:
    'bg-sky-500 text-[#04121b] border border-sky-400 shadow-[0_0_12px_rgba(14,165,233,0.35)]',
  maintenance:
    'bg-violet-500 text-white border border-violet-400 shadow-[0_0_12px_rgba(139,92,246,0.35)]',
  task:
    'bg-rose-500 text-white border border-rose-400 shadow-[0_0_12px_rgba(244,63,94,0.35)]',
};

export function HistoryTab({
  entries,
  onViewReceipt,
  onEditEntry,
}: HistoryTabProps) {
  const [filterKind, setFilterKind] = useState<DisplayKind | 'all'>('all');
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');

  const todayStr = getTodayTurkey();
  const initialDateStr = entries[0]?.event_date || todayStr;
  const initialDateObj = new Date(initialDateStr + 'T00:00:00');
  const [selectedDate, setSelectedDate] = useState<string>(initialDateStr);
  const [viewYear, setViewYear] = useState<number>(
    !isNaN(initialDateObj.getTime()) ? initialDateObj.getFullYear() : new Date().getFullYear()
  );
  const [viewMonth, setViewMonth] = useState<number>(
    !isNaN(initialDateObj.getTime()) ? initialDateObj.getMonth() : new Date().getMonth()
  );

  // Filter entries
  const filteredEntries = useMemo(
    () =>
      entries.filter((entry) => {
        if (filterKind === 'all') return true;
        return getDisplayKind(entry) === filterKind;
      }),
    [entries, filterKind]
  );

  // Group filtered entries by YYYY-MM-DD for Calendar View
  const entriesByDate = useMemo(() => {
    const map = new Map<string, LogEntry[]>();
    for (const entry of filteredEntries) {
      const list = map.get(entry.event_date);
      if (list) {
        list.push(entry);
      } else {
        map.set(entry.event_date, [entry]);
      }
    }
    return map;
  }, [filteredEntries]);

  const selectedDayEntries = useMemo(
    () => entriesByDate.get(selectedDate) ?? [],
    [entriesByDate, selectedDate]
  );

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayIndex = new Date(viewYear, viewMonth, 1).getDay();
  const mondayFirstIndex = (firstDayIndex + 6) % 7;

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleGoToToday = () => {
    const todayObj = new Date(todayStr + 'T00:00:00');
    setSelectedDate(todayStr);
    setViewYear(todayObj.getFullYear());
    setViewMonth(todayObj.getMonth());
  };

  const getKindBadge = (kind: DisplayKind) => {
    switch (kind) {
      case 'checkin':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-black px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40">
            <Compass className="w-3.5 h-3.5" /> Check-out
          </span>
        );
      case 'refill':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-black px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40">
            <Fuel className="w-3.5 h-3.5" /> Refill
          </span>
        );
      case 'pumpout':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-black px-2.5 py-1 rounded-lg bg-sky-100 dark:bg-sky-500/20 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-500/40">
            <Waves className="w-3.5 h-3.5" /> Pump-out
          </span>
        );
      case 'maintenance':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-black px-2.5 py-1 rounded-lg bg-violet-100 dark:bg-violet-500/20 text-violet-800 dark:text-violet-300 border border-violet-300 dark:border-violet-500/40">
            <Wrench className="w-3.5 h-3.5" /> Maintenance
          </span>
        );
      case 'task':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-black px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-500/40">
            <ListTodo className="w-3.5 h-3.5" /> Task
          </span>
        );
    }
  };

  const renderEntryCard = (entry: LogEntry) => {
    const displayKind = getDisplayKind(entry);
    const isTask = displayKind === 'task';
    const tint = CARD_SURFACE_TINT[displayKind];
    return (
    <div
      key={entry.id}
      onClick={() => onEditEntry(entry)}
      className={`helm-panel w-full rounded-2xl relative overflow-hidden transition-all duration-200 cursor-pointer active:scale-[0.99] group flex ${tint.border}`}
    >
      {/* Subtle Type-Tinted Surface Wash */}
      <div
        className={`pointer-events-none absolute inset-0 bg-gradient-to-r ${tint.wash}`}
        aria-hidden="true"
      />

      {/* Left Color-Coded Accent Stripe */}
      <div className={`w-2 shrink-0 relative z-10 ${tint.stripe}`} aria-hidden="true" />

      <div className="flex-1 min-w-0 p-3.5 sm:p-4 space-y-3 relative z-10">
        {/* Top Row: Badge + Date + Receipt/Edit */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {getKindBadge(displayKind)}
            <span className="text-xs sm:text-sm font-extrabold text-[var(--foreground)] truncate">
              {formatTurkishDate(entry.event_date)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {entry.receipt_path && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onViewReceipt(entry.receipt_path!);
                }}
                className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-[11px] font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1 border border-amber-500/30 cursor-pointer transition-colors"
                aria-label="View receipt photo"
              >
                <ImageIcon className="w-3 h-3" />
                <span>Receipt</span>
              </button>
            )}

            <span className="flex items-center gap-1 text-[11px] font-bold text-[var(--text-muted)] group-hover:text-amber-500 transition-colors">
              <Pencil className="w-3 h-3" />
              <span>Edit</span>
            </span>
          </div>
        </div>

        {/* Main Content Area — Clean, Flat, High-Contrast */}

        {/* 1. CHECK-OUT */}
        {entry.kind === 'checkin' && (
          <div className="flex items-end justify-between gap-4 pt-0.5">
            <div className="flex items-end gap-6 sm:gap-8">
              <div>
                <span className="block text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                  Engine
                </span>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="text-2xl sm:text-[26px] font-black font-mono tracking-tight text-[var(--foreground)] leading-none">
                    {entry.engine_hours !== null ? Number(entry.engine_hours).toFixed(2) : '—'}
                  </span>
                  <span className="text-xs font-bold text-[var(--text-muted)]">h</span>
                </div>
              </div>

              <div>
                <span className="block text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                  Fuel Left
                </span>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="text-2xl sm:text-[26px] font-black font-mono tracking-tight text-[var(--foreground)] leading-none">
                    {entry.fuel_left_liters !== null ? Math.round(entry.fuel_left_liters) : '—'}
                  </span>
                  <span className="text-xs font-bold text-[var(--text-muted)]">L</span>
                </div>
              </div>
            </div>

            {entry.tank_status !== null && (
              <span
                className={`inline-flex items-center text-xs font-black px-2.5 py-1 rounded-lg shrink-0 ${
                  entry.tank_status === 'needed'
                    ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-500/40'
                    : entry.tank_status === 'soon'
                    ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40'
                    : 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40'
                }`}
              >
                Tank:{' '}
                {entry.tank_status === 'needed'
                  ? 'Needed'
                  : entry.tank_status === 'soon'
                  ? 'Soon'
                  : 'OK'}
              </span>
            )}
          </div>
        )}

        {/* 2. REFILL */}
        {entry.kind === 'refill' && (
          <div className="flex items-end justify-between gap-4 pt-0.5">
            <div className="flex items-end gap-6 sm:gap-8">
              <div>
                <span className="block text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                  Added
                </span>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="text-2xl sm:text-[26px] font-black font-mono tracking-tight text-amber-600 dark:text-amber-400 leading-none">
                    +{entry.fuel_added_liters !== null ? entry.fuel_added_liters.toFixed(1) : '—'}
                  </span>
                  <span className="text-xs font-bold text-[var(--text-muted)]">L</span>
                </div>
              </div>

              <div>
                <span className="block text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                  Tank Total
                </span>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="text-2xl sm:text-[26px] font-black font-mono tracking-tight text-[var(--foreground)] leading-none">
                    {entry.fuel_left_liters !== null ? Math.round(entry.fuel_left_liters) : '—'}
                  </span>
                  <span className="text-xs font-bold text-[var(--text-muted)]">L</span>
                </div>
              </div>
            </div>

            {entry.cost ? (
              <div className="text-right shrink-0">
                <span className="block text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                  Expense
                </span>
                <span className="text-lg sm:text-xl font-black font-mono tracking-tight text-amber-600 dark:text-amber-400 leading-none mt-0.5 block">
                  ₺{Number(entry.cost).toLocaleString('tr-TR')}
                </span>
              </div>
            ) : null}
          </div>
        )}

        {/* 3. PUMP-OUT */}
        {entry.kind === 'pumpout' && (
          <div className="flex items-center justify-between gap-3 pt-0.5">
            <div>
              <h4 className="text-base sm:text-lg font-black text-[var(--foreground)] leading-tight">
                Waste Tank Emptied
              </h4>
              <p className="text-xs text-[var(--text-muted)] font-medium mt-0.5">
                20-day sanitation cycle reset
              </p>
            </div>
            <span className="text-xs font-black px-2.5 py-1 rounded-lg bg-sky-100 dark:bg-sky-500/20 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-500/40 shrink-0">
              Cleared
            </span>
          </div>
        )}

        {/* 4. MAINTENANCE */}
        {entry.kind === 'maintenance' && (
          <div className="space-y-2.5 pt-0.5">
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                <span className="block text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                  {isTask ? 'Task' : 'Service'}
                </span>
                <h4 className="text-lg sm:text-xl font-black text-[var(--foreground)] leading-tight truncate mt-0.5">
                  {entry.job_name || (isTask ? 'Task' : 'Maintenance Task')}
                </h4>
              </div>

              <div className="flex items-end gap-4 text-right shrink-0">
                {entry.engine_hours !== null && (
                  <div>
                    <span className="block text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                      Meter
                    </span>
                    <div className="flex items-baseline gap-1 mt-0.5 justify-end">
                      <span className="text-2xl font-black font-mono tracking-tight text-[var(--foreground)] leading-none">
                        {Number(entry.engine_hours).toFixed(2)}
                      </span>
                      <span className="text-xs font-bold text-[var(--text-muted)]">h</span>
                    </div>
                  </div>
                )}

                {entry.cost ? (
                  <div>
                    <span className="block text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                      Cost
                    </span>
                    <span className="text-xl font-black font-mono tracking-tight text-amber-600 dark:text-amber-400 leading-none mt-0.5 block">
                      ₺{Number(entry.cost).toLocaleString('tr-TR')}
                    </span>
                  </div>
                ) : null}
              </div>
            </div>

            {entry.items && entry.items.length > 0 && (
              <ul className="flex flex-wrap gap-1.5 pt-1">
                {entry.items.map((it) => (
                  <li
                    key={it.id}
                    className="text-[11px] font-semibold text-[var(--foreground)] bg-[var(--subcard-bg)] border border-[var(--subcard-border)] px-2 py-0.5 rounded-md"
                  >
                    {it.description}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Quiet Metadata Footer */}
        <div className="pt-2 border-t border-[var(--card-border)] flex items-center justify-between text-[11px] text-[var(--text-muted)] font-semibold">
          <span className="flex items-center gap-1.5">
            <User className="w-3 h-3 text-amber-500" />
            <span className="text-[var(--foreground)] font-bold">
              {formatOwnerName(entry.author_name || entry.author_email)}
            </span>
          </span>

          <span className="font-mono">
            {new Date(entry.created_at).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        </div>
      </div>
    </div>
    );
  };

  return (
    <div className="space-y-4 pb-4">
      {/* Title & View Mode Toggle */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-500 border border-amber-500/30 shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-[var(--foreground)] tracking-tight">
              Boat Log History
            </h2>
          </div>

          {/* List / Calendar Segmented Toggle */}
          <div
            className="helm-panel flex items-center p-1 rounded-xl shrink-0"
            role="group"
            aria-label="History view mode"
          >
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                viewMode === 'list'
                  ? 'helm-btn-gold text-[#05080e]'
                  : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'
              }`}
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                viewMode === 'calendar'
                  ? 'helm-btn-gold text-[#05080e]'
                  : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'
              }`}
              aria-label="Calendar view"
              aria-pressed={viewMode === 'calendar'}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Calendar</span>
            </button>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-[var(--text-muted)] font-medium pl-0.5">
          {viewMode === 'list'
            ? 'Click any entry to edit or correct values'
            : 'Select a day to inspect or edit logs'}
        </p>
      </div>

      {/* Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs no-scrollbar">
        <span className="text-[var(--text-muted)] flex items-center gap-1 pr-1 font-extrabold text-[11px] uppercase tracking-wider shrink-0">
          <Filter className="w-3.5 h-3.5" />
          Filter:
        </span>
        {(
          [
            { id: 'all', label: 'All Entries', icon: null, iconClass: '' },
            { id: 'checkin', label: 'Check-out', icon: Compass, iconClass: 'text-emerald-500' },
            { id: 'refill', label: 'Refill', icon: Fuel, iconClass: 'text-amber-500' },
            { id: 'pumpout', label: 'Pump-out', icon: Waves, iconClass: 'text-sky-500' },
            { id: 'maintenance', label: 'Maintenance', icon: Wrench, iconClass: 'text-violet-500' },
            { id: 'task', label: 'Task', icon: ListTodo, iconClass: 'text-rose-500' },
          ] as const
        ).map((tab) => {
          const isActive = filterKind === tab.id;
          const Icon = tab.icon;
          const activeClass =
            tab.id === 'all'
              ? 'helm-btn-gold text-[#05080e]'
              : FILTER_ACTIVE_CLASSES[tab.id];
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterKind(tab.id)}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl font-black transition-all shrink-0 text-xs sm:text-sm cursor-pointer inline-flex items-center gap-1.5 ${
                isActive
                  ? activeClass
                  : 'helm-panel text-[var(--text-muted)] hover:text-[var(--foreground)] font-bold'
              }`}
            >
              {Icon && (
                <Icon
                  className={`w-3.5 h-3.5 ${isActive ? 'text-current' : tab.iconClass}`}
                />
              )}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* VIEW MODE: LIST */}
      {viewMode === 'list' ? (
        filteredEntries.length === 0 ? (
          <div className="helm-panel p-8 rounded-2xl text-center text-[var(--text-muted)] text-sm">
            No records match the selected filter.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredEntries.map((entry) => renderEntryCard(entry))}
          </div>
        )
      ) : (
        /* VIEW MODE: CALENDAR */
        <div className="space-y-4">
          <div className="helm-panel rounded-2xl p-4 space-y-3">
            {/* Month Header */}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="p-2 rounded-xl bg-[var(--subcard-bg)] border border-[var(--subcard-border)] hover:border-amber-500/50 text-[var(--foreground)] transition-colors cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-black text-[var(--foreground)] tracking-tight">
                  {MONTH_NAMES[viewMonth]} {viewYear}
                </h3>
                <button
                  type="button"
                  onClick={handleGoToToday}
                  className="text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 hover:bg-amber-500/25 transition-colors cursor-pointer"
                >
                  Today
                </button>
              </div>

              <button
                type="button"
                onClick={handleNextMonth}
                className="p-2 rounded-xl bg-[var(--subcard-bg)] border border-[var(--subcard-border)] hover:border-amber-500/50 text-[var(--foreground)] transition-colors cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 gap-1 text-center">
              {DAYS_OF_WEEK.map((day) => (
                <div
                  key={day}
                  className="text-[10px] sm:text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)] py-1"
                >
                  {day}
                </div>
              ))}
            </div>

            {/* Day Grid */}
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: mondayFirstIndex }).map((_, i) => (
                <div key={`empty-${i}`} className="h-11 sm:h-12" />
              ))}

              {Array.from({ length: daysInMonth }).map((_, idx) => {
                const day = idx + 1;
                const mm = String(viewMonth + 1).padStart(2, '0');
                const dd = String(day).padStart(2, '0');
                const dateStr = `${viewYear}-${mm}-${dd}`;
                const dayEntries = entriesByDate.get(dateStr) ?? [];
                const isSelected = selectedDate === dateStr;
                const isToday = dateStr === todayStr;

                // Distinct kinds logged on this day (in consistent order)
                const distinctKinds = (['checkin', 'refill', 'pumpout', 'maintenance', 'task'] as DisplayKind[]).filter(
                  (k) => dayEntries.some((e) => getDisplayKind(e) === k)
                );

                return (
                  <button
                    key={dateStr}
                    type="button"
                    onClick={() => setSelectedDate(dateStr)}
                    className={`h-11 sm:h-12 rounded-xl flex flex-col items-center justify-center gap-1 transition-all relative cursor-pointer border ${
                      isSelected
                        ? 'helm-btn-gold text-[#05080e] font-black'
                        : dayEntries.length > 0
                        ? `${KIND_CELL_HIGHLIGHT[distinctKinds[0]]} hover:brightness-110`
                        : isToday
                        ? 'bg-[var(--subcard-bg)] border-amber-500/60 text-amber-600 dark:text-amber-400 font-black'
                        : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--subcard-bg)]/50 font-medium'
                    }`}
                  >
                    <span className="text-xs sm:text-sm leading-none">{day}</span>
                    {distinctKinds.length > 0 && (
                      <div className="flex items-center gap-0.5 h-1.5">
                        {distinctKinds.map((kind) => (
                          <span
                            key={kind}
                            className={`w-1.5 h-1.5 rounded-full ${
                              isSelected ? 'bg-[#05080e]' : KIND_DOT_COLORS[kind]
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Legend */}
            <div className="pt-2.5 border-t border-[var(--card-border)] flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] font-bold text-[var(--text-muted)]">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Check-out
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                Refill
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-sky-500" />
                Pump-out
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-violet-500" />
                Maintenance
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                Task
              </span>
            </div>
          </div>

          {/* Selected Date Entries */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <h4 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[var(--foreground)] flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-amber-500" />
                <span>{formatTurkishDate(selectedDate)}</span>
              </h4>
              <span className="text-xs font-bold text-[var(--text-muted)]">
                {selectedDayEntries.length}{' '}
                {selectedDayEntries.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            {selectedDayEntries.length === 0 ? (
              <div className="helm-panel p-6 rounded-2xl text-center text-[var(--text-muted)] text-xs sm:text-sm font-medium">
                No log entries recorded on {formatTurkishDate(selectedDate)}.
              </div>
            ) : (
              <div className="space-y-3">
                {selectedDayEntries.map((entry) => renderEntryCard(entry))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
