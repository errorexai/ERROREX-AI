import React, { useState } from 'react';
import { AudioLines, Bell, Menu, PanelLeftClose, PanelLeftOpen, Search } from 'lucide-react';
import { LivePenMotion } from '../components/ErrorexLogo';
import { useErrorex } from '../context/ErrorexContext';

interface TopBarProps {
  sidebarCollapsed: boolean;
  onToggleCollapse: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ sidebarCollapsed, onToggleCollapse }) => {
  const {
    setSearchOpen,
    setMobileDrawerOpen,
    navigate,
    notifications,
    markAllNotificationsRead,
    setVoiceModeOpen,
  } = useErrorex();

  const [notifOpen, setNotifOpen] = useState(false);
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <header
      className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b px-3.5 md:px-6 backdrop-blur-md transition-colors"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 88%, transparent)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      <span className="live-sync-hairline pointer-events-none !absolute inset-x-0 bottom-0 h-[2px]" aria-hidden="true" />
      {/* Left: Drawer / Collapse + Search trigger */}
      <div className="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-0 max-w-md">
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className="md:hidden inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors accent-ring-focus"
          style={{
            borderColor: 'var(--border-hairline)',
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--text-primary)',
          }}
          aria-label="Open menu"
        >
          <Menu className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden md:inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors accent-ring-focus"
          style={{
            borderColor: 'var(--border-hairline)',
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--text-secondary)',
          }}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="flex flex-1 items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left text-sm transition-colors min-w-0 accent-ring-focus"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-muted)',
          }}
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="truncate text-xs sm:text-sm">Search anything...</span>
          </span>
          <kbd
            className="hidden sm:inline-block rounded border px-1.5 py-0.5 font-mono-tabular text-[11px] shrink-0"
            style={{
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-muted)',
            }}
          >
            Ctrl + K
          </kbd>
        </button>
      </div>

      {/* Right: Studio Settings Shortcut & Notifications */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => navigate('settings')}
          className="inline-flex h-9 w-10 items-center justify-center rounded-xl border transition-colors accent-ring-focus"
          style={{
            borderColor: 'var(--border-hairline)',
            backgroundColor: 'var(--bg-surface)',
          }}
          aria-label="Studio settings & account"
          title="Settings & Account"
        >
          <LivePenMotion size="sm" />
        </button>

        {/* Live Voice Mode Button (beside Notifications) */}
        <button
          type="button"
          onClick={() => setVoiceModeOpen(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors accent-ring-focus hover:border-[var(--accent)] whitespace-nowrap shrink-0"
          style={{
            borderColor: 'color-mix(in srgb, var(--accent) 45%, var(--border-hairline))',
            backgroundColor: 'var(--accent-soft)',
            color: 'var(--accent)',
          }}
          aria-label="Open ERROREX Voice Mode"
          title="Voice Chat — Bol kar baat karein"
        >
          <AudioLines className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">Voice</span>
        </button>

        {/* Notifications */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((p) => !p);
              if (!notifOpen && unreadCount > 0) {
                markAllNotificationsRead();
              }
            }}
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors accent-ring-focus"
            style={{
              borderColor: 'var(--border-hairline)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-secondary)',
            }}
            aria-label="Notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span
                className="absolute top-2 right-2 h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
            )}
          </button>

          {notifOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setNotifOpen(false)} aria-hidden="true" />
              <div
                className="absolute right-0 mt-2 z-40 w-80 max-w-[90vw] rounded-2xl border p-4 shadow-xl"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-wider" style={{ color: 'var(--text-primary)' }}>
                    Notifications
                  </span>
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Studio updates
                  </span>
                </div>
                <div className="space-y-2.5">
                  {notifications.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border p-3"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        borderColor: 'var(--border-hairline)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {item.title}
                        </p>
                        <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {item.time}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                        {item.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
