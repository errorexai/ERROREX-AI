import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CloudUpload,
  Download,
  Info,
  LogOut,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  User,
  UserX,
} from 'lucide-react';
import { ErrorexLogoMark } from '../components/ErrorexLogo';
import { SHINE_COLORS, STUDIO_LANGUAGES } from '../constants/themes';
import { useErrorex } from '../context/ErrorexContext';
import type { LanguageOption, LengthOption, ThemeAppearance, ToneOption } from '../types/errorex';
import { formatRelativeDate } from '../utils/rtl';

export type SettingsTab = 'preferences' | 'about';

export const SettingsPage: React.FC<{ initialTab?: SettingsTab }> = ({ initialTab = 'preferences' }) => {
  const {
    settings,
    updateSettings,
    setAppearance,
    setShineColor,
    resolvedTheme,
    clearAllHistory,
    clearAllFavorites,
    clearAllDrafts,
    profile,
    setAuthModalOpen,
    logoutUser,
    deleteAccountPermanently,
    navigate,
    showToast,
    backups,
    backupsBusy,
    createCloudBackup,
    restoreCloudBackup,
    deleteCloudBackup,
    exportBackupJson,
  } = useErrorex();

  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [confirmClear, setConfirmClear] = useState<'history' | 'favorites' | 'drafts' | null>(null);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [backupLabel, setBackupLabel] = useState('');

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handlePermanentDelete = async () => {
    setDeletingAccount(true);
    try {
      await deleteAccountPermanently();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not remove account right now.');
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 md:px-8 md:py-8 space-y-7">
      {/* Header + 100% FREE Studio Banner */}
      <div
        className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between"
        style={{ borderColor: 'var(--border-hairline)' }}
      >
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em]" style={{ color: 'var(--accent)' }}>
            STUDIO CONTROL CENTER
          </p>
          <h1 className="font-editorial mt-1 text-3xl sm:text-4xl font-semibold" style={{ color: 'var(--text-primary)' }}>
            Settings
          </h1>
        </div>

        {/* 100% FREE · Free AI Creative Studio · Create without limits */}
        <div
          className="shine-active-surface rounded-2xl border px-4 py-3 sm:min-w-[235px]"
          style={{ borderColor: 'color-mix(in srgb, var(--accent) 45%, transparent)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider" style={{ color: 'var(--accent)' }}>
              <Sparkles className="h-3.5 w-3.5" />
              100% FREE
            </span>
            <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
              Free AI Creative Studio
            </span>
          </div>
          <p className="mt-0.5 text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
            Create without limits
          </p>
        </div>
      </div>

      {/* Unified Settings Navigation Tabs */}
      <div
        className="inline-flex flex-wrap gap-1.5 rounded-2xl border p-1.5"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        role="tablist"
        aria-label="Settings sections"
      >
        {(
          [
            { id: 'preferences', label: 'Preferences & Shine', icon: SlidersHorizontal },
            { id: 'about', label: 'About', icon: Info },
          ] as Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all accent-ring-focus ${
                isActive ? 'shine-btn' : ''
              }`}
              style={isActive ? undefined : { color: 'var(--text-secondary)' }}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PREFERENCES & SHINE */}
      {activeTab === 'preferences' && (
        <div className="space-y-5">
          {/* 1. Profile & Account */}
          <section
            className="rounded-2xl border p-5 space-y-4"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-xl border"
                  style={{ backgroundColor: 'var(--accent-soft)', borderColor: 'var(--border-hairline)', color: 'var(--accent)' }}
                >
                  <User className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {profile.name}
                  </p>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {profile.email || 'Account'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="shine-btn rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  Manage Account
                </button>
                {!profile.isGuest && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAccount((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold"
                    style={{
                      borderColor: 'rgba(220, 38, 38, 0.45)',
                      backgroundColor: 'rgba(220, 38, 38, 0.1)',
                      color: '#ef4444',
                    }}
                  >
                    <UserX className="h-3.5 w-3.5" />
                    <span>Remove Account Permanent</span>
                  </button>
                )}
                {!profile.isGuest && (
                  <button
                    type="button"
                    onClick={logoutUser}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium"
                    style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Logout</span>
                  </button>
                )}
              </div>
            </div>

            {confirmDeleteAccount && !profile.isGuest && (
              <div
                className="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between"
                style={{
                  borderColor: 'rgba(220, 38, 38, 0.5)',
                  backgroundColor: 'rgba(220, 38, 38, 0.08)',
                }}
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: '#ef4444' }} />
                  <div>
                    <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Permanently remove this account?
                    </p>
                    <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Your account, profile, chats, history, favorites, drafts, and backups will be permanently erased and cannot be recovered.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={deletingAccount}
                    onClick={handlePermanentDelete}
                    className="rounded-xl px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
                    style={{ backgroundColor: '#dc2626' }}
                  >
                    {deletingAccount ? 'Removing...' : 'Yes, Remove Permanently'}
                  </button>
                  <button
                    type="button"
                    disabled={deletingAccount}
                    onClick={() => setConfirmDeleteAccount(false)}
                    className="rounded-xl border px-3.5 py-2 text-xs font-medium"
                    style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 2. Theme Mode: Dark / Light / System */}
          <section
            className="rounded-2xl border p-5 space-y-3.5"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Theme Mode
            </h2>

            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              {(
                [
                  { id: 'dark', label: 'Dark', icon: Moon },
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'system', label: 'System', icon: Monitor },
                ] as Array<{ id: ThemeAppearance; label: string; icon: React.ComponentType<{ className?: string }> }>
              ).map((mode) => {
                const Icon = mode.icon;
                const active = settings.appearance === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setAppearance(mode.id);
                      showToast(`${mode.label} Mode ✓`);
                    }}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs sm:text-sm font-semibold transition-all accent-ring-focus ${
                      active ? 'shine-active-surface' : ''
                    }`}
                    style={{
                      backgroundColor: active ? undefined : 'var(--bg-elevated)',
                      borderColor: active ? 'var(--accent)' : 'var(--border-hairline)',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Theme Colors (Pure Glowing Orbs — No Names) */}
          <section
            className="rounded-2xl border p-5 space-y-4"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4" style={{ color: 'var(--accent)' }} />
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Theme Colors
              </h2>
            </div>

            <div className="grid grid-cols-4 gap-3 sm:grid-cols-6">
              {SHINE_COLORS.map((color) => {
                const active = settings.shineColor === color.id;
                const baseHex = resolvedTheme === 'dark' ? color.darkHex : color.lightHex;
                const highlightHex = resolvedTheme === 'dark' ? color.darkHighlight : color.lightHighlight;
                const deepHex = resolvedTheme === 'dark' ? color.darkDeep : color.lightDeep;
                return (
                  <button
                    key={color.id}
                    type="button"
                    onClick={() => {
                      setShineColor(color.id);
                      showToast('Theme updated ✓');
                    }}
                    aria-label={color.name}
                    title={color.name}
                    className={`group relative flex h-14 items-center justify-center rounded-2xl border transition-all accent-ring-focus ${
                      active ? 'shine-active-surface scale-[1.03]' : 'hover:scale-[1.03]'
                    }`}
                    style={{
                      backgroundColor: active ? undefined : 'var(--bg-elevated)',
                      borderColor: active ? baseHex : 'var(--border-hairline)',
                    }}
                  >
                    <span
                      className="shine-swatch relative flex h-9 w-9 items-center justify-center rounded-full border"
                      style={{
                        background:
                          color.customGradient ||
                          `radial-gradient(circle at 28% 22%, #ffffff 0%, ${highlightHex} 24%, ${baseHex} 58%, ${deepHex} 100%)`,
                        borderColor: 'rgba(255,255,255,0.68)',
                        boxShadow: `0 0 26px 0px ${color.glow}, inset 0 2px 6px rgba(255,255,255,0.78)`,
                      }}
                    >
                      <span
                        className="pointer-events-none absolute top-1 left-1.5 h-2 w-3.5 rounded-full opacity-90 blur-[0.5px]"
                        style={{ background: 'rgba(255,255,255,0.95)' }}
                      />
                      {active && (
                        <Check
                          className="relative z-10 h-4 w-4 drop-shadow"
                          style={{ color: resolvedTheme === 'dark' ? color.darkFg : color.lightFg }}
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4. Studio Defaults */}
          <section
            className="rounded-2xl border p-5 space-y-4"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Studio Defaults
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Interface Language
                </label>
                <select
                  value={settings.interfaceLanguage}
                  onChange={(e) => {
                    updateSettings({ interfaceLanguage: e.target.value as 'English' | 'Urdu' | 'Roman Urdu' });
                    showToast('Preferences updated ✓');
                  }}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {['English', 'Urdu', 'Roman Urdu'].map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Default Studio Language
                </label>
                <select
                  value={settings.defaultLanguage}
                  onChange={(e) => {
                    updateSettings({ defaultLanguage: e.target.value as LanguageOption });
                    showToast('Preferences updated ✓');
                  }}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {STUDIO_LANGUAGES.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Default Tone
                </label>
                <select
                  value={settings.defaultTone}
                  onChange={(e) => {
                    updateSettings({ defaultTone: e.target.value as ToneOption });
                    showToast('Preferences updated ✓');
                  }}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {['Professional', 'Creative', 'Romantic', 'Emotional', 'Funny', 'Motivational', 'Sad', 'Attitude'].map(
                    (t) => (
                      <option key={t}>{t}</option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Default Length
                </label>
                <select
                  value={settings.defaultLength}
                  onChange={(e) => {
                    updateSettings({ defaultLength: e.target.value as LengthOption });
                    showToast('Preferences updated ✓');
                  }}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {['Short', 'Medium', 'Long'].map((len) => (
                    <option key={len}>{len}</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* 5. Backup & Restore */}
          <section
            className="rounded-2xl border p-5 space-y-4"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Account Backup &amp; Restore
                </h2>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Your chats, history, favorites, drafts, and theme preferences stay synced automatically. Create restore points or export anytime.
                </p>
              </div>
              <button
                type="button"
                onClick={exportBackupJson}
                className="inline-flex items-center gap-1.5 self-start rounded-xl border px-3.5 py-2 text-xs font-medium shrink-0"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              >
                <Download className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                <span>Download Backup (.json)</span>
              </button>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={backupLabel}
                onChange={(e) => setBackupLabel(e.target.value)}
                placeholder="Optional backup label (e.g., Before Publish)..."
                className="flex-1 rounded-xl border px-3.5 py-2 text-xs outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="button"
                disabled={backupsBusy}
                onClick={async () => {
                  await createCloudBackup(backupLabel);
                  setBackupLabel('');
                }}
                className="shine-btn inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 shrink-0"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                <span>{backupsBusy ? 'Backing up...' : 'Save Cloud Backup'}</span>
              </button>
            </div>

            {backups.length > 0 && (
              <div className="space-y-2 pt-1">
                {backups.map((bkp) => (
                  <div
                    key={bkp.id}
                    className="flex flex-col gap-2 rounded-xl border px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-hairline)' }}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {bkp.label}
                      </p>
                      <p className="font-mono-tabular text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {formatRelativeDate(bkp.createdAt)} · {bkp.summary.threadsCount} chats · {bkp.summary.historyCount} history · {bkp.summary.favoritesCount} favorites · {bkp.summary.draftsCount} drafts
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={backupsBusy}
                        onClick={() => restoreCloudBackup(bkp.id)}
                        className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50"
                        style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                      >
                        <RotateCcw className="h-3 w-3" style={{ color: 'var(--accent)' }} />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        disabled={backupsBusy}
                        onClick={() => deleteCloudBackup(bkp.id)}
                        aria-label="Delete backup"
                        className="inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs disabled:opacity-50"
                        style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 6. Clear Data */}
          <section
            className="rounded-2xl border p-5 space-y-3.5"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Clear Data
            </h2>

            <div className="flex flex-wrap gap-2.5">
              {(
                [
                  { id: 'history', label: 'Clear History', action: clearAllHistory },
                  { id: 'favorites', label: 'Clear Favorites', action: clearAllFavorites },
                  { id: 'drafts', label: 'Clear Drafts', action: clearAllDrafts },
                ] as const
              ).map((item) => (
                <div key={item.id} className="flex items-center gap-2">
                  {confirmClear === item.id ? (
                    <div className="flex items-center gap-1.5 rounded-xl border px-3 py-1.5" style={{ borderColor: 'var(--accent)' }}>
                      <span className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                        Confirm?
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          item.action();
                          setConfirmClear(null);
                        }}
                        className="rounded-lg px-2.5 py-1 text-xs font-semibold"
                        style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                      >
                        Yes, Clear
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(null)}
                        className="rounded-lg px-2 py-1 text-xs"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(item.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium"
                      style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{item.label}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: ABOUT */}
      {activeTab === 'about' && (
        <div
          className="rounded-2xl border p-6 sm:p-8 space-y-6"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <ErrorexLogoMark size={40} />
              <div>
                <p className="text-[11px] font-semibold tracking-[0.2em]" style={{ color: 'var(--accent)' }}>
                  FREE AI CREATIVE STUDIO
                </p>
                <h2 className="font-editorial text-3xl sm:text-4xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                  ERROREX AI
                </h2>
              </div>
            </div>

            <div
              className="rounded-xl border px-3.5 py-2"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'color-mix(in srgb, var(--accent) 40%, transparent)',
              }}
            >
              <span className="text-xs font-bold tracking-wider" style={{ color: 'var(--accent)' }}>
                100% FREE
              </span>
              <span className="mx-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                ·
              </span>
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Create without limits
              </span>
            </div>
          </div>

          <p className="font-editorial text-2xl italic" style={{ color: 'var(--accent)' }}>
            Create Anything. Write Everything.
          </p>

          <div className="space-y-4 text-[15px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            <p>
              ERROREX AI is a calm, editorial creative workspace built by <strong style={{ color: 'var(--text-primary)' }}>MAYA RAJPOOT</strong> to turn raw thoughts into memorable written expression—from friendly everyday Q&amp;A and refined articles to multi-platform social campaigns, classical Urdu Ghazals, soulful poetry, original songs, and video scripts.
            </p>
            <p>
              Designed around clarity, craft, and zero distraction, ERROREX AI keeps every creative instrument at your fingertips in one unified studio—100% free, with no paywalls or creative limits.
            </p>
          </div>

          <div
            className="rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-hairline)' }}
          >
            <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Created &amp; Owned by
            </span>
            <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              MAYA RAJPOOT
            </span>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('home')}
              className="shine-btn rounded-xl px-5 py-2.5 text-xs font-semibold"
            >
              Open Friendly Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('preferences')}
              className="rounded-xl border px-5 py-2.5 text-xs font-medium"
              style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
            >
              Customize Shine Theme
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
