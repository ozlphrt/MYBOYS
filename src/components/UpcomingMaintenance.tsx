'use client';

import React, { useState } from 'react';
import { Wrench, CheckCircle2, Clock, Gauge, ArrowRight, ChevronRight, ListTodo } from 'lucide-react';
import { BoatTask, UpcomingMaintenanceJob } from '@/lib/types';
import { formatTurkishDate } from '@/lib/calculations';
import { TaskDetailModal, ServiceDetailModal } from './MaintenanceDetailModals';

interface UpcomingMaintenanceProps {
  jobs: UpcomingMaintenanceJob[];
  pendingTasks?: BoatTask[];
  totalSchedulesCount?: number;
  isLoading?: boolean;
  onLogCompletion: (job: UpcomingMaintenanceJob) => void;
  onCompleteTask?: (task: BoatTask) => Promise<void> | void;
  onUpdateSchedule?: (
    scheduleId: string,
    data: {
      name: string;
      intervalType: 'hours' | 'months';
      intervalValue: number;
      initialReading?: number | null;
      initialDate?: string | null;
    }
  ) => Promise<void>;
  onDeleteSchedule?: (scheduleId: string) => Promise<void>;
  onUpdateTask?: (taskId: string, title: string) => Promise<void>;
  onDeleteTask?: (taskId: string) => Promise<void>;
  onNavigateToMaintenanceTab: () => void;
}

