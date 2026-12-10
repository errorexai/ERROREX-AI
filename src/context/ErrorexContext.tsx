import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getShineColor } from '../constants/themes';
import { aiService, type CloudBackupSummary, type WorkspaceSyncPayload } from '../services/aiService';
import { DEFAULT_PROFILE, DEFAULT_SETTINGS, storageService } from '../services/storageService';
import type {
  ChatMessage,
  ChatThread,
  DraftItem,
  FavoriteItem,
  HistoryCategory,
  HistoryItem,
  NavRoute,
  NotificationItem,
  ShineColorId,
  ThemeAppearance,
  UserProfile,
  UserSettings,
} from '../types/errorex';

interface ToastState {
  id: number;
  message: string;
}

export interface BackgroundTrackInfo {
  id: string;
  title: string;
  artist: string;
  youtubeId?: string | null;
  previewAudioUrl?: string | null;
  artworkUrl?: string | null;
  kind?: 'song' | 'naat' | 'ghazal' | 'poetry';
}

interface ErrorexContextValue {
  route: NavRoute;
  navigate: (route: NavRoute) => void;
  settings: UserSettings;
  updateSettings: (partial: Partial<UserSettings>) => void;
  resolvedTheme: 'dark' | 'light';
  toggleLightDark: () => void;
  setShineColor: (id: ShineColorId) => void;
  setAppearance: (appearance: ThemeAppearance) => void;

  authReady: boolean;
  isAuthenticated: boolean;
  profile: UserProfile;
  loginUser: (profile: UserProfile) => void;
  logoutUser: () => void;
  deleteAccountPermanently: () => Promise<void>;

  threads: ChatThread[];
  activeThreadId: string | null;
  activeThread: ChatThread | null;
  setActiveThreadId: (id: string | null) => void;
  startNewChat: () => void;
  upsertThreadMessages: (threadId: string, title: string, messages: ChatMessage[]) => void;

  history: HistoryItem[];
  addHistoryEntry: (entry: Omit<HistoryItem, 'id' | 'date'>) => void;
  renameHistoryEntry: (id: string, title: string) => void;
  deleteHistoryEntry: (id: string) => void;
  clearAllHistory: () => void;

  favorites: FavoriteItem[];
  saveFavorite: (item: Omit<FavoriteItem, 'id' | 'createdAt'>) => void;
  removeFavorite: (id: string) => void;
  clearAllFavorites: () => void;

  drafts: DraftItem[];
  saveDraft: (item: Omit<DraftItem, 'id' | 'lastEdited'>, existingId?: string) => void;
  deleteDraft: (id: string) => void;
  clearAllDrafts: () => void;
  activeDraft: DraftItem | null;
  openDraftInStudio: (draft: DraftItem) => void;
  clearActiveDraft: () => void;

  notifications: NotificationItem[];
  markAllNotificationsRead: () => void;

  composerSeed: string;
  setComposerSeed: (text: string) => void;

  toast: ToastState | null;
  showToast: (message: string) => void;

  isAuthModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  isSearchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  isMobileDrawerOpen: boolean;
  setMobileDrawerOpen: (open: boolean) => void;
  isVoiceModeOpen: boolean;
  setVoiceModeOpen: (open: boolean) => void;

  bgTrack: BackgroundTrackInfo | null;
  bgTrackPlaying: boolean;
  playBackgroundTrack: (track: BackgroundTrackInfo) => void;
  setBgTrackPlaying: (playing: boolean) => void;
  clearBackgroundTrack: () => void;

  backups: CloudBackupSummary[];
  backupsBusy: boolean;
  refreshBackups: () => Promise<void>;
  createCloudBackup: (label?: string) => Promise<void>;
  restoreCloudBackup: (id: string) => Promise<void>;
  deleteCloudBackup: (id: string) => Promise<void>;
  exportBackupJson: () => void;
}

const ErrorexContext = createContext<ErrorexContextValue | null>(null);

