export type NavRoute =
  | 'home'
  | 'chat'
  | 'voice'
  | 'writer'
  | 'social'
  | 'poetry'
  | 'ghazal'
  | 'songs'
  | 'naat'
  | 'stories'
  | 'novels'
  | 'scripts'
  | 'ideas'
  | 'hashtags'
  | 'rewriter'
  | 'image-prompt'
  | 'video-prompt'
  | 'drama-episode'
  | 'film-promote'
  | 'cartoon-promote'
  | 'history'
  | 'favorites'
  | 'drafts'
  | 'settings'
  | 'help'
  | 'about';

export type LanguageOption =
  | 'English'
  | 'Urdu'
  | 'Roman Urdu'
  | 'Pakistani Punjabi'
  | 'Saraiki'
  | 'Hindi'
  | 'Pashto'
  | 'Sindhi'
  | 'Arabic'
  | 'Persian';

export type ToneOption =
  | 'Professional'
  | 'Creative'
  | 'Romantic'
  | 'Emotional'
  | 'Funny'
  | 'Motivational'
  | 'Sad'
  | 'Attitude';

export type LengthOption = 'Short' | 'Medium' | 'Long';

export type ThemeAppearance = 'dark' | 'light' | 'system';

export type ShineColorId =
  | 'royal-gold'
  | 'rose-quartz'
  | 'emerald-aurora'
  | 'sapphire-luxe'
  | 'crimson-ruby'
  | 'amethyst-prism'
  | 'solar-copper'
  | 'diamond-platinum'
  | 'obsidian-black'
  | 'pure-white'
  | 'rainbow-prism'
  | 'neon-red';

export interface ShineColorDefinition {
  id: ShineColorId;
  name: string;
  darkHex: string;
  lightHex: string;
  darkHighlight: string;
  lightHighlight: string;
  darkDeep: string;
  lightDeep: string;
  darkFg: string;
  lightFg: string;
  darkSoft: string;
  lightSoft: string;
  glow: string;
  customGradient?: string;
  aura?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  language?: LanguageOption;
  tone?: ToneOption;
  length?: LengthOption;
  attachmentName?: string;
}

export interface ChatThread {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: string;
  isDemo?: boolean;
}

export type HistoryCategory =
  | 'Chat'
  | 'Writing'
  | 'Social'
  | 'Poetry'
  | 'Ghazal'
  | 'Songs'
  | 'Naat'
  | 'Scripts'
  | 'Ideas'
  | 'Hashtags'
  | 'Rewriter'
  | 'Image Prompt'
  | 'Video Prompt'
  | 'Drama Episode'
  | 'Film Promote'
  | 'Cartoon Promote'
  | 'Stories'
  | 'Novels';

export interface HistoryItem {
  id: string;
  title: string;
  preview: string;
  fullContent: string;
  category: HistoryCategory;
  route: NavRoute;
  threadId?: string;
  date: string;
}

export interface FavoriteItem {
  id: string;
  title: string;
  content: string;
  category: HistoryCategory;
  createdAt: string;
}

export interface DraftItem {
  id: string;
  title: string;
  type: HistoryCategory;
  route: NavRoute;
  content: string;
  lastEdited: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  isGuest: boolean;
  provider: 'guest' | 'email';
}

export interface UserSettings {
  appearance: ThemeAppearance;
  shineColor: ShineColorId;
  interfaceLanguage: 'English' | 'Urdu' | 'Roman Urdu';
  defaultLanguage: LanguageOption;
  defaultTone: ToneOption;
  defaultLength: LengthOption;
}

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  time: string;
  read: boolean;
}
