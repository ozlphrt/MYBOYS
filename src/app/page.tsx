'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Compass, LogOut, RefreshCw, Sun, Moon, Settings, ChevronDown, Check, Ship } from 'lucide-react';
import { RockerSwitch } from '@/components/RockerSwitch';
import { SanitationTile } from '@/components/SanitationTile';
import { ServiceTile } from '@/components/ServiceTile';
import { EngineTile } from '@/components/EngineTile';
import { FuelTile } from '@/components/FuelTile';
import { UpcomingMaintenance } from '@/components/UpcomingMaintenance';
import { BottomNav, NavTab } from '@/components/BottomNav';
import { CheckInModal } from '@/components/CheckInModal';
import { UpdateModal, UpdateTab } from '@/components/UpdateModal';
import { MaintenanceTab } from '@/components/MaintenanceTab';
import { HistoryTab } from '@/components/HistoryTab';
import { StatsTab } from '@/components/StatsTab';
import { EditLogModal } from '@/components/EditLogModal';
import { ReceiptModal } from '@/components/ReceiptModal';
import { SettingsModal } from '@/components/SettingsModal';
import { GullukChartBackground } from '@/components/GullukChartBackground';
import { DebugThemePanel } from '@/components/DebugThemePanel';
import { createClient, getSupabaseCredentials } from '@/lib/supabase/client';
import {
  calculateSanitationStatus,
  calculateFuelStatus,
  calculateCheckInLed,
  calculateUpdateLed,
  evaluateUpcomingMaintenance,
  calculateHourServiceStatus,
  getTodayTurkey,
  getLatestLogEntry,
  formatOwnerName,
} from '@/lib/calculations';
import {
  Boat,
  BoatMember,
  LogEntry,
  MaintenanceSchedule,
  BoatTask,
  TankStatus,
  UpcomingMaintenanceJob,
} from '@/lib/types';
import {
  DEMO_BOAT,
  DEMO_BOAT_ID,
  generateDemoBoatDataset,
  DemoBoatDataset,
} from '@/lib/demoBoat';

