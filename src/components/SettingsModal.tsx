'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Ship,
  Plus,
  Users,
  QrCode,
  Share2,
  Copy,
  Check,
  CheckCircle2,
  UserPlus,
  AlertCircle,
  Sun,
  Moon,
  LogOut,
} from 'lucide-react';
import { Boat, BoatMember } from '@/lib/types';
import { DEMO_BOAT_ID } from '@/lib/demoBoat';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  boats: Boat[];
  activeBoat: Boat | null;
  owners: BoatMember[];
  currentUserId: string | null;
  currentUserEmail: string | null;
  onSelectBoat: (boatId: string) => void;
  onCreateBoat: (data: {
    name: string;
    fuelCapacity: number;
    pumpoutInterval: number;
    oilChangeHours: number;
  }) => Promise<void>;
  onAddOwner: (email: string) => Promise<void>;
  onRemoveOwner: (member: BoatMember) => Promise<void>;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onSignOut: () => void;
}

const basePath =
  process.env.NEXT_PUBLIC_BASE_PATH ??
  (process.env.NODE_ENV === 'production' ? '/MYBOYS' : '');

export function SettingsModal({
  isOpen,
  onClose,
  boats,
  activeBoat,
  owners,
  currentUserId,
  currentUserEmail,
  onSelectBoat,
  onCreateBoat,
  onAddOwner,
  onRemoveOwner,
  theme,
  onToggleTheme,
  onSignOut,
}: SettingsModalProps) {
  const [showAddBoat, setShowAddBoat] = useState(false);
  const [boatName, setBoatName] = useState('');
  const [fuelCap, setFuelCap] = useState('270');
  const [pumpDays, setPumpDays] = useState('20');
  const [oilChangeHours, setOilChangeHours] = useState('100');
  const [isCreatingBoat, setIsCreatingBoat] = useState(false);
  const [boatError, setBoatError] = useState<string | null>(null);

  const [ownerEmail, setOwnerEmail] = useState('');
  const [isAddingOwner, setIsAddingOwner] = useState(false);
  const [removingOwnerId, setRemovingOwnerId] = useState<string | null>(null);
  const [ownerFeedback, setOwnerFeedback] = useState<string | null>(null);

  const [qrMode, setQrMode] = useState<'app' | 'boat'>('app');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const shareUrl =
    qrMode === 'boat' && activeBoat
      ? `${origin}${basePath}/?joinBoat=${encodeURIComponent(activeBoat.id)}&boatName=${encodeURIComponent(
          activeBoat.name
        )}&fuelCap=${activeBoat.fuel_capacity_liters}&pumpDays=${activeBoat.pumpout_interval_days}`
      : `${origin}${basePath}/login`;

  useEffect(() => {
    if (!isOpen || !origin) return;
    let cancelled = false;
    QRCode.toDataURL(shareUrl, {
      width: 240,
      margin: 2,
      color: {
        dark: '#091322',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, shareUrl, origin]);

  if (!isOpen) return null;

  const handleCreateBoatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBoatError(null);

    const trimmed = boatName.trim();
    const cap = parseFloat(fuelCap);
    const days = parseInt(pumpDays, 10);
    const oilHours = parseFloat(oilChangeHours);

    if (!trimmed) {
      setBoatError('Please enter a vessel name.');
      return;
    }
    if (isNaN(cap) || cap <= 0) {
      setBoatError('Fuel capacity must be greater than 0.');
      return;
    }
    if (isNaN(days) || days <= 0) {
      setBoatError('Pump-out interval must be at least 1 day.');
      return;
    }
    if (isNaN(oilHours) || oilHours <= 0) {
      setBoatError('Oil change interval must be greater than 0 hours.');
      return;
    }

    setIsCreatingBoat(true);
    try {
      await onCreateBoat({
        name: trimmed,
        fuelCapacity: cap,
        pumpoutInterval: days,
        oilChangeHours: oilHours,
      });
      setBoatName('');
      setFuelCap('270');
      setPumpDays('20');
      setOilChangeHours('100');
      setShowAddBoat(false);
    } catch (err: unknown) {
      setBoatError(err instanceof Error ? err.message : 'Could not create vessel.');
    } finally {
      setIsCreatingBoat(false);
    }
  };

  const handleAddOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOwnerFeedback(null);
    const trimmed = ownerEmail.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      setOwnerFeedback('Enter a valid co-owner email address.');
      return;
    }
    setIsAddingOwner(true);
    try {
      await onAddOwner(trimmed);
      setOwnerEmail('');
      setOwnerFeedback(`Added ${trimmed}. They can also scan the Boat QR below to link automatically.`);
    } catch (err: unknown) {
      setOwnerFeedback(err instanceof Error ? err.message : 'Could not add owner.');
    } finally {
      setIsAddingOwner(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/65 sm:bg-black/75 sm:backdrop-blur-md sm:items-center sm:justify-center sm:p-4 animate-fade-in">
      <div
        className="w-full sm:max-w-xl flex-1 sm:flex-initial flex flex-col bg-[var(--modal-bg)] sm:border sm:border-[var(--modal-border)] sm:rounded-3xl sm:shadow-2xl overflow-hidden text-[var(--foreground)] sm:max-h-[92vh]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-7 py-4 border-b border-[var(--card-border)] bg-[var(--header-bg)] shrink-0">
          <div>
            <h2 id="settings-title" className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
              <Ship className="w-5 h-5 text-amber-500" />
              <span>Vessels & Sharing</span>
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
              Switch boats, manage co-owners, or share via QR code
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2.5 rounded-xl bg-black/10 dark:bg-white/10 text-[var(--text-muted)] hover:text-[var(--foreground)] transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* 1. VESSELS / SWITCH BOAT */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-widest text-amber-500 flex items-center gap-1.5">
                <Ship className="w-4 h-4" />
                <span>My Boats ({boats.length})</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowAddBoat((prev) => !prev)}
                className="helm-btn-gold px-3 py-1.5 rounded-xl text-[#05080e] font-black text-xs flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 stroke-[3]" />
                <span>Add Boat</span>
              </button>
            </div>

            {showAddBoat && (
              <form
                onSubmit={handleCreateBoatSubmit}
                className="helm-panel rounded-2xl p-4 space-y-3 animate-fade-in"
              >
                {boatError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{boatError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-black uppercase tracking-wider text-[var(--text-muted)] mb-1">
                    Vessel Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Sea Breeze"
                    value={boatName}
                    onChange={(e) => setBoatName(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-[var(--input-bg)] border border-[var(--input-border)] text-sm font-bold text-[var(--foreground)] focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-[var(--text-muted)] mb-1">
                      Fuel Cap (L)
                    </label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={fuelCap}
                      onChange={(e) => setFuelCap(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-[var(--input-bg)] border border-[var(--input-border)] text-sm font-mono font-bold text-[var(--foreground)] focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-[var(--text-muted)] mb-1">
                      Pump-out (Days)
                    </label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={pumpDays}
                      onChange={(e) => setPumpDays(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-[var(--input-bg)] border border-[var(--input-border)] text-sm font-mono font-bold text-[var(--foreground)] focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-black uppercase tracking-wider text-[var(--text-muted)] mb-1">
                      Oil Change (Hrs)
                    </label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={oilChangeHours}
                      onChange={(e) => setOilChangeHours(e.target.value)}
                      className="w-full h-11 px-3 rounded-xl bg-[var(--input-bg)] border border-[var(--input-border)] text-sm font-mono font-bold text-[var(--foreground)] focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAddBoat(false)}
                    className="helm-btn-slate flex-1 h-10 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isCreatingBoat}
                    className="helm-btn-gold flex-1 h-10 rounded-xl text-xs font-black text-[#05080e] cursor-pointer disabled:opacity-50"
                  >
                    {isCreatingBoat ? 'Creating…' : 'Create Boat'}
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2">
              {boats.map((b) => {
                const isActive = activeBoat?.id === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      onSelectBoat(b.id);
                      if (!isActive) onClose();
                    }}
                    className={`w-full rounded-2xl p-3.5 flex items-center justify-between gap-3 transition-all cursor-pointer text-left ${
                      isActive
                        ? 'helm-pill-emerald'
                        : 'helm-panel hover:border-amber-500/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm sm:text-base font-black text-[var(--foreground)] truncate">
                        {b.name}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] font-medium mt-0.5">
                        Fuel: {b.fuel_capacity_liters} L · Pump-out: {b.pumpout_interval_days} days
                      </div>
                    </div>

                    {isActive ? (
                      <span className="inline-flex items-center gap-1 text-xs font-black px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40 shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Active
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-amber-500 shrink-0">
                        Switch →
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. OWNERS / CO-OWNERS */}
          {activeBoat && (
            <section className="space-y-3">
              <h3 className="text-xs font-black uppercase tracking-widest text-amber-500 flex items-center gap-1.5">
                <Users className="w-4 h-4" />
                <span>Owners of {activeBoat.name}</span>
              </h3>

              <div className="helm-panel rounded-2xl p-3.5 space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {owners.length > 0 ? (
                    (() => {
                      const creator = activeBoat.id !== DEMO_BOAT_ID ? owners[0] : null;
                      const isCreator = Boolean(
                        creator &&
                          ((currentUserId && creator.user_id === currentUserId) ||
                            (currentUserEmail && creator.user_email === currentUserEmail))
                      );
                      return owners.map((m) => {
                        const isThisCreator = creator?.id === m.id;
                        const canDelete =
                          isCreator &&
                          !isThisCreator &&
                          (!currentUserId || m.user_id !== currentUserId);
                        return (
                          <span
                            key={m.id}
                            className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg bg-[var(--subcard-bg)] border border-[var(--subcard-border)] text-[var(--foreground)]"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            <span>{m.user_email || m.user_id.slice(0, 8)}</span>
                            {isThisCreator && (
                              <span className="text-[10px] font-black uppercase tracking-wider text-amber-500">
                                Creator
                              </span>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                disabled={removingOwnerId === m.id}
                                onClick={async () => {
                                  setOwnerFeedback(null);
                                  setRemovingOwnerId(m.id);
                                  try {
                                    await onRemoveOwner(m);
                                    setOwnerFeedback(
                                      `Removed ${m.user_email || m.user_id.slice(0, 8)}.`
                                    );
                                  } catch (err: unknown) {
                                    setOwnerFeedback(
                                      err instanceof Error ? err.message : 'Could not remove co-owner.'
                                    );
                                  } finally {
                                    setRemovingOwnerId(null);
                                  }
                                }}
                                className="ml-0.5 w-4 h-4 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer disabled:opacity-40"
                                aria-label={`Remove co-owner ${m.user_email || m.user_id}`}
                                title="Remove co-owner"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </span>
                        );
                      });
                    })()
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg bg-[var(--subcard-bg)] border border-[var(--subcard-border)] text-[var(--foreground)]">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      {currentUserEmail || 'Current Owner'}
                    </span>
                  )}
                </div>

                <form onSubmit={handleAddOwnerSubmit} className="flex items-center gap-2">
                  <input
                    type="email"
                    placeholder="Co-owner email (e.g. partner@email.com)"
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[var(--input-bg)] border border-[var(--input-border)] text-xs sm:text-sm font-semibold text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="submit"
                    disabled={isAddingOwner || !ownerEmail.trim()}
                    className="helm-btn-slate h-10 px-3.5 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{isAddingOwner ? 'Adding…' : 'Add'}</span>
                  </button>
                </form>

                {ownerFeedback && (
                  <p className="text-[11px] font-semibold text-amber-500">{ownerFeedback}</p>
                )}
              </div>
            </section>
          )}

          {/* 3. QR CODE SHARING (APP ONLY vs CO-OWNER BOAT INVITE) */}
          <section className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-widest text-amber-500 flex items-center gap-1.5">
              <QrCode className="w-4 h-4" />
              <span>Share via QR Code</span>
            </h3>

            <div className="helm-panel rounded-2xl p-4 space-y-4">
              {/* Two Share Modes */}
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-black/10 dark:bg-white/5 rounded-xl border border-[var(--card-border)]">
                <button
                  type="button"
                  onClick={() => setQrMode('app')}
                  className={`py-2 px-2.5 rounded-lg text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    qrMode === 'app'
                      ? 'helm-btn-gold text-[#05080e]'
                      : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share App</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQrMode('boat')}
                  disabled={!activeBoat}
                  className={`py-2 px-2.5 rounded-lg text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                    qrMode === 'boat'
                      ? 'helm-btn-gold text-[#05080e]'
                      : 'text-[var(--text-muted)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <Ship className="w-3.5 h-3.5" />
                  <span>Share Boat</span>
                </button>
              </div>

              <div className="flex flex-col items-center text-center space-y-3">
                <p className="text-xs text-[var(--text-muted)] font-medium leading-relaxed max-w-xs">
                  {qrMode === 'app' ? (
                    <>
                      Share the <strong className="text-[var(--foreground)]">Boat Log app</strong> only. Recipients sign up and create their own vessel.
                    </>
                  ) : (
                    <>
                      Share <strong className="text-[var(--foreground)]">{activeBoat?.name}</strong> as co-owner. Scanning pulls vessel info and links the user to this boat.
                    </>
                  )}
                </p>

                {qrDataUrl ? (
                  <div className="p-3 rounded-2xl bg-white border border-slate-300 shadow-md">
                    <img
                      src={qrDataUrl}
                      alt={qrMode === 'app' ? 'Share App QR Code' : `Share ${activeBoat?.name} QR Code`}
                      className="w-44 h-44 block"
                    />
                  </div>
                ) : (
                  <div className="w-44 h-44 rounded-2xl bg-[var(--subcard-bg)] flex items-center justify-center text-xs text-[var(--text-muted)]">
                    Generating QR…
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="helm-btn-slate px-4 h-9 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedUrl ? 'Link Copied!' : 'Copy Share Link'}</span>
                </button>
              </div>
            </div>
          </section>

          {/* 4. APPEARANCE & ACCOUNT */}
          <section className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-widest text-amber-500">
              Appearance & Account
            </h3>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onToggleTheme}
                className="helm-panel rounded-2xl p-3.5 flex items-center justify-center gap-2 text-xs sm:text-sm font-black text-[var(--foreground)] hover:border-amber-500/50 transition-colors cursor-pointer"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="w-4 h-4 text-amber-400" />
                    <span>Day Mode</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4 text-indigo-400" />
                    <span>Night Mode</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onSignOut}
                className="helm-panel rounded-2xl p-3.5 flex items-center justify-center gap-2 text-xs sm:text-sm font-black text-rose-400 hover:border-rose-500/50 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
