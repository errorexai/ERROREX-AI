import React, { useEffect, useState } from 'react';
import {
  Check,
  HelpCircle,
  Info,
  LogOut,
  Monitor,
  Moon,
  Palette,
  Send,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  User,
} from 'lucide-react';
import { ErrorexLogoMark } from '../components/ErrorexLogo';
import { SHINE_COLORS, STUDIO_LANGUAGES } from '../constants/themes';
import { useErrorex } from '../context/ErrorexContext';
import type { LanguageOption, LengthOption, ThemeAppearance, ToneOption } from '../types/errorex';

export type SettingsTab = 'preferences' | 'help' | 'about';

const HELP_SECTIONS = [
  {
    title: '01. Friendly Home Chat',
    body: 'Home Chat is your everyday companion for natural questions, fast answers, fun banter, and friendly conversation in English, Roman Urdu, Urdu, Hindi, or Punjabi.',
  },
  {
    title: '02. Dedicated Creative Studios',
    body: 'Open AI Writer, Social Media, Poetry, Ghazal, Songs, Naat, Stories, Novels, Scripts, Content Ideas, Hashtags, Rewriter, Image Prompt, or Video Prompt from the sidebar—each studio has tailored controls and fast generation.',
  },
  {
    title: '03. Saving Content',
    body: 'Click Save on any output to store it permanently in Favorites, or click Draft to save unfinished work in Saved Drafts and reopen it inside its studio later.',
  },
  {
    title: '04. History & Search',
    body: 'Every chat and studio generation is indexed in History. Use Ctrl + K anytime to jump between tools or revisit saved creations.',
  },
  {
    title: '05. 12 Neon Shining Themes',
    body: 'Switch smoothly between Dark Mode and Light Mode and choose from 12 radiant neon shine colors—including Midnight Black, Crystal White, Rainbow Mix, and Neon Red.',
  },
  {
    title: '06. 100% Free Studio',
    body: 'Create your free account with email to access all ERROREX AI studios—zero paywalls, built for effortless creative freedom.',
  },
];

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
    navigate,
    showToast,
  } = useErrorex();

  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [confirmClear, setConfirmClear] = useState<'history' | 'favorites' | 'drafts' | null>(null);

  const [supportName, setSupportName] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [supportMessage, setSupportMessage] = useState('');
  const [supportSubmitted, setSupportSubmitted] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handleSupportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportMessage.trim()) {
      showToast('Please enter your question or feedback first.');
      return;
    }
    setSupportSubmitted(true);
    setSupportName('');
    setSupportEmail('');
    setSupportMessage('');
    showToast('Support message received ✓');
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
            { id: 'help', label: 'Help & Support', icon: HelpCircle },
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
            className="rounded-2xl border p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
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

            <div className="flex items-center gap-2">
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
                  onClick={logoutUser}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Logout</span>
                </button>
              )}
            </div>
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

          {/* 5. Clear Data */}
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

      {/* TAB 2: HELP & SUPPORT */}
      {activeTab === 'help' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {HELP_SECTIONS.map((sec) => (
              <div
                key={sec.title}
                className="rounded-2xl border p-5"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
              >
                <div className="mb-2 flex items-center gap-2">
                  <HelpCircle className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {sec.title}
                  </h2>
                </div>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {sec.body}
                </p>
              </div>
            ))}
          </div>

          <section
            className="rounded-2xl border p-6 space-y-4"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
          >
            <div>
              <h2 className="font-editorial text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                Contact Support
              </h2>
              <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                Have a question or feature request? Send a direct note to the ERROREX studio team.
              </p>
            </div>

            {supportSubmitted ? (
              <div
                className="rounded-xl border p-4 text-sm flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                style={{ backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent)', color: 'var(--text-primary)' }}
              >
                <span>Thank you for reaching out. Your note has been logged by ERROREX Support.</span>
                <button
                  type="button"
                  onClick={() => setSupportSubmitted(false)}
                  className="self-start rounded-lg border px-3 py-1.5 text-xs font-semibold"
                  style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}
                >
                  Send Another
                </button>
              </div>
            ) : (
              <form onSubmit={handleSupportSubmit} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={supportName}
                    onChange={(e) => setSupportName(e.target.value)}
                    placeholder="Your name"
                    className="rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <input
                    type="email"
                    value={supportEmail}
                    onChange={(e) => setSupportEmail(e.target.value)}
                    placeholder="Your email"
                    className="rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                    style={{
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <textarea
                  rows={4}
                  value={supportMessage}
                  onChange={(e) => setSupportMessage(e.target.value)}
                  placeholder="How can we help?"
                  className="w-full rounded-xl border p-3.5 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="submit"
                  className="shine-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Send Message</span>
                </button>
              </form>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: ABOUT */}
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