export function UpcomingMaintenance({
  jobs,
  pendingTasks = [],
  totalSchedulesCount = 0,
  isLoading = false,
  onLogCompletion,
  onCompleteTask,
  onUpdateSchedule,
  onDeleteSchedule,
  onUpdateTask,
  onDeleteTask,
  onNavigateToMaintenanceTab,
}: UpcomingMaintenanceProps) {
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);
  const [selectedTask, setSelectedTask] = useState<BoatTask | null>(null);
  const [selectedJob, setSelectedJob] = useState<UpcomingMaintenanceJob | null>(null);
  const hasActionItems = jobs.length > 0 || pendingTasks.length > 0;

  if (!hasActionItems && isLoading) {
    return (
      <div className="helm-panel w-full rounded-2xl px-4 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-full bg-black/15 dark:bg-white/5 border border-[var(--card-border)] flex items-center justify-center shrink-0 text-[var(--text-muted)]">
            <Wrench className="w-4 h-4 animate-pulse" />
          </div>
          <span className="text-sm font-bold text-[var(--text-muted)] truncate">
            Checking maintenance status…
          </span>
        </div>
      </div>
    );
  }

  if (!hasActionItems && totalSchedulesCount > 0) {
    return (
      <button
        type="button"
        onClick={onNavigateToMaintenanceTab}
        className="helm-pill-emerald w-full rounded-2xl px-4 py-3.5 flex items-center justify-between transition-all active:scale-[0.99] cursor-pointer group"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-400 dark:border-emerald-500/50 shadow-[0_0_10px_rgba(16,185,129,0.25)] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4.5 h-4.5 stroke-[2.5]" />
          </div>
          <span className="text-sm sm:text-base font-bold text-[var(--foreground)] truncate">
            All Maintenance Up to Date
          </span>
        </div>
        <ChevronRight className="w-5 h-5 text-emerald-600 dark:text-emerald-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
      </button>
    );
  }

  if (!hasActionItems) {
    return (
      <button
        type="button"
        onClick={onNavigateToMaintenanceTab}
        className="helm-panel w-full rounded-2xl px-4 py-3.5 flex items-center justify-between transition-all active:scale-[0.99] cursor-pointer group"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-full bg-amber-500/15 text-amber-500 border border-amber-500/35 flex items-center justify-center shrink-0">
            <Wrench className="w-4 h-4" />
          </div>
          <span className="text-sm sm:text-base font-bold text-[var(--foreground)] truncate">
            Add Maintenance Schedule or Task
          </span>
        </div>
        <ChevronRight className="w-5 h-5 text-amber-500 group-hover:translate-x-0.5 transition-transform shrink-0" />
      </button>
    );
  }

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-3 px-1">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-amber-500/15 text-amber-500 border border-amber-500/40">
            <Wrench className="w-4 h-4" />
          </div>
          <h3 className="text-sm sm:text-base font-extrabold uppercase tracking-wider text-[var(--foreground)]">
            {jobs.length > 0 && pendingTasks.length > 0
              ? 'Due Maintenance & Tasks'
              : pendingTasks.length > 0
              ? 'Open Tasks'
              : 'Upcoming Maintenance'}
          </h3>
        </div>
        <button
          type="button"
          onClick={onNavigateToMaintenanceTab}
          className="text-xs font-bold text-amber-500 hover:text-amber-400 flex items-center gap-1 transition-colors min-h-[32px] px-1 cursor-pointer"
        >
          <span>All</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="space-y-2.5">
        {jobs.map((job) => {
          const isHours = job.schedule.interval_type === 'hours';
          return (
            <div
              key={job.schedule.id}
              className="helm-panel w-full rounded-2xl overflow-hidden relative group transition-colors duration-200 hover:border-amber-500/40"
            >
              <div className="p-4 sm:p-4.5 flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedJob(job)}
                  className="flex-1 min-w-0 text-left cursor-pointer focus:outline-none"
                  aria-label={`View or edit service ${job.schedule.name}`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-black/20 dark:bg-white/10 text-[var(--foreground)] border border-[var(--card-border)] shrink-0 font-bold">
                      {isHours ? `${job.schedule.interval_value}h` : `${job.schedule.interval_value}mo`}
                    </span>
                    <h4 className="text-sm sm:text-base font-bold text-[var(--foreground)] truncate">
                      {job.schedule.name}
                    </h4>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span className="text-[var(--text-muted)] flex items-center gap-1 font-medium">
                      {isHours ? <Gauge className="w-3.5 h-3.5 opacity-60" /> : <Clock className="w-3.5 h-3.5 opacity-60" />}
                      <span>Target:</span>
                      <strong className="text-[var(--foreground)]">
                        {isHours ? `${job.targetReading !== null && job.targetReading !== undefined ? Math.round(job.targetReading) : '—'} h` : formatTurkishDate(job.targetDate)}
                      </strong>
                    </span>

                    <span
                      className="font-bold tracking-tight"
                      style={{ color: `var(--status-${job.color.level}, ${job.color.hex})` }}
                    >
                      {job.statusText}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onLogCompletion(job)}
                  className="helm-btn-gold shrink-0 min-h-[44px] px-4 py-2 rounded-xl text-[#05080e] text-xs sm:text-sm font-black active:scale-[0.97] transition-all flex items-center gap-1.5 cursor-pointer"
                  aria-label={`Log completion for ${job.schedule.name}`}
                >
                  <CheckCircle2 className="w-4 h-4 text-[#05080e] stroke-[2.5]" />
                  <span>Done</span>
                </button>
              </div>
            </div>
          );
        })}

        {pendingTasks.map((task) => (
          <div
            key={task.id}
            className="helm-panel w-full rounded-2xl overflow-hidden relative group transition-colors duration-200 hover:border-amber-500/40"
          >
            <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedTask(task)}
                className="flex-1 min-w-0 text-left cursor-pointer focus:outline-none"
                aria-label={`View or edit task ${task.title}`}
              >
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-500/20 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-500/40 shrink-0">
                    <ListTodo className="w-3 h-3" />
                    Task
                  </span>
                  <h4 className="text-sm sm:text-base font-bold text-[var(--foreground)] truncate">
                    {task.title}
                  </h4>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1 font-medium">
                  Added {formatTurkishDate(task.created_at.slice(0, 10))}
                  {task.created_by_name ? ` · ${task.created_by_name}` : ''}
                </p>
              </button>

              {onCompleteTask && (
                <button
                  type="button"
                  disabled={completingTaskId === task.id}
                  onClick={async () => {
                    setCompletingTaskId(task.id);
                    try {
                      await onCompleteTask(task);
                    } finally {
                      setCompletingTaskId(null);
                    }
                  }}
                  className="helm-btn-gold shrink-0 min-h-[40px] px-3.5 py-2 rounded-xl text-[#05080e] text-xs sm:text-sm font-black active:scale-[0.97] transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  aria-label={`Complete task ${task.title}`}
                >
                  <CheckCircle2 className="w-4 h-4 text-[#05080e] stroke-[2.5]" />
                  <span>{completingTaskId === task.id ? 'Saving…' : 'Done'}</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {onUpdateTask && onDeleteTask && (
        <TaskDetailModal
          task={selectedTask}
          onClose={() => setSelectedTask(null)}
          onUpdateTask={onUpdateTask}
          onDeleteTask={onDeleteTask}
        />
      )}

      {onUpdateSchedule && onDeleteSchedule && (
        <ServiceDetailModal
          job={selectedJob}
          onClose={() => setSelectedJob(null)}
          onUpdateSchedule={onUpdateSchedule}
          onDeleteSchedule={onDeleteSchedule}
        />
      )}
    </div>
  );
}
