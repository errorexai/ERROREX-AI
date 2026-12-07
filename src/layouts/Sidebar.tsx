import React from 'react';
import {
  AudioLines,
  Bookmark,
  BookMarked,
  BookOpen,
  Clapperboard,
  Clock,
  Feather,
  FileText,
  Film,
  Hash,
  Image as ImageIcon,
  Lightbulb,
  MessageSquare,
  MessageSquarePlus,
  Music,
  PenTool,
  RefreshCw,
  ScrollText,
  Settings,
  Share2,
  Smile,
  Sparkles,
  Tv,
  User,
  Video,
  X,
} from 'lucide-react';
import { ErrorexLogoMark, LivePenMotion } from '../components/ErrorexLogo';
import { useErrorex } from '../context/ErrorexContext';
import type { NavRoute } from '../types/errorex';

interface NavItemConfig {
  route: NavRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const MAIN_NAV: NavItemConfig[] = [
  { route: 'home', label: 'AI Chat', icon: MessageSquare },
  { route: 'voice', label: 'AI Voice', icon: AudioLines },
  { route: 'writer', label: 'AI Writer', icon: PenTool },
];

const CREATE_NAV: NavItemConfig[] = [
  { route: 'social', label: 'Social Media', icon: Share2 },
  { route: 'poetry', label: 'Poetry', icon: Feather },
  { route: 'ghazal', label: 'Ghazal', icon: ScrollText },
  { route: 'songs', label: 'Songs', icon: Music },
  { route: 'naat', label: 'Naat', icon: Sparkles },
  { route: 'stories', label: 'Stories', icon: BookOpen },
  { route: 'novels', label: 'Novels', icon: BookMarked },
  { route: 'scripts', label: 'Scripts', icon: Video },
  { route: 'ideas', label: 'Content Ideas', icon: Lightbulb },
  { route: 'hashtags', label: 'Hashtags', icon: Hash },
  { route: 'rewriter', label: 'Rewriter', icon: RefreshCw },
  { route: 'image-prompt', label: 'Image Prompt', icon: ImageIcon },
  { route: 'video-prompt', label: 'Video Prompt', icon: Film },
  { route: 'drama-episode', label: 'Drama Episode', icon: Tv },
  { route: 'film-promote', label: 'Film Promote', icon: Clapperboard },
  { route: 'cartoon-promote', label: 'Cartoon Promote', icon: Smile },
];

const MY_SPACE_NAV: NavItemConfig[] = [
  { route: 'history', label: 'History', icon: Clock },
  { route: 'favorites', label: 'Favorites', icon: Bookmark },
  { route: 'drafts', label: 'Saved Drafts', icon: FileText },
];

const SETTINGS_NAV: NavItemConfig[] = [
  { route: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<{ collapsed?: boolean }> = ({ collapsed = false }) => {
  const {
    route,
    navigate,
    startNewChat,
    profile,
    setAuthModalOpen,
    isMobileDrawerOpen,
    setMobileDrawerOpen,
    history,
    favorites,
    drafts,
  } = useErrorex();

  const handleNavClick = (targetRoute: NavRoute) => {
    navigate(targetRoute);
  };

  const renderGroup = (title: string, items: NavItemConfig[], isDrawer: boolean) => (
    <div className={isDrawer ? 'mb-3.5' : 'mb-5'}>
      {(!collapsed || isDrawer) && (
        <div
          className={`px-2 text-[10px] font-semibold tracking-[0.14em] ${isDrawer ? 'mb-1.5' : 'mb-1.5 px-3 text-[11px]'}`}
          style={{ color: 'var(--text-muted)' }}
        >
          {title}
        </div>
      )}
      <nav
        className={isDrawer ? 'grid grid-cols-2 gap-1.5' : 'space-y-0.5'}
        aria-label={title}
      >
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = item.route === 'home' ? route === 'home' || route === 'chat' : route === item.route;
          const badgeCount =
            item.route === 'history'
              ? history.length
              : item.route === 'favorites'
              ? favorites.length
              : item.route === 'drafts'
              ? drafts.length
              : null;

          return (
            <button
              key={item.route}
              type="button"
              onClick={() => handleNavClick(item.route)}
              title={collapsed && !isDrawer ? item.label : undefined}
              className={`group flex items-center justify-between transition-all duration-150 accent-ring-focus ${
                isDrawer
                  ? 'rounded-xl px-2.5 py-2 text-[12px] font-medium'
                  : 'w-full rounded-xl px-3 py-2 text-[13.5px] font-medium'
              } ${
                isActive
                  ? 'shine-active-surface border'
                  : isDrawer
                  ? 'border border-transparent hover:bg-black/5 dark:hover:bg-white/5'
                  : 'border border-transparent hover:bg-black/5 dark:hover:bg-white/5'
              }`}
              style={{
                backgroundColor: isDrawer && !isActive ? 'var(--bg-surface)' : undefined,
                borderColor: isDrawer && !isActive ? 'var(--border-hairline)' : undefined,
                color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span style={{ color: isActive ? 'var(--accent)' : 'var(--text-muted)' }}>
                  <Icon className={isDrawer ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0'} />
                </span>
                {(!collapsed || isDrawer) && <span className="truncate whitespace-nowrap">{item.label}</span>}
              </span>
              {(!collapsed || isDrawer) && badgeCount !== null && badgeCount > 0 && (
                <span
                  className="font-mono-tabular text-[10px] shrink-0 ml-1"
                  style={{ color: isActive ? 'var(--accent)' : 'var(--text-muted)' }}
                >
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );

  const renderSidebarContent = (isDrawer: boolean) => (
    <div
      className="flex h-full flex-col border-r transition-colors"
      style={{
        backgroundColor: 'var(--bg-sidebar)',
        borderColor: 'var(--border-hairline)',
      }}
    >
      {/* Top Brand + Live Pen */}
      <div
        className="live-sync-hairline flex h-14 items-center justify-between px-4 border-b shrink-0"
        style={{ borderColor: 'var(--border-hairline)' }}
      >
        <button
          type="button"
          onClick={() => navigate('home')}
          className={`flex items-center gap-2.5 text-left accent-ring-focus rounded-lg min-w-0 ${
            collapsed && !isDrawer ? 'mx-auto' : ''
          }`}
        >
          <ErrorexLogoMark size={isDrawer ? 28 : 30} className="shrink-0" />
          {(!collapsed || isDrawer) && (
            <div className="min-w-0">
              <span
                className="block text-[15px] font-bold tracking-[0.06em] whitespace-nowrap"
                style={{ color: 'var(--text-primary)' }}
              >
                ERROREX AI
              </span>
            </div>
          )}
        </button>

        {isDrawer ? (
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            className="md:hidden rounded-lg p-1.5 accent-ring-focus"
            style={{ color: 'var(--text-secondary)' }}
            aria-label="Close navigation menu"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          !collapsed && (
            <div className="flex items-center shrink-0" aria-hidden="true">
              <LivePenMotion size="sm" />
            </div>
          )
        )}
      </div>

      {/* Scrollable Nav */}
      <div className={`flex-1 overflow-y-auto ${isDrawer ? 'px-3 py-3' : 'px-3 py-4'}`}>
        {!collapsed || isDrawer ? (
          <button
            type="button"
            onClick={startNewChat}
            className={`shine-btn flex w-full items-center justify-center gap-2 rounded-xl text-xs font-semibold tracking-wide active:scale-[0.99] accent-ring-focus ${
              isDrawer ? 'mb-3.5 px-3 py-2' : 'mb-5 px-3.5 py-2.5'
            }`}
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            <span>New Chat</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={startNewChat}
            title="New Chat"
            aria-label="New Chat"
            className="shine-btn mb-5 flex h-10 w-full items-center justify-center rounded-xl active:scale-[0.98] accent-ring-focus"
          >
            <MessageSquarePlus className="h-4 w-4" />
          </button>
        )}

        {renderGroup('MAIN', MAIN_NAV, isDrawer)}
        {renderGroup('CREATE', CREATE_NAV, isDrawer)}
        {renderGroup('MY SPACE', MY_SPACE_NAV, isDrawer)}
        {renderGroup('SETTINGS', SETTINGS_NAV, isDrawer)}
      </div>

      {/* Bottom User Profile -> opens Settings & Profile */}
      <div
        className="border-t p-2.5 shrink-0"
        style={{ borderColor: 'var(--border-hairline)' }}
      >
        <button
          type="button"
          onClick={() => navigate('settings')}
          className="flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5 min-w-0 accent-ring-focus"
        >
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs font-semibold"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'color-mix(in srgb, var(--accent) 30%, transparent)',
              color: 'var(--accent)',
            }}
          >
            {profile.isGuest ? <User className="h-4 w-4" /> : profile.name.slice(0, 2).toUpperCase()}
          </div>
          {(!collapsed || isDrawer) && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                {profile.name}
              </p>
              <p className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {profile.isGuest ? 'Account & Settings' : profile.email}
              </p>
            </div>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop / Tablet Sidebar */}
      <aside
        className={`hidden md:block shrink-0 h-screen sticky top-0 transition-[width] duration-200 ${
          collapsed ? 'w-[74px]' : 'w-[264px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {isMobileDrawerOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[294px] max-w-[88vw] h-full">{renderSidebarContent(true)}</aside>
        </div>
      )}
    </>
  );
};
