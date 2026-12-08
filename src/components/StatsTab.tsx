'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Gauge, Fuel, Flame, Droplets, Wallet } from 'lucide-react';
import { LogEntry } from '@/lib/types';
import {
  FUEL_CAPACITY_LITERS,
  formatOwnerName,
  formatTurkishDate,
  getTodayTurkey,
} from '@/lib/calculations';

interface StatsTabProps {
  entries: LogEntry[];
  fuelCapacity?: number;
  boatName?: string;
}

type TimeRange = '30d' | '90d' | '1y' | 'all';

function subtractDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function formatShortDate(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function formatHourTick(val: number): string {
  return `${Math.round(val)}h`;
}

export function StatsTab({
  entries,
  fuelCapacity = FUEL_CAPACITY_LITERS,
  boatName,
}: StatsTabProps) {
  const safeCapacity = fuelCapacity > 0 ? fuelCapacity : FUEL_CAPACITY_LITERS;
  const [range, setRange] = useState<TimeRange>('all');
  const [selectedEngineId, setSelectedEngineId] = useState<string | null>(null);
  const [selectedFuelId, setSelectedFuelId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedEngineId(null);
    setSelectedFuelId(null);
  }, [boatName]);

  const today = getTodayTurkey();

  const filteredEntries = useMemo(() => {
    const sorted = [...entries].sort((a, b) => {
      if (a.event_date !== b.event_date) {
        return a.event_date.localeCompare(b.event_date);
      }
      return a.created_at.localeCompare(b.created_at);
    });

    if (range === 'all') return sorted;

    const cutoff =
      range === '30d'
        ? subtractDays(today, 30)
        : range === '90d'
        ? subtractDays(today, 90)
        : subtractDays(today, 365);

    return sorted.filter((e) => e.event_date >= cutoff);
  }, [entries, range, today]);

  const engineSeries = useMemo(
    () =>
      filteredEntries.filter(
        (e) =>
          e.engine_hours !== null &&
          (e.kind === 'checkin' || e.kind === 'maintenance')
      ),
    [filteredEntries]
  );

  const fuelSeries = useMemo(
    () =>
      filteredEntries.filter(
        (e) =>
          e.fuel_left_liters !== null &&
          (e.kind === 'checkin' || e.kind === 'refill')
      ),
    [filteredEntries]
  );

  // Summary KPIs
  const kpis = useMemo(() => {
    const firstEng = engineSeries[0]?.engine_hours ?? null;
    const lastEng =
      engineSeries.length > 0
        ? engineSeries[engineSeries.length - 1].engine_hours
        : null;
    const hoursRun =
      firstEng !== null && lastEng !== null && lastEng >= firstEng
        ? Number((lastEng - firstEng).toFixed(1))
        : null;

    const checkinCount = filteredEntries.filter((e) => e.kind === 'checkin').length;
    const refills = filteredEntries.filter((e) => e.kind === 'refill');
    const totalRefilled = refills.reduce(
      (sum, r) => sum + (Number(r.fuel_added_liters) || 0),
      0
    );

    const firstFuel = fuelSeries[0]?.fuel_left_liters ?? null;
    const lastFuel =
      fuelSeries.length > 0
        ? fuelSeries[fuelSeries.length - 1].fuel_left_liters
        : null;

    let avgBurn: number | null = null;
    if (
      hoursRun !== null &&
      hoursRun > 0 &&
      firstFuel !== null &&
      lastFuel !== null
    ) {
      // Exclude initial entry if it happened to be a refill (since firstFuel is already post-refill)
      const refillsAfterFirst = refills
        .filter((r) => r.id !== fuelSeries[0]?.id)
        .reduce((sum, r) => sum + (Number(r.fuel_added_liters) || 0), 0);
      const consumed = firstFuel + refillsAfterFirst - lastFuel;
      if (consumed > 0) {
        avgBurn = Number((consumed / hoursRun).toFixed(1));
      }
    }

    const totalCost = filteredEntries.reduce(
      (sum, e) => sum + (e.cost ? Number(e.cost) : 0),
      0
    );

    return {
      hoursRun,
      checkinCount,
      avgBurn,
      totalRefilled: Math.round(totalRefilled),
      refillCount: refills.length,
      totalCost: totalCost > 0 ? Math.round(totalCost) : null,
    };
  }, [filteredEntries, engineSeries, fuelSeries]);

  // SVG Layout Constants
  const W = 360;
  const H = 190;
  const padL = 42;
  const padR = 14;
  const padT = 16;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  // Engine Hours Chart Geometry
  const engineChart = useMemo(() => {
    if (engineSeries.length === 0) return null;
    const values = engineSeries.map((e) => Number(e.engine_hours));
    const rawMin = Math.min(...values);
    const rawMax = Math.max(...values);
    const span = Math.max(10, rawMax - rawMin);
    const minY = Math.max(0, Math.floor((rawMin - span * 0.1) / 5) * 5);
    const maxY = Math.ceil((rawMax + span * 0.12) / 5) * 5;
    const rangeY = Math.max(1, maxY - minY);

    const points = engineSeries.map((entry, idx) => {
      const x =
        engineSeries.length === 1
          ? padL + plotW / 2
          : padL + (idx / (engineSeries.length - 1)) * plotW;
      const y =
        padT + plotH - ((Number(entry.engine_hours) - minY) / rangeY) * plotH;
      const prevHours = idx > 0 ? Number(engineSeries[idx - 1].engine_hours) : null;
      const delta =
        prevHours !== null
          ? Number((Number(entry.engine_hours) - prevHours).toFixed(1))
          : null;
      return { entry, x, y, delta };
    });

    const linePath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const areaPath =
      points.length >= 2
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : '';

    const yTicks = [minY, minY + rangeY / 2, maxY];
    const midIdx = Math.floor((engineSeries.length - 1) / 2);

    return { points, linePath, areaPath, yTicks, midIdx };
  }, [engineSeries, plotW, plotH]);

  const activeEnginePoint = useMemo(() => {
    if (!engineChart || engineChart.points.length === 0) return null;
    return (
      engineChart.points.find((p) => p.entry.id === selectedEngineId) ??
      engineChart.points[engineChart.points.length - 1]
    );
  }, [engineChart, selectedEngineId]);

  // Fuel Left Chart Geometry
  const fuelChart = useMemo(() => {
    if (fuelSeries.length === 0) return null;
    const minY = 0;
    const maxY = Math.max(
      safeCapacity,
      ...fuelSeries.map((e) => Number(e.fuel_left_liters))
    );
    const reserveVal = Math.round(safeCapacity * 0.2);
    const reserveY = padT + plotH - ((reserveVal - minY) / maxY) * plotH;

    const points = fuelSeries.map((entry, idx) => {
      const val = Number(entry.fuel_left_liters);
      const x =
        fuelSeries.length === 1
          ? padL + plotW / 2
          : padL + (idx / (fuelSeries.length - 1)) * plotW;
      const y = padT + plotH - ((val - minY) / maxY) * plotH;
      const isLow = val <= safeCapacity * 0.2;
      return { entry, val, x, y, isLow };
    });

    const linePath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const areaPath =
      points.length >= 2
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : '';

    const yTicks = [0, Math.round(maxY / 2), Math.round(maxY)];
    const midIdx = Math.floor((fuelSeries.length - 1) / 2);

    return { points, linePath, areaPath, yTicks, midIdx, reserveVal, reserveY };
  }, [fuelSeries, safeCapacity, plotW, plotH]);

  const activeFuelPoint = useMemo(() => {
    if (!fuelChart || fuelChart.points.length === 0) return null;
    return (
      fuelChart.points.find((p) => p.entry.id === selectedFuelId) ??
      fuelChart.points[fuelChart.points.length - 1]
    );
  }, [fuelChart, selectedFuelId]);

  return (
    <div className="space-y-4 pb-20">
      {/* Header + Timeframe Toggle */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-500 border border-amber-500/30 shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-[var(--foreground)] tracking-tight">
                {boatName ? `${boatName} Stats` : 'Vessel Stats'}
              </h2>
              <p className="text-xs text-[var(--text-muted)] font-medium">
                Engine hours, fuel level & key events over time
              </p>
            </div>
          </div>
        </div>

        {/* Timeframe Segmented Pill */}
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-black/10 dark:bg-white/5 border border-[var(--card-border)]">
          {(
            [
              { id: '30d', label: '30D' },
              { id: '90d', label: '90D' },
              { id: '1y', label: '1Y' },
              { id: 'all', label: 'All' },
            ] as { id: TimeRange; label: string }[]
          ).map((item) => {
            const active = range === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setRange(item.id);
                  setSelectedEngineId(null);
                  setSelectedFuelId(null);
                }}
                className={`py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                  active
                    ? 'helm-btn-gold text-[#05080e]'
                    : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Summary Grid */}
      <section className="grid grid-cols-2 gap-2.5" aria-label="Telemetry Summary">
        <div className="helm-panel rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <Gauge className="w-3.5 h-3.5 text-amber-500" />
            <span>Hours Run</span>
          </div>
          <div className="text-xl font-black font-mono text-[var(--foreground)] mt-1">
            {kpis.hoursRun !== null ? `+${kpis.hoursRun} h` : '—'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5">
            {kpis.checkinCount} check-out{kpis.checkinCount === 1 ? '' : 's'}
          </div>
        </div>

        <div className="helm-panel rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <Flame className="w-3.5 h-3.5 text-orange-400" />
            <span>Avg Burn</span>
          </div>
          <div className="text-xl font-black font-mono text-[var(--foreground)] mt-1">
            {kpis.avgBurn !== null ? `${kpis.avgBurn} L/h` : '—'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5">
            Estimated rate
          </div>
        </div>

        <div className="helm-panel rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <Droplets className="w-3.5 h-3.5 text-emerald-500" />
            <span>Fuel Refilled</span>
          </div>
          <div className="text-xl font-black font-mono text-[var(--foreground)] mt-1">
            {kpis.totalRefilled > 0 ? `${kpis.totalRefilled} L` : '—'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5">
            {kpis.refillCount} refill{kpis.refillCount === 1 ? '' : 's'}
          </div>
        </div>

        <div className="helm-panel rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <Wallet className="w-3.5 h-3.5 text-amber-500" />
            <span>Logged Spend</span>
          </div>
          <div className="text-xl font-black font-mono text-amber-500 mt-1">
            {kpis.totalCost !== null
              ? `₺${kpis.totalCost.toLocaleString('tr-TR')}`
              : '—'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5">
            Fuel & service
          </div>
        </div>
      </section>

      {/* CHART 1: ENGINE HOURS OVER TIME */}
      <section className="helm-panel rounded-2xl p-4 space-y-3" aria-label="Engine Hours Over Time">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-amber-500" />
            <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[var(--foreground)]">
              Engine Hours Over Time
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-[var(--text-muted)]">
            {engineSeries.length} reading{engineSeries.length === 1 ? '' : 's'}
          </span>
        </div>

        {activeEnginePoint && (
          <div className="rounded-xl px-3 py-2 bg-black/15 dark:bg-white/5 border border-[var(--card-border)] flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="font-bold text-[var(--foreground)] truncate">
                {formatTurkishDate(activeEnginePoint.entry.event_date)} ·{' '}
                {activeEnginePoint.entry.kind === 'maintenance'
                  ? activeEnginePoint.entry.job_name || 'Service'
                  : 'Check Out'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] truncate">
                {formatOwnerName(
                  activeEnginePoint.entry.author_name ||
                    activeEnginePoint.entry.author_email
                )}
                {activeEnginePoint.delta !== null && activeEnginePoint.delta >= 0
                  ? ` · +${activeEnginePoint.delta} h trip`
                  : ''}
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="text-base font-black font-mono text-amber-500">
                {Number(activeEnginePoint.entry.engine_hours).toFixed(1)} h
              </span>
            </div>
          </div>
        )}

        {!engineChart || engineSeries.length < 2 ? (
          <div className="py-8 text-center text-xs text-[var(--text-muted)] font-medium">
            {engineSeries.length === 1
              ? `1 reading recorded (${Number(engineSeries[0].engine_hours).toFixed(1)} h). Log another check-out to plot trend.`
              : 'No engine hour readings recorded in this period.'}
          </div>
        ) : (
          <div className="w-full">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-auto overflow-visible select-none"
              role="img"
              aria-label="Engine hours line chart"
            >
              <defs>
                <linearGradient id="engineAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* Horizontal Gridlines */}
              {engineChart.yTicks.map((tick, idx) => {
                const minT = engineChart.yTicks[0];
                const maxT = engineChart.yTicks[engineChart.yTicks.length - 1];
                const y =
                  padT +
                  plotH -
                  ((tick - minT) / Math.max(1, maxT - minT)) * plotH;
                return (
                  <g key={idx}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={padL + plotW}
                      y2={y}
                      stroke="currentColor"
                      strokeOpacity="0.14"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padL - 6}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-[var(--text-muted)] text-[10px] font-mono font-semibold"
                    >
                      {formatHourTick(tick)}
                    </text>
                  </g>
                );
              })}

              {/* Area & Line */}
              <path d={engineChart.areaPath} fill="url(#engineAreaGrad)" />
              <path
                d={engineChart.linePath}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* X-Axis Labels */}
              {[0, engineChart.midIdx, engineChart.points.length - 1]
                .filter((v, i, arr) => arr.indexOf(v) === i)
                .map((idx) => {
                  const pt = engineChart.points[idx];
                  const anchor =
                    idx === 0
                      ? 'start'
                      : idx === engineChart.points.length - 1
                      ? 'end'
                      : 'middle';
                  return (
                    <text
                      key={pt.entry.id}
                      x={pt.x}
                      y={H - 6}
                      textAnchor={anchor}
                      className="fill-[var(--text-muted)] text-[10px] font-semibold"
                    >
                      {formatShortDate(pt.entry.event_date)}
                    </text>
                  );
                })}

              {/* Interactive Data Points */}
              {engineChart.points.map((pt) => {
                const isSelected = activeEnginePoint?.entry.id === pt.entry.id;
                const isMaint = pt.entry.kind === 'maintenance';
                return (
                  <g
                    key={pt.entry.id}
                    onClick={() => setSelectedEngineId(pt.entry.id)}
                    className="cursor-pointer"
                  >
                    <circle cx={pt.x} cy={pt.y} r="10" fill="transparent" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 5.5 : isMaint ? 4 : 3}
                      fill={isMaint ? '#818cf8' : '#f59e0b'}
                      stroke={isSelected ? '#ffffff' : '#080E1E'}
                      strokeWidth={isSelected ? 2 : 1.5}
                    />
                  </g>
                );
              })}
            </svg>

            <div className="flex items-center justify-center gap-4 pt-1 text-[11px] font-semibold text-[var(--text-muted)]">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                Check Out
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-400" />
                Service
              </span>
            </div>
          </div>
        )}
      </section>

      {/* CHART 2: FUEL LEFT OVER TIME */}
      <section className="helm-panel rounded-2xl p-4 space-y-3" aria-label="Fuel Left Over Time">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Fuel className="w-4 h-4 text-emerald-500" />
            <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[var(--foreground)]">
              Fuel Left Over Time
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-[var(--text-muted)]">
            {fuelSeries.length} reading{fuelSeries.length === 1 ? '' : 's'}
          </span>
        </div>

        {activeFuelPoint && (
          <div className="rounded-xl px-3 py-2 bg-black/15 dark:bg-white/5 border border-[var(--card-border)] flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="font-bold text-[var(--foreground)] truncate">
                {formatTurkishDate(activeFuelPoint.entry.event_date)} ·{' '}
                {activeFuelPoint.entry.kind === 'refill'
                  ? `Refill +${Math.round(Number(activeFuelPoint.entry.fuel_added_liters || 0))} L`
                  : 'Check Out'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] truncate">
                {formatOwnerName(
                  activeFuelPoint.entry.author_name ||
                    activeFuelPoint.entry.author_email
                )}
                {activeFuelPoint.entry.cost
                  ? ` · ₺${Number(activeFuelPoint.entry.cost).toLocaleString('tr-TR')}`
                  : ''}
              </div>
            </div>
            <div className="text-right shrink-0">
              <span
                className={`text-base font-black font-mono ${
                  activeFuelPoint.isLow
                    ? 'text-rose-400'
                    : activeFuelPoint.entry.kind === 'refill'
                    ? 'text-emerald-400'
                    : 'text-amber-500'
                }`}
              >
                {Math.round(activeFuelPoint.val)} L
              </span>
              <div className="text-[10px] font-bold text-[var(--text-muted)]">
                {Math.round((activeFuelPoint.val / safeCapacity) * 100)}% of{' '}
                {safeCapacity} L
              </div>
            </div>
          </div>
        )}

        {!fuelChart || fuelSeries.length < 2 ? (
          <div className="py-8 text-center text-xs text-[var(--text-muted)] font-medium">
            {fuelSeries.length === 1
              ? `1 reading recorded (${Math.round(Number(fuelSeries[0].fuel_left_liters))} L). Log another check-out or refill to plot trend.`
              : 'No fuel readings recorded in this period.'}
          </div>
        ) : (
          <div className="w-full">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-auto overflow-visible select-none"
              role="img"
              aria-label="Fuel level line chart"
            >
              <defs>
                <linearGradient id="fuelAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* Horizontal Gridlines */}
              {fuelChart.yTicks.map((tick, idx) => {
                const maxT = fuelChart.yTicks[fuelChart.yTicks.length - 1];
                const y = padT + plotH - (tick / Math.max(1, maxT)) * plotH;
                return (
                  <g key={idx}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={padL + plotW}
                      y2={y}
                      stroke="currentColor"
                      strokeOpacity="0.14"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padL - 6}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-[var(--text-muted)] text-[10px] font-mono font-semibold"
                    >
                      {tick}L
                    </text>
                  </g>
                );
              })}

              {/* 20% Reserve Reference Line */}
              <line
                x1={padL}
                y1={fuelChart.reserveY}
                x2={padL + plotW}
                y2={fuelChart.reserveY}
                stroke="#ef4444"
                strokeOpacity="0.55"
                strokeWidth="1.2"
                strokeDasharray="4 4"
              />

              {/* Area & Line */}
              <path d={fuelChart.areaPath} fill="url(#fuelAreaGrad)" />
              <path
                d={fuelChart.linePath}
                fill="none"
                stroke="#10b981"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {/* X-Axis Labels */}
              {[0, fuelChart.midIdx, fuelChart.points.length - 1]
                .filter((v, i, arr) => arr.indexOf(v) === i)
                .map((idx) => {
                  const pt = fuelChart.points[idx];
                  const anchor =
                    idx === 0
                      ? 'start'
                      : idx === fuelChart.points.length - 1
                      ? 'end'
                      : 'middle';
                  return (
                    <text
                      key={pt.entry.id}
                      x={pt.x}
                      y={H - 6}
                      textAnchor={anchor}
                      className="fill-[var(--text-muted)] text-[10px] font-semibold"
                    >
                      {formatShortDate(pt.entry.event_date)}
                    </text>
                  );
                })}

              {/* Interactive Data Points */}
              {fuelChart.points.map((pt) => {
                const isSelected = activeFuelPoint?.entry.id === pt.entry.id;
                const isRefill = pt.entry.kind === 'refill';
                const fill = pt.isLow
                  ? '#ef4444'
                  : isRefill
                  ? '#10b981'
                  : '#f59e0b';
                return (
                  <g
                    key={pt.entry.id}
                    onClick={() => setSelectedFuelId(pt.entry.id)}
                    className="cursor-pointer"
                  >
                    <circle cx={pt.x} cy={pt.y} r="10" fill="transparent" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 5.5 : isRefill ? 4 : 3}
                      fill={fill}
                      stroke={isSelected ? '#ffffff' : '#080E1E'}
                      strokeWidth={isSelected ? 2 : 1.5}
                    />
                  </g>
                );
              })}
            </svg>

            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-1 text-[11px] font-semibold text-[var(--text-muted)]">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                Refill
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                Check Out
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 border-t-2 border-dashed border-rose-500" />
                20% Reserve ({fuelChart.reserveVal} L)
              </span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
