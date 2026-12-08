'use client';

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Wrench,
  Plus,
  Calendar,
  Gauge,
  CheckCircle2,
  Clock,
  FileText,
  Image as ImageIcon,
  AlertCircle,
  ExternalLink,
  ListTodo,
  Trash2,
  X,
  Pencil,
} from 'lucide-react';
import { MaintenanceSchedule, BoatTask, LogEntry, UpcomingMaintenanceJob } from '@/lib/types';
import { formatTurkishDate, getTodayTurkey, formatOwnerName } from '@/lib/calculations';
import { DatePicker } from './DatePicker';

interface MaintenanceTabProps {
  schedules: MaintenanceSchedule[];
  tasks: BoatTask[];
  completedMaintenance: LogEntry[];
  upcomingJobs: UpcomingMaintenanceJob[];
  currentEngineHours: number | null;
  onOpenUpdateWithJob: (job: UpcomingMaintenanceJob) => void;
  onCreateSchedule: (data: {
    name: string;
    intervalType: 'hours' | 'months';
    intervalValue: number;
    initialReading?: number;
    initialDate?: string;
  }) => Promise<void>;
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
  onCreateTask: (title: string) => Promise<void>;
  onUpdateTask: (taskId: string, title: string) => Promise<void>;
  onCompleteTask: (task: BoatTask) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onViewReceipt: (path: string) => void;
}

