'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Compass,
  Fuel,
  Waves,
  Wrench,
  Calendar,
  Gauge,
  CheckCircle2,
  Trash2,
  AlertCircle,
  Plus,
  Camera,
  Image as ImageIcon,
} from 'lucide-react';
import { LogEntry, TankStatus } from '@/lib/types';
import { FUEL_CAPACITY_LITERS } from '@/lib/calculations';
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

interface EditLogModalProps {
  isOpen: boolean;
  entry: LogEntry | null;
  fuelCapacity?: number;
  onClose: () => void;
  onSave: (
    updatedEntry: LogEntry,
    receiptFile?: File | null,
    removeReceipt?: boolean
  ) => Promise<void>;
  onDelete: (entryId: string) => Promise<void>;
  onViewReceipt?: (path: string) => void;
}

export function EditLogModal({
  isOpen,
  entry,
  fuelCapacity = FUEL_CAPACITY_LITERS,
  onClose,
  onSave,
  onDelete,
  onViewReceipt,
}: EditLogModalProps) {
  const [eventDate, setEventDate] = useState('');
  // Check-in
  const [engineHours, setEngineHours] = useState('');
  const [fuelLeft, setFuelLeft] = useState('');
  const [tankStatus, setTankStatus] = useState<TankStatus>('ok');
  // Refill
  const [fuelAdded, setFuelAdded] = useState('');
  const [refillFuelLeft, setRefillFuelLeft] = useState('');
  const [refillCost, setRefillCost] = useState('');
  // Maintenance
  const [jobName, setJobName] = useState('');
  const [maintHours, setMaintHours] = useState('');
  const [maintCost, setMaintCost] = useState('');
  const [workItems, setWorkItems] = useState<string[]>([]);
  // Receipt
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [removeReceipt, setRemoveReceipt] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (entry) {
      setEventDate(entry.event_date);
      setErrorMessage(null);
      setShowConfirmDelete(false);
      setReceiptFile(null);
      setReceiptPreview(null);
      setRemoveReceipt(false);

      if (entry.kind === 'checkin') {
        setEngineHours(entry.engine_hours !== null ? entry.engine_hours.toString() : '');
        setFuelLeft(entry.fuel_left_liters !== null ? entry.fuel_left_liters.toString() : '');
        setTankStatus(entry.tank_status || 'ok');
      } else if (entry.kind === 'refill') {
        setFuelAdded(entry.fuel_added_liters !== null ? entry.fuel_added_liters.toString() : '');
        setRefillFuelLeft(entry.fuel_left_liters !== null ? entry.fuel_left_liters.toString() : '');
        setRefillCost(entry.cost !== undefined && entry.cost !== null ? entry.cost.toString() : '');
      } else if (entry.kind === 'maintenance') {
        setJobName(entry.job_name || '');
        setMaintHours(entry.engine_hours !== null ? entry.engine_hours.toString() : '');
        setMaintCost(entry.cost !== undefined && entry.cost !== null ? entry.cost.toString() : '');
        setWorkItems(entry.items ? entry.items.map((i) => i.description) : []);
      }
    }
  }, [entry]);

  if (!isOpen || !entry) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const updated: LogEntry = {
      ...entry,
      event_date: eventDate,
    };

    if (entry.kind === 'checkin') {
      const hoursNum = parseFloat(engineHours);
      const fuelNum = parseFloat(fuelLeft);

      if (isNaN(hoursNum) || hoursNum < 0) {
        setErrorMessage('Please enter a valid engine hours reading.');
        return;
      }
      if (isNaN(fuelNum) || fuelNum < 0 || fuelNum > fuelCapacity) {
        setErrorMessage(`Fuel left must be between 0 and ${fuelCapacity} liters.`);
        return;
      }

      updated.engine_hours = hoursNum;
      updated.fuel_left_liters = fuelNum;
      updated.tank_status = entry.tank_status !== null ? tankStatus : null;
    } else if (entry.kind === 'refill') {
      const addedNum = parseFloat(fuelAdded);
      const leftNum = parseFloat(refillFuelLeft);

      if (isNaN(addedNum) || addedNum <= 0) {
        setErrorMessage('Please enter a valid liters added (> 0).');
        return;
      }
      if (isNaN(leftNum) || leftNum < 0 || leftNum > fuelCapacity) {
        setErrorMessage(`Total fuel must be between 0 and ${fuelCapacity} liters.`);
        return;
      }

      const costNum = parseCostInput(refillCost);
      if (costNum !== null && (isNaN(costNum) || costNum < 0)) {
        setErrorMessage('Please enter a valid cost (>= 0).');
        return;
      }

      updated.fuel_added_liters = addedNum;
      updated.fuel_left_liters = leftNum;
      updated.cost = costNum;
    } else if (entry.kind === 'maintenance') {
      if (!jobName.trim()) {
        setErrorMessage('Please enter a job/service name.');
        return;
      }

      const hoursNum = maintHours.trim() ? parseFloat(maintHours) : null;
      if (hoursNum !== null && (isNaN(hoursNum) || hoursNum < 0)) {
        setErrorMessage('Please enter a valid engine hours reading.');
        return;
      }

      const costNum = parseCostInput(maintCost);
      if (costNum !== null && (isNaN(costNum) || costNum < 0)) {
        setErrorMessage('Please enter a valid cost (>= 0).');
        return;
      }

      updated.job_name = jobName.trim();
      updated.engine_hours = hoursNum;
      updated.cost = costNum;
      if (entry.items) {
        updated.items = workItems
          .filter((w) => w.trim().length > 0)
          .map((w, idx) => ({
            id: entry.items?.[idx]?.id || crypto.randomUUID(),
            entry_id: entry.id,
            description: w.trim(),
            sort_order: idx + 1,
            created_at: new Date().toISOString(),
          }));
      }
    }

    try {
      setIsSubmitting(true);
      await onSave(updated, receiptFile, removeReceipt);
      onClose();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update entry');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReceiptFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 8 * 1024 * 1024) {
      setErrorMessage('Receipt photo must be under 8 MB.');
      return;
    }

    setReceiptFile(file);
    setRemoveReceipt(false);
    const reader = new FileReader();
    reader.onload = () => {
      setReceiptPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleDelete = async () => {
    try {
      setIsDeleting(true);
      await onDelete(entry.id);
      onClose();
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to delete entry');
      setShowConfirmDelete(false);
    } finally {
      setIsDeleting(false);
    }
  };

  const getTitleInfo = () => {
    switch (entry.kind) {
      case 'checkin':
        return {
          title: 'Edit Check-out Log',
          icon: <Compass className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />,
        };
      case 'refill':
        return {
          title: 'Edit Fuel Refill',
          icon: <Fuel className="w-5 h-5 text-amber-500" />,
        };
      case 'pumpout':
        return {
          title: 'Edit Pump-out Log',
          icon: <Waves className="w-5 h-5 text-sky-700 dark:text-sky-400" />,
        };
      case 'maintenance':
        return {
          title: 'Edit Maintenance Record',
          icon: <Wrench className="w-5 h-5 text-indigo-500" />,
        };
    }
  };

  const { title, icon } = getTitleInfo();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="helm-panel w-full max-w-lg rounded-2xl overflow-hidden max-h-[90vh] flex flex-col text-[var(--foreground)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-[var(--card-border)]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-black/10 dark:bg-white/5 border border-[var(--card-border)]">
              {icon}
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-[var(--foreground)] tracking-tight">
                {title}
              </h2>
              <p className="text-xs text-[var(--text-muted)] font-medium">
                Make corrections or adjust values
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} noValidate className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-200 text-xs sm:text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Date Picker */}
          <div>
            <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-amber-500" />
              Log Date
            </label>
            <DatePicker
              value={eventDate}
              onChange={setEventDate}
              required
            />
          </div>

          {/* CHECK-IN FIELDS */}
          {entry.kind === 'checkin' && (
            <>
              <div>
                <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5 flex items-center gap-1.5">
                  <Gauge className="w-4 h-4 text-amber-500" />
                  Engine Hours Meter
                </label>
                <input
                  type="number"
                  step="any"
                  inputMode="decimal"
                  min="0"
                  required
                  value={engineHours}
                  onChange={(e) => setEngineHours(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] focus:border-amber-500 text-sm sm:text-base font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5 flex items-center gap-1.5">
                  <Fuel className="w-4 h-4 text-amber-500" />
                  Fuel Left in Tank (Liters)
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max={fuelCapacity}
                  required
                  value={fuelLeft}
                  onChange={(e) => setFuelLeft(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] focus:border-amber-500 text-sm sm:text-base font-mono font-bold"
                />
              </div>

              {entry.tank_status !== null && (
                <div>
                  <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5 flex items-center gap-1.5">
                    <Waves className="w-4 h-4 text-sky-500" />
                    Sanitation Tank Status
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'ok', label: 'OK' },
                      { id: 'soon', label: 'Pump Soon' },
                      { id: 'needed', label: 'Pump Needed' },
                    ].map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setTankStatus(s.id as TankStatus)}
                        className={`h-11 rounded-xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
                          tankStatus === s.id
                            ? s.id === 'needed'
                              ? 'bg-rose-100 dark:bg-rose-500/25 border-rose-400 dark:border-rose-500 text-rose-800 dark:text-rose-300 font-black'
                              : s.id === 'soon'
                              ? 'bg-amber-100 dark:bg-amber-500/25 border-amber-400 dark:border-amber-500 text-amber-800 dark:text-amber-300 font-black'
                              : 'bg-emerald-100 dark:bg-emerald-500/25 border-emerald-400 dark:border-emerald-500 text-emerald-800 dark:text-emerald-300 font-black'
                            : 'bg-[var(--input-bg)] border-[var(--input-border)] text-[var(--text-muted)]'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* REFILL FIELDS */}
          {entry.kind === 'refill' && (
            <>
              <div>
                <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5">
                  Liters Added
                </label>
                <input
                  type="number"
                  step="any"
                  inputMode="decimal"
                  min="0.1"
                  required
                  value={fuelAdded}
                  onChange={(e) => setFuelAdded(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] focus:border-amber-500 text-sm sm:text-base font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5">
                  Total Fuel Left After Refill (Liters)
                </label>
                <input
                  type="number"
                  step="any"
                  inputMode="decimal"
                  min="0"
                  max={fuelCapacity}
                  required
                  value={refillFuelLeft}
                  onChange={(e) => setRefillFuelLeft(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] focus:border-amber-500 text-sm sm:text-base font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5">
                  Refill Cost (₺ Optional)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="e.g. 3500"
                  value={refillCost}
                  onChange={(e) => setRefillCost(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] focus:border-amber-500 text-sm sm:text-base font-mono font-bold"
                />
              </div>
            </>
          )}

          {/* MAINTENANCE FIELDS */}
          {entry.kind === 'maintenance' && (
            <>
              <div>
                <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5">
                  Service / Job Name
                </label>
                <input
                  type="text"
                  required
                  value={jobName}
                  onChange={(e) => setJobName(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] focus:border-amber-500 text-sm sm:text-base font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5">
                    Engine Hours
                  </label>
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    min="0"
                    placeholder="e.g. 702.25"
                    value={maintHours}
                    onChange={(e) => setMaintHours(e.target.value)}
                    className="w-full h-12 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] focus:border-amber-500 text-sm sm:text-base font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5">
                    Cost (₺)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="e.g. 4500"
                    value={maintCost}
                    onChange={(e) => setMaintCost(e.target.value)}
                    className="w-full h-12 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] focus:border-amber-500 text-sm sm:text-base font-mono font-bold"
                  />
                </div>
              </div>

              {/* Work Items */}
              {workItems.length > 0 && (
                <div>
                  <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-1.5">
                    Work Items
                  </label>
                  <div className="space-y-2">
                    {workItems.map((item, idx) => (
                      <div key={idx} className="flex gap-2">
                        <input
                          type="text"
                          value={item}
                          onChange={(e) => {
                            const updated = [...workItems];
                            updated[idx] = e.target.value;
                            setWorkItems(updated);
                          }}
                          className="flex-1 h-10 px-3 rounded-lg bg-[var(--input-bg)] border border-[var(--input-border)] text-xs sm:text-sm text-[var(--foreground)] focus:border-amber-500"
                        />
                        <button
                          type="button"
                          onClick={() => setWorkItems(workItems.filter((_, i) => i !== idx))}
                          className="px-2.5 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 border border-rose-500/30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => setWorkItems([...workItems, ''])}
                      className="text-xs font-bold text-amber-500 hover:text-amber-400 flex items-center gap-1 mt-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add item
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* RECEIPT PHOTO (Refill & Maintenance) */}
          {(entry.kind === 'refill' || entry.kind === 'maintenance') && (
            <div>
              <label className="block text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)] mb-2 flex items-center gap-1.5">
                <Camera className="w-4 h-4 text-amber-500" />
                Receipt Photo (Optional, max 8 MB)
              </label>

              <div className="flex flex-wrap items-center gap-2.5">
                <label className="cursor-pointer min-h-[42px] px-3.5 py-2 rounded-xl bg-[var(--subcard-bg)] hover:bg-[var(--surface-card-hover)] border border-[var(--card-border)] text-xs sm:text-sm font-bold text-[var(--foreground)] flex items-center gap-2 transition-all">
                  <Camera className="w-4 h-4 text-amber-500" />
                  <span>
                    {(entry.receipt_path && !removeReceipt) || receiptFile
                      ? 'Replace Receipt'
                      : 'Scan / Upload Receipt'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleReceiptFileChange}
                  />
                </label>

                {entry.receipt_path && !removeReceipt && !receiptFile && onViewReceipt && (
                  <button
                    type="button"
                    onClick={() => onViewReceipt(entry.receipt_path!)}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs sm:text-sm font-bold text-amber-500 flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <ImageIcon className="w-4 h-4" />
                    <span>View Receipt</span>
                  </button>
                )}

                {((entry.receipt_path && !removeReceipt) || receiptFile) && (
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptFile(null);
                      setReceiptPreview(null);
                      setRemoveReceipt(true);
                    }}
                    className="text-xs font-bold text-rose-500 hover:underline px-2 py-1 cursor-pointer"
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
          )}

          {/* Action Buttons */}
          <div className="pt-4 border-t border-[var(--card-border)] space-y-3">
            {showConfirmDelete ? (
              <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 space-y-2 text-center">
                <p className="text-xs text-rose-200 font-bold">
                  Are you sure you want to delete this log entry?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowConfirmDelete(false)}
                    className="flex-1 h-9 rounded-lg bg-black/30 text-xs font-bold text-[var(--foreground)] hover:bg-black/50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={handleDelete}
                    className="flex-1 h-9 rounded-lg bg-rose-600 hover:bg-rose-700 text-xs font-black text-white flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {isDeleting ? (
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <>
                        <Trash2 className="w-3.5 h-3.5" /> Confirm Delete
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowConfirmDelete(true)}
                  className="px-3 py-2 rounded-xl border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl bg-[var(--subcard-bg)] border border-[var(--card-border)] hover:bg-[var(--surface-card-hover)] text-xs sm:text-sm font-bold text-[var(--foreground)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="helm-btn-gold px-4 py-2 rounded-xl text-[#05080e] font-black text-xs sm:text-sm flex items-center gap-1.5 active:scale-[0.98] cursor-pointer"
                  >
                    {isSubmitting ? (
                      <span className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
                        <span>Save Changes</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
