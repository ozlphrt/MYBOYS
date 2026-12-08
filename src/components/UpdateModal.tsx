'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Fuel,
  Waves,
  Wrench,
  Calendar,
  Gauge,
  Plus,
  Trash2,
  Camera,
  CheckCircle2,
  AlertCircle,
  FileText,
} from 'lucide-react';
import {
  getTodayTurkey,
  FUEL_CAPACITY_LITERS,
} from '@/lib/calculations';
import { MaintenanceSchedule, UpcomingMaintenanceJob } from '@/lib/types';
import { DatePicker } from './DatePicker';

function parseCostInput(raw: string): number | null {
  const cleaned = raw.replace(/[₺$€\s]/g, '').replace(/tl/gi, '');
  if (!cleaned) return null;

  let normalized = cleaned;
  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  if (hasDot && hasComma) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) {
      normalized = cleaned.replace(/,/g, '');
    } else {
      normalized = cleaned.replace(/,/g, '.');
    }
  } else if ((cleaned.match(/\./g) || []).length > 1) {
    normalized = cleaned.replace(/\./g, '');
  }

  if (!/^\d+(\.\d+)?$/.test(normalized)) return Number.NaN;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export type UpdateTab = 'refill' | 'pumpout' | 'maintenance';

interface UpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultTab?: UpdateTab;
  initialMaintenanceJob?: UpcomingMaintenanceJob | null;
  schedules: MaintenanceSchedule[];
  latestFuelLeft: number | null;
  latestEngineHours: number | null;
  fuelCapacity?: number;
  onSaveRefill: (data: {
    entryId: string;
    eventDate: string;
    litersAdded: number;
    fuelLeftAfter: number;
    cost?: number | null;
    receiptFile?: File | null;
  }) => Promise<void>;
  onSavePumpout: (data: { eventDate: string }) => Promise<void>;
  onSaveMaintenance: (data: {
    entryId: string;
    eventDate: string;
    scheduleId?: string;
    jobName: string;
    engineHours?: number;
    workItems: string[];
    cost?: number | null;
    receiptFile?: File | null;
  }) => Promise<void>;
}

