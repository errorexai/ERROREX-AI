import type {
  ChatThread,
  DraftItem,
  FavoriteItem,
  HistoryItem,
  LanguageOption,
  LengthOption,
  NotificationItem,
  ToneOption,
  UserSettings,
} from '../types/errorex';

export type ChatEmotionMode = 'auto' | 'happy' | 'funny' | 'gussa' | 'naraz' | 'sad' | 'daant' | 'caring';

export type VoiceNameOption = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';
export type VoicePersonaOption = 'female' | 'male' | 'child_girl' | 'child_boy';

export interface VoiceTurnPayload {
  transcript?: string;
  audioBase64?: string;
  audioMimeType?: string;
  language?: string;
  emotion?: ChatEmotionMode;
  voiceName?: VoiceNameOption;
  voicePersona?: VoicePersonaOption;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface VoiceTurnResponse {
  inaudible: boolean;
  userTranscript: string;
  replyText: string;
  cleanSpeechText: string;
}

export interface BookPhotoItem {
  title: string;
  author: string;
  year?: string;
  imageUrl: string;
  source: string;
  infoUrl?: string;
}

export interface VoiceTurnStreamCallbacks {
  signal?: AbortSignal;
  onTranscript?: (transcript: string) => void;
  onTextChunk?: (fullTextSoFar: string) => void;
  onAudioPcm?: (base64Pcm: string) => void;
  onBookPhotos?: (photos: BookPhotoItem[]) => void;
  onTtsFallback?: () => void;
}

export interface ChatRequestPayload {
  prompt: string;
  language: LanguageOption;
  tone: ToneOption;
  length: LengthOption;
  emotion?: ChatEmotionMode;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachmentText?: string;
  transformAction?: 'improve' | 'shorter' | 'longer' | 'translate';
  targetLanguage?: LanguageOption;
}

export interface StudioRequestPayload {
  studio:
    | 'writer'
    | 'social'
    | 'poetry'
    | 'ghazal'
    | 'song'
    | 'naat'
    | 'script'
    | 'ideas'
    | 'hashtags'
    | 'rewriter'
    | 'image-prompt'
    | 'video-prompt'
    | 'drama-episode'
    | 'film-promote'
    | 'cartoon-promote'
    | 'stories'
    | 'novels';
  params: Record<string, unknown>;
}

export interface SocialPostCard {
  platform: string;
  headline: string;
  content: string;
  hashtags: string[];
}

export interface LiteraryOption {
  title: string;
  style: string;
  content: string;
}

export interface HashtagsResult {
  highReach: string[];
  mediumReach: string[];
  niche: string[];
  relevant: string[];
}

export interface IdeaEntry {
  category: string;
  title: string;
  angle: string;
}

export interface ImagePromptResult {
  prompt: string;
  negativePrompt: string;
  lightingAndCamera: string;
  styleTags: string[];
}

export interface VideoPromptResult {
  prompt: string;
  sceneTimeline: string;
  voiceoverOrText: string;
  cameraAndAudio: string;
  negativePrompt: string;
}

export interface FilmPromoteResult {
  prompt: string;
  tagline: string;
  sceneTimeline: string;
  voiceoverOrText: string;
  cameraAndAudio: string;
  promoCaptionAndHashtags: string;
  negativePrompt: string;
}

export interface CartoonPromoteResult {
  prompt: string;
  characterDesign: string;
  sceneTimeline: string;
  voiceoverOrText: string;
  cameraAndAudio: string;
  promoCaptionAndHashtags: string;
  negativePrompt: string;
}

export interface WorkspaceSyncPayload {
  settings: Partial<UserSettings>;
  threads: ChatThread[];
  activeThreadId: string | null;
  history: HistoryItem[];
  favorites: FavoriteItem[];
  drafts: DraftItem[];
  notifications: NotificationItem[];
  updatedAt?: string;
}

export interface CloudBackupSummary {
  id: string;
  label: string;
  summary: {
    threadsCount: number;
    historyCount: number;
    favoritesCount: number;
    draftsCount: number;
  };
  createdAt: string;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(body),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const isTransientStatus = res.status === 503 || res.status === 504;
        if (isTransientStatus && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        throw new Error(typeof data?.error === 'string' ? data.error : 'Something went wrong. Please try again.');
      }
      return data as T;
    } catch (err) {
      if (attempt < maxAttempts && err instanceof TypeError) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      throw err;
    }
  }
  throw new Error('Something went wrong. Please try again.');
}