export function MaintenanceTab({
  schedules,
  tasks,
  completedMaintenance,
  upcomingJobs,
  currentEngineHours,
  onOpenUpdateWithJob,
  onCreateSchedule,
  onUpdateSchedule,
  onDeleteSchedule,
  onCreateTask,
  onUpdateTask,
  onCompleteTask,
  onDeleteTask,
  onViewReceipt,
}: MaintenanceTabProps) {
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [showAddTask, setShowAddTask] = useState(false);
  const [isAddingTask, setIsAddingTask] = useState(false);
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);
  const [showAddSchedule, setShowAddSchedule] = useState(false);
  const [name, setName] = useState('');
  const [intervalType, setIntervalType] = useState<'hours' | 'months'>('hours');
  const [intervalValue, setIntervalValue] = useState<string>('100');
  const [initialReading, setInitialReading] = useState<string>(
    currentEngineHours !== null ? currentEngineHours.toString() : '0'
  );
  const [initialDate, setInitialDate] = useState<string>(getTodayTurkey());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Task Detail / Edit Modal state
  const [selectedTask, setSelectedTask] = useState<BoatTask | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState('');
  const [isSavingTaskEdit, setIsSavingTaskEdit] = useState(false);

  // Service Schedule Detail / Edit Modal state
  const [selectedJob, setSelectedJob] = useState<UpcomingMaintenanceJob | null>(null);
  const [editSchedName, setEditSchedName] = useState('');
  const [editSchedType, setEditSchedType] = useState<'hours' | 'months'>('hours');
  const [editSchedValue, setEditSchedValue] = useState('100');
  const [editSchedInitialReading, setEditSchedInitialReading] = useState('0');
  const [editSchedInitialDate, setEditSchedInitialDate] = useState(getTodayTurkey());
  const [isSavingSchedEdit, setIsSavingSchedEdit] = useState(false);
  const [schedEditError, setSchedEditError] = useState<string | null>(null);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const val = parseFloat(intervalValue);
    if (!name.trim()) {
      setErrorMsg('Please enter a schedule name.');
      return;
    }
    if (isNaN(val) || val <= 0) {
      setErrorMsg('Please enter a valid interval value (> 0).');
      return;
    }

    let parsedInitialReading: number | undefined;
    if (intervalType === 'hours') {
      parsedInitialReading = parseFloat(initialReading);
      if (isNaN(parsedInitialReading) || parsedInitialReading < 0) {
        setErrorMsg('Please enter a valid initial engine reading (>= 0).');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      await onCreateSchedule({
        name: name.trim(),
        intervalType,
        intervalValue: val,
        initialReading: parsedInitialReading,
        initialDate: intervalType === 'months' ? initialDate : undefined,
      });
      setShowAddSchedule(false);
      setName('');
      setIntervalValue('100');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create schedule');
    } finally {
      setIsSubmitting(false);
    }
  };

  const pendingTasks = tasks.filter((t) => !t.is_completed);
  const actualCompletedMaint = completedMaintenance.filter(
    (e) => !(!e.schedule_id && e.engine_hours === null && (!e.items || e.items.length === 0))
  );

  const handleAddTaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    setIsAddingTask(true);
    try {
      await onCreateTask(newTaskTitle.trim());
      setNewTaskTitle('');
      setShowAddTask(false);
    } finally {
      setIsAddingTask(false);
    }
  };

  const openTaskDetail = (task: BoatTask) => {
    setSelectedTask(task);
    setEditTaskTitle(task.title);
  };

  const openServiceDetail = (job: UpcomingMaintenanceJob) => {
    setSelectedJob(job);
    setSchedEditError(null);
    setEditSchedName(job.schedule.name);
    setEditSchedType(job.schedule.interval_type);
    setEditSchedValue(String(job.schedule.interval_value));
    setEditSchedInitialReading(
      job.schedule.initial_reading !== null && job.schedule.initial_reading !== undefined
        ? String(job.schedule.initial_reading)
        : '0'
    );
    setEditSchedInitialDate(job.schedule.initial_date || getTodayTurkey());
  };

  return (
    <div className="space-y-6 pb-4">
      {/* Header */}
      <div className="flex items-center gap-2.5">
        <div className="p-2 rounded-xl bg-amber-500/15 text-amber-500 border border-amber-500/30">
          <Wrench className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-[var(--foreground)] tracking-tight">
            Maintenance & Schedules
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5 font-medium">
            Track engine intervals, calendar service, and tasks
          </p>
        </div>
      </div>

      {/* Side-by-side Action Buttons: + Service (left) | + New Task (right) */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => {
            setShowAddSchedule((prev) => !prev);
            setShowAddTask(false);
          }}
          className="helm-btn-gold min-h-[46px] px-4 py-2.5 rounded-xl text-[#05080e] font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>Service</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setShowAddTask((prev) => !prev);
            setShowAddSchedule(false);
          }}
          className="helm-btn-slate min-h-[46px] px-4 py-2.5 rounded-xl text-[var(--foreground)] font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
        >
          <Plus className="w-4 h-4 stroke-[3] text-amber-500" />
          <span>New Task</span>
        </button>
      </div>

      {/* Add Task Form */}
      {showAddTask && (
        <form
          onSubmit={handleAddTaskSubmit}
          className="helm-panel rounded-2xl p-4 sm:p-5 space-y-3 animate-fade-in text-[var(--foreground)]"
        >
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-amber-500 flex items-center gap-2">
            <ListTodo className="w-4 h-4" />
            Add New Task
          </h3>
          <input
            type="text"
            required
            autoFocus
            placeholder="e.g. Check bilge float switch"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            className="w-full h-12 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-sm sm:text-base font-semibold text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowAddTask(false)}
              className="helm-btn-slate flex-1 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isAddingTask || !newTaskTitle.trim()}
              className="helm-btn-gold flex-1 min-h-[42px] rounded-xl text-[#05080e] font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4 text-[#05080e] stroke-[2.5]" />
              <span>{isAddingTask ? 'Saving…' : 'Save Task'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Add Schedule Form */}
      {showAddSchedule && (
        <form
          onSubmit={handleCreateSubmit}
          className="helm-panel rounded-2xl p-5 sm:p-6 space-y-4 animate-fade-in text-[var(--foreground)]"
        >
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-amber-500 flex items-center gap-2">
            <Plus className="w-4 h-4" />
            Add Recurring Maintenance Schedule
          </h3>

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-200 text-xs sm:text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5">
              Schedule Name
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Engine Oil & Filter Change"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-13 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500 text-sm sm:text-base font-semibold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5">
                Interval Type
              </label>
              <select
                value={intervalType}
                onChange={(e) => {
                  const type = e.target.value as 'hours' | 'months';
                  setIntervalType(type);
                  setIntervalValue(type === 'hours' ? '100' : '12');
                }}
                className="w-full h-13 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] focus:outline-none focus:border-amber-500 text-sm sm:text-base font-semibold"
              >
                <option value="hours">Engine Hours</option>
                <option value="months">Calendar Months</option>
              </select>
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5">
                Interval Value
              </label>
              <input
                type="number"
                min="1"
                required
                value={intervalValue}
                onChange={(e) => setIntervalValue(e.target.value)}
                className="w-full h-13 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500 text-sm sm:text-base font-mono font-bold"
              />
            </div>
          </div>

          {/* Initial service reference */}
          {intervalType === 'hours' ? (
            <div>
              <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5 flex items-center gap-1.5">
                <Gauge className="w-4 h-4 text-amber-500" />
                Initial / Last Service Meter Reading (Hours)
              </label>
              <input
                type="number"
                step="any"
                inputMode="decimal"
                min="0"
                required
                value={initialReading}
                onChange={(e) => setInitialReading(e.target.value)}
                className="w-full h-13 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500 text-sm sm:text-base font-mono font-bold"
              />
              <p className="text-xs text-[var(--text-muted)] mt-1.5">
                The schedule target will start from this baseline reading.
              </p>
            </div>
          ) : (
            <div>
              <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-amber-500" />
                Initial / Last Service Date
              </label>
              <DatePicker
                value={initialDate}
                onChange={setInitialDate}
                required
              />
              <p className="text-xs text-[var(--text-muted)] mt-1.5">
                The next due date will be calculated by adding the interval months.
              </p>
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddSchedule(false)}
              className="helm-btn-slate flex-1 min-h-[44px] rounded-xl text-[var(--foreground)] font-bold text-xs sm:text-sm cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="helm-btn-gold flex-1 min-h-[44px] rounded-xl text-[#05080e] font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] cursor-pointer"
            >
              {isSubmitting ? (
                <span className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[#05080e] stroke-[2.5]" />
                  <span>Save Schedule</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Tasks & To-Dos Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <ListTodo className="w-4 h-4 text-amber-500" />
            <span>Tasks & To-Dos ({pendingTasks.length})</span>
          </h3>
        </div>

        {pendingTasks.length === 0 ? (
          <div className="helm-panel p-4 rounded-2xl text-center text-[var(--text-muted)] text-xs font-medium">
            No open tasks. Tap <strong className="text-[var(--foreground)]">+ New Task</strong> above to add one.
          </div>
        ) : (
          <div className="space-y-2.5">
            {pendingTasks.map((task) => (
              <div
                key={task.id}
                className="helm-panel w-full rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3 hover:border-amber-500/40 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => openTaskDetail(task)}
                  className="min-w-0 flex-1 text-left cursor-pointer focus:outline-none"
                  aria-label={`View or edit task ${task.title}`}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-500/20 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-500/40 shrink-0">
                      Task
                    </span>
                    <h4 className="text-sm sm:text-base font-bold text-[var(--foreground)] truncate">
                      {task.title}
                    </h4>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1 font-medium">
                    Added {formatTurkishDate(task.created_at.slice(0, 10))}
                    {task.created_by_name ? ` · ${task.created_by_name}` : ''}
                    {' · '}
                    <span className="text-amber-500/90">Tap to edit</span>
                  </p>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onDeleteTask(task.id)}
                    className="p-2.5 rounded-xl text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    aria-label={`Delete task ${task.title}`}
                    title="Delete task"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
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
                    className="helm-btn-gold min-h-[40px] px-3.5 py-2 rounded-xl text-[#05080e] font-black text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4 text-[#05080e] stroke-[2.5]" />
                    <span>{completingTaskId === task.id ? 'Saving…' : 'Done'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Active Schedules List */}
      <section className="space-y-3">
        <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--text-muted)] px-1">
          Active Schedules ({upcomingJobs.length})
        </h3>

        {upcomingJobs.length === 0 ? (
          <div className="helm-panel p-6 rounded-2xl text-center text-[var(--text-muted)]">
            <p className="text-sm font-semibold text-[var(--foreground)]">No schedules created yet</p>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Add schedules like oil changes or anode checks to keep track of maintenance.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {upcomingJobs.map((job) => {
              const isHours = job.schedule.interval_type === 'hours';
              const progress = Math.min(100, Math.max(0, job.progressPercent));

              return (
                <div
                  key={job.schedule.id}
                  className="helm-panel w-full rounded-2xl relative overflow-hidden transition-all duration-200"
                >
                  {/* Split body: left info (tappable for details/edit), right shaded action bay */}
                  <div className="flex items-stretch justify-between">
                    <button
                      type="button"
                      onClick={() => openServiceDetail(job)}
                      className="flex-1 p-4 sm:p-5 flex flex-col justify-between min-w-0 text-left cursor-pointer hover:bg-white/[0.02] transition-colors focus:outline-none"
                      aria-label={`View or edit service ${job.schedule.name}`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono px-2 py-0.5 rounded-lg bg-black/15 dark:bg-white/10 text-[var(--foreground)] border border-slate-700/40 font-bold shrink-0">
                            {isHours ? `${job.schedule.interval_value}h` : `${job.schedule.interval_value}mo`}
                          </span>
                          <h4 className="text-base font-bold text-[var(--foreground)] truncate">
                            {job.schedule.name}
                          </h4>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span className="text-[var(--text-muted)] flex items-center gap-1 font-medium">
                            {isHours ? (
                              <Gauge className="w-3.5 h-3.5 opacity-60 text-amber-500" />
                            ) : (
                              <Clock className="w-3.5 h-3.5 opacity-60 text-amber-500" />
                            )}
                            <span>Target:</span>
                            <strong className="text-[var(--foreground)]">
                              {isHours
                                ? `${job.targetReading !== null && job.targetReading !== undefined ? Math.round(job.targetReading) : '—'} h`
                                : formatTurkishDate(job.targetDate)}
                            </strong>
                          </span>

                          <span
                            className="font-bold tracking-tight"
                            style={{ color: `var(--status-${job.color.level}, ${job.color.hex})` }}
                          >
                            {job.statusText}
                          </span>
                        </div>
                      </div>

                      <div className="text-[11px] text-[var(--text-muted)] mt-2">
                        Last completed:{' '}
                        {isHours
                          ? `${Math.round(job.lastReading ?? 0)} h`
                          : formatTurkishDate(job.lastDate)}
                        {' · '}
                        <span className="text-amber-500/90">Tap for details / edit</span>
                      </div>
                    </button>

                    {/* Right Shaded Bay: Action Button */}
                    <div className="w-[115px] sm:w-[130px] shrink-0 p-3 sm:p-4 flex flex-col items-center justify-center bg-black/5 dark:bg-black/25 border-l border-[var(--card-border)]">
                      <button
                        type="button"
                        onClick={() => onOpenUpdateWithJob(job)}
                        className="helm-btn-gold w-full min-h-[44px] px-3 py-2 rounded-xl text-[#05080e] font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
                        aria-label={`Log completion for ${job.schedule.name}`}
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#05080e] stroke-[2.5]" />
                        <span>Done</span>
                      </button>
                    </div>
                  </div>

                  {/* Garmin Marine Micro-Bar Waterline Underglow */}
                  <div className="h-2.5 bg-black/35 dark:bg-black/60 overflow-hidden relative">
                    <div
                      className="absolute inset-0"
                      style={{
                        WebkitMaskImage:
                          'repeating-linear-gradient(to right, black 0px, black 3px, transparent 3px, transparent 5px)',
                        maskImage:
                          'repeating-linear-gradient(to right, black 0px, black 3px, transparent 3px, transparent 5px)',
                      }}
                    >
                      {/* Dimmed full spectrum background micro-bars */}
                      <div
                        className="absolute inset-0 opacity-20 dark:opacity-30"
                        style={{
                          background:
                            'linear-gradient(to right, #991b1b 0%, #dc2626 20%, #ea580c 40%, #eab308 60%, #10b981 80%, #059669 100%)',
                        }}
                      />

                      {/* Lit active spectrum micro-bars up to progress% */}
                      <div
                        className="absolute inset-0 transition-all duration-700 ease-out"
                        style={{
                          background:
                            'linear-gradient(to right, #991b1b 0%, #dc2626 20%, #ea580c 40%, #eab308 60%, #10b981 80%, #059669 100%)',
                          clipPath: `inset(0 calc(100% - ${progress}%) 0 0)`,
                        }}
                        role="progressbar"
                        aria-valuenow={progress}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Service life remaining: ${progress}%`}
                      />
                    </div>

                    {/* Ambient glow */}
                    <div
                      className="absolute inset-y-0 left-0 transition-all duration-700 ease-out pointer-events-none"
                      style={{
                        width: `${progress}%`,
                        boxShadow: `0 -2px 10px ${job.color.hex}90, 0 2px 12px ${job.color.hex}70`,
                      }}
                    />

                    {/* Downward triangle pointer tick */}
                    {progress > 0 && progress < 100 && (
                      <div
                        className="absolute -top-2 bottom-0 flex flex-col items-center pointer-events-none z-20 transition-all duration-700 ease-out"
                        style={{ left: `calc(${progress}% - 4px)` }}
                      >
                        <div className="w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[5px] border-t-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]" />
                        <div className="w-[1.5px] h-full bg-white shadow-[0_0_4px_rgba(255,255,255,0.9)]" />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Completed Maintenance History Section */}
      <section className="space-y-3 pt-2">
        <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--text-muted)] px-1">
          Completed Maintenance Logs ({actualCompletedMaint.length})
        </h3>

        {actualCompletedMaint.length === 0 ? (
          <div className="helm-panel p-6 rounded-2xl text-center text-[var(--text-muted)] text-xs">
            No completed maintenance records logged yet.
          </div>
        ) : (
          <div className="space-y-3">
            {actualCompletedMaint.map((entry) => (
              <div
                key={entry.id}
                className="helm-panel w-full rounded-2xl relative overflow-hidden transition-all duration-200"
              >
                <div className="flex items-stretch justify-between">
                  {/* Left Info Area */}
                  <div className="flex-1 p-4 sm:p-5 space-y-2.5 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-base sm:text-lg font-bold text-[var(--foreground)] flex items-center gap-2">
                          <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                          <span className="truncate">{entry.job_name || 'Maintenance Service'}</span>
                        </h4>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-[var(--text-muted)] font-medium">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-amber-500" />
                            {formatTurkishDate(entry.event_date)}
                          </span>
                          {entry.engine_hours !== null && (
                            <>
                              <span>•</span>
                              <span className="font-mono font-bold text-[var(--foreground)]">
                                {Number(entry.engine_hours).toFixed(2)} h
                              </span>
                            </>
                          )}
                          <span>•</span>
                          <span className="font-semibold text-[var(--foreground)]">
                            {formatOwnerName(entry.author_name)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Itemized Work Items */}
                    {entry.items && entry.items.length > 0 && (
                      <div className="pt-2 border-t border-[var(--card-border)]">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1.5 flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                          Work performed:
                        </p>
                        <ul className="space-y-1">
                          {entry.items.map((item) => (
                            <li
                              key={item.id}
                              className="text-xs text-[var(--foreground)] flex items-start gap-2"
                            >
                              <span className="text-amber-500 font-bold">•</span>
                              <span>{item.description}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Right Shaded Bay: Cost / Status & Receipt */}
                  <div className="w-[120px] sm:w-[135px] shrink-0 p-4 sm:p-5 flex flex-col items-end justify-center bg-black/5 dark:bg-black/25 border-l border-[var(--card-border)]">
                    {entry.cost ? (
                      <>
                        <span className="text-xl sm:text-2xl font-black font-mono tracking-tight text-amber-500 leading-none">
                          ₺{Number(entry.cost).toLocaleString('tr-TR')}
                        </span>
                        <span className="text-[10px] sm:text-xs font-bold uppercase text-[var(--text-muted)] tracking-wider mt-1 text-right">
                          COST
                        </span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-6 h-6 text-emerald-700 dark:text-emerald-400" />
                        <span className="text-[10px] sm:text-xs font-bold uppercase text-[var(--text-muted)] tracking-wider mt-1 text-right">
                          DONE
                        </span>
                      </>
                    )}

                    {entry.receipt_path && (
                      <button
                        type="button"
                        onClick={() => onViewReceipt(entry.receipt_path!)}
                        className="mt-2 px-2.5 py-1 rounded-lg bg-black/10 dark:bg-white/10 hover:bg-amber-500/20 text-[11px] font-bold text-amber-500 flex items-center gap-1 border border-amber-500/30 cursor-pointer transition-colors"
                        aria-label="View receipt photo"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>Receipt</span>
                        <ExternalLink className="w-3 h-3 text-[var(--text-muted)]" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      {/* Task Detail & Edit Modal (portaled outside transformed tab carousel) */}
      {selectedTask &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
            <div className="helm-panel w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl p-5 space-y-4 text-[var(--foreground)]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Pencil className="w-4 h-4 text-amber-500" />
                <h3 className="text-base font-black">Task Details</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--foreground)] cursor-pointer"
                aria-label="Close task details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-[var(--text-muted)] space-y-0.5">
              <div>
                Added: <strong className="text-[var(--foreground)]">{formatTurkishDate(selectedTask.created_at.slice(0, 10))}</strong>
                {selectedTask.created_by_name ? ` by ${selectedTask.created_by_name}` : ''}
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                Task Description
              </label>
              <input
                type="text"
                value={editTaskTitle}
                onChange={(e) => setEditTaskTitle(e.target.value)}
                className="w-full h-12 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-sm sm:text-base font-semibold text-[var(--foreground)] focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={async () => {
                  const id = selectedTask.id;
                  setSelectedTask(null);
                  await onDeleteTask(id);
                }}
                className="px-3.5 min-h-[42px] rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-400 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
              <button
                type="button"
                disabled={isSavingTaskEdit || !editTaskTitle.trim()}
                onClick={async () => {
                  setIsSavingTaskEdit(true);
                  try {
                    await onUpdateTask(selectedTask.id, editTaskTitle.trim());
                    setSelectedTask(null);
                  } finally {
                    setIsSavingTaskEdit(false);
                  }
                }}
                className="helm-btn-gold flex-1 min-h-[42px] rounded-xl text-[#05080e] font-black text-xs sm:text-sm cursor-pointer disabled:opacity-50"
              >
                {isSavingTaskEdit ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}

      {/* Service Schedule Detail & Edit Modal (portaled outside transformed tab carousel) */}
      {selectedJob &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
            <form
              onSubmit={async (e) => {
              e.preventDefault();
              setSchedEditError(null);
              const val = parseFloat(editSchedValue);
              if (!editSchedName.trim()) {
                setSchedEditError('Please enter a service name.');
                return;
              }
              if (isNaN(val) || val <= 0) {
                setSchedEditError('Interval value must be greater than 0.');
                return;
              }
              let parsedReading: number | null = null;
              if (editSchedType === 'hours') {
                parsedReading = parseFloat(editSchedInitialReading);
                if (isNaN(parsedReading) || parsedReading < 0) {
                  setSchedEditError('Initial reading must be >= 0.');
                  return;
                }
              }
              setIsSavingSchedEdit(true);
              try {
                await onUpdateSchedule(selectedJob.schedule.id, {
                  name: editSchedName.trim(),
                  intervalType: editSchedType,
                  intervalValue: val,
                  initialReading: editSchedType === 'hours' ? parsedReading : null,
                  initialDate: editSchedType === 'months' ? editSchedInitialDate : null,
                });
                setSelectedJob(null);
              } catch (err: unknown) {
                setSchedEditError(err instanceof Error ? err.message : 'Failed to update schedule');
              } finally {
                setIsSavingSchedEdit(false);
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
                onClick={() => setSelectedJob(null)}
                className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--foreground)] cursor-pointer"
                aria-label="Close service details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {schedEditError && (
              <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{schedEditError}</span>
              </div>
            )}

            <div className="text-xs text-[var(--text-muted)] bg-black/15 dark:bg-white/5 rounded-xl p-3 space-y-1">
              <div>
                Status:{' '}
                <strong style={{ color: `var(--status-${selectedJob.color.level}, ${selectedJob.color.hex})` }}>
                  {selectedJob.statusText}
                </strong>
              </div>
              <div>
                Target:{' '}
                <strong className="text-[var(--foreground)]">
                  {selectedJob.schedule.interval_type === 'hours'
                    ? `${selectedJob.targetReading !== null && selectedJob.targetReading !== undefined ? Math.round(selectedJob.targetReading) : '—'} h`
                    : formatTurkishDate(selectedJob.targetDate)}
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
                value={editSchedName}
                onChange={(e) => setEditSchedName(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-sm font-semibold text-[var(--foreground)] focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                  Interval Type
                </label>
                <select
                  value={editSchedType}
                  onChange={(e) => setEditSchedType(e.target.value as 'hours' | 'months')}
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
                  value={editSchedValue}
                  onChange={(e) => setEditSchedValue(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-sm font-mono font-bold text-[var(--foreground)] focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {editSchedType === 'hours' ? (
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
                  value={editSchedInitialReading}
                  onChange={(e) => setEditSchedInitialReading(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-sm font-mono font-bold text-[var(--foreground)] focus:outline-none focus:border-amber-500"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                  Baseline Date
                </label>
                <DatePicker value={editSchedInitialDate} onChange={setEditSchedInitialDate} required />
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={async () => {
                  const id = selectedJob.schedule.id;
                  setSelectedJob(null);
                  await onDeleteSchedule(id);
                }}
                className="px-3.5 min-h-[42px] rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-400 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
              <button
                type="submit"
                disabled={isSavingSchedEdit}
                className="helm-btn-gold flex-1 min-h-[42px] rounded-xl text-[#05080e] font-black text-xs sm:text-sm cursor-pointer disabled:opacity-50"
              >
                {isSavingSchedEdit ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>,
          document.body
        )}
    </div>
  );
}
