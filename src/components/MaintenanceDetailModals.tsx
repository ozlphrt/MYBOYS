'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Wrench, Trash2, X, Pencil, AlertCircle } from 'lucide-react';
import { BoatTask, UpcomingMaintenanceJob } from '@/lib/types';
import { formatTurkishDate, getTodayTurkey } from '@/lib/calculations';
import { DatePicker } from './DatePicker';

interface TaskDetailModalProps {
  task: BoatTask | null;
  onClose: () => void;
  onUpdateTask: (taskId: string, title: string) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
}

export function TaskDetailModal({
  task,
  onClose,
  onUpdateTask,
  onDeleteTask,
}: TaskDetailModalProps) {
  const [title, setTitle] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (task) {
      setTitle(task.title);
    }
  }, [task]);

  if (!task || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
      <div className="helm-panel w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl p-5 space-y-4 text-[var(--foreground)]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Pencil className="w-4 h-4 text-amber-500" />
            <h3 className="text-base font-black">Task Details</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--foreground)] cursor-pointer"
            aria-label="Close task details"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="text-xs text-[var(--text-muted)] space-y-0.5">
          <div>
            Added:{' '}
            <strong className="text-[var(--foreground)]">
              {formatTurkishDate(task.created_at.slice(0, 10))}
            </strong>
            {task.created_by_name ? ` by ${task.created_by_name}` : ''}
          </div>
        </div>

        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
            Task Description
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full h-12 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-sm sm:text-base font-semibold text-[var(--foreground)] focus:outline-none focus:border-amber-500"
          />
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={async () => {
              const id = task.id;
              onClose();
              await onDeleteTask(id);
            }}
            className="px-3.5 min-h-[42px] rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-400 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
          <button
            type="button"
            disabled={isSaving || !title.trim()}
            onClick={async () => {
              setIsSaving(true);
              try {
                await onUpdateTask(task.id, title.trim());
                onClose();
              } finally {
                setIsSaving(false);
              }
            }}
            className="helm-btn-gold flex-1 min-h-[42px] rounded-xl text-[#05080e] font-black text-xs sm:text-sm cursor-pointer disabled:opacity-50"
          >
            {isSaving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

interface ServiceDetailModalProps {
  job: UpcomingMaintenanceJob | null;
  onClose: () => void;
  onUpdateSchedule: (
    scheduleId: string,
    data: {
      name: string;
      intervalType: 'hours' | 'months';
      intervalValue: number;
      initialReading?: number | null;
      initialDate?: string | null;
    }
  ) => Promise<void>;
  onDeleteSchedule: (scheduleId: string) => Promise<void>;
}

export function ServiceDetailModal({
  job,
  onClose,
  onUpdateSchedule,
  onDeleteSchedule,
}: ServiceDetailModalProps) {
  const [name, setName] = useState('');
  const [intervalType, setIntervalType] = useState<'hours' | 'months'>('hours');
  const [intervalValue, setIntervalValue] = useState('100');
  const [initialReading, setInitialReading] = useState('0');
  const [initialDate, setInitialDate] = useState(getTodayTurkey());
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (job) {
      setError(null);
      setName(job.schedule.name);
      setIntervalType(job.schedule.interval_type);
      setIntervalValue(String(job.schedule.interval_value));
      setInitialReading(
        job.schedule.initial_reading !== null && job.schedule.initial_reading !== undefined
          ? String(job.schedule.initial_reading)
          : '0'
      );
      setInitialDate(job.schedule.initial_date || getTodayTurkey());
    }
  }, [job]);

  if (!job || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          const val = parseFloat(intervalValue);
          if (!name.trim()) {
            setError('Please enter a service name.');
            return;
          }
          if (isNaN(val) || val <= 0) {
            setError('Interval value must be greater than 0.');
            return;
          }
          let parsedReading: number | null = null;
          if (intervalType === 'hours') {
            parsedReading = parseFloat(initialReading);
            if (isNaN(parsedReading) || parsedReading < 0) {
              setError('Initial reading must be >= 0.');
              return;
            }
          }
          setIsSaving(true);
          try {
            await onUpdateSchedule(job.schedule.id, {
              name: name.trim(),
              intervalType,
              intervalValue: val,
              initialReading: intervalType === 'hours' ? parsedReading : null,
              initialDate: intervalType === 'months' ? initialDate : null,
            });
            onClose();
          } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Failed to update schedule');
          } finally {
            setIsSaving(false);
          }
        }}
        className="helm-panel w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl p-5 space-y-4 text-[var(--foreground)]"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-amber-500" />
            <h3 className="text-base font-black">Service Details</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--foreground)] cursor-pointer"
            aria-label="Close service details"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="text-xs text-[var(--text-muted)] bg-black/15 dark:bg-white/5 rounded-xl p-3 space-y-1">
          <div>
            Status:{' '}
            <strong style={{ color: `var(--status-${job.color.level}, ${job.color.hex})` }}>
              {job.statusText}
            </strong>
          </div>
          <div>
            Target:{' '}
            <strong className="text-[var(--foreground)]">
              {job.schedule.interval_type === 'hours'
                ? `${job.targetReading !== null && job.targetReading !== undefined ? Math.round(job.targetReading) : '—'} h`
                : formatTurkishDate(job.targetDate)}
            </strong>
          </div>
        </div>

        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)] mb-1">
            Service Name
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full h-11 px-3.5 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-sm font-semibold text-[var(--foreground)] focus:outline-none focus:border-amber-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)] mb-1">
              Interval Type
            </label>
            <select
              value={intervalType}
              onChange={(e) => setIntervalType(e.target.value as 'hours' | 'months')}
              className="w-full h-11 px-3 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-sm font-semibold text-[var(--foreground)] focus:outline-none focus:border-amber-500"
            >
              <option value="hours">Engine Hours</option>
              <option value="months">Calendar Months</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)] mb-1">
              Interval Value
            </label>
            <input
              type="number"
              min="1"
              required
              value={intervalValue}
              onChange={(e) => setIntervalValue(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-sm font-mono font-bold text-[var(--foreground)] focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        {intervalType === 'hours' ? (
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)] mb-1">
              Baseline Reading (Hours)
            </label>
            <input
              type="number"
              step="any"
              inputMode="decimal"
              min="0"
              required
              value={initialReading}
              onChange={(e) => setInitialReading(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-sm font-mono font-bold text-[var(--foreground)] focus:outline-none focus:border-amber-500"
            />
          </div>
        ) : (
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)] mb-1">
              Baseline Date
            </label>
            <DatePicker value={initialDate} onChange={setInitialDate} required />
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={async () => {
              const id = job.schedule.id;
              onClose();
              await onDeleteSchedule(id);
            }}
            className="px-3.5 min-h-[42px] rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-400 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="helm-btn-gold flex-1 min-h-[42px] rounded-xl text-[#05080e] font-black text-xs sm:text-sm cursor-pointer disabled:opacity-50"
          >
            {isSaving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
