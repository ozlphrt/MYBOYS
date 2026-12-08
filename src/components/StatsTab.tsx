'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Gauge,
  Fuel,
  Flame,
  Droplets,
  Wallet,
  Trophy,
  Wrench,
  Users,
  CalendarRange,
  PieChart,
} from 'lucide-react';
import { LogEntry, LogEntryKind } from '@/lib/types';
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
type MonthlyMetric = 'hours' | 'fuel' | 'spend';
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

function formatMonthLabel(monthKey: string, includeYear: boolean): string {
  const d = new Date(`${monthKey}-01T12:00:00Z`);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    ...(includeYear ? { year: '2-digit' as const } : {}),
    timeZone: 'UTC',
  });
}

function formatMonthLong(monthKey: string): string {
  const d = new Date(`${monthKey}-01T12:00:00Z`);
  return d.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatHourTick(val: number, rangeY: number): string {
  if (rangeY < 5) return `${val.toFixed(1)}h`;
  return `${Math.round(val)}h`;
}

function daysBetween(dateA: string, dateB: string): number {
  const msA = new Date(`${dateA}T12:00:00Z`).getTime();
  const msB = new Date(`${dateB}T12:00:00Z`).getTime();
  return Math.max(0, Math.round((msB - msA) / (1000 * 60 * 60 * 24)));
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
  const [monthlyMetric, setMonthlyMetric] = useState<MonthlyMetric>('hours');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);

  useEffect(() => {
    setSelectedEngineId(null);
    setSelectedFuelId(null);
    setSelectedMonthKey(null);
  }, [boatName]);

  const today = getTodayTurkey();

  // Chronologically sorted full history (used for accurate initial trip deltas across range boundaries)
  const sortedAll = useMemo(
    () =>
      [...entries].sort((a, b) => {
        if (a.event_date !== b.event_date) {
          return a.event_date.localeCompare(b.event_date);
        }
        return a.created_at.localeCompare(b.created_at);
      }),
    [entries]
  );

  // Map each engine-hour entry ID to its delta vs previous chronological reading
  const tripDeltaById = useMemo(() => {
    const map = new Map<string, number>();
    const allEngineEntries = sortedAll.filter(
      (e) =>
        e.engine_hours !== null &&
        (e.kind === 'checkin' || e.kind === 'maintenance')
    );
    for (let i = 1; i < allEngineEntries.length; i++) {
      const prev = Number(allEngineEntries[i - 1].engine_hours);
      const curr = Number(allEngineEntries[i].engine_hours);
      const diff = curr - prev;
      if (diff >= 0) {
        map.set(allEngineEntries[i].id, Number(diff.toFixed(2)));
      }
    }
    return map;
  }, [sortedAll]);

  const filteredEntries = useMemo(() => {
    if (range === 'all') return sortedAll;

    const cutoff =
      range === '30d'
        ? subtractDays(today, 30)
        : range === '90d'
        ? subtractDays(today, 90)
        : subtractDays(today, 365);

    return sortedAll.filter((e) => e.event_date >= cutoff);
  }, [sortedAll, range, today]);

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

  // Summary KPIs & Analytics
  const analytics = useMemo(() => {
    const firstEng = engineSeries[0]?.engine_hours ?? null;
    const lastEng =
      engineSeries.length > 0
        ? engineSeries[engineSeries.length - 1].engine_hours
        : null;
    let hoursRun: number | null = null;
    if (firstEng !== null && lastEng !== null && lastEng >= firstEng) {
      hoursRun = Number((Number(lastEng) - Number(firstEng)).toFixed(2));
    }
    if ((hoursRun === null || hoursRun === 0) && engineSeries.length === 1) {
      const singleDelta = tripDeltaById.get(engineSeries[0].id);
      if (singleDelta !== undefined && singleDelta > 0) {
        hoursRun = singleDelta;
      }
    }

    const checkins = filteredEntries.filter((e) => e.kind === 'checkin');
    const refills = filteredEntries.filter((e) => e.kind === 'refill');
    const pumpouts = filteredEntries.filter((e) => e.kind === 'pumpout');
    const services = filteredEntries.filter(
      (e) => getDisplayKind(e) === 'maintenance'
    );
    const tasks = filteredEntries.filter((e) => getDisplayKind(e) === 'task');

    // Trip deltas (check-ins with known prior engine reading)
    const tripDeltas = checkins
      .map((entry) => ({
        entry,
        delta: tripDeltaById.get(entry.id) ?? null,
      }))
      .filter(
        (item): item is { entry: LogEntry; delta: number } =>
          item.delta !== null && item.delta > 0
      );

    const sumTripHours = tripDeltas.reduce((sum, t) => sum + t.delta, 0);
    const avgTripHours =
      tripDeltas.length > 0
        ? Number((sumTripHours / tripDeltas.length).toFixed(2))
        : null;

    const longestTrip =
      tripDeltas.length > 0
        ? tripDeltas.reduce((best, cur) =>
            cur.delta > best.delta ? cur : best
          )
        : null;

    // Fuel totals & unit price
    const totalRefilled = refills.reduce(
      (sum, r) => sum + (Number(r.fuel_added_liters) || 0),
      0
    );
    let pricedRefillLiters = 0;
    let pricedRefillCost = 0;
    let fuelSpend = 0;
    for (const r of refills) {
      const c = r.cost ? Number(r.cost) : 0;
      const l = r.fuel_added_liters ? Number(r.fuel_added_liters) : 0;
      if (c > 0) {
        fuelSpend += c;
        if (l > 0) {
          pricedRefillCost += c;
          pricedRefillLiters += l;
        }
      }
    }
    const avgFuelPrice =
      pricedRefillLiters > 0
        ? Number((pricedRefillCost / pricedRefillLiters).toFixed(2))
        : null;

    const serviceSpend = [...services, ...tasks].reduce(
      (sum, e) => sum + (e.cost ? Number(e.cost) : 0),
      0
    );
    const totalCost = filteredEntries.reduce(
      (sum, e) => sum + (e.cost ? Number(e.cost) : 0),
      0
    );

    // Fuel burn & range estimate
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
      const refillsAfterFirst = refills
        .filter((r) => r.id !== fuelSeries[0]?.id)
        .reduce((sum, r) => sum + (Number(r.fuel_added_liters) || 0), 0);
      const consumed = Number(firstFuel) + refillsAfterFirst - Number(lastFuel);
      if (consumed > 0) {
        avgBurn = Number((consumed / hoursRun).toFixed(1));
      }
    }

    const latestFuelReading =
      sortedAll
        .slice()
        .reverse()
        .find((e) => e.fuel_left_liters !== null)?.fuel_left_liters ?? null;
    const estRangeHours =
      avgBurn !== null && avgBurn > 0 && latestFuelReading !== null
        ? Number((Number(latestFuelReading) / avgBurn).toFixed(1))
        : null;

    const costPerHour =
      hoursRun !== null && hoursRun > 0 && totalCost > 0
        ? Math.round(totalCost / hoursRun)
        : null;

    // Cadence intervals
    let avgDaysBetweenTrips: number | null = null;
    if (checkins.length >= 2) {
      const spanDays = daysBetween(
        checkins[0].event_date,
        checkins[checkins.length - 1].event_date
      );
      avgDaysBetweenTrips = Math.max(
        1,
        Math.round(spanDays / (checkins.length - 1))
      );
    }

    let avgPumpoutDays: number | null = null;
    if (pumpouts.length >= 2) {
      const spanDays = daysBetween(
        pumpouts[0].event_date,
        pumpouts[pumpouts.length - 1].event_date
      );
      avgPumpoutDays = Math.max(
        1,
        Math.round(spanDays / (pumpouts.length - 1))
      );
    }

    const careTotal = pumpouts.length + services.length + tasks.length;

    return {
      hoursRun,
      checkinCount: checkins.length,
      avgTripHours,
      longestTrip,
      avgBurn,
      estRangeHours,
      totalRefilled: Math.round(totalRefilled),
      refillCount: refills.length,
      avgFuelPrice,
      fuelSpend: Math.round(fuelSpend),
      serviceSpend: Math.round(serviceSpend),
      totalCost: totalCost > 0 ? Math.round(totalCost) : null,
      costPerHour,
      pumpoutCount: pumpouts.length,
      serviceCount: services.length,
      taskCount: tasks.length,
      careTotal,
      avgDaysBetweenTrips,
      avgPumpoutDays,
    };
  }, [filteredEntries, engineSeries, fuelSeries, tripDeltaById, sortedAll]);

  // Monthly Activity Aggregation
  const monthlySeries = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        hours: number;
        trips: number;
        fuel: number;
        spend: number;
      }
    >();

    for (const entry of filteredEntries) {
      const key = entry.event_date.slice(0, 7);
      const bucket = map.get(key) ?? {
        key,
        hours: 0,
        trips: 0,
        fuel: 0,
        spend: 0,
      };

      if (entry.kind === 'checkin') {
        bucket.trips += 1;
        const delta = tripDeltaById.get(entry.id);
        if (delta !== undefined && delta > 0) {
          bucket.hours = Number((bucket.hours + delta).toFixed(2));
        }
      }
      if (entry.kind === 'refill' && entry.fuel_added_liters) {
        bucket.fuel += Number(entry.fuel_added_liters);
      }
      if (entry.cost) {
        bucket.spend += Number(entry.cost);
      }
      map.set(key, bucket);
    }

    const list = Array.from(map.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(-12);

    const distinctYears = new Set(list.map((m) => m.key.slice(0, 4)));
    return {
      items: list.map((m) => ({
        ...m,
        fuel: Math.round(m.fuel),
        spend: Math.round(m.spend),
      })),
      multiYear: distinctYears.size > 1,
    };
  }, [filteredEntries, tripDeltaById]);

  const activeMonth = useMemo(() => {
    if (monthlySeries.items.length === 0) return null;
    return (
      monthlySeries.items.find((m) => m.key === selectedMonthKey) ??
      monthlySeries.items[monthlySeries.items.length - 1]
    );
  }, [monthlySeries, selectedMonthKey]);

  // Co-Owner / Crew Activity Breakdown
  const ownerBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        hours: number;
        trips: number;
        fuel: number;
        spend: number;
        care: number;
        totalEntries: number;
      }
    >();

    for (const entry of filteredEntries) {
      const name =
        formatOwnerName(entry.author_name || entry.author_email) || 'Crew';
      const bucket = map.get(name) ?? {
        name,
        hours: 0,
        trips: 0,
        fuel: 0,
        spend: 0,
        care: 0,
        totalEntries: 0,
      };
      bucket.totalEntries += 1;

      if (entry.kind === 'checkin') {
        bucket.trips += 1;
        const delta = tripDeltaById.get(entry.id);
        if (delta !== undefined && delta > 0) {
          bucket.hours = Number((bucket.hours + delta).toFixed(2));
        }
      } else if (entry.kind === 'refill') {
        bucket.fuel += Number(entry.fuel_added_liters) || 0;
      } else {
        bucket.care += 1;
      }

      if (entry.cost) {
        bucket.spend += Number(entry.cost);
      }

      map.set(name, bucket);
    }

    const list = Array.from(map.values())
      .map((item) => ({
        ...item,
        fuel: Math.round(item.fuel),
        spend: Math.round(item.spend),
      }))
      .sort((a, b) => {
        if (b.hours !== a.hours) return b.hours - a.hours;
        return b.totalEntries - a.totalEntries;
      });

    const totalOwnerHours = list.reduce((s, i) => s + i.hours, 0);
    const totalOwnerEntries = list.reduce((s, i) => s + i.totalEntries, 0);

    return list.map((item) => ({
      ...item,
      sharePercent:
        totalOwnerHours > 0
          ? Math.round((item.hours / totalOwnerHours) * 100)
          : totalOwnerEntries > 0
          ? Math.round((item.totalEntries / totalOwnerEntries) * 100)
          : 0,
    }));
  }, [filteredEntries, tripDeltaById]);

  // SVG Layout Constants
  const W = 360;
  const H = 190;
  const padL = 44;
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
    const span = Math.max(4, rawMax - rawMin);
    const step = span <= 10 ? 2 : 5;
    const minY = Math.max(0, Math.floor((rawMin - span * 0.1) / step) * step);
    const maxY = Math.ceil((rawMax + span * 0.12) / step) * step;
    const rangeY = Math.max(1, maxY - minY);

    const points = engineSeries.map((entry, idx) => {
      const x =
        engineSeries.length === 1
          ? padL + plotW / 2
          : padL + (idx / (engineSeries.length - 1)) * plotW;
      const y =
        padT + plotH - ((Number(entry.engine_hours) - minY) / rangeY) * plotH;
      const delta = tripDeltaById.get(entry.id) ?? null;
      return { entry, x, y, delta };
    });

    const linePath = points
      .map(
        (p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`
      )
      .join(' ');
    const areaPath =
      points.length >= 2
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : '';

    const yTicks = [minY, minY + rangeY / 2, maxY];
    const midIdx = Math.floor((engineSeries.length - 1) / 2);

    return { points, linePath, areaPath, yTicks, midIdx, rangeY };
  }, [engineSeries, tripDeltaById, plotW, plotH]);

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
      .map(
        (p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`
      )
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

  const monthlyMax = useMemo(() => {
    if (monthlySeries.items.length === 0) return 1;
    const vals = monthlySeries.items.map((m) =>
      monthlyMetric === 'hours'
        ? m.hours
        : monthlyMetric === 'fuel'
        ? m.fuel
        : m.spend
    );
    return Math.max(1, ...vals);
  }, [monthlySeries, monthlyMetric]);

  const totalActivityCount =
    analytics.checkinCount +
    analytics.refillCount +
    analytics.pumpoutCount +
    analytics.serviceCount +
    analytics.taskCount;

  return (
    <div className="space-y-4 pb-4">
      {/* Header + Timeframe Toggle */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-500 border border-amber-500/30 shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xl sm:text-2xl font-black text-[var(--foreground)] tracking-tight truncate">
                {boatName ? `${boatName} Stats` : 'Vessel Stats'}
              </h2>
              <p className="text-xs text-[var(--text-muted)] font-medium">
                Engine hours, fuel analytics, crew & spend breakdown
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
                  setSelectedMonthKey(null);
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

      {/* 6-Tile KPI Summary Grid */}
      <section className="grid grid-cols-2 gap-2.5" aria-label="Telemetry Summary">
        {/* 1. Hours Run */}
        <div className="helm-panel rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <Gauge className="w-3.5 h-3.5 text-emerald-500" />
            <span>Hours Run</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-[var(--foreground)] mt-1">
            {analytics.hoursRun !== null
              ? `+${analytics.hoursRun.toFixed(2)} h`
              : '—'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5 truncate">
            {analytics.checkinCount} check-out
            {analytics.checkinCount === 1 ? '' : 's'}
            {analytics.avgTripHours !== null
              ? ` · avg ${analytics.avgTripHours.toFixed(2)} h`
              : ''}
          </div>
        </div>

        {/* 2. Avg Burn */}
        <div className="helm-panel rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <Flame className="w-3.5 h-3.5 text-orange-400" />
            <span>Avg Burn</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-[var(--foreground)] mt-1">
            {analytics.avgBurn !== null ? `${analytics.avgBurn} L/h` : '—'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5 truncate">
            {analytics.estRangeHours !== null
              ? `~${analytics.estRangeHours.toFixed(1)} h est. range`
              : 'Estimated rate'}
          </div>
        </div>

        {/* 3. Fuel Refilled */}
        <div className="helm-panel rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <Droplets className="w-3.5 h-3.5 text-amber-500" />
            <span>Fuel Refilled</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-[var(--foreground)] mt-1">
            {analytics.totalRefilled > 0
              ? `${analytics.totalRefilled} L`
              : '—'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5 truncate">
            {analytics.refillCount} refill
            {analytics.refillCount === 1 ? '' : 's'}
            {analytics.avgFuelPrice !== null
              ? ` · ₺${analytics.avgFuelPrice.toFixed(1)}/L`
              : ''}
          </div>
        </div>

        {/* 4. Logged Spend */}
        <div className="helm-panel rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <Wallet className="w-3.5 h-3.5 text-violet-400" />
            <span>Logged Spend</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-amber-500 mt-1">
            {analytics.totalCost !== null
              ? `₺${analytics.totalCost.toLocaleString('tr-TR')}`
              : '—'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5 truncate">
            {analytics.costPerHour !== null
              ? `₺${analytics.costPerHour.toLocaleString('tr-TR')}/h`
              : 'Fuel & service'}
          </div>
        </div>

        {/* 5. Longest Trip */}
        <div className="helm-panel rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            <span>Longest Trip</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-[var(--foreground)] mt-1">
            {analytics.longestTrip !== null
              ? `${analytics.longestTrip.delta.toFixed(2)} h`
              : '—'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5 truncate">
            {analytics.longestTrip !== null
              ? `${formatShortDate(analytics.longestTrip.entry.event_date)} · ${
                  formatOwnerName(
                    analytics.longestTrip.entry.author_name ||
                      analytics.longestTrip.entry.author_email
                  ) || 'Crew'
                }`
              : 'Needs 2+ readings'}
          </div>
        </div>

        {/* 6. Care & Tasks */}
        <div className="helm-panel rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <Wrench className="w-3.5 h-3.5 text-sky-400" />
            <span>Care & Tasks</span>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-[var(--foreground)] mt-1">
            {analytics.careTotal > 0 ? analytics.careTotal : '—'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5 truncate">
            {analytics.avgPumpoutDays !== null
              ? `Pump-out ~${analytics.avgPumpoutDays}d · ${analytics.serviceCount}s · ${analytics.taskCount}t`
              : `${analytics.pumpoutCount}p · ${analytics.serviceCount}s · ${analytics.taskCount}t`}
          </div>
        </div>
      </section>

      {/* CHART 1: ENGINE HOURS OVER TIME */}
      <section
        className="helm-panel rounded-2xl p-4 space-y-3"
        aria-label="Engine Hours Over Time"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-emerald-500" />
            <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[var(--foreground)]">
              Engine Hours Over Time
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {analytics.hoursRun !== null && (
              <span className="text-[10px] font-black font-mono px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                +{analytics.hoursRun.toFixed(2)} h
              </span>
            )}
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">
              {engineSeries.length} reading{engineSeries.length === 1 ? '' : 's'}
            </span>
          </div>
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
                  ? ` · +${activeEnginePoint.delta.toFixed(2)} h trip`
                  : ''}
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="text-base font-black font-mono text-emerald-500">
                {Number(activeEnginePoint.entry.engine_hours).toFixed(2)} h
              </span>
            </div>
          </div>
        )}

        {!engineChart || engineSeries.length < 2 ? (
          <div className="py-8 text-center text-xs text-[var(--text-muted)] font-medium">
            {engineSeries.length === 1
              ? `1 reading recorded (${Number(engineSeries[0].engine_hours).toFixed(2)} h). Log another check-out to plot trend.`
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
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
                </linearGradient>
              </defs>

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
                      {formatHourTick(tick, engineChart.rangeY)}
                    </text>
                  </g>
                );
              })}

              <path d={engineChart.areaPath} fill="url(#engineAreaGrad)" />
              <path
                d={engineChart.linePath}
                fill="none"
                stroke="#10b981"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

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
                      r={isSelected ? 5.5 : isMaint ? 4 : 3.2}
                      fill={isMaint ? '#8b5cf6' : '#10b981'}
                      stroke={isSelected ? '#ffffff' : '#080E1E'}
                      strokeWidth={isSelected ? 2 : 1.5}
                    />
                  </g>
                );
              })}
            </svg>

            <div className="flex items-center justify-center gap-4 pt-1 text-[11px] font-semibold text-[var(--text-muted)]">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                Check-out
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-violet-500" />
                Service
              </span>
            </div>
          </div>
        )}
      </section>

      {/* CHART 2: FUEL LEFT OVER TIME */}
      <section
        className="helm-panel rounded-2xl p-4 space-y-3"
        aria-label="Fuel Left Over Time"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Fuel className="w-4 h-4 text-amber-500" />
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
                  : 'Check-out'}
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
                    ? 'text-amber-500'
                    : 'text-emerald-400'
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
                  <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.30" />
                  <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.02" />
                </linearGradient>
              </defs>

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

              <line
                x1={padL}
                y1={fuelChart.reserveY}
                x2={padL + plotW}
                y2={fuelChart.reserveY}
                stroke="#f43f5e"
                strokeOpacity="0.55"
                strokeWidth="1.2"
                strokeDasharray="4 4"
              />

              <path d={fuelChart.areaPath} fill="url(#fuelAreaGrad)" />
              <path
                d={fuelChart.linePath}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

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

              {fuelChart.points.map((pt) => {
                const isSelected = activeFuelPoint?.entry.id === pt.entry.id;
                const isRefill = pt.entry.kind === 'refill';
                const fill = pt.isLow
                  ? '#f43f5e'
                  : isRefill
                  ? '#f59e0b'
                  : '#10b981';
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
                      r={isSelected ? 5.5 : isRefill ? 4 : 3.2}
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
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                Refill
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                Check-out
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 border-t-2 border-dashed border-rose-500" />
                20% Reserve ({fuelChart.reserveVal} L)
              </span>
            </div>
          </div>
        )}
      </section>

      {/* SECTION 3: MONTHLY BREAKDOWN */}
      <section
        className="helm-panel rounded-2xl p-4 space-y-3"
        aria-label="Monthly Activity Breakdown"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <CalendarRange className="w-4 h-4 text-amber-500" />
            <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[var(--foreground)]">
              Monthly Breakdown
            </h3>
          </div>

          <div className="flex items-center p-0.5 rounded-lg bg-black/15 dark:bg-white/5 border border-[var(--card-border)]">
            {(
              [
                { id: 'hours', label: 'Hours' },
                { id: 'fuel', label: 'Fuel' },
                { id: 'spend', label: 'Spend' },
              ] as { id: MonthlyMetric; label: string }[]
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMonthlyMetric(m.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold transition-all cursor-pointer ${
                  monthlyMetric === m.id
                    ? 'helm-btn-gold text-[#05080e]'
                    : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {monthlySeries.items.length === 0 ? (
          <div className="py-6 text-center text-xs text-[var(--text-muted)] font-medium">
            No monthly data recorded in this period.
          </div>
        ) : (
          <>
            {activeMonth && (
              <div className="rounded-xl px-3 py-2 bg-black/15 dark:bg-white/5 border border-[var(--card-border)] flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-bold text-[var(--foreground)]">
                    {formatMonthLong(activeMonth.key)}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate">
                    {activeMonth.trips} trip{activeMonth.trips === 1 ? '' : 's'}
                    {activeMonth.fuel > 0 ? ` · +${activeMonth.fuel} L` : ''}
                    {activeMonth.spend > 0
                      ? ` · ₺${activeMonth.spend.toLocaleString('tr-TR')}`
                      : ''}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span
                    className={`text-base font-black font-mono ${
                      monthlyMetric === 'hours'
                        ? 'text-emerald-500'
                        : monthlyMetric === 'fuel'
                        ? 'text-amber-500'
                        : 'text-violet-400'
                    }`}
                  >
                    {monthlyMetric === 'hours'
                      ? `${activeMonth.hours.toFixed(2)} h`
                      : monthlyMetric === 'fuel'
                      ? `${activeMonth.fuel} L`
                      : `₺${activeMonth.spend.toLocaleString('tr-TR')}`}
                  </span>
                </div>
              </div>
            )}

            <div className="flex items-end gap-1.5 h-32 pt-2 px-1">
              {monthlySeries.items.map((m) => {
                const rawVal =
                  monthlyMetric === 'hours'
                    ? m.hours
                    : monthlyMetric === 'fuel'
                    ? m.fuel
                    : m.spend;
                const pct =
                  rawVal > 0 ? Math.max(8, Math.round((rawVal / monthlyMax) * 100)) : 4;
                const isSelected = activeMonth?.key === m.key;
                const barColor =
                  monthlyMetric === 'hours'
                    ? isSelected
                      ? 'bg-emerald-400'
                      : 'bg-emerald-500/75'
                    : monthlyMetric === 'fuel'
                    ? isSelected
                      ? 'bg-amber-400'
                      : 'bg-amber-500/75'
                    : isSelected
                    ? 'bg-violet-400'
                    : 'bg-violet-500/75';
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setSelectedMonthKey(m.key)}
                    className="flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-1.5 cursor-pointer group"
                    aria-label={`${formatMonthLong(m.key)}: ${rawVal}`}
                  >
                    <div className="w-full flex-1 flex items-end justify-center">
                      <div
                        className={`w-full max-w-[28px] rounded-t-lg transition-all duration-200 ${
                          rawVal === 0 ? 'bg-[var(--card-border)]' : barColor
                        } ${isSelected ? 'ring-2 ring-white/70' : ''}`}
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                    <span
                      className={`text-[10px] font-bold truncate w-full text-center ${
                        isSelected
                          ? 'text-[var(--foreground)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {formatMonthLabel(m.key, monthlySeries.multiYear)}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* SECTION 4: CO-OWNER / CREW ACTIVITY */}
      <section
        className="helm-panel rounded-2xl p-4 space-y-3"
        aria-label="Co-Owner Activity"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-sky-400" />
            <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[var(--foreground)]">
              Crew & Co-Owner Activity
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-[var(--text-muted)]">
            {ownerBreakdown.length} active
          </span>
        </div>

        {ownerBreakdown.length === 0 ? (
          <div className="py-6 text-center text-xs text-[var(--text-muted)] font-medium">
            No crew activity recorded in this period.
          </div>
        ) : (
          <div className="space-y-3">
            {ownerBreakdown.map((owner) => (
              <div
                key={owner.name}
                className="rounded-xl p-3 bg-black/15 dark:bg-white/5 border border-[var(--card-border)] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold text-[var(--foreground)] truncate">
                    {owner.name}
                  </span>
                  <div className="flex items-center gap-2 shrink-0 text-xs font-mono font-black">
                    {owner.hours > 0 && (
                      <span className="text-emerald-500">
                        +{owner.hours.toFixed(2)} h
                      </span>
                    )}
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/20 dark:bg-white/10 text-[var(--text-muted)]">
                      {owner.sharePercent}%
                    </span>
                  </div>
                </div>

                {/* Proportional Share Bar */}
                <div className="w-full h-1.5 rounded-full bg-black/25 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-sky-400 transition-all duration-300"
                    style={{ width: `${Math.max(4, owner.sharePercent)}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-[var(--text-muted)]">
                  <span>
                    <strong className="text-[var(--foreground)] font-mono">
                      {owner.trips}
                    </strong>{' '}
                    trip{owner.trips === 1 ? '' : 's'}
                  </span>
                  {owner.fuel > 0 && (
                    <span>
                      <strong className="text-amber-500 font-mono">
                        {owner.fuel} L
                      </strong>{' '}
                      refilled
                    </span>
                  )}
                  {owner.spend > 0 && (
                    <span>
                      <strong className="text-violet-400 font-mono">
                        ₺{owner.spend.toLocaleString('tr-TR')}
                      </strong>{' '}
                      spent
                    </span>
                  )}
                  {owner.care > 0 && (
                    <span>
                      <strong className="text-sky-400 font-mono">
                        {owner.care}
                      </strong>{' '}
                      care/task
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SECTION 5: EXPENSE SPLIT & ACTIVITY MIX */}
      <section className="space-y-4" aria-label="Expense Split and Activity Mix">
        {analytics.totalCost !== null && (
          <div className="helm-panel rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-violet-400" />
                <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[var(--foreground)]">
                  Expense Breakdown
                </h3>
              </div>
              <span className="text-sm font-black font-mono text-amber-500">
                ₺{analytics.totalCost.toLocaleString('tr-TR')}
              </span>
            </div>

            {(() => {
              const fuelPct = Math.round(
                (analytics.fuelSpend / analytics.totalCost) * 100
              );
              const servicePct = Math.max(0, 100 - fuelPct);
              return (
                <>
                  <div className="w-full h-3 rounded-full overflow-hidden flex bg-black/20 dark:bg-white/10">
                    {analytics.fuelSpend > 0 && (
                      <div
                        className="h-full bg-amber-500"
                        style={{ width: `${fuelPct}%` }}
                      />
                    )}
                    {analytics.serviceSpend > 0 && (
                      <div
                        className="h-full bg-violet-500"
                        style={{ width: `${servicePct}%` }}
                      />
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl px-3 py-2 bg-amber-500/10 border border-amber-500/25">
                      <div className="flex items-center gap-1.5 text-[10px] font-black uppercase text-amber-600 dark:text-amber-400">
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        Fuel ({fuelPct}%)
                      </div>
                      <div className="text-sm font-black font-mono text-[var(--foreground)] mt-0.5">
                        ₺{analytics.fuelSpend.toLocaleString('tr-TR')}
                      </div>
                    </div>

                    <div className="rounded-xl px-3 py-2 bg-violet-500/10 border border-violet-500/25">
                      <div className="flex items-center gap-1.5 text-[10px] font-black uppercase text-violet-600 dark:text-violet-400">
                        <span className="w-2 h-2 rounded-full bg-violet-500" />
                        Service ({servicePct}%)
                      </div>
                      <div className="text-sm font-black font-mono text-[var(--foreground)] mt-0.5">
                        ₺{analytics.serviceSpend.toLocaleString('tr-TR')}
                      </div>
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {/* Activity Mix */}
        <div className="helm-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PieChart className="w-4 h-4 text-amber-500" />
              <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[var(--foreground)]">
                Log Activity Mix
              </h3>
            </div>
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">
              {totalActivityCount} entr{totalActivityCount === 1 ? 'y' : 'ies'}
            </span>
          </div>

          {totalActivityCount === 0 ? (
            <div className="py-4 text-center text-xs text-[var(--text-muted)] font-medium">
              No logs recorded in this period.
            </div>
          ) : (
            <>
              <div className="w-full h-3 rounded-full overflow-hidden flex bg-black/20 dark:bg-white/10">
                {[
                  { count: analytics.checkinCount, cls: 'bg-emerald-500' },
                  { count: analytics.refillCount, cls: 'bg-amber-500' },
                  { count: analytics.pumpoutCount, cls: 'bg-sky-500' },
                  { count: analytics.serviceCount, cls: 'bg-violet-500' },
                  { count: analytics.taskCount, cls: 'bg-rose-500' },
                ].map(
                  (seg, idx) =>
                    seg.count > 0 && (
                      <div
                        key={idx}
                        className={`h-full ${seg.cls}`}
                        style={{
                          width: `${(seg.count / totalActivityCount) * 100}%`,
                        }}
                      />
                    )
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[11px] font-bold text-[var(--text-muted)]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  Check-out:{' '}
                  <strong className="text-[var(--foreground)] font-mono">
                    {analytics.checkinCount}
                  </strong>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  Refill:{' '}
                  <strong className="text-[var(--foreground)] font-mono">
                    {analytics.refillCount}
                  </strong>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-sky-500" />
                  Pump-out:{' '}
                  <strong className="text-[var(--foreground)] font-mono">
                    {analytics.pumpoutCount}
                  </strong>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-violet-500" />
                  Service:{' '}
                  <strong className="text-[var(--foreground)] font-mono">
                    {analytics.serviceCount}
                  </strong>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  Task:{' '}
                  <strong className="text-[var(--foreground)] font-mono">
                    {analytics.taskCount}
                  </strong>
                </span>
              </div>

              {(analytics.avgDaysBetweenTrips !== null ||
                analytics.avgPumpoutDays !== null) && (
                <div className="pt-2 border-t border-[var(--card-border)] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-semibold text-[var(--text-muted)]">
                  {analytics.avgDaysBetweenTrips !== null && (
                    <span>
                      Avg cadence:{' '}
                      <strong className="text-emerald-500 font-mono">
                        ~{analytics.avgDaysBetweenTrips}d
                      </strong>{' '}
                      between trips
                    </span>
                  )}
                  {analytics.avgPumpoutDays !== null && (
                    <span>
                      Pump-out cycle:{' '}
                      <strong className="text-sky-400 font-mono">
                        ~{analytics.avgPumpoutDays}d
                      </strong>
                    </span>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
