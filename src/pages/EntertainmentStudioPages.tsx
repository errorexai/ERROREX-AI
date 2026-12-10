import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Clapperboard,
  Copy,
  FileText,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Smile,
  Tv,
} from 'lucide-react';
import { EditorialMarkdown } from '../components/EditorialMarkdown';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { StudioShell } from '../components/StudioShell';
import { STUDIO_LANGUAGES } from '../constants/themes';
import { useErrorex } from '../context/ErrorexContext';
import {
  aiService,
  type CartoonPromoteResult,
  type FilmPromoteResult,
} from '../services/aiService';
import type { LanguageOption } from '../types/errorex';
import { copyToClipboard, isMostlyRtl } from '../utils/rtl';

const RTL_LANGUAGES = new Set<string>([
  'Urdu',
  'Pakistani Punjabi',
  'Saraiki',
  'Pashto',
  'Sindhi',
  'Arabic',
  'Persian',
]);

// 1. DRAMA EPISODE STUDIO (Episodes 1 to 100)
const EPISODE_NUMBERS = Array.from({ length: 100 }, (_, idx) => idx + 1);

const DRAMA_EPISODE_FORMATS = [
  'Full Episode Script & Scenes',
  'Scene-by-Scene Breakdown',
  'Opening Hook & Climax',
  'Cliffhanger & Next Episode Promo',
  'Multi-Episode Arc Outline',
];

const DRAMA_GENRES = [
  'Family & Social Drama',
  'Romantic Drama',
  'Horror',
  'Revenge',
  'Revenge & Suspense',
  'Emotional Tragedy',
  'Comedy Drama',
  'Mystery / Thriller',
  'Historical / Period',
  'Action / Crime Drama',
];

const DRAMA_MOODS = [
  'Emotional',
  'Suspenseful',
  'Funny',
  'Sad',
  'Romantic',
  'Intense / Dramatic',
  'Inspirational',
];

const DRAMA_DURATIONS = [
  '20 Minutes (Standard Episode)',
  '40 Minutes (TV Mega Episode)',
  '60 Minutes (Grand Special)',
  '10 Minutes (YouTube / Web)',
  '60 Seconds (Episode Teaser Promo)',
];

const DRAMA_BROADCAST_STYLES = [
  'Pakistani TV Serial (Hum / Geo / ARY)',
  'YouTube / Digital Web Series',
  'Turkish / Historical Epic',
  'Indian TV Daily Serial',
  'Classic Telefilm / Stage Drama',
];