export const aiService = {
  async chat(payload: ChatRequestPayload): Promise<string> {
    const data = await postJson<{ text: string }>('/api/ai/chat', payload);
    return data.text;
  },

  async chatStream(
    payload: ChatRequestPayload,
    onPartial: (fullTextSoFar: string) => void,
    signal?: AbortSignal
  ): Promise<string> {
    const res = await fetch('/api/ai/chat/stream', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify(payload),
      signal,
    });

    if (!res.ok || !res.body) {
      const data = await res.json().catch(() => ({}));
      throw new Error(typeof data?.error === 'string' ? data.error : 'Something went wrong. Please try again.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';

    const processEvent = (evt: string) => {
      const line = evt
        .split('\n')
        .find((l) => l.startsWith('data: '));
      if (!line) return;
      const jsonStr = line.slice(6).trim();
      if (!jsonStr) return;
      try {
        const parsed = JSON.parse(jsonStr) as { chunk?: string; done?: boolean; fullText?: string; error?: string };
        if (parsed.error) {
          throw new Error(parsed.error);
        }
        if (parsed.chunk) {
          accumulated += parsed.chunk;
          onPartial(accumulated);
        }
        if (parsed.done && parsed.fullText) {
          accumulated = parsed.fullText;
        }
      } catch (err) {
        if (!(err instanceof SyntaxError)) {
          throw err;
        }
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const events = buffer.split('\n\n');
      buffer = events.pop() || '';

      for (const evt of events) {
        processEvent(evt);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      processEvent(buffer);
    }

    return accumulated.trim();
  },

  async generateStudioText(payload: StudioRequestPayload): Promise<string> {
    const data = await postJson<{ text: string }>('/api/ai/studio', payload);
    return data.text;
  },

  async generateSocial(params: Record<string, unknown>): Promise<SocialPostCard[]> {
    const data = await postJson<{ structured: { posts: SocialPostCard[] } }>('/api/ai/studio', {
      studio: 'social',
      params,
    });
    return data.structured?.posts || [];
  },

  async generatePoetry(params: Record<string, unknown>): Promise<LiteraryOption[]> {
    const data = await postJson<{ structured: { poems: LiteraryOption[] } }>('/api/ai/studio', {
      studio: 'poetry',
      params,
    });
    return data.structured?.poems || [];
  },

  async generateGhazal(params: Record<string, unknown>): Promise<LiteraryOption[]> {
    const data = await postJson<{ structured: { ghazals: LiteraryOption[] } }>('/api/ai/studio', {
      studio: 'ghazal',
      params,
    });
    return data.structured?.ghazals || [];
  },

  async generateHashtags(params: Record<string, unknown>): Promise<HashtagsResult> {
    const data = await postJson<{ structured: HashtagsResult }>('/api/ai/studio', {
      studio: 'hashtags',
      params,
    });
    return {
      highReach: data.structured?.highReach || [],
      mediumReach: data.structured?.mediumReach || [],
      niche: data.structured?.niche || [],
      relevant: data.structured?.relevant || [],
    };
  },

  async generateIdeas(params: Record<string, unknown>): Promise<IdeaEntry[]> {
    const data = await postJson<{ structured: { ideas: IdeaEntry[] } }>('/api/ai/studio', {
      studio: 'ideas',
      params,
    });
    return data.structured?.ideas || [];
  },

  async generateImagePrompt(params: Record<string, unknown>): Promise<ImagePromptResult[]> {
    const data = await postJson<{ structured: { prompts?: ImagePromptResult[] } }>('/api/ai/studio', {
      studio: 'image-prompt',
      params,
    });
    return data.structured?.prompts || [];
  },

  async generateVideoPrompt(params: Record<string, unknown>): Promise<VideoPromptResult[]> {
    const data = await postJson<{ structured: { prompts?: VideoPromptResult[] } }>('/api/ai/studio', {
      studio: 'video-prompt',
      params,
    });
    return data.structured?.prompts || [];
  },

  async generateFilmPromote(params: Record<string, unknown>): Promise<FilmPromoteResult[]> {
    const data = await postJson<{ structured: { prompts?: FilmPromoteResult[] } }>('/api/ai/studio', {
      studio: 'film-promote',
      params,
    });
    return data.structured?.prompts || [];
  },

  async generateCartoonPromote(params: Record<string, unknown>): Promise<CartoonPromoteResult[]> {
    const data = await postJson<{ structured: { prompts?: CartoonPromoteResult[] } }>('/api/ai/studio', {
      studio: 'cartoon-promote',
      params,
    });
    return data.structured?.prompts || [];
  },

  async voiceTurn(payload: VoiceTurnPayload): Promise<VoiceTurnResponse> {
    return postJson<VoiceTurnResponse>('/api/ai/voice-turn', payload);
  },

  async voiceTurnStream(
    payload: VoiceTurnPayload,
    callbacks: VoiceTurnStreamCallbacks
  ): Promise<VoiceTurnResponse & { ttsFallback?: boolean }> {
    let res: Response | null = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      res = await fetch('/api/ai/voice-turn/stream', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(payload),
        signal: callbacks.signal,
      });
      if ((res.status === 503 || res.status === 504) && attempt === 1 && !callbacks.signal?.aborted) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
      break;
    }

    if (!res || !res.ok || !res.body) {
      const data = await res?.json().catch(() => ({}));
      throw new Error(typeof data?.error === 'string' ? data.error : 'Something went wrong. Please try again.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let userTranscript = payload.transcript || '';
    let accumulatedText = '';
    let finalResult: (VoiceTurnResponse & { ttsFallback?: boolean }) | null = null;

    const processEvent = (evt: string) => {
      const line = evt
        .split('\n')
        .find((l) => l.startsWith('data: '));
      if (!line) return;
      const jsonStr = line.slice(6).trim();
      if (!jsonStr) return;

      let parsed: {
        error?: string;
        transcript?: string;
        textChunk?: string;
        audioPcm?: string;
        bookPhotos?: BookPhotoItem[];
        done?: boolean;
        inaudible?: boolean;
        userTranscript?: string;
        replyText?: string;
        cleanSpeechText?: string;
        ttsFallback?: boolean;
      };
      try {
        parsed = JSON.parse(jsonStr);
      } catch {
        return;
      }

      if (parsed.error) {
        throw new Error(parsed.error);
      }
      if (parsed.transcript) {
        userTranscript = parsed.transcript;
        callbacks.onTranscript?.(parsed.transcript);
      }
      if (parsed.textChunk) {
        accumulatedText += parsed.textChunk;
        callbacks.onTextChunk?.(accumulatedText);
      }
      if (parsed.audioPcm) {
        callbacks.onAudioPcm?.(parsed.audioPcm);
      }
      if (Array.isArray(parsed.bookPhotos) && parsed.bookPhotos.length > 0) {
        callbacks.onBookPhotos?.(parsed.bookPhotos);
      }
      if (parsed.ttsFallback) {
        callbacks.onTtsFallback?.();
      }
      if (parsed.done) {
        finalResult = {
          inaudible: Boolean(parsed.inaudible),
          userTranscript: parsed.userTranscript ?? userTranscript,
          replyText: parsed.replyText ?? accumulatedText.trim(),
          cleanSpeechText: parsed.cleanSpeechText ?? (parsed.replyText || accumulatedText).trim(),
          ttsFallback: parsed.ttsFallback,
        };
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split('\n\n');
      buffer = events.pop() || '';
      for (const evt of events) {
        processEvent(evt);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) {
      processEvent(buffer);
    }

    if (finalResult) return finalResult;
    return {
      inaudible: !accumulatedText.trim(),
      userTranscript,
      replyText: accumulatedText.trim(),
      cleanSpeechText: accumulatedText.trim(),
      ttsFallback: true,
    };
  },

  async synthesizeSpeech(payload: {
    text: string;
    voiceName?: VoiceNameOption;
    emotion?: ChatEmotionMode;
  }): Promise<{ audioBase64: string; mimeType: string }> {
    return postJson<{ audioBase64: string; mimeType: string }>('/api/ai/tts', payload);
  },

  async findSong(query: string, kind: 'song' | 'naat' | 'ghazal' | 'poetry' = 'song'): Promise<{
    found: boolean;
    track?: {
      id: string;
      title: string;
      artist: string;
      youtubeId?: string | null;
      previewAudioUrl?: string | null;
      artworkUrl?: string | null;
      kind?: 'song' | 'naat' | 'ghazal' | 'poetry';
    };
  }> {
    return postJson('/api/media/find-song', { query, kind });
  },

  async findBook(query: string): Promise<{
    found: boolean;
    photos: BookPhotoItem[];
  }> {
    return postJson('/api/media/find-book', { query });
  },

  async authMe(): Promise<{ authenticated: boolean; user: { id: string; name: string; email: string } | null }> {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) return { authenticated: false, user: null };
    return res.json();
  },

  async signup(payload: { name: string; email: string; password: string }): Promise<{ id: string; name: string; email: string }> {
    const data = await postJson<{ user: { id: string; name: string; email: string } }>('/api/auth/signup', payload);
    return data.user;
  },

  async login(payload: { email: string; password: string }): Promise<{ id: string; name: string; email: string }> {
    const data = await postJson<{ user: { id: string; name: string; email: string } }>('/api/auth/login', payload);
    return data.user;
  },

  async logout(): Promise<void> {
    await postJson<{ ok: boolean }>('/api/auth/logout', {});
  },

  async getWorkspace(): Promise<WorkspaceSyncPayload | null> {
    const res = await fetch('/api/workspace', {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as { workspace?: WorkspaceSyncPayload | null };
    return data.workspace || null;
  },

  async saveWorkspace(workspace: WorkspaceSyncPayload): Promise<WorkspaceSyncPayload | null> {
    const res = await fetch('/api/workspace', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify(workspace),
    });
    if (!res.ok) {
      throw new Error('Could not sync workspace right now.');
    }
    const data = (await res.json().catch(() => ({}))) as { workspace?: WorkspaceSyncPayload | null };
    return data.workspace || null;
  },

  async listBackups(): Promise<CloudBackupSummary[]> {
    const res = await fetch('/api/backups', {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) return [];
    const data = (await res.json().catch(() => ({}))) as { backups?: CloudBackupSummary[] };
    return Array.isArray(data.backups) ? data.backups : [];
  },

  async createBackup(label: string, workspace: WorkspaceSyncPayload): Promise<CloudBackupSummary> {
    const data = await postJson<{ backup: CloudBackupSummary }>('/api/backups', { label, workspace });
    return data.backup;
  },

  async restoreBackup(id: string): Promise<WorkspaceSyncPayload | null> {
    const data = await postJson<{ workspace?: WorkspaceSyncPayload | null }>(
      `/api/backups/${encodeURIComponent(id)}/restore`,
      {}
    );
    return data.workspace || null;
  },

  async deleteBackup(id: string): Promise<void> {
    const res = await fetch(`/api/backups/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    if (!res.ok) {
      throw new Error('Could not delete backup right now.');
    }
  },

  async deleteAccount(): Promise<void> {
    const res = await fetch('/api/auth/account', {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(typeof data?.error === 'string' ? data.error : 'Could not remove account right now.');
    }
  },
};