export default function AppHome() {
  const [currentTab, setCurrentTab] = useState<NavTab>('overview');
  const [boats, setBoats] = useState<Boat[]>([]);
  const [boat, setBoat] = useState<Boat | null>(null);
  const [owners, setOwners] = useState<BoatMember[]>([]);
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [schedules, setSchedules] = useState<MaintenanceSchedule[]>([]);
  const [tasks, setTasks] = useState<BoatTask[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [joinNotice, setJoinNotice] = useState<string | null>(null);
  const [loadingStage, setLoadingStage] = useState<{ percent: number; label: string }>({
    percent: 12,
    label: 'Connecting to vessel server…',
  });
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  // Modals
  const [isCheckInOpen, setIsCheckInOpen] = useState(false);
  const [isUpdateOpen, setIsUpdateOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isBoatMenuOpen, setIsBoatMenuOpen] = useState(false);
  const boatMenuRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isBoatMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (boatMenuRef.current && !boatMenuRef.current.contains(e.target as Node)) {
        setIsBoatMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isBoatMenuOpen]);
  const [updateDefaultTab, setUpdateDefaultTab] = useState<UpdateTab>('refill');
  const [activeMaintJob, setActiveMaintJob] = useState<UpcomingMaintenanceJob | null>(null);
  const [viewingReceiptPath, setViewingReceiptPath] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<LogEntry | null>(null);

  // Day / Night Theme (Light / Dark)
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    const saved = (typeof window !== 'undefined' ? localStorage.getItem('myboys_theme') : null) as 'dark' | 'light' | null;
    if (saved) {
      setTheme(saved);
      document.documentElement.setAttribute('data-theme', saved);
    } else {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  }, []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    localStorage.setItem('myboys_theme', next);
    document.documentElement.setAttribute('data-theme', next);
  };

  // Dynamic LED tick trigger
  const [ledTick, setLedTick] = useState<number>(0);
  const [todayTurkey, setTodayTurkey] = useState<string>('2026-11-29');

  // Sliding carousel navigation between tabs
  const tabList = useMemo<NavTab[]>(() => ['overview', 'maintenance', 'history', 'stats'], []);
  const activeTabIndex = Math.max(0, tabList.indexOf(currentTab));

  const [dragOffset, setDragOffset] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  }, [currentTab]);

  const getTabPaneClass = (tab: NavTab) =>
    `w-full shrink-0 ${
      currentTab === tab
        ? ''
        : isDragging
        ? 'max-h-[100dvh] overflow-hidden'
        : 'h-0 overflow-hidden'
    }`;
  const touchStartRef = React.useRef<{
    x: number;
    y: number;
    time: number;
    isSwiping?: boolean;
    isScrolling?: boolean;
  } | null>(null);

  const anyModalOpen =
    isCheckInOpen ||
    isUpdateOpen ||
    isSettingsOpen ||
    !!viewingReceiptPath ||
    !!activeMaintJob ||
    !!editingEntry;

  const handleTouchStart = (e: React.TouchEvent) => {
    if (anyModalOpen || e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    // Don't intercept intentional horizontal scroll containers or form controls
    if (target?.closest('.overflow-x-auto, input, textarea, select')) return;

    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      time: Date.now(),
    };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current || anyModalOpen || e.touches.length !== 1) return;

    const currentX = e.touches[0].clientX;
    const currentY = e.touches[0].clientY;
    const diffX = currentX - touchStartRef.current.x;
    const diffY = currentY - touchStartRef.current.y;

    if (touchStartRef.current.isScrolling) return;

    if (!touchStartRef.current.isSwiping) {
      if (Math.abs(diffX) > 8 && Math.abs(diffX) > Math.abs(diffY)) {
        touchStartRef.current.isSwiping = true;
        setIsDragging(true);
      } else if (Math.abs(diffY) > 8) {
        touchStartRef.current.isScrolling = true;
        return;
      }
    }

    if (touchStartRef.current.isSwiping) {
      let offset = diffX;
      if (activeTabIndex === 0 && diffX > 0) {
        offset = diffX * 0.25;
      } else if (activeTabIndex === tabList.length - 1 && diffX < 0) {
        offset = diffX * 0.25;
      }
      setDragOffset(offset);
    }
  };

  const handleTouchEnd = () => {
    if (!touchStartRef.current || anyModalOpen) {
      touchStartRef.current = null;
      setIsDragging(false);
      setDragOffset(0);
      return;
    }

    const isSwiping = touchStartRef.current.isSwiping;
    const deltaX = dragOffset;

    touchStartRef.current = null;
    setIsDragging(false);
    setDragOffset(0);

    if (isSwiping) {
      const threshold = 40;
      if (deltaX < -threshold) {
        if (activeTabIndex < tabList.length - 1) {
          setCurrentTab(tabList[activeTabIndex + 1]);
        }
      } else if (deltaX > threshold) {
        if (activeTabIndex > 0) {
          setCurrentTab(tabList[activeTabIndex - 1]);
        }
      }
    }
  };

  useEffect(() => {
    setTodayTurkey(getTodayTurkey());
  }, []);

  // Fetch initial boat data and entries
  const loadBoatData = useCallback(async (requestedBoatId?: string) => {
    try {
      setIsLoading(true);
      setLoadingStage({ percent: 15, label: 'Authenticating session…' });
      const creds = getSupabaseCredentials();
      const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === 'production' ? '/MYBOYS' : '');

      if (!creds.isConfigured) {
        const demoData = generateDemoBoatDataset(getTodayTurkey());
        setBoats([DEMO_BOAT]);
        setBoat(DEMO_BOAT);
        setSchedules(demoData.schedules);
        setEntries(demoData.entries);
        setTasks(demoData.tasks);
        setIsLoading(false);
        return;
      }

      const supabase = createClient();

      // Capture any incoming ?joinBoat=... QR invite before auth check
      let pendingJoin: { id: string; name: string; fuelCap: number; pumpDays: number } | null = null;
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const joinBoatId = params.get('joinBoat');
        if (joinBoatId) {
          pendingJoin = {
            id: joinBoatId,
            name: params.get('boatName') || 'Shared Vessel',
            fuelCap: Number(params.get('fuelCap')) || 270,
            pumpDays: Number(params.get('pumpDays')) || 20,
          };
          localStorage.setItem('myboys_pending_join_boat', JSON.stringify(pendingJoin));
        } else {
          const savedPending = localStorage.getItem('myboys_pending_join_boat');
          if (savedPending) {
            try {
              pendingJoin = JSON.parse(savedPending);
            } catch {
              // Ignore invalid JSON
            }
          }
        }
      }

      // Check current user
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        setUserEmail(user.email ?? 'Co-owner');
        setUserId(user.id);
      } else {
        window.location.href = `${basePath}/login`;
        return;
      }

      const extraBoatsKey = `myboys_extra_boats_${user.id}`;
      const activeBoatKey = `myboys_active_boat_id_${user.id}`;

      // If user scanned a Co-Owner Boat QR, link them to that boat via Supabase RPC
      let targetBoatId = requestedBoatId;
      if (pendingJoin) {
        setLoadingStage({ percent: 30, label: `Joining ${pendingJoin.name} as co-owner…` });
        let joinedInDb = false;
        try {
          const { error: rpcErr } = await (supabase as any).rpc('join_boat_via_invite', {
            target_boat_id: pendingJoin.id,
          });
          if (!rpcErr) {
            joinedInDb = true;
          } else {
            const { error: upsertErr } = await (supabase.from('boat_members') as any).upsert(
              {
                boat_id: pendingJoin.id,
                user_id: user.id,
                role: 'owner',
              },
              { onConflict: 'boat_id,user_id' }
            );
            if (!upsertErr) {
              joinedInDb = true;
            }
          }
        } catch {
          joinedInDb = false;
        }

        if (typeof window !== 'undefined') {
          try {
            if (joinedInDb) {
              const extraRaw = localStorage.getItem(extraBoatsKey);
              const extraList: Boat[] = extraRaw ? JSON.parse(extraRaw) : [];
              if (!extraList.some((b) => b.id === pendingJoin!.id)) {
                extraList.push({
                  id: pendingJoin.id,
                  name: pendingJoin.name,
                  fuel_capacity_liters: pendingJoin.fuelCap,
                  pumpout_interval_days: pendingJoin.pumpDays,
                  timezone: 'Europe/Istanbul',
                  created_at: new Date().toISOString(),
                });
                localStorage.setItem(extraBoatsKey, JSON.stringify(extraList));
              }
              localStorage.setItem(activeBoatKey, pendingJoin.id);
            }
            localStorage.removeItem('myboys_pending_join_boat');
            const cleanUrl = new URL(window.location.href);
            cleanUrl.searchParams.delete('joinBoat');
            cleanUrl.searchParams.delete('boatName');
            cleanUrl.searchParams.delete('fuelCap');
            cleanUrl.searchParams.delete('pumpDays');
            window.history.replaceState({}, '', cleanUrl.toString());
          } catch {
            // Ignore storage errors
          }
        }

        if (joinedInDb) {
          targetBoatId = pendingJoin.id;
          setJoinNotice(`Joined "${pendingJoin.name}" as co-owner!`);
        } else {
          setJoinNotice(
            `Could not link "${pendingJoin.name}" yet — please ask the boat owner to run the invite SQL migration in Supabase.`
          );
        }
      }

      // 1. Fetch boats where current user is a member/co-owner
      setLoadingStage({ percent: 42, label: 'Loading vessel profiles…' });
      const { data: membershipsData, error: membershipErr } = await (supabase
        .from('boat_members') as any)
        .select('boat_id')
        .eq('user_id', user.id);

      if (membershipErr) {
        console.warn('Could not fetch boat memberships from Supabase:', membershipErr.message);
      }

      const memberBoatIds = new Set<string>(
        (membershipsData ?? []).map((m: { boat_id: string }) => m.boat_id)
      );

      const { data: boatsData, error: boatErr } = await supabase
        .from('boats')
        .select('*')
        .order('created_at', { ascending: true });

      if (boatErr) {
        console.warn('Could not fetch boats from Supabase:', boatErr.message);
      }

      const mergedBoats: Boat[] = (boatsData ?? []).filter((b: Boat) =>
        memberBoatIds.has(b.id)
      );
      if (typeof window !== 'undefined') {
        try {
          const extraRaw = localStorage.getItem(extraBoatsKey);
          const extraList: Boat[] = extraRaw ? JSON.parse(extraRaw) : [];
          // If Supabase responded cleanly, prune stale unverified local boats (e.g. from failed QR joins)
          const validExtras =
            !membershipErr && !boatErr
              ? extraList.filter((eb) => memberBoatIds.has(eb.id))
              : extraList;
          if (!membershipErr && !boatErr && validExtras.length !== extraList.length) {
            localStorage.setItem(extraBoatsKey, JSON.stringify(validExtras));
          }
          for (const eb of validExtras) {
            if (!mergedBoats.some((b) => b.id === eb.id)) {
              mergedBoats.push(eb);
            }
          }
        } catch {
          // Ignore invalid JSON
        }
      }

      // Every user is a member of DEMOBOAT (default until they create/join their own)
      if (!mergedBoats.some((b) => b.id === DEMO_BOAT_ID)) {
        mergedBoats.push(DEMO_BOAT);
      }

      setBoats(mergedBoats);

      const userOwnedBoats = mergedBoats.filter((b) => b.id !== DEMO_BOAT_ID);
      const savedActiveId =
        targetBoatId ||
        (typeof window !== 'undefined' ? localStorage.getItem(activeBoatKey) : null);
      const currentBoat =
        mergedBoats.find((b) => b.id === savedActiveId) ??
        (userOwnedBoats.length > 0 ? userOwnedBoats[0] : DEMO_BOAT);

      if (typeof window !== 'undefined') {
        localStorage.setItem(activeBoatKey, currentBoat.id);
      }
      setBoat(currentBoat);

      // If active vessel is DEMOBOAT, load 1-year pre-populated demo dataset
      if (currentBoat.id === DEMO_BOAT_ID) {
        setLoadingStage({ percent: 85, label: 'Loading DEMOBOAT 1-year logbook…' });
        let demoData: DemoBoatDataset | null = null;
        if (typeof window !== 'undefined') {
          try {
            const cachedDemo = localStorage.getItem('myboys_demoboat_v2');
            if (cachedDemo) demoData = JSON.parse(cachedDemo);
          } catch {
            // Regenerate if invalid
          }
        }
        if (!demoData) {
          demoData = generateDemoBoatDataset(getTodayTurkey());
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem('myboys_demoboat_v2', JSON.stringify(demoData));
            } catch {
              // Ignore storage quota errors
            }
          }
        }
        setOwners([
          {
            id: 'demo-owner-1',
            boat_id: DEMO_BOAT_ID,
            user_id: user.id,
            role: 'owner',
            created_at: DEMO_BOAT.created_at,
            user_email: user.email ?? 'You (Demo)',
          },
          {
            id: 'demo-owner-2',
            boat_id: DEMO_BOAT_ID,
            user_id: 'demo-co-owner',
            role: 'owner',
            created_at: DEMO_BOAT.created_at,
            user_email: 'alex@demoboat.app',
          },
        ]);
        setSchedules(demoData.schedules);
        setEntries(demoData.entries);
        setTasks(demoData.tasks);
        return;
      }

      // Fetch owners / members for active boat
      try {
        const { data: membersData } = await (supabase
          .from('boat_members') as any)
          .select('*')
          .eq('boat_id', currentBoat.id)
          .order('created_at', { ascending: true });
        const localOwnersRaw =
          typeof window !== 'undefined'
            ? localStorage.getItem(`myboys_owners_${currentBoat.id}`)
            : null;
        const localOwners: BoatMember[] = localOwnersRaw ? JSON.parse(localOwnersRaw) : [];
        const combinedOwners: BoatMember[] = (membersData ?? []).map((m: BoatMember) => ({
          ...m,
          user_email:
            m.user_email ||
            (user && m.user_id === user.id ? user.email ?? undefined : undefined),
        }));
        if (combinedOwners.length === 0 && user && memberBoatIds.has(currentBoat.id)) {
          combinedOwners.push({
            id: user.id,
            boat_id: currentBoat.id,
            user_id: user.id,
            role: 'owner',
            created_at: new Date().toISOString(),
            user_email: user.email ?? undefined,
          });
        }
        for (const lo of localOwners) {
          if (!combinedOwners.some((o) => o.user_email && o.user_email === lo.user_email)) {
            combinedOwners.push(lo);
          }
        }
        setOwners(combinedOwners);
      } catch {
        setOwners([]);
      }

      // 2. Fetch maintenance schedules
      setLoadingStage({ percent: 65, label: 'Reading maintenance schedules…' });
      const { data: schedulesData } = await supabase
        .from('maintenance_schedules')
        .select('*')
        .eq('boat_id', currentBoat.id)
        .order('created_at', { ascending: true });

      setSchedules(schedulesData ?? []);

      // 3. Fetch log entries with itemized work items
      setLoadingStage({ percent: 88, label: 'Syncing boat logs & telemetry…' });
      const { data: logData, error: logErr } = await supabase
        .from('log_entries')
        .select(`
          *,
          items:maintenance_items(*)
        `)
        .eq('boat_id', currentBoat.id)
        .order('event_date', { ascending: false })
        .order('created_at', { ascending: false });

      if (logErr) {
        console.warn('Log entries error:', logErr.message);
      }

      setEntries(logData ?? []);

      // Enrich owner chips with author names/emails from log entries when user_email is not in boat_members
      if (logData && logData.length > 0) {
        const authorByUserId = new Map<string, string>();
        for (const entry of logData as LogEntry[]) {
          if (entry.created_by && entry.author_name && !authorByUserId.has(entry.created_by)) {
            authorByUserId.set(entry.created_by, entry.author_name);
          }
        }
        if (authorByUserId.size > 0) {
          setOwners((prev) =>
            prev.map((o) =>
              o.user_email
                ? o
                : { ...o, user_email: authorByUserId.get(o.user_id) }
            )
          );
        }
      }

      // 4. Fetch one-off tasks (Supabase boat_tasks with localStorage fallback)
      const localTasksKey = `myboys_tasks_${currentBoat.id}`;
      const tasksTableMissing =
        typeof window !== 'undefined' &&
        localStorage.getItem('myboys_boat_tasks_unavailable') === '1';

      if (tasksTableMissing) {
        const cached = localStorage.getItem(localTasksKey);
        setTasks(cached ? JSON.parse(cached) : []);
      } else {
        try {
          const { data: tasksData, error: tasksErr } = await (supabase
            .from('boat_tasks') as any)
            .select('*')
            .eq('boat_id', currentBoat.id)
            .order('created_at', { ascending: false });

          if (!tasksErr && Array.isArray(tasksData)) {
            setTasks(tasksData);
            if (typeof window !== 'undefined') {
              localStorage.setItem(localTasksKey, JSON.stringify(tasksData));
            }
          } else {
            if (typeof window !== 'undefined') {
              if (tasksErr) {
                localStorage.setItem('myboys_boat_tasks_unavailable', '1');
              }
              const cached = localStorage.getItem(localTasksKey);
              setTasks(cached ? JSON.parse(cached) : []);
            }
          }
        } catch {
          if (typeof window !== 'undefined') {
            localStorage.setItem('myboys_boat_tasks_unavailable', '1');
            const cached = localStorage.getItem(localTasksKey);
            setTasks(cached ? JSON.parse(cached) : []);
          }
        }
      }
    } catch (err) {
      console.error('Error loading boat data:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Periodic recalculation and focus recalculation
  useEffect(() => {
    loadBoatData();

    // Recalculate every 60 seconds while open
    const interval = setInterval(() => {
      setLedTick((t) => t + 1);
    }, 60000);

    // Recalculate when app regains focus
    const handleFocus = () => {
      setLedTick((t) => t + 1);
      loadBoatData();
    };

    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [loadBoatData]);

  // Persist DEMOBOAT changes locally when user experiments with DEMOBOAT
  useEffect(() => {
    if (boat?.id === DEMO_BOAT_ID && !isLoading && typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          'myboys_demoboat_v2',
          JSON.stringify({ schedules, entries, tasks })
        );
      } catch {
        // Ignore storage errors
      }
    }
  }, [boat?.id, isLoading, schedules, entries, tasks]);

  // Derived latest readings
  // Latest Check-in
  const latestCheckin = useMemo(() => {
    return getLatestLogEntry(entries, 'checkin');
  }, [entries]);

  // Latest Pumpout
  const latestPumpout = useMemo(() => {
    const pumpouts = entries.filter((e) => e.kind === 'pumpout');
    return pumpouts.sort((a, b) => {
      if (a.event_date !== b.event_date) {
        return b.event_date.localeCompare(a.event_date);
      }
      return b.created_at.localeCompare(a.created_at);
    })[0];
  }, [entries]);

  // Latest Fuel reading (from checkin or refill)
  const latestFuelEntry = useMemo(() => {
    const fuelEntries = entries.filter(
      (e) => e.fuel_left_liters !== null && (e.kind === 'checkin' || e.kind === 'refill')
    );
    return fuelEntries.sort((a, b) => {
      if (a.event_date !== b.event_date) {
        return b.event_date.localeCompare(a.event_date);
      }
      return b.created_at.localeCompare(a.created_at);
    })[0];
  }, [entries]);

  // Latest Engine reading (from checkin or maintenance)
  const latestEngineEntry = useMemo(() => {
    const engEntries = entries.filter(
      (e) => e.engine_hours !== null && (e.kind === 'checkin' || e.kind === 'maintenance')
    );
    return engEntries.sort((a, b) => {
      if (a.event_date !== b.event_date) {
        return b.event_date.localeCompare(a.event_date);
      }
      return b.created_at.localeCompare(a.created_at);
    })[0];
  }, [entries]);

  const currentEngineHours = latestEngineEntry?.engine_hours ?? null;
  const currentFuelLeft = latestFuelEntry?.fuel_left_liters ?? null;
  const lastPumpoutDate = latestPumpout?.event_date ?? null;

  // Most recent reported tank status from checkin
  const latestReportedTankStatus = latestCheckin?.tank_status ?? null;

  // 1. Sanitation calculation
  const sanitationStatus = useMemo(() => {
    return calculateSanitationStatus(
      lastPumpoutDate,
      latestReportedTankStatus,
      todayTurkey,
      boat?.pumpout_interval_days
    );
  }, [lastPumpoutDate, latestReportedTankStatus, todayTurkey, boat?.pumpout_interval_days]);

  // 2. Fuel calculation
  const fuelStatus = useMemo(() => {
    return calculateFuelStatus(currentFuelLeft, boat?.fuel_capacity_liters);
  }, [currentFuelLeft, boat?.fuel_capacity_liters]);

  // 3. Upcoming maintenance jobs
  const maintenanceEntries = useMemo(() => {
    return entries.filter((e) => e.kind === 'maintenance');
  }, [entries]);

  const upcomingJobs = useMemo(() => {
    return evaluateUpcomingMaintenance(
      schedules,
      maintenanceEntries,
      currentEngineHours,
      todayTurkey
    );
  }, [schedules, maintenanceEntries, currentEngineHours, todayTurkey]);

  // On the Overview dashboard, only show jobs that are actually due soon or overdue.
  // When a maintenance job is completed, it resets to a fresh interval (green / >25h left),
  // which auto-clears it from the Overview dashboard!
  const dueUpcomingJobs = useMemo(() => {
    return upcomingJobs.filter((job) => {
      // Overdue or due now
      if (job.isOverdue || job.remainingUnits <= 0) return true;

      // Hour-based schedule: due soon if <= 25h remaining or service life <= 25% (yellow, orange, red)
      if (job.schedule.interval_type === 'hours') {
        return job.remainingUnits <= 25 || job.color.level !== 'green';
      }

      // Calendar-based schedule: due soon if <= 30 days remaining or not green
      return job.remainingUnits <= 30 || job.color.level !== 'green';
    });
  }, [upcomingJobs]);

  const pendingTasks = useMemo(
    () => tasks.filter((t) => !t.is_completed),
    [tasks]
  );

  // Nearest hour-based service target for Engine gauge
  const nearestHourJob = useMemo(() => {
    const hourJobs = upcomingJobs.filter(
      (j) => j.schedule.interval_type === 'hours' && j.targetReading !== undefined
    );
    if (hourJobs.length === 0) return null;
    return hourJobs.sort((a, b) => (a.targetReading ?? 0) - (b.targetReading ?? 0))[0];
  }, [upcomingJobs]);

  const engineGaugePercent = useMemo(() => {
    if (!nearestHourJob || currentEngineHours === null) {
      return null;
    }
    return nearestHourJob.progressPercent;
  }, [nearestHourJob, currentEngineHours]);

  const engineGaugeColor = useMemo(() => {
    if (!nearestHourJob) return fuelStatus.color;
    return nearestHourJob.color;
  }, [nearestHourJob, fuelStatus.color]);

  // Rocker LED states
  // Latest check-in timestamp across both owners
  const latestCheckinTimestamp = useMemo(() => {
    if (!latestCheckin) return null;
    return latestCheckin.created_at;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestCheckin, ledTick]);

  const checkInLed = useMemo(() => {
    return calculateCheckInLed(latestCheckinTimestamp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestCheckinTimestamp, ledTick]);

  const updateLed = useMemo(() => {
    const sanitationLvl = lastPumpoutDate ? sanitationStatus.color.level : null;
    const fuelLvl = currentFuelLeft !== null ? fuelStatus.color.level : null;
    const engineLvl = nearestHourJob ? engineGaugeColor.level : null;
    const maintLevels = dueUpcomingJobs.map((j) => j.color.level);

    return calculateUpdateLed(sanitationLvl, fuelLvl, engineLvl, maintLevels);
  }, [
    lastPumpoutDate,
    sanitationStatus.color.level,
    currentFuelLeft,
    fuelStatus.color.level,
    nearestHourJob,
    engineGaugeColor.level,
    dueUpcomingJobs,
  ]);

  // SAVE HANDLERS
  const handleSaveCheckIn = async (data: {
    eventDate: string;
    engineHours: number;
    fuelLeft: number;
  }) => {
    if (boat?.id === DEMO_BOAT_ID) {
      const demoSaved: LogEntry = {
        id: crypto.randomUUID(),
        boat_id: DEMO_BOAT_ID,
        created_by: userId || 'demo-owner',
        kind: 'checkin',
        event_date: data.eventDate,
        created_at: new Date().toISOString(),
        engine_hours: data.engineHours,
        fuel_left_liters: data.fuelLeft,
        fuel_added_liters: null,
        tank_status: 'ok',
        schedule_id: null,
        job_name: null,
        receipt_path: null,
        author_name: formatOwnerName(userEmail),
      };
      setEntries((prev) => [demoSaved, ...prev]);
      setLedTick((t) => t + 1);
      return;
    }

    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('Your session expired. Please sign in again.');
    }
    if (!boat?.id) {
      throw new Error('No active vessel selected.');
    }

    const newEntry: Partial<LogEntry> = {
      boat_id: boat.id,
      created_by: user.id,
      kind: 'checkin',
      event_date: data.eventDate,
      created_at: new Date().toISOString(),
      engine_hours: data.engineHours,
      fuel_left_liters: data.fuelLeft,
      tank_status: 'ok',
    };

    const { data: saved, error } = await supabase
      .from('log_entries')
      .insert(newEntry as any)
      .select('*, items:maintenance_items(*)')
      .single();

    if (error) {
      throw new Error(`Could not save check-out: ${error.message}`);
    }

    if (saved) {
      setEntries((prev) => [
        { ...(saved as LogEntry), author_name: formatOwnerName(userEmail) },
        ...prev,
      ]);
    }

    setLedTick((t) => t + 1);
  };

  const handleSaveRefill = async (data: {
    entryId: string;
    eventDate: string;
    litersAdded: number;
    fuelLeftAfter: number;
    cost?: number | null;
    receiptFile?: File | null;
  }) => {
    if (boat?.id === DEMO_BOAT_ID) {
      let demoReceiptPath: string | null = null;
      if (data.receiptFile) {
        demoReceiptPath = await new Promise<string | null>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(data.receiptFile!);
        });
      }
      const demoSaved: LogEntry = {
        id: data.entryId || crypto.randomUUID(),
        boat_id: DEMO_BOAT_ID,
        created_by: userId || 'demo-owner',
        kind: 'refill',
        event_date: data.eventDate,
        created_at: new Date().toISOString(),
        engine_hours: null,
        fuel_left_liters: data.fuelLeftAfter,
        fuel_added_liters: data.litersAdded,
        cost: data.cost ?? null,
        tank_status: null,
        schedule_id: null,
        job_name: null,
        receipt_path: demoReceiptPath,
        author_name: formatOwnerName(userEmail),
      };
      setEntries((prev) => [demoSaved, ...prev]);
      setLedTick((t) => t + 1);
      return;
    }

    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('Your session expired. Please sign in again.');
    }
    if (!boat?.id) {
      throw new Error('No active vessel selected.');
    }

    let receiptPath: string | null = null;
    if (data.receiptFile) {
      const ext = data.receiptFile.name.split('.').pop() || 'jpg';
      receiptPath = `${boat.id}/${data.entryId}/receipt.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from('receipts')
        .upload(receiptPath, data.receiptFile, {
          cacheControl: '3600',
          upsert: true,
        });

      if (uploadErr) {
        throw new Error(`Receipt photo upload failed: ${uploadErr.message}`);
      }
    }

    const basePayload: Partial<LogEntry> = {
      id: data.entryId,
      boat_id: boat.id,
      created_by: user.id,
      kind: 'refill',
      event_date: data.eventDate,
      created_at: new Date().toISOString(),
      fuel_added_liters: data.litersAdded,
      fuel_left_liters: data.fuelLeftAfter,
      receipt_path: receiptPath,
      ...(data.cost !== null && data.cost !== undefined ? { cost: data.cost } : {}),
    };

    const { data: saved, error } = await supabase
      .from('log_entries')
      .insert(basePayload as any)
      .select('*, items:maintenance_items(*)')
      .single();

    if (error) {
      if (receiptPath) {
        await supabase.storage.from('receipts').remove([receiptPath]);
      }
      if (
        data.cost !== null &&
        data.cost !== undefined &&
        error.message.toLowerCase().includes('cost')
      ) {
        throw new Error(
          'Could not save refill cost: the "cost" column is missing on Supabase log_entries. Run migration 20261129000001_add_cost_to_log_entries.sql in Supabase SQL Editor, or leave Cost blank.'
        );
      }
      throw new Error(`Could not save fuel refill: ${error.message}`);
    }

    if (saved) {
      setEntries((prev) => [
        { ...(saved as LogEntry), author_name: formatOwnerName(userEmail) },
        ...prev,
      ]);
    }

    setLedTick((t) => t + 1);
  };

  const handleSavePumpout = async (data: { eventDate: string }) => {
    if (boat?.id === DEMO_BOAT_ID) {
      const demoSaved: LogEntry = {
        id: crypto.randomUUID(),
        boat_id: DEMO_BOAT_ID,
        created_by: userId || 'demo-owner',
        kind: 'pumpout',
        event_date: data.eventDate,
        created_at: new Date().toISOString(),
        engine_hours: null,
        fuel_left_liters: null,
        fuel_added_liters: null,
        tank_status: 'ok',
        schedule_id: null,
        job_name: null,
        receipt_path: null,
        author_name: formatOwnerName(userEmail),
      };
      setEntries((prev) => [demoSaved, ...prev]);
      setLedTick((t) => t + 1);
      return;
    }

    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('Your session expired. Please sign in again.');
    }
    if (!boat?.id) {
      throw new Error('No active vessel selected.');
    }

    const newEntry: Partial<LogEntry> = {
      boat_id: boat.id,
      created_by: user.id,
      kind: 'pumpout',
      event_date: data.eventDate,
      created_at: new Date().toISOString(),
      tank_status: 'ok',
    };

    const { data: saved, error } = await supabase
      .from('log_entries')
      .insert(newEntry as any)
      .select('*, items:maintenance_items(*)')
      .single();

    if (error) {
      throw new Error(`Could not save pump-out: ${error.message}`);
    }

    if (saved) {
      setEntries((prev) => [
        { ...(saved as LogEntry), author_name: formatOwnerName(userEmail) },
        ...prev,
      ]);
    }

    setLedTick((t) => t + 1);
  };

  const handleSaveMaintenance = async (data: {
    entryId: string;
    eventDate: string;
    scheduleId?: string;
    jobName: string;
    engineHours?: number;
    workItems: string[];
    cost?: number | null;
    receiptFile?: File | null;
  }) => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    let receiptPath: string | null = null;

    // 1. Upload photo if present to private bucket: {boat_id}/{entry_id}/{filename}
    if (data.receiptFile && boat) {
      const ext = data.receiptFile.name.split('.').pop() || 'jpg';
      receiptPath = `${boat.id}/${data.entryId}/receipt.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from('receipts')
        .upload(receiptPath, data.receiptFile, {
          cacheControl: '3600',
          upsert: true,
        });

      if (uploadErr) {
        throw new Error(`Receipt photo upload failed: ${uploadErr.message}`);
      }
    }

    // 2. Save log entry and maintenance items together
    try {
      const entryPayload: Partial<LogEntry> = {
        id: data.entryId,
        boat_id: boat?.id,
        created_by: user?.id || '00000000-0000-0000-0000-000000000000',
        kind: 'maintenance',
        event_date: data.eventDate,
        created_at: new Date().toISOString(),
        schedule_id: data.scheduleId || null,
        job_name: data.jobName,
        engine_hours: data.engineHours !== undefined ? data.engineHours : null,
        receipt_path: receiptPath,
        ...(data.cost !== null && data.cost !== undefined ? { cost: data.cost } : {}),
      };

      const { error: entryErr } = await supabase
        .from('log_entries')
        .insert(entryPayload as any)
        .select()
        .single();

      if (entryErr) {
        // Rollback uploaded photo if DB insert failed
        if (receiptPath) {
          await supabase.storage.from('receipts').remove([receiptPath]);
        }
        if (
          data.cost !== null &&
          data.cost !== undefined &&
          entryErr.message.toLowerCase().includes('cost')
        ) {
          throw new Error(
            'Could not save service cost: the "cost" column is missing on Supabase log_entries. Run migration 20261129000001_add_cost_to_log_entries.sql in Supabase SQL Editor, or leave Cost blank.'
          );
        }
        throw entryErr;
      }

      // 3. Insert itemized work items
      if (data.workItems.length > 0) {
        const itemsToInsert = data.workItems.map((desc, idx) => ({
          entry_id: data.entryId,
          description: desc,
          sort_order: idx,
        }));

        await supabase.from('maintenance_items').insert(itemsToInsert as any);
      }

      await loadBoatData();
      setLedTick((t) => t + 1);
    } catch (err) {
      if (
        err instanceof Error &&
        err.message.includes('missing on Supabase log_entries')
      ) {
        throw err;
      }
      console.warn('Supabase maintenance error, applying local fallback:', err);
      const mockSaved: LogEntry = {
        id: data.entryId,
        boat_id: boat?.id || '00000000-0000-0000-0000-000000000001',
        created_by: user?.id || 'demo-user',
        kind: 'maintenance',
        event_date: data.eventDate,
        created_at: new Date().toISOString(),
        engine_hours: data.engineHours !== undefined ? data.engineHours : null,
        fuel_left_liters: null,
        fuel_added_liters: null,
        cost: data.cost ?? null,
        tank_status: null,
        schedule_id: data.scheduleId || null,
        job_name: data.jobName,
        receipt_path: receiptPath,
        author_name: formatOwnerName(userEmail),
        items: data.workItems.map((desc, idx) => ({
          id: crypto.randomUUID(),
          entry_id: data.entryId,
          description: desc,
          sort_order: idx,
        })),
      };
      setEntries((prev) => [mockSaved, ...prev]);
      setLedTick((t) => t + 1);
    }
  };

  const handleCreateSchedule = async (data: {
    name: string;
    intervalType: 'hours' | 'months';
    intervalValue: number;
    initialReading?: number;
    initialDate?: string;
  }) => {
    const supabase = createClient();
    const payload = {
      boat_id: boat?.id,
      name: data.name,
      interval_type: data.intervalType,
      interval_value: data.intervalValue,
      initial_reading: data.initialReading !== undefined ? data.initialReading : null,
      initial_date: data.initialDate || null,
    };

    const { data: created, error } = await supabase
      .from('maintenance_schedules')
      .insert(payload as any)
      .select()
      .single();

    if (error) {
      console.warn('Supabase create schedule error, local fallback:', error.message);
      const mockSchedule: MaintenanceSchedule = {
        id: crypto.randomUUID(),
        boat_id: boat?.id || '00000000-0000-0000-0000-000000000001',
        name: data.name,
        interval_type: data.intervalType,
        interval_value: data.intervalValue,
        initial_reading: data.initialReading ?? null,
        initial_date: data.initialDate ?? null,
        created_at: new Date().toISOString(),
      };
      setSchedules((prev) => [...prev, mockSchedule]);
    } else if (created) {
      setSchedules((prev) => [...prev, created]);
    }
  };

  const handleUpdateSchedule = async (
    scheduleId: string,
    data: {
      name: string;
      intervalType: 'hours' | 'months';
      intervalValue: number;
      initialReading?: number | null;
      initialDate?: string | null;
    }
  ) => {
    const patch = {
      name: data.name,
      interval_type: data.intervalType,
      interval_value: data.intervalValue,
      initial_reading: data.initialReading ?? null,
      initial_date: data.initialDate ?? null,
    };

    setSchedules((prev) =>
      prev.map((s) => (s.id === scheduleId ? { ...s, ...patch } : s))
    );

    try {
      const supabase = createClient();
      const { error } = await (supabase.from('maintenance_schedules') as any)
        .update(patch)
        .eq('id', scheduleId);
      if (error) {
        console.warn('Supabase update schedule warning:', error.message);
      }
    } catch {
      // Local state already updated
    }
  };

  const handleDeleteSchedule = async (scheduleId: string) => {
    setSchedules((prev) => prev.filter((s) => s.id !== scheduleId));
    try {
      const supabase = createClient();
      const { error } = await (supabase.from('maintenance_schedules') as any)
        .delete()
        .eq('id', scheduleId);
      if (error) {
        console.warn('Supabase delete schedule warning:', error.message);
      }
    } catch {
      // Local state already updated
    }
  };

  // TASK HANDLERS
  const saveTasksLocally = (boatId: string, nextTasks: BoatTask[]) => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(`myboys_tasks_${boatId}`, JSON.stringify(nextTasks));
      } catch {
        // Ignore storage errors
      }
    }
  };

  const handleCreateTask = async (title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const boatId = boat?.id || '00000000-0000-0000-0000-000000000001';
    const newTask: BoatTask = {
      id: crypto.randomUUID(),
      boat_id: boatId,
      title: trimmed,
      is_completed: false,
      created_at: new Date().toISOString(),
      completed_at: null,
      created_by_name: formatOwnerName(userEmail),
    };

    const next = [newTask, ...tasks];
    setTasks(next);
    saveTasksLocally(boatId, next);

    if (
      typeof window === 'undefined' ||
      localStorage.getItem('myboys_boat_tasks_unavailable') !== '1'
    ) {
      try {
        const supabase = createClient();
        await (supabase.from('boat_tasks') as any).insert({
          id: newTask.id,
          boat_id: boatId,
          title: newTask.title,
          is_completed: false,
          created_at: newTask.created_at,
          created_by_name: newTask.created_by_name,
        });
      } catch {
        // Local fallback already saved
      }
    }
  };

  const handleCompleteTask = async (task: BoatTask) => {
    const boatId = boat?.id || task.boat_id;
    const completedAt = new Date().toISOString();
    const next = tasks.map((t) =>
      t.id === task.id ? { ...t, is_completed: true, completed_at: completedAt } : t
    );
    setTasks(next);
    saveTasksLocally(boatId, next);

    if (
      typeof window === 'undefined' ||
      localStorage.getItem('myboys_boat_tasks_unavailable') !== '1'
    ) {
      try {
        const supabase = createClient();
        await (supabase.from('boat_tasks') as any)
          .update({ is_completed: true, completed_at: completedAt })
          .eq('id', task.id);
      } catch {
        // Local fallback already saved
      }
    }

    // Also record completion in Boat Log History / Maintenance Logs
    await handleSaveMaintenance({
      entryId: crypto.randomUUID(),
      eventDate: todayTurkey || getTodayTurkey(),
      jobName: task.title,
      workItems: [],
    });
  };

  const handleUpdateTask = async (taskId: string, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const boatId = boat?.id || '00000000-0000-0000-0000-000000000001';
    const next = tasks.map((t) => (t.id === taskId ? { ...t, title: trimmed } : t));
    setTasks(next);
    saveTasksLocally(boatId, next);

    if (
      typeof window === 'undefined' ||
      localStorage.getItem('myboys_boat_tasks_unavailable') !== '1'
    ) {
      try {
        const supabase = createClient();
        await (supabase.from('boat_tasks') as any)
          .update({ title: trimmed })
          .eq('id', taskId);
      } catch {
        // Local fallback already saved
      }
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    const boatId = boat?.id || '00000000-0000-0000-0000-000000000001';
    const next = tasks.filter((t) => t.id !== taskId);
    setTasks(next);
    saveTasksLocally(boatId, next);

    if (
      typeof window === 'undefined' ||
      localStorage.getItem('myboys_boat_tasks_unavailable') !== '1'
    ) {
      try {
        const supabase = createClient();
        await (supabase.from('boat_tasks') as any).delete().eq('id', taskId);
      } catch {
        // Local fallback already saved
      }
    }
  };

  // BOAT & OWNER MANAGEMENT HANDLERS
  const handleSelectBoat = async (boatId: string) => {
    if (typeof window !== 'undefined' && userId) {
      localStorage.setItem(`myboys_active_boat_id_${userId}`, boatId);
    }
    await loadBoatData(boatId);
  };

  const handleCreateBoat = async (data: {
    name: string;
    fuelCapacity: number;
    pumpoutInterval: number;
    oilChangeHours: number;
  }) => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const newBoatPayload = {
      id: crypto.randomUUID(),
      name: data.name,
      fuel_capacity_liters: data.fuelCapacity,
      pumpout_interval_days: data.pumpoutInterval,
      timezone: 'Europe/Istanbul',
      created_at: new Date().toISOString(),
    };

    const { data: createdBoat, error } = await (supabase.from('boats') as any)
      .insert(newBoatPayload)
      .select()
      .single();

    const finalBoat: Boat = (!error && createdBoat) ? createdBoat : newBoatPayload;

    if (user) {
      try {
        await (supabase.from('boat_members') as any).upsert(
          {
            boat_id: finalBoat.id,
            user_id: user.id,
            role: 'owner',
          },
          { onConflict: 'boat_id,user_id' }
        );
      } catch {
        // Ignore if boat_members RLS/schema differs
      }
    }

    try {
      await (supabase.from('maintenance_schedules') as any).insert({
        boat_id: finalBoat.id,
        name: 'Oil Change',
        interval_type: 'hours',
        interval_value: data.oilChangeHours,
        initial_reading: 0,
        initial_date: null,
      });
    } catch {
      // Ignore if schedules table insert fails
    }

    if (typeof window !== 'undefined' && user) {
      try {
        const extraKey = `myboys_extra_boats_${user.id}`;
        const activeKey = `myboys_active_boat_id_${user.id}`;
        const extraRaw = localStorage.getItem(extraKey);
        const extraList: Boat[] = extraRaw ? JSON.parse(extraRaw) : [];
        if (!extraList.some((b) => b.id === finalBoat.id)) {
          extraList.push(finalBoat);
          localStorage.setItem(extraKey, JSON.stringify(extraList));
        }
        localStorage.setItem(activeKey, finalBoat.id);
      } catch {
        // Ignore storage errors
      }
    }

    await loadBoatData(finalBoat.id);
  };

  const handleAddOwner = async (email: string) => {
    if (!boat) return;
    const supabase = createClient();
    let addedInDb = false;

    if (boat.id !== DEMO_BOAT_ID) {
      try {
        const { data: added, error } = await (supabase as any).rpc(
          'add_boat_member_by_email',
          {
            target_boat_id: boat.id,
            member_email: email,
          }
        );
        if (!error && added === true) {
          addedInDb = true;
          const { data: membersData } = await (supabase
            .from('boat_members') as any)
            .select('*')
            .eq('boat_id', boat.id)
            .order('created_at', { ascending: true });
          if (membersData) {
            setOwners(membersData);
            return;
          }
        }
      } catch {
        // Fall through to local pending owner chip
      }
    }

    if (!addedInDb) {
      const newOwner: BoatMember = {
        id: crypto.randomUUID(),
        boat_id: boat.id,
        user_id: email,
        role: 'owner',
        created_at: new Date().toISOString(),
        user_email: email,
      };

      const nextOwners = owners.some((o) => o.user_email === email)
        ? owners
        : [...owners, newOwner];
      setOwners(nextOwners);

      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(`myboys_owners_${boat.id}`, JSON.stringify(nextOwners));
        } catch {
          // Ignore storage errors
        }
      }
    }
  };

  const handleRemoveOwner = async (member: BoatMember) => {
    if (!boat || boat.id === DEMO_BOAT_ID) return;
    const creator = owners[0];
    const isCreator = Boolean(
      creator &&
        ((userId && creator.user_id === userId) ||
          (userEmail && creator.user_email === userEmail))
    );
    if (!isCreator) {
      throw new Error('Only the vessel creator can remove co-owners.');
    }
    if (member.id === creator.id || (userId && member.user_id === userId)) {
      throw new Error('The vessel creator cannot be removed.');
    }

    const supabase = createClient();
    try {
      const { error } = await (supabase.from('boat_members') as any)
        .delete()
        .eq('boat_id', boat.id)
        .eq('user_id', member.user_id);
      if (error) {
        console.warn('Could not delete boat member from Supabase:', error.message);
      }
    } catch {
      // Ignore if member was local-only
    }

    const nextOwners = owners.filter((o) => o.id !== member.id);
    setOwners(nextOwners);

    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(`myboys_owners_${boat.id}`, JSON.stringify(nextOwners));
      } catch {
        // Ignore storage errors
      }
    }
  };

  // Sign out handler
  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === 'production' ? '/MYBOYS' : '');
    window.location.href = `${basePath}/login`;
  };

  // Open Log Completion from Upcoming section
  const handleLogUpcomingCompletion = (job: UpcomingMaintenanceJob) => {
    setActiveMaintJob(job);
    setUpdateDefaultTab('maintenance');
    setIsUpdateOpen(true);
  };

  // Update existing log entry
  const handleUpdateEntry = async (
    updatedEntry: LogEntry,
    receiptFile?: File | null,
    removeReceipt?: boolean
  ) => {
    let nextReceiptPath: string | null = updatedEntry.receipt_path ?? null;

    if (boat?.id === DEMO_BOAT_ID) {
      if (receiptFile) {
        nextReceiptPath = await new Promise<string | null>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(receiptFile);
        });
      } else if (removeReceipt) {
        nextReceiptPath = null;
      }

      const finalDemoEntry: LogEntry = { ...updatedEntry, receipt_path: nextReceiptPath };
      setEntries((prev) =>
        prev.map((e) => (e.id === updatedEntry.id ? finalDemoEntry : e))
      );
      setLedTick((t) => t + 1);
      return;
    }

    const supabase = createClient();

    if (receiptFile) {
      const ext = receiptFile.name.split('.').pop() || 'jpg';
      const uploadPath = `${updatedEntry.boat_id}/${updatedEntry.id}/receipt.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('receipts')
        .upload(uploadPath, receiptFile, {
          cacheControl: '3600',
          upsert: true,
        });
      if (uploadErr) {
        throw new Error(`Receipt photo upload failed: ${uploadErr.message}`);
      }
      nextReceiptPath = uploadPath;
    } else if (removeReceipt && updatedEntry.receipt_path) {
      try {
        await supabase.storage.from('receipts').remove([updatedEntry.receipt_path]);
      } catch {
        // Best-effort storage cleanup
      }
      nextReceiptPath = null;
    }

    const updatePayload: Record<string, unknown> = {
      event_date: updatedEntry.event_date,
      engine_hours: updatedEntry.engine_hours,
      fuel_left_liters: updatedEntry.fuel_left_liters,
      fuel_added_liters: updatedEntry.fuel_added_liters,
      tank_status: updatedEntry.tank_status,
      job_name: updatedEntry.job_name,
      cost: updatedEntry.cost,
      receipt_path: nextReceiptPath,
    };

    let { data: savedRow, error } = await (supabase.from('log_entries') as any)
      .update(updatePayload)
      .eq('id', updatedEntry.id)
      .select('*, items:maintenance_items(*)')
      .maybeSingle();

    if (error && error.message.toLowerCase().includes('cost')) {
      if (updatedEntry.cost !== null && updatedEntry.cost !== undefined) {
        throw new Error(
          'Could not save cost: the "cost" column is missing on Supabase log_entries. Run migration 20261129000001_add_cost_to_log_entries.sql in Supabase SQL Editor, or clear the Cost field.'
        );
      }
      const retryPayload = { ...updatePayload };
      delete retryPayload.cost;
      const retryRes = await (supabase.from('log_entries') as any)
        .update(retryPayload)
        .eq('id', updatedEntry.id)
        .select('*, items:maintenance_items(*)')
        .maybeSingle();
      savedRow = retryRes.data;
      error = retryRes.error;
    }

    if (error) {
      throw new Error(`Could not update log entry: ${error.message}`);
    }

    if (!savedRow) {
      throw new Error(
        'Could not update log entry: database updated 0 rows. Check Supabase RLS UPDATE policy on log_entries.'
      );
    }

    // Update maintenance items if any
    if (updatedEntry.items && updatedEntry.kind === 'maintenance') {
      await (supabase.from('maintenance_items') as any).delete().eq('entry_id', updatedEntry.id);
      if (updatedEntry.items.length > 0) {
        await (supabase.from('maintenance_items') as any).insert(
          updatedEntry.items.map((it, idx) => ({
            entry_id: updatedEntry.id,
            description: it.description,
            sort_order: idx + 1,
          }))
        );
      }
    }

    const finalEntry: LogEntry = {
      ...(savedRow as LogEntry),
      author_name: updatedEntry.author_name,
      author_email: updatedEntry.author_email,
      items: updatedEntry.items ?? (savedRow as LogEntry).items,
    };
    setEntries((prev) =>
      prev.map((e) => (e.id === updatedEntry.id ? finalEntry : e))
    );
    setLedTick((t) => t + 1);
  };

  // Delete existing log entry
  const handleDeleteEntry = async (entryId: string) => {
    const supabase = createClient();
    const { error } = await (supabase.from('log_entries') as any).delete().eq('id', entryId);

    if (error) {
      console.warn('Supabase delete log entry error, updating local state:', error.message);
    }

    setEntries((prev) => prev.filter((e) => e.id !== entryId));
    setLedTick((t) => t + 1);
  };

  const getLedGlowClass = (colorHex: string) => {
    switch (colorHex) {
      case '#11875D':
        return 'led-glow-green';
      case '#F4CF4F':
        return 'led-glow-yellow';
      case '#FF9B54':
        return 'led-glow-orange';
      case '#F65C66':
        return 'led-glow-red';
      case '#C5324B':
        return 'led-glow-deep-red';
      default:
        return 'led-glow-amber';
    }
  };

  return (
      <div
        className="min-h-screen text-[var(--foreground)] pb-28 relative overflow-x-hidden transition-colors duration-200 select-none touch-pan-y"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* Authentic Güllük Gulf Depth Isobars & Marine Chart Background */}
        <GullukChartBackground />

        {/* Top Header */}
          <header className="sticky top-0 z-30 bg-[var(--header-bg)] backdrop-blur-md border-b border-[var(--header-border)] px-4 py-3 transition-colors duration-200">
            <div className="max-w-md mx-auto flex items-end justify-between">
              <div className="flex flex-col justify-end relative" ref={boatMenuRef}>
                <div className="flex items-center gap-2 leading-none">
                  <button
                    type="button"
                    onClick={() => setIsBoatMenuOpen((prev) => !prev)}
                    className="flex items-center gap-1 text-left group cursor-pointer focus:outline-none"
                    aria-haspopup="listbox"
                    aria-expanded={isBoatMenuOpen}
                    aria-label="Switch vessel"
                  >
                    <h1 className="text-2xl sm:text-[28px] font-black uppercase tracking-wide text-[var(--foreground)] leading-none group-hover:text-amber-400 transition-colors">
                      {boat?.name || 'BOAT LOG'}
                    </h1>
                    <ChevronDown
                      className={`w-4 h-4 text-[var(--text-muted)] group-hover:text-amber-400 transition-transform shrink-0 ${
                        isBoatMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  <span className="text-[11px] font-mono font-bold text-[#c4863e] bg-[#c4863e]/10 px-1.5 py-0.5 rounded border border-[#c4863e]/25">
                    LOG
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)] truncate max-w-[180px] mt-1.5 leading-none">
                  {userEmail}
                </p>

                {/* Vessel Switcher Dropdown */}
                {isBoatMenuOpen && (
                  <div
                    className="helm-panel absolute top-full left-0 mt-2.5 w-64 rounded-2xl p-1.5 shadow-2xl z-50 space-y-1"
                    role="listbox"
                    aria-label="Your boats"
                  >
                    <div className="px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-[var(--text-muted)]">
                      Your Vessels ({boats.length})
                    </div>
                    {boats.map((b) => {
                      const isActive = boat?.id === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onClick={() => {
                            setIsBoatMenuOpen(false);
                            if (!isActive) handleSelectBoat(b.id);
                          }}
                          className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-emerald-500/15 text-[var(--foreground)] border border-emerald-500/35'
                              : 'hover:bg-black/10 dark:hover:bg-white/10 text-[var(--foreground)]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <Ship className={`w-4 h-4 shrink-0 ${isActive ? 'text-emerald-500' : 'text-[var(--text-muted)]'}`} />
                            <div className="min-w-0">
                              <div className="text-sm font-black truncate">{b.name}</div>
                              <div className="text-[10px] text-[var(--text-muted)] font-medium">
                                {b.fuel_capacity_liters} L · {b.pumpout_interval_days}d pump-out
                              </div>
                            </div>
                          </div>
                          {isActive && <Check className="w-4 h-4 text-emerald-500 shrink-0" />}
                        </button>
                      );
                    })}
                    <div className="pt-1 mt-1 border-t border-[var(--card-border)]">
                      <button
                        type="button"
                        onClick={() => {
                          setIsBoatMenuOpen(false);
                          setIsSettingsOpen(true);
                        }}
                        className="w-full px-3 py-2 rounded-xl text-xs font-bold text-amber-500 hover:bg-amber-500/10 flex items-center gap-2 transition-colors cursor-pointer"
                      >
                        <Settings className="w-3.5 h-3.5" />
                        <span>Manage or Add Boat…</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-0.5">
                {/* Vessels & Sharing Settings */}
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(true)}
                  className="w-9 h-9 rounded-xl text-[var(--text-muted)] hover:text-amber-400 hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="Vessels and Sharing Settings"
                  title="Settings"
                >
                  <Settings className="w-5 h-5" />
                </button>
              </div>
            </div>
          </header>

          {/* Co-Owner Boat Join Confirmation Banner */}
          {joinNotice && (
            <div className="max-w-md mx-auto px-4 pt-3 relative z-20">
              <div className="helm-pill-emerald rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-[var(--foreground)]">
                <span>{joinNotice}</span>
                <button
                  type="button"
                  onClick={() => setJoinNotice(null)}
                  className="text-emerald-600 dark:text-emerald-400 font-black px-2 py-0.5 cursor-pointer"
                >
                  OK
                </button>
              </div>
            </div>
          )}

          {/* Full-Screen Server Sync Overlaying Panel */}
          {isLoading && (
            <div
              className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-5 animate-fade-in"
              role="status"
              aria-live="polite"
              aria-label={`Loading: ${loadingStage.label} ${loadingStage.percent}%`}
            >
              <div className="helm-panel w-full max-w-sm rounded-3xl p-7 sm:p-8 text-center space-y-5 relative overflow-hidden">
                <div className="flex flex-col items-center gap-2">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.2)]">
                    <Compass className="w-6 h-6 animate-spin" style={{ animationDuration: '3s' }} />
                  </div>
                  <span className="text-[11px] font-black uppercase tracking-[0.22em] text-[var(--text-muted)]">
                    {boat?.name || 'MYBOYS'} · Vessel Sync
                  </span>
                </div>

                {/* Large Progress Percentage */}
                <div className="text-5xl sm:text-6xl font-black font-mono tracking-tight text-amber-400 leading-none drop-shadow-[0_2px_8px_rgba(245,158,11,0.3)]">
                  {loadingStage.percent}%
                </div>

                {/* Large Status Label */}
                <p className="text-base sm:text-lg font-extrabold text-[var(--foreground)] leading-snug">
                  {loadingStage.label}
                </p>

                {/* Machined Progress Bar */}
                <div className="w-full h-3 rounded-full bg-black/40 dark:bg-black/65 overflow-hidden border border-[var(--card-border)] p-0.5">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#d48211] via-[#f4ad2a] to-[#ffd166] transition-all duration-300 ease-out shadow-[0_0_10px_rgba(244,173,42,0.5)]"
                    style={{ width: `${loadingStage.percent}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Sliding Tab Carousel Container */}
          <div className="relative z-10 w-full overflow-hidden">
            <div
              className={`flex items-start w-full ${
                isDragging
                  ? 'transition-none'
                  : 'transition-transform duration-300 ease-[cubic-bezier(0.25,1,0.5,1)]'
              }`}
              style={{
                transform: `translateX(calc(-${activeTabIndex * 100}% + ${dragOffset}px))`,
              }}
            >
              {/* TAB 0: OVERVIEW */}
              <div className={getTabPaneClass('overview')}>
                <main className="max-w-md mx-auto px-4 pt-3.5 space-y-3">
                  {/* Top Action Buttons */}
                  <section className="grid grid-cols-2 gap-3" aria-label="Quick Actions">
                    <RockerSwitch
                      label="Check Out"
                      variant="primary"
                      ledColorHex={checkInLed.color}
                      ledGlowClass={getLedGlowClass(checkInLed.color)}
                      ledTextLabel={checkInLed.label}
                      onClick={() => setIsCheckInOpen(true)}
                    />

                    <RockerSwitch
                      label="Update"
                      variant="secondary"
                      ledColorHex={updateLed.color}
                      ledGlowClass={getLedGlowClass(updateLed.color)}
                      ledTextLabel={updateLed.label}
                      onClick={() => {
                        setActiveMaintJob(null);
                        setUpdateDefaultTab('refill');
                        setIsUpdateOpen(true);
                      }}
                    />
                  </section>

                  {/* Hero Fuel Semi-Circular Gauge */}
                  <section aria-label="Fuel Tank Level">
                    <FuelTile
                      litersLeft={currentFuelLeft}
                      readingDate={latestFuelEntry?.event_date ?? null}
                      percent={fuelStatus.percent}
                      color={fuelStatus.color}
                      capacityLiters={boat?.fuel_capacity_liters}
                      ready={!isLoading}
                    />
                  </section>

                  {/* 2-Column Circular Gauges: Sanitation Tank & Service */}
                  <section className="grid grid-cols-2 gap-3 items-stretch" aria-label="Tank and Service Gauges">
                    <SanitationTile
                      lastPumpoutDate={lastPumpoutDate}
                      tankStatus={latestReportedTankStatus}
                      daysLeft={sanitationStatus.daysLeft}
                      statusText={sanitationStatus.statusText}
                      color={sanitationStatus.color}
                      intervalDays={boat?.pumpout_interval_days}
                      ready={!isLoading}
                    />

                    <ServiceTile
                      currentHours={currentEngineHours}
                      targetHours={nearestHourJob?.targetReading ?? null}
                      targetJobName={nearestHourJob?.schedule.name ?? null}
                      gaugePercent={engineGaugePercent}
                      gaugeColor={engineGaugeColor}
                      onClick={() => setCurrentTab('maintenance')}
                      ready={!isLoading}
                    />
                  </section>

                  {/* Engine Hours Horizontal Bar */}
                  <section aria-label="Engine Hours">
                    <EngineTile
                      currentHours={currentEngineHours}
                      readingDate={latestEngineEntry?.event_date ?? null}
                    />
                  </section>

                  {/* Upcoming Maintenance & Open Tasks Section */}
                  <section aria-label="Upcoming Maintenance Schedule">
                    <UpcomingMaintenance
                      jobs={dueUpcomingJobs}
                      pendingTasks={pendingTasks}
                      totalSchedulesCount={upcomingJobs.length}
                      isLoading={isLoading}
                      onLogCompletion={handleLogUpcomingCompletion}
                      onCompleteTask={handleCompleteTask}
                      onUpdateSchedule={handleUpdateSchedule}
                      onDeleteSchedule={handleDeleteSchedule}
                      onUpdateTask={handleUpdateTask}
                      onDeleteTask={handleDeleteTask}
                      onNavigateToMaintenanceTab={() => setCurrentTab('maintenance')}
                    />
                  </section>
                </main>
              </div>

              {/* TAB 1: MAINTENANCE */}
              <div className={getTabPaneClass('maintenance')}>
                <main className="max-w-md mx-auto px-4 pt-4 space-y-4">
                  <MaintenanceTab
                    schedules={schedules}
                    tasks={tasks}
                    completedMaintenance={maintenanceEntries}
                    upcomingJobs={upcomingJobs}
                    currentEngineHours={currentEngineHours}
                    onOpenUpdateWithJob={handleLogUpcomingCompletion}
                    onCreateSchedule={handleCreateSchedule}
                    onUpdateSchedule={handleUpdateSchedule}
                    onDeleteSchedule={handleDeleteSchedule}
                    onCreateTask={handleCreateTask}
                    onUpdateTask={handleUpdateTask}
                    onCompleteTask={handleCompleteTask}
                    onDeleteTask={handleDeleteTask}
                    onViewReceipt={(path) => setViewingReceiptPath(path)}
                  />
                </main>
              </div>

              {/* TAB 2: HISTORY */}
              <div className={getTabPaneClass('history')}>
                <main className="max-w-md mx-auto px-4 pt-4 space-y-4">
                  <HistoryTab
                    entries={entries}
                    onViewReceipt={(path) => setViewingReceiptPath(path)}
                    onEditEntry={(entry) => setEditingEntry(entry)}
                  />
                </main>
              </div>

              {/* TAB 3: STATS */}
              <div className={getTabPaneClass('stats')}>
                <main className="max-w-md mx-auto px-4 pt-4 space-y-4">
                  <StatsTab
                    entries={entries}
                    fuelCapacity={boat?.fuel_capacity_liters}
                    boatName={boat?.name}
                  />
                </main>
              </div>
            </div>
          </div>

                {/* Fixed Bottom Navigation */}
                <BottomNav currentTab={currentTab} onSelectTab={(tab) => setCurrentTab(tab)} />

                {/* Modals */}
                <CheckInModal
                  isOpen={isCheckInOpen}
                  onClose={() => setIsCheckInOpen(false)}
                  lastPumpoutDate={lastPumpoutDate}
                  latestEngineHours={currentEngineHours}
                  latestFuelLeft={currentFuelLeft}
                  fuelCapacity={boat?.fuel_capacity_liters}
                  onSave={handleSaveCheckIn}
                />

                <UpdateModal
                  isOpen={isUpdateOpen}
                  onClose={() => {
                    setIsUpdateOpen(false);
                    setActiveMaintJob(null);
                  }}
                  defaultTab={updateDefaultTab}
                  initialMaintenanceJob={activeMaintJob}
                  schedules={schedules}
                  latestFuelLeft={currentFuelLeft}
                  latestEngineHours={currentEngineHours}
                  fuelCapacity={boat?.fuel_capacity_liters}
                  onSaveRefill={handleSaveRefill}
                  onSavePumpout={handleSavePumpout}
                  onSaveMaintenance={handleSaveMaintenance}
                />

                <ReceiptModal
                  receiptPath={viewingReceiptPath}
                  onClose={() => setViewingReceiptPath(null)}
                />

                <EditLogModal
                  isOpen={!!editingEntry}
                  entry={editingEntry}
                  fuelCapacity={boat?.fuel_capacity_liters}
                  onClose={() => setEditingEntry(null)}
                  onSave={handleUpdateEntry}
                  onDelete={handleDeleteEntry}
                  onViewReceipt={(path) => setViewingReceiptPath(path)}
                />

                <SettingsModal
                  isOpen={isSettingsOpen}
                  onClose={() => setIsSettingsOpen(false)}
                  boats={boats}
                  activeBoat={boat}
                  owners={owners}
                  currentUserId={userId}
                  currentUserEmail={userEmail}
                  onSelectBoat={handleSelectBoat}
                  onCreateBoat={handleCreateBoat}
                  onAddOwner={handleAddOwner}
                  onRemoveOwner={handleRemoveOwner}
                  theme={theme}
                  onToggleTheme={toggleTheme}
                  onSignOut={handleSignOut}
                />

                <DebugThemePanel theme={theme} />
              </div>
              );
}
