'use client';

import React, { useState, useEffect } from 'react';
import { X, Calendar, Gauge, Fuel, CheckCircle2, AlertCircle } from 'lucide-react';
import { getTodayTurkey, FUEL_CAPACITY_LITERS } from '@/lib/calculations';
import { DatePicker } from './DatePicker';

interface CheckInModalProps {
  isOpen: boolean;
  onClose: () => void;
  lastPumpoutDate?: string | null;
  latestEngineHours: number | null;
  latestFuelLeft: number | null;
  fuelCapacity?: number;
  onSave: (data: {
    eventDate: string;
    engineHours: number;
    fuelLeft: number;
  }) => Promise<void>;
}

export function CheckInModal({
  isOpen,
  onClose,
  latestEngineHours,
  latestFuelLeft,
  fuelCapacity = FUEL_CAPACITY_LITERS,
  onSave,
}: CheckInModalProps) {
  const [rideDate, setRideDate] = useState(getTodayTurkey());
  const [engineHours, setEngineHours] = useState('');
  const [fuelLeft, setFuelLeft] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setRideDate(getTodayTurkey());
      setEngineHours('');
      setFuelLeft('');
      setErrorMessage(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const hoursNum = parseFloat(engineHours);
    const fuelNum = parseFloat(fuelLeft);

    if (isNaN(hoursNum) || hoursNum < 0) {
      setErrorMessage('Please enter a valid engine hours reading');
      return;
    }

    if (isNaN(fuelNum) || fuelNum < 0 || fuelNum > fuelCapacity) {
      setErrorMessage(`Fuel left must be between 0 and ${fuelCapacity} liters`);
      return;
    }

    if (latestEngineHours !== null && hoursNum < latestEngineHours) {
      setErrorMessage(
        `Engine hours (${hoursNum}) cannot be lower than the previous reading (${latestEngineHours.toFixed(2)} h)`
      );
      return;
    }

    try {
      setIsSubmitting(true);
      await onSave({
        eventDate: rideDate,
        engineHours: hoursNum,
        fuelLeft: fuelNum,
      });
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save check-out';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/60 sm:bg-black/75 sm:backdrop-blur-md sm:flex sm:items-center sm:justify-center sm:p-4 animate-fade-in">
      <div
        className="w-full sm:max-w-xl flex-1 sm:flex-initial flex flex-col bg-[var(--modal-bg)] sm:border sm:border-[var(--modal-border)] sm:rounded-3xl sm:shadow-2xl overflow-hidden text-[var(--foreground)] sm:max-h-[92vh]"
        role="dialog"
        aria-labelledby="checkout-title"
      >
        {/* Sticky Header */}
        <div className="flex items-center justify-between px-5 sm:px-7 py-4 border-b border-[var(--card-border)] bg-[var(--header-bg)] shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]" />
              <h2 id="checkout-title" className="text-xl sm:text-2xl font-black text-[var(--foreground)]">
                Post-Ride Check Out
              </h2>
              <span className="text-[11px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-500 border border-amber-500/30">
                3 Required
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
              Log 3 readings after your ride: Date, Engine Hours & Fuel Left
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

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} noValidate className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3.5">
          {errorMessage && (
            <div className="p-4 rounded-2xl bg-rose-950/40 border border-rose-500/40 text-rose-200 text-sm flex items-start gap-2.5 shadow-md">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <span className="font-semibold leading-relaxed">{errorMessage}</span>
            </div>
          )}

          {/* Quick 3-Step Checklist Progress Pill Tracker */}
          <div className="grid grid-cols-3 gap-2 p-1.5 bg-black/15 dark:bg-white/5 rounded-2xl border border-[var(--card-border)] text-center select-none">
            <div className="py-1.5 px-1 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-1.5 bg-amber-500/20 text-amber-500 border border-amber-500/40 shadow-sm">
              <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-amber-500 text-[#05080e] text-xs sm:text-sm flex items-center justify-center font-black shrink-0">1</span>
              <span className="truncate">Date</span>
            </div>
            <div className={`py-1.5 px-1 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-1.5 ${
              engineHours ? 'bg-emerald-500/20 text-emerald-500 border border-emerald-500/40 shadow-sm' : 'text-[var(--text-muted)]'
            }`}>
              <span className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full text-xs sm:text-sm flex items-center justify-center font-black shrink-0 ${
                engineHours ? 'bg-emerald-500 text-white' : 'bg-black/20 dark:bg-white/10 text-[var(--text-muted)]'
              }`}>2</span>
              <span className="truncate">Hours</span>
            </div>
            <div className={`py-1.5 px-1 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-1.5 ${
              fuelLeft ? 'bg-emerald-500/20 text-emerald-500 border border-emerald-500/40 shadow-sm' : 'text-[var(--text-muted)]'
            }`}>
              <span className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full text-xs sm:text-sm flex items-center justify-center font-black shrink-0 ${
                fuelLeft ? 'bg-emerald-500 text-white' : 'bg-black/20 dark:bg-white/10 text-[var(--text-muted)]'
              }`}>3</span>
              <span className="truncate">Fuel</span>
            </div>
          </div>

          {/* ITEM 1: RIDE DATE */}
          <div className="helm-panel p-4 sm:p-5 rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="helm-btn-gold w-8 h-8 sm:w-9 sm:h-9 rounded-xl text-[#05080e] font-black text-base sm:text-lg flex items-center justify-center shrink-0">
                  1
                </span>
                <label className="text-sm sm:text-base font-black uppercase tracking-wider text-[var(--foreground)] flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-amber-500" />
                  Ride Date
                </label>
              </div>
              <span className="text-xs font-bold text-amber-500">
                Turkey Time
              </span>
            </div>
            <DatePicker
              value={rideDate}
              onChange={setRideDate}
              required
            />
          </div>

          {/* ITEM 2: TOTAL ENGINE HOURS */}
          <div className="helm-panel p-4 sm:p-5 rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="helm-btn-gold w-8 h-8 sm:w-9 sm:h-9 rounded-xl text-[#05080e] font-black text-base sm:text-lg flex items-center justify-center shrink-0">
                  2
                </span>
                <label className="text-sm sm:text-base font-black uppercase tracking-wider text-[var(--foreground)] flex items-center gap-1.5">
                  <Gauge className="w-4 h-4 text-amber-500" />
                  Engine Hours
                </label>
              </div>
              {latestEngineHours !== null && (
                <span className="text-xs sm:text-sm font-semibold text-[var(--text-muted)]">
                  Last: <strong className="text-[var(--foreground)] font-bold">{latestEngineHours.toFixed(2)} h</strong>
                </span>
              )}
            </div>
            <input
              type="number"
              step="any"
              inputMode="decimal"
              required
              placeholder="e.g. 750.25"
              value={engineHours}
              onChange={(e) => setEngineHours(e.target.value)}
              className="w-full h-13 sm:h-14 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500 text-lg sm:text-xl font-bold font-mono transition-all shadow-inner"
            />
          </div>

          {/* ITEM 3: FUEL LEFT */}
          <div className="helm-panel p-4 sm:p-5 rounded-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="helm-btn-gold w-8 h-8 sm:w-9 sm:h-9 rounded-xl text-[#05080e] font-black text-base sm:text-lg flex items-center justify-center shrink-0">
                  3
                </span>
                <label className="text-sm sm:text-base font-black uppercase tracking-wider text-[var(--foreground)] flex items-center gap-1.5">
                  <Fuel className="w-4 h-4 text-amber-500" />
                  Fuel Left (Liters)
                </label>
              </div>
              <span className="text-xs sm:text-sm font-semibold text-[var(--text-muted)]">
                {latestFuelLeft !== null ? (
                  <>Last: <strong className="text-[var(--foreground)] font-bold">{Math.round(latestFuelLeft)} L</strong> · Max {fuelCapacity} L</>
                ) : (
                  `Capacity: ${fuelCapacity} L`
                )}
              </span>
            </div>
            <input
              type="number"
              step="any"
              inputMode="decimal"
              min="0"
              max={fuelCapacity}
              required
              placeholder="e.g. 180"
              value={fuelLeft}
              onChange={(e) => setFuelLeft(e.target.value)}
              className="w-full h-13 sm:h-14 px-4 rounded-xl bg-[var(--input-bg)] border-2 border-[var(--input-border)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500 text-lg sm:text-xl font-bold font-mono transition-all shadow-inner"
            />
          </div>
        </form>

        {/* Action Buttons Sticky Footer */}
        <div className="p-4 sm:p-5 border-t border-[var(--card-border)] bg-[var(--header-bg)] flex gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="helm-btn-slate flex-1 h-13 sm:h-14 rounded-2xl text-[var(--foreground)] font-bold text-sm sm:text-base transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="helm-btn-gold flex-[2] h-13 sm:h-14 rounded-2xl text-[#05080e] font-black text-sm sm:text-base flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting ? (
              <span className="w-5 h-5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
            ) : (
              <>
                <CheckCircle2 className="w-5 h-5 text-[#05080e] stroke-[2.5]" />
                <span>Save Check Out</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