export function UpdateModal({
  isOpen,
  onClose,
  defaultTab = 'refill',
  initialMaintenanceJob,
  schedules,
  latestFuelLeft,
  latestEngineHours,
  fuelCapacity = FUEL_CAPACITY_LITERS,
  onSaveRefill,
  onSavePumpout,
  onSaveMaintenance,
}: UpdateModalProps) {
  const [activeTab, setActiveTab] = useState<UpdateTab>(defaultTab);

  // Refill state
  const [refillEntryId, setRefillEntryId] = useState<string>('');
  const [refillDate, setRefillDate] = useState<string>(getTodayTurkey());
  const [litersAdded, setLitersAdded] = useState<string>('');
  const [fuelLeftAfter, setFuelLeftAfter] = useState<string>('');
  const [fuelCost, setFuelCost] = useState<string>('');
  const [refillReceiptFile, setRefillReceiptFile] = useState<File | null>(null);
  const [refillReceiptPreview, setRefillReceiptPreview] = useState<string | null>(null);

  // Pumpout state
  const [pumpoutDate, setPumpoutDate] = useState<string>(getTodayTurkey());

  // Maintenance state
  const [maintEntryId, setMaintEntryId] = useState<string>('');
  const [maintDate, setMaintDate] = useState<string>(getTodayTurkey());
  const [selectedScheduleId, setSelectedScheduleId] = useState<string>('');
  const [customJobName, setCustomJobName] = useState<string>('');
  const [maintHours, setMaintHours] = useState<string>(
    latestEngineHours !== null ? latestEngineHours.toString() : ''
  );
  const [maintCost, setMaintCost] = useState<string>('');
  const [workItems, setWorkItems] = useState<string[]>(['']);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Sync default tab, fresh dates, and reset refill inputs on open
  useEffect(() => {
    if (isOpen) {
      const today = getTodayTurkey();
      setActiveTab(defaultTab);
      setRefillEntryId(crypto.randomUUID());
      setMaintEntryId(crypto.randomUUID());
      setErrorMessage(null);
      setRefillDate(today);
      setPumpoutDate(today);
      setMaintDate(today);
      setLitersAdded('');
      setFuelLeftAfter('');
      setFuelCost('');
      setRefillReceiptFile(null);
      setRefillReceiptPreview(null);
      setReceiptFile(null);
      setReceiptPreview(null);

      if (initialMaintenanceJob) {
        setActiveTab('maintenance');
        setSelectedScheduleId(initialMaintenanceJob.schedule.id);
        setCustomJobName(initialMaintenanceJob.schedule.name);
        if (initialMaintenanceJob.schedule.interval_type === 'hours') {
          setMaintHours(
            latestEngineHours !== null
              ? latestEngineHours.toString()
              : initialMaintenanceJob.targetReading?.toString() || ''
          );
        }
      }
    }
  }, [isOpen, defaultTab, initialMaintenanceJob, latestEngineHours]);

  // Auto-calculate suggested total fuel after refill
  const handleLitersAddedChange = (val: string) => {
    setLitersAdded(val);
    const added = parseFloat(val);
    if (!isNaN(added) && added > 0) {
      const current = latestFuelLeft ?? 0;
      const calculated = Math.min(fuelCapacity, current + added);
      setFuelLeftAfter(calculated.toString());
    }
  };

  // Add work item row
  const addWorkItem = () => {
    setWorkItems((prev) => [...prev, '']);
  };

  const updateWorkItem = (index: number, value: string) => {
    setWorkItems((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  };

  const removeWorkItem = (index: number) => {
    setWorkItems((prev) => prev.filter((_, i) => i !== index));
  };

  // Photo change handlers
  const handleRefillFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 8 * 1024 * 1024) {
      setErrorMessage('Receipt photo must be under 8 MB.');
      return;
    }

    setRefillReceiptFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      setRefillReceiptPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 8 * 1024 * 1024) {
      setErrorMessage('Receipt photo must be under 8 MB.');
      return;
    }

    setReceiptFile(file);
    const reader = new FileReader();
    reader.onload = () => {
      setReceiptPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  if (!isOpen) return null;

  // Selected schedule object
  const activeSchedule = schedules.find((s) => s.id === selectedScheduleId);
  const isHourSchedule = activeSchedule?.interval_type === 'hours';

  // Submit Refill
  const handleRefillSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const added = parseFloat(litersAdded);
    const total = parseFloat(fuelLeftAfter);
    const parsedCost = parseCostInput(fuelCost);

    if (isNaN(added) || added <= 0) {
      setErrorMessage('Please enter liters added (> 0).');
      return;
    }

    if (isNaN(total) || total < 0 || total > fuelCapacity) {
      setErrorMessage(`Total fuel left must be between 0 and ${fuelCapacity} L.`);
      return;
    }

    if (total < added) {
      setErrorMessage('Total fuel left cannot be less than liters added.');
      return;
    }

    if (parsedCost !== null && (isNaN(parsedCost) || parsedCost < 0)) {
      setErrorMessage('Please enter a valid amount paid (>= 0).');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSaveRefill({
        entryId: refillEntryId || crypto.randomUUID(),
        eventDate: refillDate,
        litersAdded: added,
        fuelLeftAfter: total,
        cost: parsedCost,
        receiptFile: refillReceiptFile,
      });
      onClose();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save refill');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit Pumpout
  const handlePumpoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!pumpoutDate) {
      setErrorMessage('Please select pump-out date.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSavePumpout({ eventDate: pumpoutDate });
      onClose();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save pump-out');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit Maintenance
  const handleMaintenanceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const jobTitle = activeSchedule ? activeSchedule.name : customJobName.trim();
    if (!jobTitle) {
      setErrorMessage('Please select a schedule or enter a job name.');
      return;
    }

    let parsedHours: number | undefined;
    if (isHourSchedule || maintHours.trim() !== '') {
      parsedHours = parseFloat(maintHours);
      if (isNaN(parsedHours) || parsedHours < 0) {
        setErrorMessage('Engine hours are required for this hour-based schedule.');
        return;
      }
    }

    const cleanItems = workItems.map((item) => item.trim()).filter(Boolean);
    const parsedCost = parseCostInput(maintCost);
    if (parsedCost !== null && (isNaN(parsedCost) || parsedCost < 0)) {
      setErrorMessage('Please enter a valid maintenance cost (>= 0).');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSaveMaintenance({
        entryId: maintEntryId,
        eventDate: maintDate,
        scheduleId: selectedScheduleId || undefined,
        jobName: jobTitle,
        engineHours: parsedHours,
        workItems: cleanItems,
        cost: parsedCost,
        receiptFile,
      });
      onClose();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save maintenance');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/60 sm:bg-black/75 sm:backdrop-blur-md sm:flex sm:items-center sm:justify-center sm:p-4 animate-fade-in">
      <div
        className="w-full sm:max-w-xl flex-1 sm:flex-initial flex flex-col bg-[var(--modal-bg)] sm:border sm:border-[var(--modal-border)] sm:rounded-3xl sm:shadow-2xl overflow-hidden text-[var(--foreground)] sm:max-h-[92vh]"
        role="dialog"
        aria-labelledby="update-title"
      >
        {/* Sticky Header */}
        <div className="flex items-center justify-between px-5 sm:px-7 py-4.5 border-b border-[var(--card-border)] bg-[var(--header-bg)] shrink-0">
          <div>
            <h2 id="update-title" className="text-xl sm:text-2xl font-black text-[var(--foreground)] flex items-center gap-2.5">
              <span className="w-3 h-3 rounded-full bg-amber-500 shadow-[0_0_8px_#f59e0b]" />
              Update Boat Log
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
              Refill fuel, record pump-out, or log maintenance
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2.5 rounded-xl bg-black/10 dark:bg-white/10 text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation Menu */}
        <div className="px-5 sm:px-7 pt-4 pb-2 bg-[var(--header-bg)] shrink-0">
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-black/10 dark:bg-white/5 rounded-2xl border border-[var(--card-border)]">
            <button
              type="button"
              onClick={() => setActiveTab('refill')}
              className={`h-11 py-2 px-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'refill'
                  ? 'helm-btn-gold text-[#05080e] font-black'
                  : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'
              }`}
            >
              <Fuel className="w-4 h-4" />
              <span>Refill</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('pumpout')}
              className={`h-11 py-2 px-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'pumpout'
                  ? 'helm-btn-gold text-[#05080e] font-black'
                  : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'
              }`}
            >
              <Waves className="w-4 h-4" />
              <span>Pump-out</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('maintenance')}
              className={`h-11 py-2 px-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'maintenance'
                  ? 'helm-btn-gold text-[#05080e] font-black'
                  : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'
              }`}
            >
              <Wrench className="w-4 h-4" />
              <span>Maintenance</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-3 space-y-4">

        {errorMessage && (
          <div className="mt-4 p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-200 text-xs sm:text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* REFILL TAB */}
        {activeTab === 'refill' && (
          <form onSubmit={handleRefillSubmit} noValidate className="mt-4 space-y-4">
            <div>
              <label className="block text-sm sm:text-base font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-2 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-500" />
                Refill Date (Turkey)
              </label>
              <DatePicker
                value={refillDate}
                onChange={setRefillDate}
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm sm:text-base font-extrabold uppercase tracking-wider text-[var(--foreground)] flex items-center gap-2">
                  <Plus className="w-4 h-4 text-amber-500" />
                  Liters Added
                </label>
                {latestFuelLeft !== null && (
                  <span className="text-xs sm:text-sm font-semibold text-[var(--text-muted)]">
                    Before: <strong className="text-[var(--foreground)]">{latestFuelLeft.toFixed(1)} L</strong>
                  </span>
                )}
              </div>
              <input
                type="number"
                step="any"
                inputMode="decimal"
                min="0.1"
                max={fuelCapacity}
                required
                placeholder="e.g. 80"
                value={litersAdded}
                onChange={(e) => handleLitersAddedChange(e.target.value)}
                className="w-full h-14 px-4.5 rounded-2xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500 text-lg sm:text-xl font-bold font-mono transition-all shadow-inner"
              />
            </div>

            <div>
              <label className="block text-sm sm:text-base font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-2 flex items-center gap-2">
                <Fuel className="w-4 h-4 text-amber-500" />
                Total Fuel Left After Refill (L)
              </label>
              <input
                type="number"
                step="any"
                inputMode="decimal"
                min="0"
                max={fuelCapacity}
                required
                placeholder="e.g. 230"
                value={fuelLeftAfter}
                onChange={(e) => setFuelLeftAfter(e.target.value)}
                className="w-full h-14 px-4.5 rounded-2xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500 text-lg sm:text-xl font-bold font-mono transition-all shadow-inner"
              />
              <p className="text-xs text-[var(--text-muted)] mt-1.5">
                Updates fuel tile and marks last refill date. Maximum {fuelCapacity} L.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm sm:text-base font-extrabold uppercase tracking-wider text-[var(--foreground)] flex items-center gap-2">
                  <span className="text-amber-500 font-bold font-mono">₺</span>
                  Fuel Cost / Amount Paid (₺, Optional)
                </label>
                {(() => {
                  const previewCost = parseCostInput(fuelCost);
                  const previewLiters = parseFloat(litersAdded);
                  return (
                    previewCost !== null &&
                    !isNaN(previewCost) &&
                    previewLiters > 0 && (
                      <span className="text-xs sm:text-sm font-semibold text-amber-500 font-mono">
                        ~{(previewCost / previewLiters).toFixed(2)} ₺/L
                      </span>
                    )
                  );
                })()}
              </div>
              <input
                type="text"
                inputMode="decimal"
                placeholder="e.g. 4200"
                value={fuelCost}
                onChange={(e) => setFuelCost(e.target.value)}
                className="w-full h-14 px-4.5 rounded-2xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500 text-lg sm:text-xl font-bold font-mono transition-all shadow-inner"
              />
              <p className="text-xs text-[var(--text-muted)] mt-1.5">
                Helps co-owners track shared fuel expenses.
              </p>
            </div>

            {/* Optional Fuel Receipt Photo */}
            <div>
              <label className="block text-sm sm:text-base font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-2 flex items-center gap-2">
                <Camera className="w-4 h-4 text-amber-500" />
                Receipt Photo (Optional, max 8 MB)
              </label>

              <div className="flex items-center gap-3">
                <label className="cursor-pointer min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--subcard-bg)] hover:bg-[var(--surface-card-hover)] border border-[var(--card-border)] text-xs sm:text-sm font-bold text-[var(--foreground)] flex items-center gap-2 transition-all">
                  <Camera className="w-4 h-4 text-amber-500" />
                  <span>{refillReceiptFile ? 'Change Photo' : 'Take or Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleRefillFileChange}
                  />
                </label>
                {refillReceiptFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setRefillReceiptFile(null);
                      setRefillReceiptPreview(null);
                    }}
                    className="text-xs text-rose-500 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>

              {refillReceiptPreview && (
                <div className="mt-3 relative w-24 h-24 rounded-xl overflow-hidden border border-[var(--card-border)] shadow-md">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={refillReceiptPreview}
                    alt="Fuel receipt preview"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
            </div>

            <div className="pt-2 flex gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="helm-btn-slate flex-1 h-13 sm:h-14 rounded-2xl text-[var(--foreground)] font-bold text-sm sm:text-base transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="helm-btn-gold flex-[2] h-13 sm:h-14 rounded-2xl text-[#05080e] font-black text-sm sm:text-base flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <span className="w-5 h-5 border-2 border-slate-900 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Save Refill</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* PUMP-OUT TAB */}
        {activeTab === 'pumpout' && (
          <form onSubmit={handlePumpoutSubmit} noValidate className="mt-4 space-y-4">
            <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/30 text-xs sm:text-sm text-[var(--foreground)]">
              Recording a pump-out marks the sanitation tank as <strong>OK</strong> and restarts the 20-day countdown from the chosen event date.
            </div>

            <div>
              <label className="block text-sm sm:text-base font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-2 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-500" />
                Pump-out Date (Turkey)
              </label>
              <DatePicker
                value={pumpoutDate}
                onChange={setPumpoutDate}
                required
              />
              <p className="text-xs text-[var(--text-muted)] mt-1.5">
                The pump-out cycle will reset to 20 days remaining starting from this date.
              </p>
            </div>

            <div className="pt-2 flex gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="helm-btn-slate flex-1 h-13 sm:h-14 rounded-2xl text-[var(--foreground)] font-bold text-sm sm:text-base transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="helm-btn-gold flex-[2] h-13 sm:h-14 rounded-2xl text-[#05080e] font-black text-sm sm:text-base flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <span className="w-5 h-5 border-2 border-slate-900 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Save Pump-out</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* MAINTENANCE TAB */}
        {activeTab === 'maintenance' && (
          <form onSubmit={handleMaintenanceSubmit} noValidate className="mt-4 space-y-4">
            <div>
              <label className="block text-sm sm:text-base font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-2 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-500" />
                Service Date (Turkey)
              </label>
              <DatePicker
                value={maintDate}
                onChange={setMaintDate}
                required
              />
            </div>

            {/* Scheduled vs Custom Job */}
            <div>
              <label className="block text-sm sm:text-base font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-2 flex items-center gap-2">
                <Wrench className="w-4 h-4 text-amber-500" />
                Select Job or Schedule
              </label>
              <select
                value={selectedScheduleId}
                onChange={(e) => {
                  setSelectedScheduleId(e.target.value);
                  if (e.target.value) {
                    const sch = schedules.find((s) => s.id === e.target.value);
                    if (sch) setCustomJobName(sch.name);
                  }
                }}
                className="w-full h-14 px-4.5 rounded-2xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] focus:outline-none focus:border-amber-500 text-sm sm:text-base font-semibold"
              >
                <option value="">-- One-off Custom Service --</option>
                {schedules.map((sch) => (
                  <option key={sch.id} value={sch.id}>
                    {sch.name} ({sch.interval_value}{sch.interval_type === 'hours' ? 'h' : ' mo'})
                  </option>
                ))}
              </select>
            </div>

            {!selectedScheduleId && (
              <div>
                <label className="block text-sm sm:text-base font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-2">
                  One-off Job Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Bilge pump replacement"
                  value={customJobName}
                  onChange={(e) => setCustomJobName(e.target.value)}
                  className="w-full h-14 px-4.5 rounded-2xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500 text-sm sm:text-base font-semibold"
                />
              </div>
            )}

            {/* Engine Hours */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm sm:text-base font-extrabold uppercase tracking-wider text-[var(--foreground)] flex items-center gap-2">
                  <Gauge className="w-4 h-4 text-amber-500" />
                  Engine Hours at Service {isHourSchedule && <span className="text-rose-500">*</span>}
                </label>
                {latestEngineHours !== null && (
                  <span className="text-xs sm:text-sm font-semibold text-[var(--text-muted)]">
                    Latest: <strong className="text-[var(--foreground)]">{latestEngineHours.toFixed(2)} h</strong>
                  </span>
                )}
              </div>
              <input
                type="number"
                step="any"
                inputMode="decimal"
                min="0"
                required={isHourSchedule}
                placeholder={isHourSchedule ? 'Required for hour schedules' : 'Optional'}
                value={maintHours}
                onChange={(e) => setMaintHours(e.target.value)}
                className="w-full h-14 px-4.5 rounded-2xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500 text-lg sm:text-xl font-bold font-mono transition-all shadow-inner"
              />
            </div>

            {/* Itemized Work Items */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm sm:text-base font-extrabold uppercase tracking-wider text-[var(--foreground)] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-amber-500" />
                  Work Items (Optional)
                </label>
                <button
                  type="button"
                  onClick={addWorkItem}
                  className="text-xs sm:text-sm font-bold text-amber-500 hover:text-amber-400 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add item
                </button>
              </div>

              <div className="space-y-2">
                {workItems.map((item, idx) => (
                  <div key={idx} className="flex gap-2 items-center">
                    <input
                      type="text"
                      placeholder={
                        idx === 0
                          ? 'e.g. Changed engine oil'
                          : idx === 1
                          ? 'e.g. Replaced oil filter'
                          : 'e.g. Checked zinc anodes'
                      }
                      value={item}
                      onChange={(e) => updateWorkItem(idx, e.target.value)}
                      className="flex-1 h-12 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-sm sm:text-base text-[var(--foreground)] focus:outline-none focus:border-amber-500"
                    />
                    {workItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeWorkItem(idx)}
                        className="p-2 text-[var(--text-muted)] hover:text-rose-500 transition-colors cursor-pointer"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Maintenance Cost */}
            <div>
              <label className="block text-sm sm:text-base font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-2 flex items-center gap-2">
                <span className="text-amber-500 font-bold font-mono">₺</span>
                Maintenance Cost / Amount Paid (₺, Optional)
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder="e.g. 8500"
                value={maintCost}
                onChange={(e) => setMaintCost(e.target.value)}
                className="w-full h-14 px-4.5 rounded-2xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500 text-lg sm:text-xl font-bold font-mono transition-all shadow-inner"
              />
              <p className="text-xs text-[var(--text-muted)] mt-1.5">
                Total amount paid for parts, filters, oils, or labor.
              </p>
            </div>

            {/* Optional Receipt Photo */}
            <div>
              <label className="block text-sm sm:text-base font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-2 flex items-center gap-2">
                <Camera className="w-4 h-4 text-amber-500" />
                Receipt Photo (Optional, max 8 MB)
              </label>

              <div className="flex items-center gap-3">
                <label className="cursor-pointer min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--subcard-bg)] hover:bg-[var(--surface-card-hover)] border border-[var(--card-border)] text-xs sm:text-sm font-bold text-[var(--foreground)] flex items-center gap-2 transition-all">
                  <Camera className="w-4 h-4 text-amber-500" />
                  <span>{receiptFile ? 'Change Photo' : 'Take or Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                </label>
                {receiptFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptFile(null);
                      setReceiptPreview(null);
                    }}
                    className="text-xs text-rose-500 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>

              {receiptPreview && (
                <div className="mt-3 relative w-24 h-24 rounded-xl overflow-hidden border border-[var(--card-border)] shadow-md">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={receiptPreview}
                    alt="Receipt preview"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
            </div>

            <div className="pt-2 flex gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="helm-btn-slate flex-1 h-13 sm:h-14 rounded-2xl text-[var(--foreground)] font-bold text-sm sm:text-base transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="helm-btn-gold flex-[2] h-13 sm:h-14 rounded-2xl text-[#05080e] font-black text-sm sm:text-base flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <span className="w-5 h-5 border-2 border-slate-900 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Save Maintenance</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
        </div>
      </div>
    </div>
  );
}
