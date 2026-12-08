'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  Gauge,
  Fuel,
  Flame,
  Droplets,
  Wallet,
  Trophy,
  Wrench,
  CalendarRange,
  CalendarDays,
  List,
  PieChart,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { LogEntry, LogEntryKind } from '@/lib/types';
import {
  FUEL_CAPACITY_LITERS,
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
type KpiDetailKind = 'hours' | 'burn' | 'refills' | 'spend' | 'longest' | 'care';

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

function formatCurrencyTick(val: number): string {
  if (val >= 1000) return `₺${(val / 1000).toFixed(1)}k`;
  return `₺${Math.round(val)}`;
}

function daysBetween(dateA: string, dateB: string): number {
  const msA = new Date(`${dateA}T12:00:00Z`).getTime();
  const msB = new Date(`${dateB}T12:00:00Z`).getTime();
  return Math.max(0, Math.round((msB - msA) / (1000 * 60 * 60 * 24)));
}

const KPI_MODAL_META: Record<
  KpiDetailKind,
  { title: string; subtitle: string; badgeClass: string }
> = {
  hours: {
    title: 'Hours Run & Check-outs',
    subtitle: 'Engine meter progression and individual trips',
    badgeClass: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
  },
  burn: {
    title: 'Fuel Burn & Range',
    subtitle: 'Net fuel consumed across check-out window',
    badgeClass: 'bg-orange-500/15 text-orange-400 border-orange-500/30',
  },
  refills: {
    title: 'Fuel Refills Log',
    subtitle: 'Liters added, tank total & unit fuel pricing',
    badgeClass: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
  },
  spend: {
    title: 'Logged Spend Breakdown',
    subtitle: 'Fuel & maintenance expenses recorded',
    badgeClass: 'bg-violet-500/15 text-violet-400 border-violet-500/30',
  },
  longest: {
    title: 'Trips & Duration',
    subtitle: 'Check-out trips on calendar & ranked by duration',
    badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  },
  care: {
    title: 'Care, Pump-outs & Tasks',
    subtitle: 'Sanitation cycles, services & onboard tasks',
    badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  },
};

const RANGE_LABELS: Record<TimeRange, string> = {
  '30d': 'Last 30 Days',
  '90d': 'Last 90 Days',
  '1y': 'Last Year',
  all: 'All Time',
};

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DAYS_OF_WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

export function StatsTab({
  entries,
  fuelCapacity = FUEL_CAPACITY_LITERS,
  boatName,
}: StatsTabProps) {
  const safeCapacity = fuelCapacity > 0 ? fuelCapacity : FUEL_CAPACITY_LITERS;
  const [range, setRange] = useState<TimeRange>('all');
  const [selectedEngineId, setSelectedEngineId] = useState<string | null>(null);
  const [selectedFuelId, setSelectedFuelId] = useState<string | null>(null);
  const [selectedCphId, setSelectedCphId] = useState<string | null>(null);
  const [monthlyMetric, setMonthlyMetric] = useState<MonthlyMetric>('hours');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [activeKpi, setActiveKpi] = useState<KpiDetailKind | null>(null);
  const [hoursModalView, setHoursModalView] = useState<'calendar' | 'list'>('calendar');
  const [longestModalView, setLongestModalView] = useState<'calendar' | 'ranked'>('calendar');
  const [calYear, setCalYear] = useState<number>(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState<number>(() => new Date().getMonth());
  const [calSelectedDate, setCalSelectedDate] = useState<string>(() => getTodayTurkey());

  useEffect(() => {
    setSelectedEngineId(null);
    setSelectedFuelId(null);
    setSelectedCphId(null);
    setSelectedMonthKey(null);
    setActiveKpi(null);
  }, [boatName]);

  useEffect(() => {
    if (!activeKpi) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveKpi(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeKpi]);

  const today = getTodayTurkey();

  // Chronologically sorted full history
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

  // Compute check-out trip deltas strictly across consecutive CHECKIN entries
  // (never subtracting older maintenance meter baselines from the first check-out).
  const { tripDeltaById, prevHoursById } = useMemo(() => {
    const deltaMap = new Map<string, number>();
    const prevMap = new Map<string, number>();
    const allCheckins = sortedAll.filter(
      (e) => e.kind === 'checkin' && e.engine_hours !== null
    );
    for (let i = 1; i < allCheckins.length; i++) {
      const prev = Number(allCheckins[i - 1].engine_hours);
      const curr = Number(allCheckins[i].engine_hours);
      const diff = curr - prev;
      if (diff >= 0) {
        deltaMap.set(allCheckins[i].id, Number(diff.toFixed(2)));
        prevMap.set(allCheckins[i].id, prev);
      }
    }
    return { tripDeltaById: deltaMap, prevHoursById: prevMap };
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

  // Summary KPIs & Drill-down Analytics
  const analytics = useMemo(() => {
    const checkins = filteredEntries.filter((e) => e.kind === 'checkin');
    const checkinEngineSeries = checkins.filter((e) => e.engine_hours !== null);
    const refills = filteredEntries.filter((e) => e.kind === 'refill');
    const pumpouts = filteredEntries.filter((e) => e.kind === 'pumpout');
    const services = filteredEntries.filter(
      (e) => getDisplayKind(e) === 'maintenance'
    );
    const tasks = filteredEntries.filter((e) => getDisplayKind(e) === 'task');

    // Hours Run aligned strictly to check-out meter readings (falling back to all engineSeries only if 0 check-outs)
    const activeHourSeries =
      checkinEngineSeries.length > 0 ? checkinEngineSeries : engineSeries;
    const firstHours =
      activeHourSeries.length > 0
        ? Number(activeHourSeries[0].engine_hours)
        : null;
    const lastHours =
      activeHourSeries.length > 0
        ? Number(activeHourSeries[activeHourSeries.length - 1].engine_hours)
        : null;

    let hoursRun: number | null = null;
    if (
      checkinEngineSeries.length >= 2 &&
      firstHours !== null &&
      lastHours !== null &&
      lastHours >= firstHours
    ) {
      hoursRun = Number((lastHours - firstHours).toFixed(2));
    } else if (checkinEngineSeries.length === 1) {
      const singleDelta = tripDeltaById.get(checkinEngineSeries[0].id);
      if (singleDelta !== undefined && singleDelta > 0) {
        hoursRun = singleDelta;
      }
    } else if (
      checkinEngineSeries.length === 0 &&
      engineSeries.length >= 2 &&
      firstHours !== null &&
      lastHours !== null &&
      lastHours >= firstHours
    ) {
      hoursRun = Number((lastHours - firstHours).toFixed(2));
    }

    // Trip deltas (only check-outs with a prior check-out reading)
    const tripDeltas = checkins
      .map((entry) => ({
        entry,
        prevHours: prevHoursById.get(entry.id) ?? null,
        delta: tripDeltaById.get(entry.id) ?? null,
      }))
      .filter(
        (
          item
        ): item is { entry: LogEntry; prevHours: number | null; delta: number } =>
          item.delta !== null && item.delta > 0
      );

    const sumTripHours = tripDeltas.reduce((sum, t) => sum + t.delta, 0);
    const avgTripHours =
      tripDeltas.length > 0
        ? Number((sumTripHours / tripDeltas.length).toFixed(2))
        : null;
    const tripsRanked = [...tripDeltas].sort((a, b) => b.delta - a.delta);
    const longestTrip = tripsRanked[0] ?? null;
    const shortestTrip =
      tripsRanked.length > 0 ? tripsRanked[tripsRanked.length - 1] : null;
    const longestTripHours = longestTrip?.delta ?? null;
    const shortestTripHours = shortestTrip?.delta ?? null;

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

    // Fuel burn & range estimate aligned strictly to [firstFuelCheckin, lastFuelCheckin]
    const checkinWithFuel = checkinEngineSeries.filter(
      (e) => e.fuel_left_liters !== null
    );
    const firstFuelCheckin = checkinWithFuel[0] ?? null;
    const lastFuelCheckin =
      checkinWithFuel.length >= 2
        ? checkinWithFuel[checkinWithFuel.length - 1]
        : null;

    let avgBurn: number | null = null;
    let burnBreakdown: {
      startFuel: number;
      startDate: string;
      refillsInWindow: number;
      endFuel: number;
      endDate: string;
      consumedLiters: number;
      windowHours: number;
    } | null = null;

    if (firstFuelCheckin && lastFuelCheckin) {
      const windowHours = Number(
        (
          Number(lastFuelCheckin.engine_hours) -
          Number(firstFuelCheckin.engine_hours)
        ).toFixed(2)
      );
      if (windowHours > 0) {
        const startIdx = filteredEntries.findIndex(
          (e) => e.id === firstFuelCheckin.id
        );
        const endIdx = filteredEntries.findIndex(
          (e) => e.id === lastFuelCheckin.id
        );
        const refillsInWindow =
          startIdx >= 0 && endIdx > startIdx
            ? filteredEntries
                .slice(startIdx + 1, endIdx)
                .filter((e) => e.kind === 'refill')
                .reduce(
                  (sum, r) => sum + (Number(r.fuel_added_liters) || 0),
                  0
                )
            : 0;
        const startFuel = Number(firstFuelCheckin.fuel_left_liters);
        const endFuel = Number(lastFuelCheckin.fuel_left_liters);
        const consumedLiters = Number(
          (startFuel + refillsInWindow - endFuel).toFixed(1)
        );
        if (consumedLiters > 0) {
          avgBurn = Number((consumedLiters / windowHours).toFixed(1));
          burnBreakdown = {
            startFuel: Math.round(startFuel),
            startDate: firstFuelCheckin.event_date,
            refillsInWindow: Math.round(refillsInWindow),
            endFuel: Math.round(endFuel),
            endDate: lastFuelCheckin.event_date,
            consumedLiters,
            windowHours,
          };
        }
      }
    }

    // Leg-by-leg fuel burn for consecutive check-outs without an intervening refill
    const burnLegs: {
      entry: LogEntry;
      startDate: string;
      hours: number;
      liters: number;
      rate: number;
    }[] = [];
    let prevBurnCheckin: LogEntry | null = null;
    let hadRefillSincePrev = false;
    for (const entry of filteredEntries) {
      if (entry.kind === 'refill') {
        hadRefillSincePrev = true;
      } else if (
        entry.kind === 'checkin' &&
        entry.engine_hours !== null &&
        entry.fuel_left_liters !== null
      ) {
        if (prevBurnCheckin && !hadRefillSincePrev) {
          const dh = Number(
            (
              Number(entry.engine_hours) - Number(prevBurnCheckin.engine_hours)
            ).toFixed(2)
          );
          const df = Number(
            (
              Number(prevBurnCheckin.fuel_left_liters) -
              Number(entry.fuel_left_liters)
            ).toFixed(1)
          );
          if (dh > 0 && df >= 0) {
            burnLegs.push({
              entry,
              startDate: prevBurnCheckin.event_date,
              hours: dh,
              liters: df,
              rate: Number((df / dh).toFixed(1)),
            });
          }
        }
        prevBurnCheckin = entry;
        hadRefillSincePrev = false;
      }
    }

    const latestFuelReading =
      sortedAll
        .slice()
        .reverse()
        .find((e) => e.fuel_left_liters !== null)?.fuel_left_liters ?? null;
    const latestFuelLiters =
      latestFuelReading !== null ? Number(latestFuelReading) : null;
    const estRangeHours =
      avgBurn !== null && avgBurn > 0 && latestFuelLiters !== null
        ? Number((latestFuelLiters / avgBurn).toFixed(1))
        : null;
    const reserveLiters = safeCapacity * 0.2;
    const usableRangeHours =
      avgBurn !== null &&
      avgBurn > 0 &&
      latestFuelLiters !== null &&
      latestFuelLiters > reserveLiters
        ? Number(((latestFuelLiters - reserveLiters) / avgBurn).toFixed(1))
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

    const careEntries = filteredEntries
      .filter(
        (e) =>
          e.kind === 'pumpout' ||
          getDisplayKind(e) === 'maintenance' ||
          getDisplayKind(e) === 'task'
      )
      .slice()
      .reverse();

    const costEntries = filteredEntries
      .filter((e) => e.cost !== null && e.cost !== undefined && Number(e.cost) > 0)
      .slice()
      .reverse();

    const careTotal = pumpouts.length + services.length + tasks.length;

    return {
      hoursRun,
      firstHours,
      lastHours,
      checkinsNewest: [...checkins].reverse(),
      checkinCount: checkins.length,
      avgTripHours,
      tripsRanked,
      longestTrip,
      shortestTrip,
      longestTripHours,
      shortestTripHours,
      avgBurn,
      burnBreakdown,
      burnLegsNewest: [...burnLegs].reverse(),
      latestFuelLiters,
      estRangeHours,
      usableRangeHours,
      refillsNewest: [...refills].reverse(),
      totalRefilled: Math.round(totalRefilled),
      refillCount: refills.length,
      avgRefillLiters:
        refills.length > 0 ? Math.round(totalRefilled / refills.length) : null,
      avgFuelPrice,
      fuelSpend: Math.round(fuelSpend),
      serviceSpend: Math.round(serviceSpend),
      totalCost: totalCost > 0 ? Math.round(totalCost) : null,
      costPerHour,
      costEntries,
      pumpoutCount: pumpouts.length,
      serviceCount: services.length,
      taskCount: tasks.length,
      careEntries,
      careTotal,
      avgDaysBetweenTrips,
      avgPumpoutDays,
    };
  }, [
    filteredEntries,
    engineSeries,
    tripDeltaById,
    prevHoursById,
    sortedAll,
    safeCapacity,
  ]);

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

  // Cost / Engine Hour Over Time Series
  const costPerHourSeries = useMemo(() => {
    const checkinsWithHours = filteredEntries.filter(
      (e) => e.kind === 'checkin' && e.engine_hours !== null
    );
    const singleCheckinMode = checkinsWithHours.length === 1;
    let firstCheckinHours: number | null = null;
    let cumHours = 0;
    let cumSpend = 0;

    const list: {
      entry: LogEntry;
      rate: number;
      cumSpend: number;
      cumHours: number;
      pointKind: 'checkin' | 'refill' | 'service';
    }[] = [];

    for (const entry of filteredEntries) {
      let touched = false;

      if (entry.kind === 'checkin' && entry.engine_hours !== null) {
        const hrs = Number(entry.engine_hours);
        if (firstCheckinHours === null) {
          firstCheckinHours = hrs;
          if (singleCheckinMode) {
            const singleDelta = tripDeltaById.get(entry.id);
            if (singleDelta !== undefined && singleDelta > 0) {
              cumHours = singleDelta;
            }
          }
        } else if (hrs >= firstCheckinHours) {
          cumHours = Number((hrs - firstCheckinHours).toFixed(2));
        }
        touched = true;
      }

      if (entry.cost && Number(entry.cost) > 0) {
        cumSpend += Number(entry.cost);
        touched = true;
      }

      if (touched && cumHours > 0 && cumSpend > 0) {
        list.push({
          entry,
          rate: Math.round(cumSpend / cumHours),
          cumSpend: Math.round(cumSpend),
          cumHours,
          pointKind:
            entry.kind === 'refill'
              ? 'refill'
              : entry.kind === 'maintenance'
              ? 'service'
              : 'checkin',
        });
      }
    }

    return list;
  }, [filteredEntries, tripDeltaById]);

  const cphPadL = 46;
  const cphPlotW = W - cphPadL - padR;

  const costPerHourChart = useMemo(() => {
    if (costPerHourSeries.length === 0) return null;
    const rates = costPerHourSeries.map((p) => p.rate);
    const rawMax = Math.max(...rates);
    const step = rawMax >= 1000 ? 500 : 100;
    const minY = 0;
    const maxY = Math.max(step, Math.ceil((rawMax * 1.15) / step) * step);
    const rangeY = Math.max(1, maxY - minY);

    const points = costPerHourSeries.map((item, idx) => {
      const x =
        costPerHourSeries.length === 1
          ? cphPadL + cphPlotW / 2
          : cphPadL + (idx / (costPerHourSeries.length - 1)) * cphPlotW;
      const y = padT + plotH - ((item.rate - minY) / rangeY) * plotH;
      return { ...item, x, y };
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

    const yTicks = [0, Math.round(maxY / 2), maxY];
    const midIdx = Math.floor((costPerHourSeries.length - 1) / 2);

    return { points, linePath, areaPath, yTicks, midIdx };
  }, [costPerHourSeries, cphPadL, cphPlotW, plotH]);

  const activeCphPoint = useMemo(() => {
    if (!costPerHourChart || costPerHourChart.points.length === 0) return null;
    return (
      costPerHourChart.points.find((p) => p.entry.id === selectedCphId) ??
      costPerHourChart.points[costPerHourChart.points.length - 1]
    );
  }, [costPerHourChart, selectedCphId]);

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

  // Group check-ins by calendar date for Hours modal calendar view
  const { checkinsByDate, maxDayHours } = useMemo(() => {
    const map = new Map<
      string,
      {
        totalHours: number;
        items: { entry: LogEntry; prevHours: number | null; delta: number | null }[];
      }
    >();
    let maxHours = 0;

    for (const entry of analytics.checkinsNewest) {
      const delta = tripDeltaById.get(entry.id) ?? null;
      const prevHours = prevHoursById.get(entry.id) ?? null;
      const bucket = map.get(entry.event_date) ?? { totalHours: 0, items: [] };
      if (delta !== null && delta > 0) {
        bucket.totalHours = Number((bucket.totalHours + delta).toFixed(2));
      }
      bucket.items.push({ entry, prevHours, delta });
      map.set(entry.event_date, bucket);
      if (bucket.totalHours > maxHours) {
        maxHours = bucket.totalHours;
      }
    }

    return { checkinsByDate: map, maxDayHours: maxHours };
  }, [analytics.checkinsNewest, tripDeltaById, prevHoursById]);

  useEffect(() => {
    if (activeKpi === 'hours' || activeKpi === 'longest') {
      const initialStr = analytics.checkinsNewest[0]?.event_date || today;
      const d = new Date(`${initialStr}T12:00:00Z`);
      setCalSelectedDate(initialStr);
      if (!isNaN(d.getTime())) {
        setCalYear(d.getUTCFullYear());
        setCalMonth(d.getUTCMonth());
      }
    }
  }, [activeKpi, analytics.checkinsNewest, today]);

  const totalActivityCount =
    analytics.checkinCount +
    analytics.refillCount +
    analytics.pumpoutCount +
    analytics.serviceCount +
    analytics.taskCount;

  const renderTripsCalendarSection = () => {
    const daysInCalMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const firstDayIdx = new Date(calYear, calMonth, 1).getDay();
    const mondayFirstIdx = (firstDayIdx + 6) % 7;
    const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
    let monthHours = 0;
    let monthTrips = 0;
    checkinsByDate.forEach((dayData, dateKey) => {
      if (dateKey.startsWith(monthPrefix)) {
        monthHours = Number((monthHours + dayData.totalHours).toFixed(2));
        monthTrips += dayData.items.length;
      }
    });
    const selectedDayData = checkinsByDate.get(calSelectedDate) ?? null;

    const handlePrevCalMonth = () => {
      if (calMonth === 0) {
        setCalMonth(11);
        setCalYear((y) => y - 1);
      } else {
        setCalMonth((m) => m - 1);
      }
    };

    const handleNextCalMonth = () => {
      if (calMonth === 11) {
        setCalMonth(0);
        setCalYear((y) => y + 1);
      } else {
        setCalMonth((m) => m + 1);
      }
    };

    return (
      <div className="space-y-3">
        {/* Month Navigator Card */}
        <div className="rounded-2xl p-3 bg-black/15 dark:bg-white/5 border border-[var(--card-border)] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handlePrevCalMonth}
              className="p-1.5 rounded-lg bg-black/20 dark:bg-white/5 border border-[var(--card-border)] hover:border-amber-500/50 text-[var(--foreground)] cursor-pointer"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="text-center">
              <div className="text-sm font-black text-[var(--foreground)] tracking-tight">
                {MONTH_NAMES[calMonth]} {calYear}
              </div>
              <div className="text-[10px] font-mono font-bold text-emerald-500">
                {monthHours > 0
                  ? `+${monthHours.toFixed(2)} h · ${monthTrips} trip${monthTrips === 1 ? '' : 's'}`
                  : monthTrips > 0
                  ? `${monthTrips} check-out${monthTrips === 1 ? '' : 's'}`
                  : 'No check-outs this month'}
              </div>
            </div>

            <button
              type="button"
              onClick={handleNextCalMonth}
              className="p-1.5 rounded-lg bg-black/20 dark:bg-white/5 border border-[var(--card-border)] hover:border-amber-500/50 text-[var(--foreground)] cursor-pointer"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {DAYS_OF_WEEK.map((d) => (
              <div
                key={d}
                className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-muted)] py-0.5"
              >
                {d}
              </div>
            ))}
          </div>

          {/* Calendar Day Grid */}
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: mondayFirstIdx }).map((_, i) => (
              <div key={`cal-empty-${i}`} className="h-12" />
            ))}

            {Array.from({ length: daysInCalMonth }).map((_, idx) => {
              const dayNum = idx + 1;
              const mm = String(calMonth + 1).padStart(2, '0');
              const dd = String(dayNum).padStart(2, '0');
              const dateStr = `${calYear}-${mm}-${dd}`;
              const dayInfo = checkinsByDate.get(dateStr) ?? null;
              const isSelected = calSelectedDate === dateStr;
              const isToday = dateStr === today;
              const ratio =
                dayInfo && maxDayHours > 0
                  ? dayInfo.totalHours / maxDayHours
                  : 0;
              const heatClass = !dayInfo
                ? isToday
                  ? 'bg-[var(--subcard-bg)] border-amber-500/50 text-amber-600 dark:text-amber-400 font-black'
                  : 'border-transparent text-[var(--text-muted)] hover:bg-black/10 dark:hover:bg-white/5 font-medium'
                : ratio >= 0.65
                ? 'bg-emerald-200/80 dark:bg-emerald-500/30 border-emerald-500 dark:border-emerald-400/70 text-emerald-950 dark:text-emerald-200 font-black'
                : ratio > 0
                ? 'bg-emerald-100/80 dark:bg-emerald-500/15 border-emerald-400 dark:border-emerald-500/40 text-emerald-900 dark:text-emerald-300 font-extrabold'
                : 'bg-sky-100/80 dark:bg-sky-500/15 border-sky-400 dark:border-sky-500/40 text-sky-900 dark:text-sky-300 font-extrabold';

              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => setCalSelectedDate(dateStr)}
                  className={`h-12 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer border ${
                    isSelected
                      ? 'helm-btn-gold text-[#05080e] font-black'
                      : heatClass
                  }`}
                >
                  <span className="text-xs leading-none">{dayNum}</span>
                  {dayInfo && (
                    <span
                      className={`text-[9px] font-mono leading-none ${
                        isSelected
                          ? 'text-[#05080e] font-black'
                          : dayInfo.totalHours > 0
                          ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                          : 'text-sky-700 dark:text-sky-400 font-bold'
                      }`}
                    >
                      {dayInfo.totalHours > 0
                        ? `${dayInfo.totalHours.toFixed(1)}h`
                        : 'base'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Trips */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs px-0.5">
            <span className="font-black text-[var(--foreground)]">
              {formatTurkishDate(calSelectedDate)}
            </span>
            <span className="font-mono font-bold text-emerald-500">
              {selectedDayData
                ? selectedDayData.totalHours > 0
                  ? `+${selectedDayData.totalHours.toFixed(2)} h`
                  : `${selectedDayData.items.length} baseline`
                : '0 trips'}
            </span>
          </div>

          {!selectedDayData ? (
            <div className="rounded-xl p-4 bg-black/15 dark:bg-white/5 border border-[var(--card-border)] text-center text-xs text-[var(--text-muted)]">
              No check-outs recorded on {formatTurkishDate(calSelectedDate)}.
            </div>
          ) : (
            selectedDayData.items.map(({ entry, prevHours, delta }) => (
              <div
                key={entry.id}
                className="rounded-xl p-3 bg-black/15 dark:bg-white/5 border border-emerald-500/25 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-mono font-extrabold text-[var(--foreground)]">
                    {prevHours !== null && entry.engine_hours !== null
                      ? `${prevHours.toFixed(2)} h → ${Number(entry.engine_hours).toFixed(2)} h`
                      : entry.engine_hours !== null
                      ? `Meter: ${Number(entry.engine_hours).toFixed(2)} h`
                      : 'Check-out'}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5">
                    {entry.fuel_left_liters !== null
                      ? `Fuel Left: ${Math.round(Number(entry.fuel_left_liters))} L`
                      : 'Check-out reading'}
                  </div>
                </div>
                <span
                  className={`text-xs font-black font-mono px-2 py-1 rounded-lg border shrink-0 ${
                    delta !== null && delta > 0
                      ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                      : 'bg-black/20 dark:bg-white/5 text-[var(--text-muted)] border-[var(--card-border)]'
                  }`}
                >
                  {delta !== null && delta > 0
                    ? `+${delta.toFixed(2)} h`
                    : 'Baseline'}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    );
  };

  const renderKpiModalBody = () => {
    if (!activeKpi) return null;

    if (activeKpi === 'hours') {
      return (
        <div className="space-y-4">
          {/* Top 3-Tile Summary Strip + Meter Span */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl p-2.5 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Net Run
              </div>
              <div className="text-sm sm:text-base font-black font-mono text-emerald-500 mt-0.5">
                {analytics.hoursRun !== null
                  ? `+${analytics.hoursRun.toFixed(2)} h`
                  : '—'}
              </div>
            </div>
            <div className="rounded-xl p-2.5 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Avg Trip
              </div>
              <div className="text-sm sm:text-base font-black font-mono text-[var(--foreground)] mt-0.5">
                {analytics.avgTripHours !== null
                  ? `${analytics.avgTripHours.toFixed(2)} h`
                  : '—'}
              </div>
            </div>
            <div className="rounded-xl p-2.5 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Longest
              </div>
              <div className="text-sm sm:text-base font-black font-mono text-amber-400 mt-0.5">
                {analytics.longestTripHours !== null
                  ? `${analytics.longestTripHours.toFixed(2)} h`
                  : '—'}
              </div>
            </div>
            {analytics.firstHours !== null && analytics.lastHours !== null && (
              <div className="col-span-3 rounded-xl px-3 py-2 bg-black/15 dark:bg-white/5 border border-[var(--card-border)] flex items-center justify-between text-xs">
                <span className="font-bold text-[var(--text-muted)]">
                  Meter Span
                </span>
                <span className="font-mono font-black text-[var(--foreground)]">
                  {analytics.firstHours.toFixed(2)} h →{' '}
                  {analytics.lastHours.toFixed(2)} h
                </span>
              </div>
            )}
          </div>

          {/* Calendar / List View Toggle */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-[var(--text-muted)]">
              {analytics.checkinsNewest.length} Check-out
              {analytics.checkinsNewest.length === 1 ? '' : 's'}
            </span>
            <div
              className="flex items-center p-0.5 rounded-xl bg-black/15 dark:bg-white/5 border border-[var(--card-border)]"
              role="group"
              aria-label="Hours detail view mode"
            >
              <button
                type="button"
                onClick={() => setHoursModalView('calendar')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                  hoursModalView === 'calendar'
                    ? 'helm-btn-gold text-[#05080e]'
                    : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Calendar</span>
              </button>
              <button
                type="button"
                onClick={() => setHoursModalView('list')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                  hoursModalView === 'list'
                    ? 'helm-btn-gold text-[#05080e]'
                    : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>List</span>
              </button>
            </div>
          </div>

          {hoursModalView === 'calendar' ? (
            renderTripsCalendarSection()
          ) : (
            <div className="space-y-2">
              {analytics.checkinsNewest.length === 0 ? (
                <div className="py-6 text-center text-xs text-[var(--text-muted)]">
                  No check-outs logged in this period.
                </div>
              ) : (
                analytics.checkinsNewest.map((entry) => {
                  const delta = tripDeltaById.get(entry.id) ?? null;
                  const prevHours = prevHoursById.get(entry.id) ?? null;
                  return (
                    <div
                      key={entry.id}
                      className="rounded-xl p-3 bg-black/15 dark:bg-white/5 border border-[var(--card-border)] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-[var(--foreground)]">
                          {formatTurkishDate(entry.event_date)}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5">
                          <span className="font-mono font-bold text-[var(--foreground)]">
                            {prevHours !== null && entry.engine_hours !== null
                              ? `${prevHours.toFixed(2)} → ${Number(entry.engine_hours).toFixed(2)} h`
                              : entry.engine_hours !== null
                              ? `${Number(entry.engine_hours).toFixed(2)} h`
                              : '—'}
                          </span>
                          {entry.fuel_left_liters !== null
                            ? ` · Fuel ${Math.round(Number(entry.fuel_left_liters))} L`
                            : ''}
                        </div>
                      </div>
                      <span
                        className={`text-xs font-black font-mono px-2 py-1 rounded-lg border shrink-0 ${
                          delta !== null && delta > 0
                            ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                            : 'bg-black/20 dark:bg-white/5 text-[var(--text-muted)] border-[var(--card-border)]'
                        }`}
                      >
                        {delta !== null && delta > 0
                          ? `+${delta.toFixed(2)} h`
                          : 'Baseline'}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      );
    }

    if (activeKpi === 'longest') {
      const maxDelta = analytics.longestTrip?.delta ?? 1;
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl p-2.5 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Longest
              </div>
              <div className="text-sm sm:text-base font-black font-mono text-amber-400 mt-0.5">
                {analytics.longestTripHours !== null
                  ? `${analytics.longestTripHours.toFixed(2)} h`
                  : '—'}
              </div>
            </div>
            <div className="rounded-xl p-2.5 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Average
              </div>
              <div className="text-sm sm:text-base font-black font-mono text-[var(--foreground)] mt-0.5">
                {analytics.avgTripHours !== null
                  ? `${analytics.avgTripHours.toFixed(2)} h`
                  : '—'}
              </div>
            </div>
            <div className="rounded-xl p-2.5 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Shortest
              </div>
              <div className="text-sm sm:text-base font-black font-mono text-[var(--foreground)] mt-0.5">
                {analytics.shortestTripHours !== null
                  ? `${analytics.shortestTripHours.toFixed(2)} h`
                  : '—'}
              </div>
            </div>
          </div>

          {/* Calendar / Ranked View Toggle */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-[var(--text-muted)]">
              {analytics.tripsRanked.length} Measured Trip
              {analytics.tripsRanked.length === 1 ? '' : 's'}
            </span>
            <div
              className="flex items-center p-0.5 rounded-xl bg-black/15 dark:bg-white/5 border border-[var(--card-border)]"
              role="group"
              aria-label="Trips detail view mode"
            >
              <button
                type="button"
                onClick={() => setLongestModalView('calendar')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                  longestModalView === 'calendar'
                    ? 'helm-btn-gold text-[#05080e]'
                    : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Calendar</span>
              </button>
              <button
                type="button"
                onClick={() => setLongestModalView('ranked')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer ${
                  longestModalView === 'ranked'
                    ? 'helm-btn-gold text-[#05080e]'
                    : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'
                }`}
              >
                <Trophy className="w-3.5 h-3.5" />
                <span>Ranked</span>
              </button>
            </div>
          </div>

          {longestModalView === 'calendar' ? (
            renderTripsCalendarSection()
          ) : (
            <div className="space-y-2">
              {analytics.tripsRanked.length === 0 ? (
                <div className="py-6 text-center text-xs text-[var(--text-muted)]">
                  At least 2 check-outs are required to measure trip durations.
                </div>
              ) : (
                analytics.tripsRanked.map((trip, idx) => {
                  const pct = Math.max(
                    6,
                    Math.round((trip.delta / maxDelta) * 100)
                  );
                  return (
                    <div
                      key={trip.entry.id}
                      className="rounded-xl p-3 bg-black/15 dark:bg-white/5 border border-[var(--card-border)] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[10px] font-black font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400">
                            #{idx + 1}
                          </span>
                          <span className="text-xs font-extrabold text-[var(--foreground)] truncate">
                            {formatTurkishDate(trip.entry.event_date)}
                          </span>
                        </div>
                        <span className="text-sm font-black font-mono text-emerald-500 shrink-0">
                          +{trip.delta.toFixed(2)} h
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-black/25 dark:bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-amber-400"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      {trip.prevHours !== null &&
                        trip.entry.engine_hours !== null && (
                          <div className="text-[11px] text-[var(--text-muted)] font-mono">
                            {trip.prevHours.toFixed(2)} h →{' '}
                            {Number(trip.entry.engine_hours).toFixed(2)} h
                          </div>
                        )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      );
    }

    if (activeKpi === 'burn') {
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl p-3 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Average Burn
              </div>
              <div className="text-lg font-black font-mono text-orange-400 mt-0.5">
                {analytics.avgBurn !== null ? `${analytics.avgBurn} L/h` : '—'}
              </div>
            </div>
            <div className="rounded-xl p-3 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Latest Tank Level
              </div>
              <div className="text-lg font-black font-mono text-[var(--foreground)] mt-0.5">
                {analytics.latestFuelLiters !== null
                  ? `${Math.round(analytics.latestFuelLiters)} L (${Math.round(
                      (analytics.latestFuelLiters / safeCapacity) * 100
                    )}%)`
                  : '—'}
              </div>
            </div>
            <div className="rounded-xl p-3 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Est. Total Range
              </div>
              <div className="text-base font-black font-mono text-[var(--foreground)] mt-0.5">
                {analytics.estRangeHours !== null
                  ? `~${analytics.estRangeHours.toFixed(1)} h`
                  : '—'}
              </div>
            </div>
            <div className="rounded-xl p-3 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Above 20% Reserve
              </div>
              <div className="text-base font-black font-mono text-emerald-500 mt-0.5">
                {analytics.usableRangeHours !== null
                  ? `~${analytics.usableRangeHours.toFixed(1)} h`
                  : '—'}
              </div>
            </div>
          </div>

          {analytics.burnBreakdown ? (
            <div className="rounded-xl p-3.5 bg-black/15 dark:bg-white/5 border border-[var(--card-border)] space-y-2 text-xs">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                How Avg Burn Is Calculated
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">
                  Start ({formatShortDate(analytics.burnBreakdown.startDate)})
                </span>
                <span className="font-mono font-bold text-[var(--foreground)]">
                  {analytics.burnBreakdown.startFuel} L
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">
                  + Refills in window
                </span>
                <span className="font-mono font-bold text-amber-500">
                  +{analytics.burnBreakdown.refillsInWindow} L
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">
                  − End ({formatShortDate(analytics.burnBreakdown.endDate)})
                </span>
                <span className="font-mono font-bold text-[var(--foreground)]">
                  −{analytics.burnBreakdown.endFuel} L
                </span>
              </div>
              <div className="pt-2 border-t border-[var(--card-border)] flex justify-between font-black">
                <span className="text-[var(--foreground)]">
                  {analytics.burnBreakdown.consumedLiters} L ÷{' '}
                  {analytics.burnBreakdown.windowHours.toFixed(2)} h
                </span>
                <span className="font-mono text-orange-400">
                  {analytics.avgBurn} L/h
                </span>
              </div>
            </div>
          ) : (
            <div className="py-4 text-center text-xs text-[var(--text-muted)]">
              Log at least 2 check-outs with fuel & hour readings to compute burn rate.
            </div>
          )}

          {analytics.burnLegsNewest.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Unrefueled Trip Legs ({analytics.burnLegsNewest.length})
              </div>
              {analytics.burnLegsNewest.map((leg) => (
                <div
                  key={leg.entry.id}
                  className="rounded-xl p-3 bg-black/15 dark:bg-white/5 border border-[var(--card-border)] flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-extrabold text-[var(--foreground)]">
                      {formatShortDate(leg.startDate)} →{' '}
                      {formatShortDate(leg.entry.event_date)}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] font-mono mt-0.5">
                      {leg.liters} L burned · {leg.hours.toFixed(2)} h
                    </div>
                  </div>
                  <span className="font-mono font-black text-orange-400">
                    {leg.rate} L/h
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (activeKpi === 'refills') {
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl p-3 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Total Refilled
              </div>
              <div className="text-lg font-black font-mono text-amber-500 mt-0.5">
                {analytics.totalRefilled} L
              </div>
            </div>
            <div className="rounded-xl p-3 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Avg Price / Liter
              </div>
              <div className="text-lg font-black font-mono text-[var(--foreground)] mt-0.5">
                {analytics.avgFuelPrice !== null
                  ? `₺${analytics.avgFuelPrice.toFixed(2)}/L`
                  : '—'}
              </div>
            </div>
            <div className="rounded-xl p-3 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Avg Refill Size
              </div>
              <div className="text-base font-black font-mono text-[var(--foreground)] mt-0.5">
                {analytics.avgRefillLiters !== null
                  ? `${analytics.avgRefillLiters} L`
                  : '—'}
              </div>
            </div>
            <div className="rounded-xl p-3 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Fuel Spend
              </div>
              <div className="text-base font-black font-mono text-amber-500 mt-0.5">
                {analytics.fuelSpend > 0
                  ? `₺${analytics.fuelSpend.toLocaleString('tr-TR')}`
                  : '—'}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-black uppercase tracking-wider text-[var(--text-muted)]">
              Refill History ({analytics.refillsNewest.length})
            </div>
            {analytics.refillsNewest.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--text-muted)]">
                No refills recorded in this period.
              </div>
            ) : (
              analytics.refillsNewest.map((entry) => {
                const liters = Number(entry.fuel_added_liters || 0);
                const cost = entry.cost ? Number(entry.cost) : null;
                const unitPrice =
                  cost && liters > 0 ? (cost / liters).toFixed(2) : null;
                return (
                  <div
                    key={entry.id}
                    className="rounded-xl p-3 bg-black/15 dark:bg-white/5 border border-amber-500/25 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-[var(--foreground)]">
                        {formatTurkishDate(entry.event_date)}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5">
                        <span className="font-mono font-black text-amber-500">
                          +{liters.toFixed(1)} L
                        </span>
                        {entry.fuel_left_liters !== null
                          ? ` · Tank ${Math.round(Number(entry.fuel_left_liters))} L`
                          : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      {cost ? (
                        <>
                          <div className="text-xs font-black font-mono text-[var(--foreground)]">
                            ₺{cost.toLocaleString('tr-TR')}
                          </div>
                          {unitPrice && (
                            <div className="text-[10px] font-mono text-amber-500">
                              ₺{unitPrice}/L
                            </div>
                          )}
                        </>
                      ) : (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          No cost
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      );
    }

    if (activeKpi === 'spend') {
      const total = analytics.totalCost ?? 0;
      const fuelPct =
        total > 0 ? Math.round((analytics.fuelSpend / total) * 100) : 0;
      const servicePct = total > 0 ? Math.max(0, 100 - fuelPct) : 0;

      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl p-3 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Total Spend
              </div>
              <div className="text-lg font-black font-mono text-amber-500 mt-0.5">
                {analytics.totalCost !== null
                  ? `₺${analytics.totalCost.toLocaleString('tr-TR')}`
                  : '—'}
              </div>
            </div>
            <div className="rounded-xl p-3 bg-black/20 dark:bg-white/5 border border-[var(--card-border)]">
              <div className="text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                Cost / Engine Hour
              </div>
              <div className="text-lg font-black font-mono text-[var(--foreground)] mt-0.5">
                {analytics.costPerHour !== null
                  ? `₺${analytics.costPerHour.toLocaleString('tr-TR')}/h`
                  : '—'}
              </div>
            </div>
            <div className="rounded-xl p-3 bg-amber-500/10 border border-amber-500/25">
              <div className="text-[10px] font-black uppercase tracking-wider text-amber-500">
                Fuel ({fuelPct}%)
              </div>
              <div className="text-base font-black font-mono text-[var(--foreground)] mt-0.5">
                ₺{analytics.fuelSpend.toLocaleString('tr-TR')}
              </div>
            </div>
            <div className="rounded-xl p-3 bg-violet-500/10 border border-violet-500/25">
              <div className="text-[10px] font-black uppercase tracking-wider text-violet-400">
                Service ({servicePct}%)
              </div>
              <div className="text-base font-black font-mono text-[var(--foreground)] mt-0.5">
                ₺{analytics.serviceSpend.toLocaleString('tr-TR')}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-black uppercase tracking-wider text-[var(--text-muted)]">
              Costed Entries ({analytics.costEntries.length})
            </div>
            {analytics.costEntries.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--text-muted)]">
                No expenses recorded in this period.
              </div>
            ) : (
              analytics.costEntries.map((entry) => {
                const dk = getDisplayKind(entry);
                const badgeCls =
                  dk === 'refill'
                    ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                    : dk === 'task'
                    ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                    : 'bg-violet-500/15 text-violet-400 border-violet-500/30';
                const label =
                  dk === 'refill'
                    ? `Fuel Refill (+${Number(entry.fuel_added_liters || 0).toFixed(1)} L)`
                    : entry.job_name || (dk === 'task' ? 'Task' : 'Service');
                return (
                  <div
                    key={entry.id}
                    className="rounded-xl p-3 bg-black/15 dark:bg-white/5 border border-[var(--card-border)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-black px-2 py-0.5 rounded border ${badgeCls}`}
                        >
                          {dk === 'refill'
                            ? 'Refill'
                            : dk === 'task'
                            ? 'Task'
                            : 'Service'}
                        </span>
                        <span className="text-xs font-bold text-[var(--foreground)] truncate">
                          {label}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-1">
                        {formatTurkishDate(entry.event_date)}
                      </div>
                    </div>
                    <span className="text-sm font-black font-mono text-amber-500 shrink-0">
                      ₺{Number(entry.cost).toLocaleString('tr-TR')}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      );
    }

    // activeKpi === 'care'
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl p-3 bg-sky-500/10 border border-sky-500/25">
            <div className="text-[10px] font-black uppercase tracking-wider text-sky-400">
              Pump-outs
            </div>
            <div className="text-lg font-black font-mono text-[var(--foreground)] mt-0.5">
              {analytics.pumpoutCount}
            </div>
            {analytics.avgPumpoutDays !== null && (
              <div className="text-[10px] text-[var(--text-muted)] font-mono">
                ~{analytics.avgPumpoutDays}d avg
              </div>
            )}
          </div>
          <div className="rounded-xl p-3 bg-violet-500/10 border border-violet-500/25">
            <div className="text-[10px] font-black uppercase tracking-wider text-violet-400">
              Services
            </div>
            <div className="text-lg font-black font-mono text-[var(--foreground)] mt-0.5">
              {analytics.serviceCount}
            </div>
          </div>
          <div className="rounded-xl p-3 bg-rose-500/10 border border-rose-500/25">
            <div className="text-[10px] font-black uppercase tracking-wider text-rose-400">
              Tasks
            </div>
            <div className="text-lg font-black font-mono text-[var(--foreground)] mt-0.5">
              {analytics.taskCount}
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            Care & Task Log ({analytics.careEntries.length})
          </div>
          {analytics.careEntries.length === 0 ? (
            <div className="py-6 text-center text-xs text-[var(--text-muted)]">
              No pump-outs, services, or tasks logged in this period.
            </div>
          ) : (
            analytics.careEntries.map((entry) => {
              const dk = getDisplayKind(entry);
              const badgeCls =
                dk === 'pumpout'
                  ? 'bg-sky-500/15 text-sky-400 border-sky-500/30'
                  : dk === 'task'
                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                  : 'bg-violet-500/15 text-violet-400 border-violet-500/30';
              const badgeLabel =
                dk === 'pumpout'
                  ? 'Pump-out'
                  : dk === 'task'
                  ? 'Task'
                  : 'Service';
              const title =
                dk === 'pumpout'
                  ? 'Waste Tank Emptied'
                  : entry.job_name || badgeLabel;
              return (
                <div
                  key={entry.id}
                  className="rounded-xl p-3 bg-black/15 dark:bg-white/5 border border-[var(--card-border)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded border shrink-0 ${badgeCls}`}
                      >
                        {badgeLabel}
                      </span>
                      <span className="text-xs font-extrabold text-[var(--foreground)] truncate">
                        {title}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-1">
                      {formatTurkishDate(entry.event_date)}
                      {entry.engine_hours !== null
                        ? ` · ${Number(entry.engine_hours).toFixed(2)} h`
                        : ''}
                    </div>
                  </div>
                  {entry.cost ? (
                    <span className="text-xs font-black font-mono text-amber-500 shrink-0">
                      ₺{Number(entry.cost).toLocaleString('tr-TR')}
                    </span>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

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
                Tap any card or chart point for detailed breakdown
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
                  setSelectedCphId(null);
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

      {/* 6-Tile Interactive KPI Summary Grid */}
      <section className="grid grid-cols-2 gap-2.5" aria-label="Telemetry Summary">
        {/* 1. Hours Run */}
        <button
          type="button"
          onClick={() => setActiveKpi('hours')}
          className="helm-panel rounded-2xl p-3.5 text-left w-full hover:border-amber-500/50 active:scale-[0.98] transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-1 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <span className="flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5 text-emerald-500" />
              <span>Hours Run</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 opacity-60 group-hover:text-amber-500 group-hover:translate-x-0.5 transition-all shrink-0" />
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
        </button>

        {/* 2. Avg Burn */}
        <button
          type="button"
          onClick={() => setActiveKpi('burn')}
          className="helm-panel rounded-2xl p-3.5 text-left w-full hover:border-amber-500/50 active:scale-[0.98] transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-1 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <span className="flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-orange-400" />
              <span>Avg Burn</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 opacity-60 group-hover:text-amber-500 group-hover:translate-x-0.5 transition-all shrink-0" />
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-[var(--foreground)] mt-1">
            {analytics.avgBurn !== null ? `${analytics.avgBurn} L/h` : '—'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5 truncate">
            {analytics.estRangeHours !== null
              ? `~${analytics.estRangeHours.toFixed(1)} h est. range`
              : 'Estimated rate'}
          </div>
        </button>

        {/* 3. Fuel Refilled */}
        <button
          type="button"
          onClick={() => setActiveKpi('refills')}
          className="helm-panel rounded-2xl p-3.5 text-left w-full hover:border-amber-500/50 active:scale-[0.98] transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-1 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <span className="flex items-center gap-1.5">
              <Droplets className="w-3.5 h-3.5 text-amber-500" />
              <span>Fuel Refilled</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 opacity-60 group-hover:text-amber-500 group-hover:translate-x-0.5 transition-all shrink-0" />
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
        </button>

        {/* 4. Logged Spend */}
        <button
          type="button"
          onClick={() => setActiveKpi('spend')}
          className="helm-panel rounded-2xl p-3.5 text-left w-full hover:border-amber-500/50 active:scale-[0.98] transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-1 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <span className="flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-violet-400" />
              <span>Logged Spend</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 opacity-60 group-hover:text-amber-500 group-hover:translate-x-0.5 transition-all shrink-0" />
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
        </button>

        {/* 5. Longest Trip */}
        <button
          type="button"
          onClick={() => setActiveKpi('longest')}
          className="helm-panel rounded-2xl p-3.5 text-left w-full hover:border-amber-500/50 active:scale-[0.98] transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-1 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <span className="flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              <span>Longest Trip</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 opacity-60 group-hover:text-amber-500 group-hover:translate-x-0.5 transition-all shrink-0" />
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-[var(--foreground)] mt-1">
            {analytics.longestTrip !== null
              ? `${analytics.longestTrip.delta.toFixed(2)} h`
              : '—'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5 truncate">
            {analytics.longestTrip !== null
              ? formatTurkishDate(analytics.longestTrip.entry.event_date)
              : 'Needs 2+ check-outs'}
          </div>
        </button>

        {/* 6. Care & Tasks */}
        <button
          type="button"
          onClick={() => setActiveKpi('care')}
          className="helm-panel rounded-2xl p-3.5 text-left w-full hover:border-amber-500/50 active:scale-[0.98] transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-1 text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
            <span className="flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-sky-400" />
              <span>Care & Tasks</span>
            </span>
            <ChevronRight className="w-3.5 h-3.5 opacity-60 group-hover:text-amber-500 group-hover:translate-x-0.5 transition-all shrink-0" />
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-[var(--foreground)] mt-1">
            {analytics.careTotal > 0 ? analytics.careTotal : '—'}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5 truncate">
            {analytics.avgPumpoutDays !== null
              ? `Pump-out ~${analytics.avgPumpoutDays}d · ${analytics.serviceCount}s · ${analytics.taskCount}t`
              : `${analytics.pumpoutCount}p · ${analytics.serviceCount}s · ${analytics.taskCount}t`}
          </div>
        </button>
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
                {activeEnginePoint.entry.kind === 'maintenance'
                  ? 'Service meter reading'
                  : activeEnginePoint.delta !== null && activeEnginePoint.delta > 0
                  ? `+${activeEnginePoint.delta.toFixed(2)} h trip`
                  : 'Baseline check-out'}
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
                {activeFuelPoint.entry.cost
                  ? `₺${Number(activeFuelPoint.entry.cost).toLocaleString('tr-TR')} logged`
                  : `${Math.round((activeFuelPoint.val / safeCapacity) * 100)}% tank level`}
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

      {/* CHART 3: COST / ENGINE HOUR OVER TIME */}
      <section
        className="helm-panel rounded-2xl p-4 space-y-3"
        aria-label="Cost per Engine Hour Over Time"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-violet-400" />
            <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[var(--foreground)]">
              Cost / Engine Hour
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {activeCphPoint && (
              <span className="text-[10px] font-black font-mono px-2 py-0.5 rounded-md bg-violet-500/15 text-violet-400 border border-violet-500/30">
                ₺{activeCphPoint.rate.toLocaleString('tr-TR')}/h
              </span>
            )}
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">
              {costPerHourSeries.length} point{costPerHourSeries.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        {activeCphPoint && (
          <div className="rounded-xl px-3 py-2 bg-black/15 dark:bg-white/5 border border-[var(--card-border)] flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <div className="font-bold text-[var(--foreground)] truncate">
                {formatTurkishDate(activeCphPoint.entry.event_date)} ·{' '}
                {activeCphPoint.pointKind === 'refill'
                  ? `Refill +${Math.round(Number(activeCphPoint.entry.fuel_added_liters || 0))} L`
                  : activeCphPoint.pointKind === 'service'
                  ? activeCphPoint.entry.job_name || 'Service'
                  : 'Check-out'}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] truncate font-mono">
                ₺{activeCphPoint.cumSpend.toLocaleString('tr-TR')} across{' '}
                {activeCphPoint.cumHours.toFixed(2)} h
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="text-base font-black font-mono text-violet-400">
                ₺{activeCphPoint.rate.toLocaleString('tr-TR')}/h
              </span>
            </div>
          </div>
        )}

        {!costPerHourChart || costPerHourSeries.length < 2 ? (
          <div className="py-8 text-center text-xs text-[var(--text-muted)] font-medium">
            {costPerHourSeries.length === 1
              ? `1 data point (₺${costPerHourSeries[0].rate.toLocaleString('tr-TR')}/h). Log another check-out or expense to plot trend.`
              : 'Needs check-out hours and at least one logged cost in this period.'}
          </div>
        ) : (
          <div className="w-full">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="w-full h-auto overflow-visible select-none"
              role="img"
              aria-label="Cost per engine hour line chart"
            >
              <defs>
                <linearGradient id="cphAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.34" />
                  <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {costPerHourChart.yTicks.map((tick, idx) => {
                const maxT =
                  costPerHourChart.yTicks[costPerHourChart.yTicks.length - 1];
                const y = padT + plotH - (tick / Math.max(1, maxT)) * plotH;
                return (
                  <g key={idx}>
                    <line
                      x1={cphPadL}
                      y1={y}
                      x2={cphPadL + cphPlotW}
                      y2={y}
                      stroke="currentColor"
                      strokeOpacity="0.14"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={cphPadL - 6}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-[var(--text-muted)] text-[10px] font-mono font-semibold"
                    >
                      {formatCurrencyTick(tick)}
                    </text>
                  </g>
                );
              })}

              <path d={costPerHourChart.areaPath} fill="url(#cphAreaGrad)" />
              <path
                d={costPerHourChart.linePath}
                fill="none"
                stroke="#8b5cf6"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {[
                0,
                costPerHourChart.midIdx,
                costPerHourChart.points.length - 1,
              ]
                .filter((v, i, arr) => arr.indexOf(v) === i)
                .map((idx) => {
                  const pt = costPerHourChart.points[idx];
                  const anchor =
                    idx === 0
                      ? 'start'
                      : idx === costPerHourChart.points.length - 1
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

              {costPerHourChart.points.map((pt) => {
                const isSelected = activeCphPoint?.entry.id === pt.entry.id;
                const fill =
                  pt.pointKind === 'refill'
                    ? '#f59e0b'
                    : pt.pointKind === 'service'
                    ? '#8b5cf6'
                    : '#10b981';
                return (
                  <g
                    key={pt.entry.id}
                    onClick={() => setSelectedCphId(pt.entry.id)}
                    className="cursor-pointer"
                  >
                    <circle cx={pt.x} cy={pt.y} r="10" fill="transparent" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 5.5 : pt.pointKind === 'checkin' ? 3.2 : 4}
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
                <span className="w-2.5 h-2.5 rounded-full bg-violet-500" />
                Service
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                Check-out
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

            {(() => {
              const monthCount = monthlySeries.items.length;
              const gapClass =
                monthCount <= 4
                  ? 'gap-3'
                  : monthCount <= 6
                  ? 'gap-2'
                  : 'gap-1.5';
              const maxBarWidthClass =
                monthCount === 1 ? 'max-w-[160px]' : 'max-w-none';
              const showBarValues = monthCount <= 6;

              return (
                <div className={`flex items-end ${gapClass} h-36 pt-2 px-1`}>
                  {monthlySeries.items.map((m) => {
                    const rawVal =
                      monthlyMetric === 'hours'
                        ? m.hours
                        : monthlyMetric === 'fuel'
                        ? m.fuel
                        : m.spend;
                    const pct =
                      rawVal > 0
                        ? Math.max(8, Math.round((rawVal / monthlyMax) * 100))
                        : 4;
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
                    const barValueLabel =
                      rawVal <= 0
                        ? ''
                        : monthlyMetric === 'hours'
                        ? `${m.hours.toFixed(1)}h`
                        : monthlyMetric === 'fuel'
                        ? `${m.fuel}L`
                        : m.spend >= 1000
                        ? `₺${(m.spend / 1000).toFixed(1)}k`
                        : `₺${m.spend}`;

                    return (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => setSelectedMonthKey(m.key)}
                        className="flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-1.5 cursor-pointer group"
                        aria-label={`${formatMonthLong(m.key)}: ${rawVal}`}
                      >
                        {showBarValues && (
                          <span
                            className={`h-4 shrink-0 text-[10px] font-mono font-extrabold leading-none flex items-end ${
                              isSelected
                                ? 'text-[var(--foreground)]'
                                : 'text-[var(--text-muted)]'
                            }`}
                          >
                            {barValueLabel}
                          </span>
                        )}
                        <div className="w-full flex-1 min-h-0 flex items-end justify-center">
                          <div
                            className={`w-full ${maxBarWidthClass} rounded-t-xl transition-all duration-200 ${
                              rawVal === 0 ? 'bg-[var(--card-border)]' : barColor
                            } ${isSelected ? 'ring-2 ring-white/70' : ''}`}
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                        <span
                          className={`text-[10px] font-bold truncate w-full text-center shrink-0 ${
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
              );
            })()}
          </>
        )}
      </section>

      {/* SECTION 4: EXPENSE SPLIT & ACTIVITY MIX */}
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

      {/* Portaled KPI Drill-Down Modal */}
      {activeKpi &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
            onClick={() => setActiveKpi(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="kpi-detail-title"
          >
            <div
              className="w-full sm:max-w-md max-h-[85vh] flex flex-col bg-[var(--modal-bg)] border-t sm:border border-[var(--modal-border)] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden text-[var(--foreground)]"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Sticky Header */}
              <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--card-border)] bg-[var(--header-bg)] shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3
                      id="kpi-detail-title"
                      className="text-base sm:text-lg font-black text-[var(--foreground)] tracking-tight"
                    >
                      {KPI_MODAL_META[activeKpi].title}
                    </h3>
                    <span
                      className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border ${KPI_MODAL_META[activeKpi].badgeClass}`}
                    >
                      {RANGE_LABELS[range]}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] font-medium mt-0.5">
                    {KPI_MODAL_META[activeKpi].subtitle}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveKpi(null)}
                  className="p-2 rounded-xl bg-[var(--subcard-bg)] border border-[var(--card-border)] hover:border-amber-500/50 text-[var(--text-muted)] hover:text-[var(--foreground)] cursor-pointer shrink-0"
                  aria-label="Close detail view"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Content */}
              <div className="p-5 overflow-y-auto flex-1">
                {renderKpiModalBody()}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
