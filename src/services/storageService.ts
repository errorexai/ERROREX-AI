import type {
  ChatThread,
  DraftItem,
  FavoriteItem,
  HistoryItem,
  NotificationItem,
  UserProfile,
  UserSettings,
} from '../types/errorex';

const KEYS = {
  threads: 'errorex_threads_v1',
  activeThreadId: 'errorex_active_thread_v1',
  history: 'errorex_history_v1',
  favorites: 'errorex_favorites_v1',
  drafts: 'errorex_drafts_v1',
  settings: 'errorex_settings_v1',
  profile: 'errorex_profile_v1',
  notifications: 'errorex_notifications_v1',
  workspaceOwnerUid: 'errorex_owner_uid_v1',
};

export const DEFAULT_SETTINGS: UserSettings = {
  appearance: 'dark',
  shineColor: 'royal-gold',
  interfaceLanguage: 'English',
  defaultLanguage: 'English',
  defaultTone: 'Creative',
  defaultLength: 'Medium',
};

export const DEFAULT_PROFILE: UserProfile = {
  id: 'unauthenticated',
  name: '',
  email: '',
  isGuest: true,
  provider: 'guest',
};

const DEMO_THREAD_ID = 'demo-romantic-roman-urdu';

export const INITIAL_DEMO_THREAD: ChatThread = {
  id: DEMO_THREAD_ID,
  title: 'Yaadon Ka Safar — Romantic Roman Urdu Poem',
  updatedAt: new Date().toISOString(),
  isDemo: true,
  messages: [
    {
      id: 'demo-user-1',
      role: 'user',
      content: 'Write me a romantic Roman Urdu poem about missing someone.',
      createdAt: new Date().toISOString(),
      language: 'Roman Urdu',
      tone: 'Romantic',
      length: 'Short',
    },
    {
      id: 'demo-ai-1',
      role: 'assistant',
      language: 'Roman Urdu',
      tone: 'Romantic',
      createdAt: new Date().toISOString(),
      content: `## Khamosh Shaam Aur Tumhari Yaad

Shaam dhalte hi teri kami si lagti hai,
Har khamoshi mein teri sada si bajti hai.

Raaste wohi hain, magar manzar adhoora hai,
Jaise chaand ke bina aasmaan be-noora hai.

Alfaaz kam pad jaate hain jab zikr tera aaye,
Dil bas dua mein tera naam gungunaye.

Faasle chahe jitne bhi hon darmiyaan hamare,
Har saans ke saath tu paas hi rehta hai pyaare.`,
    },
  ],
};

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-1',
    title: 'Welcome to ERROREX AI',
    description: 'Your free editorial creative studio is ready. Explore 12 neon shining themes in Settings.',
    time: 'Just now',
    read: false,
  },
  {
    id: 'notif-2',
    title: 'Tip: Quick Search with Ctrl + K',
    description: 'Jump instantly to Poetry, Ghazal, Social Media, or Rewriter from anywhere.',
    time: 'Today',
    read: false,
  },
];

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeSave(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export const storageService = {
  getSettings(): UserSettings {
    const parsed = safeParse<Partial<UserSettings> & { defaultLanguage?: string }>(
      localStorage.getItem(KEYS.settings),
      {}
    );
    const merged = { ...DEFAULT_SETTINGS, ...parsed };
    if ((merged.defaultLanguage as string) === 'Punjabi') {
      merged.defaultLanguage = 'Pakistani Punjabi';
    }
    return merged as UserSettings;
  },
  saveSettings(settings: UserSettings): void {
    safeSave(KEYS.settings, settings);
  },

  getProfile(): UserProfile {
    return DEFAULT_PROFILE;
  },
  saveProfile(_profile: UserProfile): void {
    try {
      localStorage.removeItem(KEYS.profile);
    } catch {
      // Ignore storage errors gracefully
    }
  },

  getWorkspaceOwnerId(): string | null {
    const raw = localStorage.getItem(KEYS.workspaceOwnerUid);
    if (!raw) return null;
    const parsed = safeParse<string | null>(raw, null);
    return typeof parsed === 'string' && parsed.trim() ? parsed : null;
  },
  setWorkspaceOwnerId(userId: string | null): void {
    try {
      if (!userId) {
        localStorage.removeItem(KEYS.workspaceOwnerUid);
      } else {
        safeSave(KEYS.workspaceOwnerUid, userId);
      }
    } catch {
      // Ignore storage errors gracefully
    }
  },
  clearPrivateWorkspaceData(): void {
    safeSave(KEYS.threads, []);
    safeSave(KEYS.activeThreadId, null);
    safeSave(KEYS.history, []);
    safeSave(KEYS.favorites, []);
    safeSave(KEYS.drafts, []);
    try {
      localStorage.removeItem(KEYS.workspaceOwnerUid);
    } catch {
      // Ignore storage errors gracefully
    }
  },

  getThreads(): ChatThread[] {
    const raw = localStorage.getItem(KEYS.threads);
    if (!raw) {
      safeSave(KEYS.threads, []);
      return [];
    }
    return safeParse<ChatThread[]>(raw, []);
  },
  saveThreads(threads: ChatThread[]): void {
    safeSave(KEYS.threads, threads);
  },

  getActiveThreadId(): string | null {
    const raw = localStorage.getItem(KEYS.activeThreadId);
    if (raw === null) return null;
    return safeParse<string | null>(raw, null);
  },
  saveActiveThreadId(id: string | null): void {
    safeSave(KEYS.activeThreadId, id);
  },

  getHistory(): HistoryItem[] {
    const raw = localStorage.getItem(KEYS.history);
    if (!raw) {
      safeSave(KEYS.history, []);
      return [];
    }
    return safeParse<HistoryItem[]>(raw, []);
  },
  saveHistory(items: HistoryItem[]): void {
    safeSave(KEYS.history, items);
  },

  getFavorites(): FavoriteItem[] {
    return safeParse<FavoriteItem[]>(localStorage.getItem(KEYS.favorites), []);
  },
  saveFavorites(items: FavoriteItem[]): void {
    safeSave(KEYS.favorites, items);
  },

  getDrafts(): DraftItem[] {
    return safeParse<DraftItem[]>(localStorage.getItem(KEYS.drafts), []);
  },
  saveDrafts(items: DraftItem[]): void {
    safeSave(KEYS.drafts, items);
  },

  getNotifications(): NotificationItem[] {
    const raw = localStorage.getItem(KEYS.notifications);
    if (!raw) {
      safeSave(KEYS.notifications, INITIAL_NOTIFICATIONS);
      return INITIAL_NOTIFICATIONS;
    }
    return safeParse<NotificationItem[]>(raw, INITIAL_NOTIFICATIONS);
  },
  saveNotifications(items: NotificationItem[]): void {
    safeSave(KEYS.notifications, items);
  },
};