export const DramaEpisodePage: React.FC = () => {
  const { settings, addHistoryEntry, activeDraft, clearActiveDraft, showToast } = useErrorex();
  const [idea, setIdea] = useState('');
  const [episodeNumber, setEpisodeNumber] = useState<number>(1);
  const [language, setLanguage] = useState<LanguageOption>(settings.defaultLanguage || 'Urdu');
  const [episodeFormat, setEpisodeFormat] = useState(DRAMA_EPISODE_FORMATS[0]);
  const [genre, setGenre] = useState(DRAMA_GENRES[0]);
  const [mood, setMood] = useState(DRAMA_MOODS[0]);
  const [duration, setDuration] = useState(DRAMA_DURATIONS[0]);
  const [broadcastStyle, setBroadcastStyle] = useState(DRAMA_BROADCAST_STYLES[0]);
  const [previousContext, setPreviousContext] = useState('');
  const [output, setOutput] = useState('');
  const [editing, setEditing] = useState(false);
  const [editBuffer, setEditBuffer] = useState('');
  const [busyTransform, setBusyTransform] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEditBuffer(output);
  }, [output]);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'drama-episode') {
      setIdea(activeDraft.title);
      setOutput(activeDraft.content);
      clearActiveDraft();
    }
  }, [activeDraft, clearActiveDraft]);

  const clampEpisode = (val: number) => Math.min(100, Math.max(1, Math.round(val) || 1));

  const generate = async () => {
    if (!idea.trim()) {
      setError("Tell ERROREX what you'd like to create first.");
      return;
    }
    setError(null);
    setIsGenerating(true);
    setEditing(false);
    try {
      const text = await aiService.generateStudioText({
        studio: 'drama-episode',
        params: {
          idea,
          episodeNumber,
          episodeFormat,
          genre,
          mood,
          duration,
          broadcastStyle,
          language,
          previousContext,
        },
      });
      setOutput(text);
      addHistoryEntry({
        title: `Ep ${episodeNumber}/100 · ${genre}: ${idea.slice(0, 34)}`,
        preview: text.replace(/[#*`]/g, '').slice(0, 120),
        fullContent: text,
        category: 'Drama Episode',
        route: 'drama-episode',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleTransform = async (
    action: 'improve' | 'shorter' | 'longer' | 'translate',
    targetLanguage?: LanguageOption
  ) => {
    setBusyTransform(true);
    try {
      const updated = await aiService.chat({
        prompt: output,
        language: targetLanguage || language,
        tone: 'Emotional',
        length: 'Long',
        transformAction: action,
        targetLanguage,
      });
      if (!updated?.trim()) {
        throw new Error('Something went wrong. Please try again.');
      }
      setOutput(updated);
      showToast(action === 'translate' ? `Translated to ${targetLanguage} ✓` : 'Updated ✓');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusyTransform(false);
    }
  };

  const forceRtl = RTL_LANGUAGES.has(language) || isMostlyRtl(output);

  return (
    <StudioShell
      kicker="DRAMA EPISODE STUDIO"
      title="Drama Episode & Serial Writer (1–100)"
      subtitle="Write complete TV & web drama scripts from Episode 1 to Episode 100 across 10 languages, genres, moods, and broadcast styles."
      isGenerating={isGenerating}
      error={error}
      onRetry={generate}
      onDismissError={() => setError(null)}
      controls={
        <>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Drama Storyline / Cast &amp; Plot
            </label>
            <textarea
              rows={3}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              placeholder="e.g., A loyal daughter uncovers a hidden family secret right before her sister's wedding..."
              className="w-full rounded-xl border p-3 text-sm outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          {/* Episode 1 to 100 Selector */}
          <div
            className="rounded-xl border p-3.5 space-y-2.5"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-hairline)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Episode Number (1 to 100)
              </label>
              <span className="font-mono-tabular text-xs font-bold" style={{ color: 'var(--accent)' }}>
                Episode {episodeNumber} / 100
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEpisodeNumber((n) => clampEpisode(n - 1))}
                disabled={episodeNumber <= 1}
                aria-label="Previous episode number"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <Minus className="h-3.5 w-3.5" />
              </button>

              <select
                value={episodeNumber}
                onChange={(e) => setEpisodeNumber(clampEpisode(Number(e.target.value)))}
                className="h-9 flex-1 rounded-xl border px-3 font-mono-tabular text-xs font-semibold outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {EPISODE_NUMBERS.map((ep) => (
                  <option key={ep} value={ep}>
                    Episode {ep}
                    {ep === 1 ? ' (Series Premiere)' : ep === 50 ? ' (Mid-Season)' : ep === 100 ? ' (Grand Finale)' : ''}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setEpisodeNumber((n) => clampEpisode(n + 1))}
                disabled={episodeNumber >= 100}
                aria-label="Next episode number"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[1, 10, 25, 50, 75, 100].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setEpisodeNumber(preset)}
                  className="rounded-lg border px-2 py-1 font-mono-tabular text-[11px] font-medium transition-colors"
                  style={{
                    backgroundColor: episodeNumber === preset ? 'var(--accent-soft)' : 'var(--bg-surface)',
                    borderColor: episodeNumber === preset ? 'var(--accent)' : 'var(--border-hairline)',
                    color: episodeNumber === preset ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  Ep {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Language
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageOption)}
                className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {STUDIO_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Episode Length / Time
              </label>
              <select
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {DRAMA_DURATIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Episode Output Type
              </label>
              <select
                value={episodeFormat}
                onChange={(e) => setEpisodeFormat(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {DRAMA_EPISODE_FORMATS.map((fmt) => (
                  <option key={fmt} value={fmt}>
                    {fmt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Broadcast / Show Style
              </label>
              <select
                value={broadcastStyle}
                onChange={(e) => setBroadcastStyle(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {DRAMA_BROADCAST_STYLES.map((style) => (
                  <option key={style} value={style}>
                    {style}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Drama Genre
            </label>
            <div className="flex flex-wrap gap-1.5">
              {DRAMA_GENRES.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGenre(g)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: genre === g ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: genre === g ? 'var(--accent)' : 'var(--border-hairline)',
                    color: genre === g ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Mood / Tone
            </label>
            <div className="flex flex-wrap gap-1.5">
              {DRAMA_MOODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMood(m)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: mood === m ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: mood === m ? 'var(--accent)' : 'var(--border-hairline)',
                    color: mood === m ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Previous Episode Recap / Continuity (Optional)
            </label>
            <textarea
              rows={2}
              value={previousContext}
              onChange={(e) => setPreviousContext(e.target.value)}
              placeholder={`What happened before Episode ${episodeNumber}? (optional)`}
              className="w-full rounded-xl border p-2.5 text-xs outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <button
            type="button"
            onClick={generate}
            disabled={isGenerating}
            className="shine-btn flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-50"
          >
            <Tv className="h-4 w-4" />
            <span>{isGenerating ? `Writing Episode ${episodeNumber}...` : `Write Episode ${episodeNumber} / 100`}</span>
          </button>
        </>
      }
      output={
        output ? (
          <div
            className="rounded-2xl border p-6"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-hairline)',
              boxShadow: 'var(--surface-shadow)',
            }}
          >
            <div
              className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-2.5"
              style={{ borderColor: 'var(--border-hairline)' }}
            >
              <span className="font-mono-tabular text-xs font-semibold tracking-wider" style={{ color: 'var(--accent)' }}>
                EPISODE {episodeNumber} / 100 · {genre} · {mood} · {language}
              </span>
            </div>

            {editing ? (
              <div className="space-y-3">
                <textarea
                  value={editBuffer}
                  onChange={(e) => setEditBuffer(e.target.value)}
                  rows={12}
                  dir={forceRtl ? 'rtl' : 'ltr'}
                  className="w-full rounded-xl border p-3.5 text-sm leading-relaxed outline-none accent-ring-focus"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOutput(editBuffer);
                      setEditing(false);
                      showToast('Saved edit ✓');
                    }}
                    className="shine-btn rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                  >
                    Save Changes
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="rounded-lg border px-3.5 py-1.5 text-xs font-medium"
                    style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <EditorialMarkdown content={output} forceRtl={forceRtl} />
            )}

            <ResultActionsBar
              content={output}
              title={`Episode ${episodeNumber}/100 - ${genre}: ${idea.slice(0, 36)}`}
              category="Drama Episode"
              route="drama-episode"
              disabled={isGenerating || busyTransform}
              onRegenerate={generate}
              onEdit={() => setEditing(true)}
              onTransform={handleTransform}
            />
          </div>
        ) : null
      }
      emptyPlaceholder={
        <div
          className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center"
          style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-surface)' }}
        >
          <p className="font-editorial text-2xl font-medium" style={{ color: 'var(--text-primary)' }}>
            Pick any Episode from 1 to 100 and write your drama instantly.
          </p>
          <p className="mt-2 max-w-sm text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Choose your genre, mood, language, and runtime on the left to build scenes, dialogues, and cliffhangers.
          </p>
        </div>
      }
    />
  );
};

// 2. FILM PROMOTE STUDIO
const FILM_GENRES = [
  'Action / Thriller',
  'Horror',
  'Revenge',
  'Romantic',
  'Family Drama',
  'Comedy',
  'Horror / Supernatural',
  'Sci-Fi / Fantasy',
  'Biopic / True Story',
  'Historical Epic',
  'Crime / Mystery',
];

const FILM_PROMO_FORMATS = [
  'Official Theatrical Trailer',
  'Teaser / First Look',
  'Cinema Ad / TV Spot',
  'Reels / Shorts Viral Promo',
  'Dialogue Promo',
  'Hero / Character Reveal',
  'Motion Poster Video',
];

const FILM_MOODS = [
  'Intense / Thrilling',
  'Emotional & Deep',
  'Funny / Comedy',
  'Sad / Heartbreaking',
  'Romantic',
  'Action-Packed',
  'Dark & Mysterious',
  'Patriotic / Epic',
  'Motivational',
];

const FILM_DURATIONS = ['15 Seconds', '30 Seconds', '45 Seconds', '60 Seconds', '90 Seconds', '2 Minutes', '3 Minutes'];

export const FilmPromotePage: React.FC = () => {
  const { addHistoryEntry, saveFavorite, saveDraft, activeDraft, clearActiveDraft, showToast, settings } = useErrorex();
  const [idea, setIdea] = useState('');
  const [language, setLanguage] = useState<LanguageOption>(settings.defaultLanguage || 'English');
  const [mood, setMood] = useState(FILM_MOODS[0]);
  const [duration, setDuration] = useState('60 Seconds');
  const [filmGenre, setFilmGenre] = useState(FILM_GENRES[0]);
  const [promoFormat, setPromoFormat] = useState(FILM_PROMO_FORMATS[0]);
  const [audience, setAudience] = useState('');
  const [aspect, setAspect] = useState('16:9');
  const [count, setCount] = useState<1 | 2 | 3 | 4>(1);
  const [results, setResults] = useState<FilmPromoteResult[]>([]);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'film-promote') {
      setIdea(activeDraft.title);
      setResults([
        {
          prompt: activeDraft.content,
          tagline: activeDraft.title,
          sceneTimeline: 'Saved film promo preset',
          voiceoverOrText: activeDraft.title,
          cameraAndAudio: 'Saved cinema audio & camera plan',
          promoCaptionAndHashtags: '#FilmPromo #Trailer',
          negativePrompt: 'blurry, flat lighting, low budget',
        },
      ]);
      clearActiveDraft();
    }
  }, [activeDraft, clearActiveDraft]);

  const generate = async () => {
    if (!idea.trim()) {
      setError("Tell ERROREX what you'd like to create first.");
      return;
    }
    setError(null);
    setIsGenerating(true);
    try {
      const data = await aiService.generateFilmPromote({
        idea,
        language,
        mood,
        duration: duration.trim() || '60 Seconds',
        filmGenre,
        promoFormat,
        audience: audience.trim() || 'Cinema & Digital Premiere Audience',
        aspect,
        count,
      });
      setResults(data);
      setEditingIdx(null);
      const summary = data
        .map(
          (d, i) =>
            `${i + 1}. Tagline: ${d.tagline}\n${d.prompt}\nTimeline (${duration}): ${d.sceneTimeline}\nVoiceover (${language}): ${d.voiceoverOrText}\nPromo Caption:\n${d.promoCaptionAndHashtags}`
        )
        .join('\n\n');
      addHistoryEntry({
        title: `${filmGenre} (${duration}) Film Promo: ${idea.slice(0, 30)}`,
        preview: summary.slice(0, 120),
        fullContent: summary,
        category: 'Film Promote',
        route: 'film-promote',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const updatePromptAt = (idx: number, nextPrompt: string) => {
    setResults((prev) => prev.map((item, i) => (i === idx ? { ...item, prompt: nextPrompt } : item)));
  };

  return (
    <StudioShell
      kicker="FILM PROMOTE STUDIO"
      title="Film Promo & Trailer Director"
      subtitle="Build theatrical trailers, teasers, mood-driven promos, timelines, voiceovers & release captions across 10 languages."
      isGenerating={isGenerating}
      error={error}
      onRetry={generate}
      onDismissError={() => setError(null)}
      controls={
        <>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Film Title, Story Hook &amp; Cast Concept
            </label>
            <textarea
              rows={3}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              placeholder="e.g., Action thriller 'Parchhai' — an ex-officer races against time on a rainy Lahore night..."
              className="w-full rounded-xl border p-3 text-sm outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Language
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageOption)}
                className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {STUDIO_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                How Many Promo Ideas?
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {([1, 2, 3, 4] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCount(n)}
                    className="rounded-xl border py-2 font-mono-tabular text-xs font-semibold transition-colors"
                    style={{
                      backgroundColor: count === n ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor: count === n ? 'var(--accent)' : 'var(--border-hairline)',
                      color: count === n ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Promo Time / Duration (Pick or Type Custom)
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {FILM_DURATIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDuration(d)}
                  className="rounded-lg border px-2.5 py-1.5 font-mono-tabular text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: duration === d ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: duration === d ? 'var(--accent)' : 'var(--border-hairline)',
                    color: duration === d ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {d}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              placeholder="Or type custom time (e.g., 2 Min 30 Sec, 12 Seconds)..."
              className="w-full rounded-xl border px-3 py-2 text-xs outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Mood / Emotional Tone
            </label>
            <div className="flex flex-wrap gap-1.5">
              {FILM_MOODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMood(m)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: mood === m ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: mood === m ? 'var(--accent)' : 'var(--border-hairline)',
                    color: mood === m ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Film Genre
              </label>
              <select
                value={filmGenre}
                onChange={(e) => setFilmGenre(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {FILM_GENRES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Promo Format
              </label>
              <select
                value={promoFormat}
                onChange={(e) => setPromoFormat(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {FILM_PROMO_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Release Platform / Target Audience (Optional)
            </label>
            <input
              type="text"
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              placeholder="e.g., Eid Cinema Release, YouTube Premiere, Netflix..."
              className="w-full rounded-xl border px-3 py-2 text-xs outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Aspect Ratio
            </label>
            <div className="grid grid-cols-4 gap-2">
              {['16:9', '2.39:1', '9:16', '1:1'].map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setAspect(ratio)}
                  className="rounded-xl border py-2 font-mono-tabular text-xs font-semibold"
                  style={{
                    backgroundColor: aspect === ratio ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: aspect === ratio ? 'var(--accent)' : 'var(--border-hairline)',
                    color: aspect === ratio ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={generate}
            disabled={isGenerating}
            className="shine-btn flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-50"
          >
            <Clapperboard className="h-4 w-4" />
            <span>
              {isGenerating
                ? `Creating ${count} Film Promo${count > 1 ? 's' : ''}...`
                : `Create ${count} Film Promo${count > 1 ? 's' : ''}`}
            </span>
          </button>
        </>
      }
      output={
        results.length > 0 ? (
          <div className="space-y-4">
            {results.map((item, idx) => {
              const isEditing = editingIdx === idx;
              const voiceRtl = isMostlyRtl(item.voiceoverOrText) || RTL_LANGUAGES.has(language);
              const captionRtl = isMostlyRtl(item.promoCaptionAndHashtags) || RTL_LANGUAGES.has(language);
              const taglineRtl = isMostlyRtl(item.tagline) || RTL_LANGUAGES.has(language);
              const fullBundle = `Tagline: ${item.tagline}\n\nTrailer Prompt:\n${item.prompt}\n\nTimeline (${duration}):\n${item.sceneTimeline}\n\nVoiceover / Title Cards (${language}):\n${item.voiceoverOrText}\n\nCamera & Score:\n${item.cameraAndAudio}\n\nRelease Caption & Hashtags:\n${item.promoCaptionAndHashtags}`;
              return (
                <div
                  key={idx}
                  className="rounded-2xl border p-6 space-y-5"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                >
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono-tabular text-xs font-semibold tracking-wider" style={{ color: 'var(--accent)' }}>
                        Film Promo {String(idx + 1).padStart(2, '0')} · {filmGenre} · {mood} · {duration} · {aspect}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={generate}
                          className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium"
                          style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Regenerate</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingIdx(isEditing ? null : idx)}
                          className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium"
                          style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>{isEditing ? 'Done' : 'Edit'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            saveFavorite({
                              title: `${filmGenre} (${duration}) Film Promo ${idx + 1}`,
                              content: fullBundle,
                              category: 'Film Promote',
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium"
                          style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                        >
                          <Bookmark className="h-3.5 w-3.5" />
                          <span>Save</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            saveDraft({
                              title: `${filmGenre} (${duration}) Film Promo ${idx + 1}`,
                              type: 'Film Promote',
                              route: 'film-promote',
                              content: fullBundle,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium"
                          style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>Draft</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyToClipboard(fullBundle);
                            showToast(ok ? `Copied Full Film Promo ${idx + 1} ✓` : 'Unable to copy');
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium"
                          style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy All</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyToClipboard(item.prompt);
                            showToast(ok ? `Copied Trailer Prompt ${idx + 1} ✓` : 'Unable to copy');
                          }}
                          className="shine-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy Prompt</span>
                        </button>
                      </div>
                    </div>

                    <div
                      className="mb-3 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5"
                      style={{ backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent)' }}
                    >
                      <p
                        dir={taglineRtl ? 'rtl' : 'ltr'}
                        className={`font-editorial text-base font-semibold ${taglineRtl ? 'font-urdu text-right w-full' : ''}`}
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {item.tagline}
                      </p>
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await copyToClipboard(item.tagline);
                          showToast(ok ? 'Copied Tagline ✓' : 'Unable to copy');
                        }}
                        className="shrink-0 text-[11px] font-semibold hover:underline"
                        style={{ color: 'var(--accent)' }}
                      >
                        Copy Tagline
                      </button>
                    </div>

                    {isEditing ? (
                      <textarea
                        rows={5}
                        value={item.prompt}
                        onChange={(e) => updatePromptAt(idx, e.target.value)}
                        className="w-full rounded-xl border p-4 text-[15px] leading-relaxed outline-none accent-ring-focus"
                        style={{
                          backgroundColor: 'var(--bg-input)',
                          borderColor: 'var(--accent)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    ) : (
                      <p
                        className="rounded-xl border p-4 text-[15px] leading-relaxed"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {item.prompt}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <h4 className="mb-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                        Trailer Beat Timeline ({duration})
                      </h4>
                      <p className="text-xs leading-relaxed whitespace-pre-line" style={{ color: 'var(--text-muted)' }}>
                        {item.sceneTimeline}
                      </p>
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <h4 className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Voiceover &amp; Title Cards ({language})
                        </h4>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyToClipboard(item.voiceoverOrText);
                            showToast(ok ? 'Copied Voiceover ✓' : 'Unable to copy');
                          }}
                          className="text-[11px] hover:underline"
                          style={{ color: 'var(--accent)' }}
                        >
                          Copy
                        </button>
                      </div>
                      <p
                        dir={voiceRtl ? 'rtl' : 'ltr'}
                        className={`text-xs leading-relaxed whitespace-pre-line ${voiceRtl ? 'font-urdu text-right text-sm' : ''}`}
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {item.voiceoverOrText}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 border-t pt-4 sm:grid-cols-2" style={{ borderColor: 'var(--border-hairline)' }}>
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <h4 className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Social Release Caption &amp; Hashtags ({language})
                        </h4>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyToClipboard(item.promoCaptionAndHashtags);
                            showToast(ok ? 'Copied Caption ✓' : 'Unable to copy');
                          }}
                          className="text-[11px] hover:underline"
                          style={{ color: 'var(--accent)' }}
                        >
                          Copy
                        </button>
                      </div>
                      <p
                        dir={captionRtl ? 'rtl' : 'ltr'}
                        className={`text-xs leading-relaxed whitespace-pre-line ${captionRtl ? 'font-urdu text-right text-sm' : ''}`}
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {item.promoCaptionAndHashtags}
                      </p>
                    </div>
                    <div className="space-y-3">
                      <div>
                        <h4 className="mb-1 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Cinema Camera, Lens &amp; Score
                        </h4>
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                          {item.cameraAndAudio}
                        </p>
                      </div>
                      <div>
                        <h4 className="mb-1 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Negative Prompt
                        </h4>
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                          {item.negativePrompt}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null
      }
      emptyPlaceholder={
        <div
          className="flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center"
          style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-surface)' }}
        >
          <p className="font-editorial text-2xl font-medium" style={{ color: 'var(--text-primary)' }}>
            Choose mood, language, genre &amp; promo time to craft your film promo.
          </p>
        </div>
      }
    />
  );
};

// 3. CARTOON PROMOTE STUDIO
const ANIMATION_STYLES = [
  '3D Pixar / Disney Style',
  '2D Classic Cartoon',
  'Anime / Manga Motion',
  'Chibi / Cute Kids',
  'Claymation / Stop-Motion',
  'Comic Book Pop-Art',
  'Storybook Watercolor',
];

const CARTOON_AGE_GROUPS = [
  'Toddlers (2–4 yrs)',
  'Kids (5–8 yrs)',
  'Pre-Teens (9–12 yrs)',
  'Family / All Ages',
  'Teens & Young Adults',
];

const CARTOON_GENRES = [
  'Adventure & Quest',
  'Moral & Educational',
  'Funny / Slapstick Comedy',
  'Animal Friends',
  'Superhero Kids',
  'Fantasy & Magic',
  'Islamic Kids Stories',
  'Sci-Fi & Robots',
];

const CARTOON_MOODS = [
  'Fun & Playful',
  'Funny & Silly',
  'Exciting & Heroic',
  'Heartwarming & Sweet',
  'Sad / Touching',
  'Musical / Sing-Along',
  'Spooky-Cute',
];

const CARTOON_DURATIONS = ['10 Seconds', '15 Seconds', '30 Seconds', '45 Seconds', '60 Seconds', '90 Seconds', '2 Minutes'];

const CARTOON_VOICE_FOCUS = [
  'Narrator + Character Dialogues',
  'Energetic Kids Voiceover',
  'Catchy Musical / Rhyming Jingle',
  'Visual Slapstick (No Dialogue)',
  'Warm Storyteller Narration',
];

export const CartoonPromotePage: React.FC = () => {
  const { addHistoryEntry, saveFavorite, saveDraft, activeDraft, clearActiveDraft, showToast, settings } = useErrorex();
  const [idea, setIdea] = useState('');
  const [language, setLanguage] = useState<LanguageOption>(settings.defaultLanguage || 'English');
  const [animationStyle, setAnimationStyle] = useState(ANIMATION_STYLES[0]);
  const [ageGroup, setAgeGroup] = useState(CARTOON_AGE_GROUPS[1]);
  const [cartoonGenre, setCartoonGenre] = useState(CARTOON_GENRES[0]);
  const [mood, setMood] = useState(CARTOON_MOODS[0]);
  const [duration, setDuration] = useState('30 Seconds');
  const [voiceFocus, setVoiceFocus] = useState(CARTOON_VOICE_FOCUS[0]);
  const [aspect, setAspect] = useState('16:9');
  const [count, setCount] = useState<1 | 2 | 3 | 4>(1);
  const [results, setResults] = useState<CartoonPromoteResult[]>([]);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'cartoon-promote') {
      setIdea(activeDraft.title);
      setResults([
        {
          prompt: activeDraft.content,
          characterDesign: 'Saved cartoon character sheet',
          sceneTimeline: 'Saved cartoon promo timeline',
          voiceoverOrText: activeDraft.title,
          cameraAndAudio: 'Playful animated camera & SFX',
          promoCaptionAndHashtags: '#CartoonPromo #Animation',
          negativePrompt: 'uncanny photorealism, creepy faces, distortion',
        },
      ]);
      clearActiveDraft();
    }
  }, [activeDraft, clearActiveDraft]);

  const generate = async () => {
    if (!idea.trim()) {
      setError("Tell ERROREX what you'd like to create first.");
      return;
    }
    setError(null);
    setIsGenerating(true);
    try {
      const data = await aiService.generateCartoonPromote({
        idea,
        language,
        animationStyle,
        ageGroup,
        cartoonGenre,
        mood,
        duration: duration.trim() || '30 Seconds',
        voiceFocus,
        aspect,
        count,
      });
      setResults(data);
      setEditingIdx(null);
      const summary = data
        .map(
          (d, i) =>
            `${i + 1}. ${d.prompt}\nCharacter Sheet: ${d.characterDesign}\nTimeline (${duration}): ${d.sceneTimeline}\nVoiceover / Jingle (${language}): ${d.voiceoverOrText}\nPromo Caption:\n${d.promoCaptionAndHashtags}`
        )
        .join('\n\n');
      addHistoryEntry({
        title: `${animationStyle} (${duration}) Cartoon: ${idea.slice(0, 28)}`,
        preview: summary.slice(0, 120),
        fullContent: summary,
        category: 'Cartoon Promote',
        route: 'cartoon-promote',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const updatePromptAt = (idx: number, nextPrompt: string) => {
    setResults((prev) => prev.map((item, i) => (i === idx ? { ...item, prompt: nextPrompt } : item)));
  };

  return (
    <StudioShell
      kicker="CARTOON PROMOTE STUDIO"
      title="Cartoon & Animation Promo Creator"
      subtitle="Craft 3D/2D cartoon promos with character sheets, age-group targeting, playful jingles, timelines & captions."
      isGenerating={isGenerating}
      error={error}
      onRetry={generate}
      onDismissError={() => setError(null)}
      controls={
        <>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Cartoon Idea / Main Characters &amp; Story
            </label>
            <textarea
              rows={3}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              placeholder="e.g., A curious baby lion and a clever parrot team up to find the lost singing mango tree..."
              className="w-full rounded-xl border p-3 text-sm outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Language
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageOption)}
                className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {STUDIO_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                How Many Promo Ideas?
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {([1, 2, 3, 4] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCount(n)}
                    className="rounded-xl border py-2 font-mono-tabular text-xs font-semibold transition-colors"
                    style={{
                      backgroundColor: count === n ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                      borderColor: count === n ? 'var(--accent)' : 'var(--border-hairline)',
                      color: count === n ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Animation Style
              </label>
              <select
                value={animationStyle}
                onChange={(e) => setAnimationStyle(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {ANIMATION_STYLES.map((style) => (
                  <option key={style} value={style}>
                    {style}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Target Age Group
              </label>
              <select
                value={ageGroup}
                onChange={(e) => setAgeGroup(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {CARTOON_AGE_GROUPS.map((age) => (
                  <option key={age} value={age}>
                    {age}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Voiceover &amp; Sound Style
            </label>
            <select
              value={voiceFocus}
              onChange={(e) => setVoiceFocus(e.target.value)}
              className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              {CARTOON_VOICE_FOCUS.map((vf) => (
                <option key={vf} value={vf}>
                  {vf}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Cartoon Theme / Genre
            </label>
            <div className="flex flex-wrap gap-1.5">
              {CARTOON_GENRES.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setCartoonGenre(g)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: cartoonGenre === g ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: cartoonGenre === g ? 'var(--accent)' : 'var(--border-hairline)',
                    color: cartoonGenre === g ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Cartoon Mood
            </label>
            <div className="flex flex-wrap gap-1.5">
              {CARTOON_MOODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMood(m)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: mood === m ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: mood === m ? 'var(--accent)' : 'var(--border-hairline)',
                    color: mood === m ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Promo Time / Duration
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {CARTOON_DURATIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDuration(d)}
                  className="rounded-lg border px-2.5 py-1.5 font-mono-tabular text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: duration === d ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: duration === d ? 'var(--accent)' : 'var(--border-hairline)',
                    color: duration === d ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {d}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              placeholder="Or write custom time (e.g., 20 Seconds, 3 Minutes)..."
              className="w-full rounded-xl border px-3 py-2 text-xs outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Aspect Ratio
            </label>
            <div className="grid grid-cols-4 gap-2">
              {['16:9', '9:16', '1:1', '4:3'].map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setAspect(ratio)}
                  className="rounded-xl border py-2 font-mono-tabular text-xs font-semibold"
                  style={{
                    backgroundColor: aspect === ratio ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: aspect === ratio ? 'var(--accent)' : 'var(--border-hairline)',
                    color: aspect === ratio ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={generate}
            disabled={isGenerating}
            className="shine-btn flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-50"
          >
            <Smile className="h-4 w-4" />
            <span>
              {isGenerating
                ? `Creating ${count} Cartoon Promo${count > 1 ? 's' : ''}...`
                : `Create ${count} Cartoon Promo${count > 1 ? 's' : ''}`}
            </span>
          </button>
        </>
      }
      output={
        results.length > 0 ? (
          <div className="space-y-4">
            {results.map((item, idx) => {
              const isEditing = editingIdx === idx;
              const voiceRtl = isMostlyRtl(item.voiceoverOrText) || RTL_LANGUAGES.has(language);
              const captionRtl = isMostlyRtl(item.promoCaptionAndHashtags) || RTL_LANGUAGES.has(language);
              const fullBundle = `Animation Prompt:\n${item.prompt}\n\nCharacter Design:\n${item.characterDesign}\n\nTimeline (${duration}):\n${item.sceneTimeline}\n\nVoiceover / Jingle (${language}):\n${item.voiceoverOrText}\n\nCamera & Cartoon SFX:\n${item.cameraAndAudio}\n\nPromo Caption & Hashtags:\n${item.promoCaptionAndHashtags}`;
              return (
                <div
                  key={idx}
                  className="rounded-2xl border p-6 space-y-5"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                >
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono-tabular text-xs font-semibold tracking-wider" style={{ color: 'var(--accent)' }}>
                        Cartoon {String(idx + 1).padStart(2, '0')} · {animationStyle} · {ageGroup} · {duration}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={generate}
                          className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium"
                          style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Regenerate</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingIdx(isEditing ? null : idx)}
                          className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium"
                          style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>{isEditing ? 'Done' : 'Edit'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            saveFavorite({
                              title: `${animationStyle} (${duration}) Cartoon Promo ${idx + 1}`,
                              content: fullBundle,
                              category: 'Cartoon Promote',
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium"
                          style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                        >
                          <Bookmark className="h-3.5 w-3.5" />
                          <span>Save</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            saveDraft({
                              title: `${animationStyle} (${duration}) Cartoon Promo ${idx + 1}`,
                              type: 'Cartoon Promote',
                              route: 'cartoon-promote',
                              content: fullBundle,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium"
                          style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>Draft</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyToClipboard(fullBundle);
                            showToast(ok ? `Copied Full Cartoon Promo ${idx + 1} ✓` : 'Unable to copy');
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium"
                          style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy All</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyToClipboard(item.prompt);
                            showToast(ok ? `Copied Cartoon Prompt ${idx + 1} ✓` : 'Unable to copy');
                          }}
                          className="shine-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy Prompt</span>
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <textarea
                        rows={5}
                        value={item.prompt}
                        onChange={(e) => updatePromptAt(idx, e.target.value)}
                        className="w-full rounded-xl border p-4 text-[15px] leading-relaxed outline-none accent-ring-focus"
                        style={{
                          backgroundColor: 'var(--bg-input)',
                          borderColor: 'var(--accent)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    ) : (
                      <p
                        className="rounded-xl border p-4 text-[15px] leading-relaxed"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          borderColor: 'var(--border-hairline)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {item.prompt}
                      </p>
                    )}
                  </div>

                  <div
                    className="rounded-xl border p-3.5"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-hairline)' }}
                  >
                    <h4 className="mb-1 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                      Character Design &amp; Visual Consistency Sheet
                    </h4>
                    <p className="text-xs leading-relaxed whitespace-pre-line" style={{ color: 'var(--text-primary)' }}>
                      {item.characterDesign}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <h4 className="mb-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                        Animation Timeline ({duration})
                      </h4>
                      <p className="text-xs leading-relaxed whitespace-pre-line" style={{ color: 'var(--text-muted)' }}>
                        {item.sceneTimeline}
                      </p>
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <h4 className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Voiceover / Dialogue / Jingle ({language})
                        </h4>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyToClipboard(item.voiceoverOrText);
                            showToast(ok ? 'Copied Voiceover ✓' : 'Unable to copy');
                          }}
                          className="text-[11px] hover:underline"
                          style={{ color: 'var(--accent)' }}
                        >
                          Copy
                        </button>
                      </div>
                      <p
                        dir={voiceRtl ? 'rtl' : 'ltr'}
                        className={`text-xs leading-relaxed whitespace-pre-line ${voiceRtl ? 'font-urdu text-right text-sm' : ''}`}
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {item.voiceoverOrText}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 border-t pt-4 sm:grid-cols-2" style={{ borderColor: 'var(--border-hairline)' }}>
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <h4 className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Promo Caption &amp; Hashtags ({language})
                        </h4>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyToClipboard(item.promoCaptionAndHashtags);
                            showToast(ok ? 'Copied Caption ✓' : 'Unable to copy');
                          }}
                          className="text-[11px] hover:underline"
                          style={{ color: 'var(--accent)' }}
                        >
                          Copy
                        </button>
                      </div>
                      <p
                        dir={captionRtl ? 'rtl' : 'ltr'}
                        className={`text-xs leading-relaxed whitespace-pre-line ${captionRtl ? 'font-urdu text-right text-sm' : ''}`}
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {item.promoCaptionAndHashtags}
                      </p>
                    </div>
                    <div className="space-y-3">
                      <div>
                        <h4 className="mb-1 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Animation Motion &amp; Cartoon SFX
                        </h4>
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                          {item.cameraAndAudio}
                        </p>
                      </div>
                      <div>
                        <h4 className="mb-1 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Negative Prompt
                        </h4>
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                          {item.negativePrompt}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null
      }
      emptyPlaceholder={
        <div
          className="flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center"
          style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-surface)' }}
        >
          <p className="font-editorial text-2xl font-medium" style={{ color: 'var(--text-primary)' }}>
            Pick animation style, age group, mood &amp; time to build your cartoon promo.
          </p>
        </div>
      }
    />
  );
};