export const ErrorexProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [route, setRoute] = useState<NavRoute>('home');
  const [settings, setSettings] = useState<UserSettings>(() => storageService.getSettings());
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [authReady, setAuthReady] = useState(false);
  const [threads, setThreads] = useState<ChatThread[]>(() => storageService.getThreads());
  const [activeThreadId, setActiveThreadIdState] = useState<string | null>(() => storageService.getActiveThreadId());
  const [history, setHistory] = useState<HistoryItem[]>(() => storageService.getHistory());
  const [favorites, setFavorites] = useState<FavoriteItem[]>(() => storageService.getFavorites());
  const [drafts, setDrafts] = useState<DraftItem[]>(() => storageService.getDrafts());
  const [notifications, setNotifications] = useState<NotificationItem[]>(() => storageService.getNotifications());
  const [activeDraft, setActiveDraft] = useState<DraftItem | null>(null);
  const [composerSeed, setComposerSeed] = useState<string>('');
  const [toast, setToast] = useState<ToastState | null>(null);
  const [isAuthModalOpen, setAuthModalOpen] = useState(false);
  const [isSearchOpen, setSearchOpen] = useState(false);
  const [isMobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isVoiceModeOpen, setVoiceModeOpen] = useState(false);
  const [bgTrack, setBgTrack] = useState<BackgroundTrackInfo | null>(null);
  const [bgTrackPlaying, setBgTrackPlaying] = useState(false);
  const [backups, setBackups] = useState<CloudBackupSummary[]>([]);
  const [backupsBusy, setBackupsBusy] = useState(false);
  const syncedUserIdRef = useRef<string | null>(null);
  const skipNextAutoSyncRef = useRef(false);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)').matches : true
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    let cancelled = false;
    aiService
      .authMe()
      .then((res) => {
        if (cancelled) return;
        if (res.authenticated && res.user) {
          const prevOwner = storageService.getWorkspaceOwnerId();
          if (prevOwner && prevOwner !== res.user.id) {
            setThreads([]);
            setActiveThreadIdState(null);
            setHistory([]);
            setFavorites([]);
            setDrafts([]);
            storageService.clearPrivateWorkspaceData();
          }
          storageService.setWorkspaceOwnerId(res.user.id);
          setProfile({
            id: res.user.id,
            name: res.user.name,
            email: res.user.email,
            isGuest: false,
            provider: 'email',
          });
        } else {
          setThreads([]);
          setActiveThreadIdState(null);
          setHistory([]);
          setFavorites([]);
          setDrafts([]);
          setBackups([]);
          storageService.clearPrivateWorkspaceData();
          setProfile(DEFAULT_PROFILE);
        }
      })
      .catch(() => {
        if (!cancelled) setProfile(DEFAULT_PROFILE);
      })
      .finally(() => {
        if (!cancelled) setAuthReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const resolvedTheme: 'dark' | 'light' =
    settings.appearance === 'system' ? (systemPrefersDark ? 'dark' : 'light') : settings.appearance;

  // Apply Dark/Light + active Shine Color CSS variables across entire website
  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    const shine = getShineColor(settings.shineColor);
    const isDark = resolvedTheme === 'dark';
    const baseHex = isDark ? shine.darkHex : shine.lightHex;
    const highlightHex = isDark ? shine.darkHighlight : shine.lightHighlight;
    const deepHex = isDark ? shine.darkDeep : shine.lightDeep;

    root.style.setProperty('--accent', baseHex);
    root.style.setProperty('--accent-highlight', highlightHex);
    root.style.setProperty('--accent-deep', deepHex);
    root.style.setProperty('--accent-fg', isDark ? shine.darkFg : shine.lightFg);
    root.style.setProperty('--accent-soft', isDark ? shine.darkSoft : shine.lightSoft);
    root.style.setProperty('--accent-glow', shine.glow);
    root.style.setProperty(
      '--accent-gradient',
      shine.customGradient || `linear-gradient(135deg, ${highlightHex} 0%, ${baseHex} 50%, ${deepHex} 100%)`
    );
    root.style.setProperty(
      '--accent-aura',
      shine.aura ||
        `radial-gradient(ellipse 82% 52% at 50% -10%, ${shine.glow.replace(/[\d.]+\)$/, isDark ? '0.24)' : '0.18)')}, transparent 72%)`
    );
  }, [resolvedTheme, settings.shineColor]);

  // Keyboard shortcut Ctrl + K / Cmd + K for global tool & history search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const showToast = useCallback((message: string) => {
    const id = Date.now();
    setToast({ id, message });
    window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 2400);
  }, []);

  const navigate = useCallback((nextRoute: NavRoute) => {
    setRoute(nextRoute);
    setMobileDrawerOpen(false);
    if (nextRoute === 'voice') {
      setVoiceModeOpen(true);
    }
  }, []);

  const updateSettings = useCallback((partial: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      storageService.saveSettings(next);
      return next;
    });
  }, []);

  const toggleLightDark = useCallback(() => {
    updateSettings({ appearance: resolvedTheme === 'dark' ? 'light' : 'dark' });
  }, [resolvedTheme, updateSettings]);

  const setShineColor = useCallback(
    (shineColor: ShineColorId) => {
      updateSettings({ shineColor });
    },
    [updateSettings]
  );

  const setAppearance = useCallback(
    (appearance: ThemeAppearance) => {
      updateSettings({ appearance });
    },
    [updateSettings]
  );

  const loginUser = useCallback((nextProfile: UserProfile) => {
    const prevOwner = storageService.getWorkspaceOwnerId();
    if (prevOwner && prevOwner !== nextProfile.id) {
      setThreads([]);
      setActiveThreadIdState(null);
      setHistory([]);
      setFavorites([]);
      setDrafts([]);
      setBackups([]);
      storageService.clearPrivateWorkspaceData();
    }
    storageService.setWorkspaceOwnerId(nextProfile.id);
    setProfile(nextProfile);
    setAuthModalOpen(false);
  }, []);

  const logoutUser = useCallback(() => {
    void aiService.logout().catch(() => {});
    syncedUserIdRef.current = null;
    skipNextAutoSyncRef.current = true;
    setVoiceModeOpen(false);
    setBgTrackPlaying(false);
    setBgTrack(null);
    setAuthModalOpen(false);
    setBackups([]);
    setThreads([]);
    setActiveThreadIdState(null);
    setHistory([]);
    setFavorites([]);
    setDrafts([]);
    storageService.clearPrivateWorkspaceData();
    setProfile(DEFAULT_PROFILE);
    showToast('Signed out');
  }, [showToast]);

  const deleteAccountPermanently = useCallback(async () => {
    await aiService.deleteAccount();
    syncedUserIdRef.current = null;
    skipNextAutoSyncRef.current = true;
    setVoiceModeOpen(false);
    setBgTrackPlaying(false);
    setBgTrack(null);
    setAuthModalOpen(false);
    setBackups([]);
    setThreads([]);
    setActiveThreadIdState(null);
    setHistory([]);
    setFavorites([]);
    setDrafts([]);
    storageService.clearPrivateWorkspaceData();
    setProfile(DEFAULT_PROFILE);
    showToast('Account removed permanently ✓');
  }, [showToast]);

  const setActiveThreadId = useCallback((id: string | null) => {
    setActiveThreadIdState(id);
    storageService.saveActiveThreadId(id);
  }, []);

  const startNewChat = useCallback(() => {
    setActiveThreadIdState(null);
    storageService.saveActiveThreadId(null);
    setRoute('home');
    setMobileDrawerOpen(false);
  }, []);

  const upsertThreadMessages = useCallback(
    (threadId: string, title: string, messages: ChatMessage[]) => {
      setThreads((prev) => {
        const idx = prev.findIndex((t) => t.id === threadId);
        const updated: ChatThread = {
          id: threadId,
          title,
          messages,
          updatedAt: new Date().toISOString(),
        };
        const next = idx >= 0 ? prev.map((t) => (t.id === threadId ? updated : t)) : [updated, ...prev];
        storageService.saveThreads(next);
        return next;
      });
      setActiveThreadIdState(threadId);
      storageService.saveActiveThreadId(threadId);
    },
    []
  );

  const addHistoryEntry = useCallback((entry: Omit<HistoryItem, 'id' | 'date'>) => {
    setHistory((prev) => {
      const existingIndex = entry.threadId ? prev.findIndex((h) => h.threadId === entry.threadId) : -1;
      const newItem: HistoryItem = {
        ...entry,
        id: existingIndex >= 0 ? prev[existingIndex].id : `hist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        date: new Date().toISOString(),
      };
      const next =
        existingIndex >= 0
          ? [newItem, ...prev.filter((_, i) => i !== existingIndex)]
          : [newItem, ...prev].slice(0, 120);
      storageService.saveHistory(next);
      return next;
    });
  }, []);

  const renameHistoryEntry = useCallback((id: string, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setHistory((prev) => {
      const next = prev.map((item) => (item.id === id ? { ...item, title: trimmed } : item));
      storageService.saveHistory(next);
      return next;
    });
  }, []);

  const deleteHistoryEntry = useCallback((id: string) => {
    setHistory((prev) => {
      const next = prev.filter((item) => item.id !== id);
      storageService.saveHistory(next);
      return next;
    });
  }, []);

  const clearAllHistory = useCallback(() => {
    setHistory([]);
    storageService.saveHistory([]);
    showToast('History cleared');
  }, [showToast]);

  const saveFavorite = useCallback(
    (item: Omit<FavoriteItem, 'id' | 'createdAt'>) => {
      setFavorites((prev) => {
        const next: FavoriteItem[] = [
          {
            ...item,
            id: `fav-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            createdAt: new Date().toISOString(),
          },
          ...prev,
        ];
        storageService.saveFavorites(next);
        return next;
      });
      showToast('Saved to Favorites ✓');
    },
    [showToast]
  );

  const removeFavorite = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = prev.filter((f) => f.id !== id);
      storageService.saveFavorites(next);
      return next;
    });
  }, []);

  const clearAllFavorites = useCallback(() => {
    setFavorites([]);
    storageService.saveFavorites([]);
    showToast('Favorites cleared');
  }, [showToast]);

  const saveDraft = useCallback(
    (item: Omit<DraftItem, 'id' | 'lastEdited'>, existingId?: string) => {
      setDrafts((prev) => {
        const now = new Date().toISOString();
        let next: DraftItem[];
        if (existingId && prev.some((d) => d.id === existingId)) {
          next = prev.map((d) => (d.id === existingId ? { ...d, ...item, lastEdited: now } : d));
        } else {
          next = [
            {
              ...item,
              id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              lastEdited: now,
            },
            ...prev,
          ];
        }
        storageService.saveDrafts(next);
        return next;
      });
      showToast('Saved to Drafts ✓');
    },
    [showToast]
  );

  const deleteDraft = useCallback((id: string) => {
    setDrafts((prev) => {
      const next = prev.filter((d) => d.id !== id);
      storageService.saveDrafts(next);
      return next;
    });
  }, []);

  const clearAllDrafts = useCallback(() => {
    setDrafts([]);
    storageService.saveDrafts([]);
    showToast('Drafts cleared');
  }, [showToast]);

  const openDraftInStudio = useCallback((draft: DraftItem) => {
    setActiveDraft(draft);
    setRoute(draft.route);
  }, []);

  const clearActiveDraft = useCallback(() => {
    setActiveDraft(null);
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, read: true }));
      storageService.saveNotifications(next);
      return next;
    });
  }, []);

  const playBackgroundTrack = useCallback((track: BackgroundTrackInfo) => {
    setBgTrack(track);
    setBgTrackPlaying(true);
  }, []);

  const clearBackgroundTrack = useCallback(() => {
    setBgTrackPlaying(false);
    setBgTrack(null);
  }, []);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) || null,
    [threads, activeThreadId]
  );

  const isAuthenticated = !profile.isGuest && Boolean(profile.email);

  const buildWorkspacePayload = useCallback(
    (): WorkspaceSyncPayload => ({
      settings,
      threads,
      activeThreadId,
      history,
      favorites,
      drafts,
      notifications,
      updatedAt: new Date().toISOString(),
    }),
    [settings, threads, activeThreadId, history, favorites, drafts, notifications]
  );

  const applyWorkspaceSnapshot = useCallback((ws: WorkspaceSyncPayload) => {
    skipNextAutoSyncRef.current = true;
    if (ws.settings && typeof ws.settings === 'object') {
      const mergedSettings: UserSettings = { ...DEFAULT_SETTINGS, ...ws.settings };
      setSettings(mergedSettings);
      storageService.saveSettings(mergedSettings);
    }
    if (Array.isArray(ws.threads)) {
      setThreads(ws.threads);
      storageService.saveThreads(ws.threads);
    }
    if (ws.activeThreadId !== undefined) {
      setActiveThreadIdState(ws.activeThreadId);
      storageService.saveActiveThreadId(ws.activeThreadId);
    }
    if (Array.isArray(ws.history)) {
      setHistory(ws.history);
      storageService.saveHistory(ws.history);
    }
    if (Array.isArray(ws.favorites)) {
      setFavorites(ws.favorites);
      storageService.saveFavorites(ws.favorites);
    }
    if (Array.isArray(ws.drafts)) {
      setDrafts(ws.drafts);
      storageService.saveDrafts(ws.drafts);
    }
    if (Array.isArray(ws.notifications) && ws.notifications.length > 0) {
      setNotifications(ws.notifications);
      storageService.saveNotifications(ws.notifications);
    }
  }, []);

  const refreshBackups = useCallback(async () => {
    if (!isAuthenticated) {
      setBackups([]);
      return;
    }
    try {
      const list = await aiService.listBackups();
      setBackups(list);
    } catch {
      // Ignore silent list failures
    }
  }, [isAuthenticated]);

  // Hydrate full workspace from Cloudflare/server when authenticated
  useEffect(() => {
    if (!isAuthenticated || !profile.id) {
      syncedUserIdRef.current = null;
      return;
    }
    if (syncedUserIdRef.current === profile.id) return;

    let cancelled = false;
    const currentUserId = profile.id;
    const sameLocalOwner = storageService.getWorkspaceOwnerId() === currentUserId;

    Promise.all([aiService.getWorkspace(), aiService.listBackups()])
      .then(([remote, remoteBackups]) => {
        if (cancelled) return;
        storageService.setWorkspaceOwnerId(currentUserId);
        setBackups(remoteBackups);
        if (remote) {
          const remoteHasItems =
            (remote.threads?.length || 0) > 0 ||
            (remote.history?.length || 0) > 0 ||
            (remote.favorites?.length || 0) > 0 ||
            (remote.drafts?.length || 0) > 0;
          const localHasItems =
            sameLocalOwner &&
            (threads.length > 0 || history.length > 0 || favorites.length > 0 || drafts.length > 0);

          if (remoteHasItems || !localHasItems) {
            applyWorkspaceSnapshot(remote);
          } else {
            // Local workspace for this same user has items while remote is empty: push local up to Cloudflare
            void aiService.saveWorkspace(buildWorkspacePayload()).catch(() => {});
          }
        } else if (sameLocalOwner) {
          // First login for this user on Cloudflare: seed empty/current workspace
          void aiService.saveWorkspace(buildWorkspacePayload()).catch(() => {});
        } else {
          setThreads([]);
          setActiveThreadIdState(null);
          setHistory([]);
          setFavorites([]);
          setDrafts([]);
        }
        syncedUserIdRef.current = currentUserId;
      })
      .catch(() => {
        if (!cancelled) {
          syncedUserIdRef.current = currentUserId;
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    isAuthenticated,
    profile.id,
    threads.length,
    history.length,
    favorites.length,
    drafts.length,
    applyWorkspaceSnapshot,
    buildWorkspacePayload,
  ]);

  // Auto-sync workspace mutations to Cloudflare/server (debounced)
  useEffect(() => {
    if (!isAuthenticated || syncedUserIdRef.current !== profile.id) return;
    if (skipNextAutoSyncRef.current) {
      skipNextAutoSyncRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void aiService.saveWorkspace(buildWorkspacePayload()).catch(() => {});
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    isAuthenticated,
    profile.id,
    settings,
    threads,
    activeThreadId,
    history,
    favorites,
    drafts,
    notifications,
    buildWorkspacePayload,
  ]);

  const createCloudBackup = useCallback(
    async (label?: string) => {
      if (!isAuthenticated) return;
      setBackupsBusy(true);
      try {
        const created = await aiService.createBackup(label?.trim() || '', buildWorkspacePayload());
        setBackups((prev) => [created, ...prev.filter((b) => b.id !== created.id)]);
        showToast('Cloud backup saved ✓');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not save backup.');
      } finally {
        setBackupsBusy(false);
      }
    },
    [isAuthenticated, buildWorkspacePayload, showToast]
  );

  const restoreCloudBackup = useCallback(
    async (id: string) => {
      if (!isAuthenticated) return;
      setBackupsBusy(true);
      try {
        const restored = await aiService.restoreBackup(id);
        if (restored) {
          applyWorkspaceSnapshot(restored);
          showToast('Backup restored ✓');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not restore backup.');
      } finally {
        setBackupsBusy(false);
      }
    },
    [isAuthenticated, applyWorkspaceSnapshot, showToast]
  );

  const deleteCloudBackup = useCallback(
    async (id: string) => {
      if (!isAuthenticated) return;
      setBackupsBusy(true);
      try {
        await aiService.deleteBackup(id);
        setBackups((prev) => prev.filter((b) => b.id !== id));
        showToast('Backup removed ✓');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not delete backup.');
      } finally {
        setBackupsBusy(false);
      }
    },
    [isAuthenticated, showToast]
  );

  const exportBackupJson = useCallback(() => {
    const bundle = {
      app: 'ERROREX AI',
      exportedAt: new Date().toISOString(),
      account: { id: profile.id, name: profile.name, email: profile.email },
      workspace: buildWorkspacePayload(),
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `errorex-ai-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Backup file downloaded ✓');
  }, [profile.id, profile.name, profile.email, buildWorkspacePayload, showToast]);

  const value: ErrorexContextValue = {
    route,
    navigate,
    settings,
    updateSettings,
    resolvedTheme,
    toggleLightDark,
    setShineColor,
    setAppearance,
    authReady,
    isAuthenticated,
    profile,
    loginUser,
    logoutUser,
    deleteAccountPermanently,
    threads,
    activeThreadId,
    activeThread,
    setActiveThreadId,
    startNewChat,
    upsertThreadMessages,
    history,
    addHistoryEntry,
    renameHistoryEntry,
    deleteHistoryEntry,
    clearAllHistory,
    favorites,
    saveFavorite,
    removeFavorite,
    clearAllFavorites,
    drafts,
    saveDraft,
    deleteDraft,
    clearAllDrafts,
    activeDraft,
    openDraftInStudio,
    clearActiveDraft,
    notifications,
    markAllNotificationsRead,
    composerSeed,
    setComposerSeed,
    toast,
    showToast,
    isAuthModalOpen,
    setAuthModalOpen,
    isSearchOpen,
    setSearchOpen,
    isMobileDrawerOpen,
    setMobileDrawerOpen,
    isVoiceModeOpen,
    setVoiceModeOpen,
    bgTrack,
    bgTrackPlaying,
    playBackgroundTrack,
    setBgTrackPlaying,
    clearBackgroundTrack,
    backups,
    backupsBusy,
    refreshBackups,
    createCloudBackup,
    restoreCloudBackup,
    deleteCloudBackup,
    exportBackupJson,
  };

  return <ErrorexContext.Provider value={value}>{children}</ErrorexContext.Provider>;
};

export function useErrorex(): ErrorexContextValue {
  const ctx = useContext(ErrorexContext);
  if (!ctx) throw new Error('useErrorex must be used within ErrorexProvider');
  return ctx;
}

export function mapRouteToCategory(route: NavRoute): HistoryCategory {
  switch (route) {
    case 'writer':
      return 'Writing';
    case 'social':
      return 'Social';
    case 'poetry':
      return 'Poetry';
    case 'ghazal':
      return 'Ghazal';
    case 'songs':
      return 'Songs';
    case 'naat':
      return 'Naat';
    case 'stories':
      return 'Stories';
    case 'novels':
      return 'Novels';
    case 'scripts':
      return 'Scripts';
    case 'ideas':
      return 'Ideas';
    case 'hashtags':
      return 'Hashtags';
    case 'rewriter':
      return 'Rewriter';
    case 'image-prompt':
      return 'Image Prompt';
    case 'video-prompt':
      return 'Video Prompt';
    case 'drama-episode':
      return 'Drama Episode';
    case 'film-promote':
      return 'Film Promote';
    case 'cartoon-promote':
      return 'Cartoon Promote';
    default:
      return 'Chat';
  }
}
