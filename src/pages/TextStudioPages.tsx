import React, { useEffect, useState } from 'react';
import { BookMarked, BookOpen, Feather, Music, PenTool, ScrollText, Sparkles, Video } from 'lucide-react';
import { EditorialMarkdown } from '../components/EditorialMarkdown';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { StudioShell } from '../components/StudioShell';
import { STUDIO_LANGUAGES } from '../constants/themes';
import { useErrorex } from '../context/ErrorexContext';
import { aiService, type LiteraryOption } from '../services/aiService';
import type { HistoryCategory, LanguageOption, NavRoute } from '../types/errorex';

const RTL_LANGUAGES = new Set<string>([
  'Urdu',
  'Pakistani Punjabi',
  'Saraiki',
  'Pashto',
  'Sindhi',
  'Arabic',
  'Persian',
]);

const EmptyEditorialPlaceholder: React.FC<{ label: string }> = ({ label }) => (
  <div
    className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center"
    style={{
      borderColor: 'var(--border-strong)',
      backgroundColor: 'var(--bg-surface)',
    }}
  >
    <p className="font-editorial text-2xl font-medium" style={{ color: 'var(--text-primary)' }}>
      {label}
    </p>
    <p className="mt-2 max-w-sm text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
      Select your options on the left and click Generate to create with ERROREX AI.
    </p>
  </div>
);

interface MarkdownOutputCardProps {
  output: string;
  setOutput: (val: string) => void;
  title: string;
  badgeLabel?: string;
  category: HistoryCategory;
  route: NavRoute;
  forceEditorialSerif?: boolean;
  forceRtl?: boolean;
  onRegenerate?: () => void;
  isGenerating: boolean;
}

const MarkdownOutputCard: React.FC<MarkdownOutputCardProps> = ({
  output,
  setOutput,
  title,
  badgeLabel,
  category,
  route,
  forceEditorialSerif = false,
  forceRtl = false,
  onRegenerate,
  isGenerating,
}) => {
  const { showToast } = useErrorex();
  const [editing, setEditing] = useState(false);
  const [editBuffer, setEditBuffer] = useState(output);
  const [busyTransform, setBusyTransform] = useState(false);

  useEffect(() => {
    setEditBuffer(output);
  }, [output]);

  const handleTransform = async (
    action: 'improve' | 'shorter' | 'longer' | 'translate',
    targetLanguage?: LanguageOption
  ) => {
    setBusyTransform(true);
    try {
      const updated = await aiService.chat({
        prompt: output,
        language: targetLanguage || 'English',
        tone: 'Creative',
        length: 'Medium',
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

  return (
    <div
      className="rounded-2xl border p-6"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-hairline)',
        boxShadow: 'var(--surface-shadow)',
      }}
    >
      {badgeLabel && (
        <div className="mb-3 flex items-center justify-between border-b pb-2.5" style={{ borderColor: 'var(--border-hairline)' }}>
          <span className="text-xs font-semibold tracking-wider" style={{ color: 'var(--accent)' }}>
            {badgeLabel}
          </span>
        </div>
      )}

      {editing ? (
        <div className="space-y-3">
          <textarea
            value={editBuffer}
            onChange={(e) => setEditBuffer(e.target.value)}
            rows={10}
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
        <EditorialMarkdown
          content={output}
          forceEditorialSerif={forceEditorialSerif}
          forceRtl={forceRtl}
        />
      )}

      <ResultActionsBar
        content={output}
        title={title}
        category={category}
        route={route}
        disabled={isGenerating || busyTransform}
        onRegenerate={onRegenerate}
        onEdit={() => setEditing(true)}
        onTransform={handleTransform}
      />
    </div>
  );
};

// 1. AI WRITER
const WRITER_TYPES = [
  'Blog Post',
  'Email',
  'Product Copy',
  'Ad Copy',
  'SEO Content',
  'Article',
  'Story',
  'Paragraph',
];

export const AIWriterPage: React.FC = () => {
  const { settings, addHistoryEntry, activeDraft, clearActiveDraft } = useErrorex();
  const [contentType, setContentType] = useState('Blog Post');
  const [tone, setTone] = useState('Professional');
  const [length, setLength] = useState<'Short' | 'Medium' | 'Long'>(settings.defaultLength);
  const [language, setLanguage] = useState<LanguageOption>(settings.defaultLanguage);
  const [keywords, setKeywords] = useState('');
  const [topic, setTopic] = useState('');
  const [output, setOutput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'writer') {
      setTopic(activeDraft.title);
      setOutput(activeDraft.content);
      clearActiveDraft();
    }
  }, [activeDraft, clearActiveDraft]);

  const generate = async () => {
    if (!topic.trim()) {
      setError("Tell ERROREX what you'd like to create first.");
      return;
    }
    setError(null);
    setIsGenerating(true);
    try {
      const text = await aiService.generateStudioText({
        studio: 'writer',
        params: { topic, contentType, tone, length, language, keywords },
      });
      setOutput(text);
      addHistoryEntry({
        title: `${contentType}: ${topic.slice(0, 46)}`,
        preview: text.replace(/[#*`]/g, '').slice(0, 120),
        fullContent: text,
        category: 'Writing',
        route: 'writer',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <StudioShell
      kicker="AI WRITER"
      title="Editorial & Marketing Writer"
      subtitle="Create Blogs, Emails, Product Copy, Ad Copy, SEO Content, and Articles across 10 languages."
      isGenerating={isGenerating}
      error={error}
      onRetry={generate}
      onDismissError={() => setError(null)}
      controls={
        <>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Content Type
            </label>
            <div className="flex flex-wrap gap-1.5">
              {WRITER_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setContentType(type)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: contentType === type ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: contentType === type ? 'var(--accent)' : 'var(--border-hairline)',
                    color: contentType === type ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {type}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Tone
              </label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {['Professional', 'Friendly', 'Creative', 'Persuasive', 'Emotional', 'Funny', 'Sad', 'Simple'].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Language
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageOption)}
                className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none"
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
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Length
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['Short', 'Medium', 'Long'] as const).map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() => setLength(len)}
                  className="rounded-xl border py-2 text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: length === len ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: length === len ? 'var(--accent)' : 'var(--border-hairline)',
                    color: length === len ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {len}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Keywords or Target Audience (optional)
            </label>
            <input
              type="text"
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="e.g., organic skincare, busy moms, SEO keyword..."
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
              Topic or Brief
            </label>
            <textarea
              rows={4}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Describe what you want ERROREX to write..."
              className="w-full rounded-xl border p-3 text-sm outline-none accent-ring-focus"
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
            <PenTool className="h-4 w-4" />
            <span>{isGenerating ? 'Writing...' : `Generate ${contentType}`}</span>
          </button>
        </>
      }
      output={
        output ? (
          <MarkdownOutputCard
            output={output}
            setOutput={setOutput}
            title={`${contentType}: ${topic.slice(0, 42)}`}
            category="Writing"
            route="writer"
            forceRtl={RTL_LANGUAGES.has(language)}
            onRegenerate={generate}
            isGenerating={isGenerating}
          />
        ) : null
      }
      emptyPlaceholder={<EmptyEditorialPlaceholder label="Ready for your next piece." />}
    />
  );
};

// 2. POETRY STUDIO (10 Languages incl. Pakistani Punjabi & Saraiki + 4 distinct poems per compose)
export const PoetryStudioPage: React.FC = () => {
  const { addHistoryEntry, activeDraft, clearActiveDraft } = useErrorex();
  const [language, setLanguage] = useState<LanguageOption>('Urdu');
  const [mood, setMood] = useState('Romantic');
  const [length, setLength] = useState('4 Lines');
  const [theme, setTheme] = useState('');
  const [poems, setPoems] = useState<LiteraryOption[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<'all' | number>('all');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'poetry') {
      const trimmed = activeDraft.content.trim();
      const chunks = trimmed
        .split(/\n\s*---\s*\n/)
        .map((c) => c.trim())
        .filter(Boolean);
      if (chunks.length > 1 || /^###?\s+/m.test(trimmed)) {
        const parsed = chunks.map((chunk, i) => {
          const m = chunk.match(/^###?\s*(?:\d+\.\s*)?([^\n]+)\n+([\s\S]*)$/);
          return {
            title: m ? m[1].trim() : `${activeDraft.title} (${i + 1})`,
            style: 'Saved Poetry',
            content: m ? m[2].trim() : chunk,
          };
        });
        setTheme(activeDraft.title);
        setPoems(parsed);
        setSelectedIndex('all');
      } else {
        const match = trimmed.match(/^##\s+([^\n]+)\n+([\s\S]*)$/);
        const parsedTitle = match ? match[1].trim() : activeDraft.title;
        const parsedBody = match ? match[2].trim() : trimmed;
        setTheme(parsedTitle);
        setPoems([{ title: parsedTitle, style: 'Saved Draft', content: parsedBody }]);
        setSelectedIndex('all');
      }
      clearActiveDraft();
    }
  }, [activeDraft, clearActiveDraft]);

  const generate = async () => {
    if (!theme.trim()) {
      setError("Tell ERROREX what you'd like to create first.");
      return;
    }
    setError(null);
    setIsGenerating(true);
    try {
      const results = await aiService.generatePoetry({ theme, language, mood, length });
      setPoems(results);
      setSelectedIndex('all');
      const combined = results.map((p, i) => `### ${i + 1}. ${p.title}\n${p.content}`).join('\n\n---\n\n');
      addHistoryEntry({
        title: `${mood} ${language} Poetry: ${theme.slice(0, 36)}`,
        preview: combined.replace(/[#*`]/g, '').slice(0, 120),
        fullContent: combined,
        category: 'Poetry',
        route: 'poetry',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const updatePoemAt = (idx: number, nextContent: string) => {
    const trimmed = nextContent.trim();
    const match = trimmed.match(/^##\s+([^\n]+)\n+([\s\S]*)$/);
    setPoems((prev) =>
      prev.map((p, i) => {
        if (i !== idx) return p;
        if (match) {
          return { ...p, title: match[1].trim(), content: match[2].trim() };
        }
        return { ...p, content: trimmed };
      })
    );
  };

  const visibleIndices = selectedIndex === 'all' ? poems.map((_, idx) => idx) : [selectedIndex];

  return (
    <StudioShell
      kicker="POETRY STUDIO"
      title="Lyrical Poetry Studio"
      subtitle="10 languages including Urdu, Pakistani Punjabi & Saraiki — generates 4 distinct poems per compose."
      isGenerating={isGenerating}
      error={error}
      onRetry={generate}
      onDismissError={() => setError(null)}
      controls={
        <>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Language (10 Languages)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {STUDIO_LANGUAGES.map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setLanguage(l)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: language === l ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: language === l ? 'var(--accent)' : 'var(--border-hairline)',
                    color: language === l ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Mood
            </label>
            <div className="flex flex-wrap gap-1.5">
              {['Love', 'Sad', 'Romantic', 'Emotional', 'Funny', 'Heartbreak', 'Attitude', 'Friendship', 'Motivational'].map(
                (m) => (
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
                )
              )}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Length
            </label>
            <div className="grid grid-cols-4 gap-2">
              {['2 Lines', '4 Lines', '8 Lines', 'Long'].map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() => setLength(len)}
                  className="rounded-xl border py-2 text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: length === len ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: length === len ? 'var(--accent)' : 'var(--border-hairline)',
                    color: length === len ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {len}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Theme or Emotion
            </label>
            <textarea
              rows={4}
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              placeholder="e.g., Rainy evening memories, unspoken love, quiet strength..."
              className="w-full rounded-xl border p-3 text-sm outline-none accent-ring-focus"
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
            <Feather className="h-4 w-4" />
            <span>{isGenerating ? 'Composing 4 Poems...' : 'Compose 4 Poems'}</span>
          </button>
        </>
      }
      output={
        poems.length > 0 ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedIndex('all')}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    selectedIndex === 'all' ? 'shine-btn border-transparent' : ''
                  }`}
                  style={
                    selectedIndex === 'all'
                      ? undefined
                      : { borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }
                  }
                >
                  All {poems.length} Poems
                </button>
                {poems.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      selectedIndex === idx ? 'shine-btn border-transparent' : ''
                    }`}
                    style={
                      selectedIndex === idx
                        ? undefined
                        : { borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }
                    }
                  >
                    Poetry {idx + 1}
                  </button>
                ))}
              </div>
            </div>

            {visibleIndices.map((idx) => {
              const item = poems[idx];
              if (!item) return null;
              return (
                <MarkdownOutputCard
                  key={idx}
                  badgeLabel={`POETRY ${idx + 1} · ${item.style || language}`}
                  output={`## ${item.title}\n\n${item.content}`}
                  setOutput={(val) => updatePoemAt(idx, val)}
                  title={`${item.title} — ${mood} Poetry`}
                  category="Poetry"
                  route="poetry"
                  forceEditorialSerif
                  forceRtl={RTL_LANGUAGES.has(language)}
                  onRegenerate={generate}
                  isGenerating={isGenerating}
                />
              );
            })}
          </div>
        ) : null
      }
      emptyPlaceholder={<EmptyEditorialPlaceholder label="4 unique poems crafted for your choice." />}
    />
  );
};

// 3. GHAZAL STUDIO (10 Languages incl. Pakistani Punjabi & Saraiki + 2 distinct Ghazals in 2 options)
export const GhazalStudioPage: React.FC = () => {
  const { addHistoryEntry, activeDraft, clearActiveDraft } = useErrorex();
  const [theme, setTheme] = useState('');
  const [mood, setMood] = useState('Romantic');
  const [language, setLanguage] = useState<LanguageOption>('Urdu');
  const [ashaar, setAshaar] = useState(5);
  const [radif, setRadif] = useState('');
  const [qafia, setQafia] = useState('');
  const [ghazals, setGhazals] = useState<LiteraryOption[]>([]);
  const [selectedOption, setSelectedOption] = useState<'both' | 0 | 1>(0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'ghazal') {
      const trimmed = activeDraft.content.trim();
      const chunks = trimmed
        .split(/\n\s*---\s*\n/)
        .map((c) => c.trim())
        .filter(Boolean);
      if (chunks.length > 1 || /^###?\s+/m.test(trimmed)) {
        const parsed = chunks.map((chunk, i) => {
          const m = chunk.match(/^###?\s*(?:Option\s*\d+\s*:\s*|\d+\.\s*)?([^\n]+)\n+([\s\S]*)$/i);
          return {
            title: m ? m[1].trim() : `${activeDraft.title} (${i + 1})`,
            style: 'Saved Ghazal',
            content: m ? m[2].trim() : chunk,
          };
        });
        setTheme(activeDraft.title);
        setGhazals(parsed);
        setSelectedOption(parsed.length > 1 ? 'both' : 0);
      } else {
        const match = trimmed.match(/^##\s+([^\n]+)\n+([\s\S]*)$/);
        const parsedTitle = match ? match[1].trim() : activeDraft.title;
        const parsedBody = match ? match[2].trim() : trimmed;
        setTheme(parsedTitle);
        setGhazals([{ title: parsedTitle, style: 'Saved Draft', content: parsedBody }]);
        setSelectedOption(0);
      }
      clearActiveDraft();
    }
  }, [activeDraft, clearActiveDraft]);

  const generate = async () => {
    if (!theme.trim()) {
      setError("Tell ERROREX what you'd like to create first.");
      return;
    }
    setError(null);
    setIsGenerating(true);
    try {
      const results = await aiService.generateGhazal({ theme, mood, language, ashaar, radif, qafia });
      setGhazals(results);
      setSelectedOption(0);
      const combined = results.map((g, i) => `### Option ${i + 1}: ${g.title}\n${g.content}`).join('\n\n---\n\n');
      addHistoryEntry({
        title: `Ghazal (${language}): ${theme.slice(0, 40)}`,
        preview: combined.replace(/[#*`]/g, '').slice(0, 120),
        fullContent: combined,
        category: 'Ghazal',
        route: 'ghazal',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const updateGhazalAt = (idx: number, nextContent: string) => {
    const trimmed = nextContent.trim();
    const match = trimmed.match(/^##\s+([^\n]+)\n+([\s\S]*)$/);
    setGhazals((prev) =>
      prev.map((g, i) => {
        if (i !== idx) return g;
        if (match) {
          return { ...g, title: match[1].trim(), content: match[2].trim() };
        }
        return { ...g, content: trimmed };
      })
    );
  };

  const visibleIndices = selectedOption === 'both' ? ghazals.map((_, i) => i) : [selectedOption];

  return (
    <StudioShell
      kicker="GHAZAL STUDIO"
      title="Classical & Modern Ghazal Studio"
      subtitle="10 languages including Pakistani Punjabi & Saraiki — generates 2 distinct Ghazals in 2 options."
      isGenerating={isGenerating}
      error={error}
      onRetry={generate}
      onDismissError={() => setError(null)}
      controls={
        <>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Language (10 Languages)
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageOption)}
                className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none"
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
                Mood
              </label>
              <select
                value={mood}
                onChange={(e) => setMood(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {['Romantic', 'Melancholic', 'Sad', 'Funny', 'Philosophical', 'Heartbreak', 'Longing', 'Sufi'].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Number of Ashaar
            </label>
            <div className="grid grid-cols-4 gap-2">
              {[3, 5, 7, 9].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setAshaar(n)}
                  className="rounded-xl border py-2 font-mono-tabular text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: ashaar === n ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: ashaar === n ? 'var(--accent)' : 'var(--border-hairline)',
                    color: ashaar === n ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Radif (Optional)
              </label>
              <input
                type="text"
                value={radif}
                onChange={(e) => setRadif(e.target.value)}
                placeholder="e.g., hai / گیا"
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
                Qafia (Optional)
              </label>
              <input
                type="text"
                value={qafia}
                onChange={(e) => setQafia(e.target.value)}
                placeholder="e.g., khwaab / رات"
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Theme
            </label>
            <textarea
              rows={4}
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              placeholder="Describe the central emotion or imagery of your Ghazal..."
              className="w-full rounded-xl border p-3 text-sm outline-none accent-ring-focus"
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
            <ScrollText className="h-4 w-4" />
            <span>{isGenerating ? 'Crafting 2 Ghazals...' : 'Compose 2 Ghazals'}</span>
          </button>
        </>
      }
      output={
        ghazals.length > 0 ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {ghazals.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedOption(idx as 0 | 1)}
                  className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    selectedOption === idx ? 'shine-btn border-transparent' : ''
                  }`}
                  style={
                    selectedOption === idx
                      ? undefined
                      : { borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }
                  }
                >
                  Option {idx + 1}
                </button>
              ))}
              {ghazals.length > 1 && (
                <button
                  type="button"
                  onClick={() => setSelectedOption('both')}
                  className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    selectedOption === 'both' ? 'shine-btn border-transparent' : ''
                  }`}
                  style={
                    selectedOption === 'both'
                      ? undefined
                      : { borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }
                  }
                >
                  View Both
                </button>
              )}
            </div>

            {visibleIndices.map((idx) => {
              const g = ghazals[idx];
              if (!g) return null;
              return (
                <MarkdownOutputCard
                  key={idx}
                  badgeLabel={`GHAZAL OPTION ${idx + 1} · ${g.style || language}`}
                  output={`## ${g.title}\n\n${g.content}`}
                  setOutput={(val) => updateGhazalAt(idx, val)}
                  title={`Ghazal Option ${idx + 1} — ${g.title}`}
                  category="Ghazal"
                  route="ghazal"
                  forceEditorialSerif
                  forceRtl={RTL_LANGUAGES.has(language)}
                  onRegenerate={generate}
                  isGenerating={isGenerating}
                />
              );
            })}
          </div>
        ) : null
      }
      emptyPlaceholder={<EmptyEditorialPlaceholder label="2 distinct Ghazals ready in Option 1 & Option 2." />}
    />
  );
};

// 4. SONG STUDIO (10 Modes at top + 10 Song Types + 10 Languages)
const SONG_MODES = [
  'Sad',
  'Romantic',
  'Heartbreak',
  'Emotional',
  'Happy',
  'Funny',
  'Motivational',
  'Sufi / Spiritual',
  'Chill',
  'Attitude',
  'Nostalgic',
];

const SONG_TYPES = [
  'Pop',
  'Sad Ballad',
  'Romantic Acoustic',
  'Lo-Fi',
  'Rap / Hip-Hop',
  'Sufi / Qawwali',
  'Pakistani Folk',
  'Rock',
  'Ghazal Song',
  'Indie / Unplugged',
];

export const SongStudioPage: React.FC = () => {
  const { addHistoryEntry, activeDraft, clearActiveDraft } = useErrorex();
  const [theme, setTheme] = useState('');
  const [language, setLanguage] = useState<LanguageOption>('Urdu');
  const [genre, setGenre] = useState('Sad Ballad');
  const [mood, setMood] = useState('Sad');
  const [length, setLength] = useState('Medium');
  const [output, setOutput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'songs') {
      setTheme(activeDraft.title);
      setOutput(activeDraft.content);
      clearActiveDraft();
    }
  }, [activeDraft, clearActiveDraft]);

  const generate = async () => {
    if (!theme.trim()) {
      setError("Tell ERROREX what you'd like to create first.");
      return;
    }
    setError(null);
    setIsGenerating(true);
    try {
      const text = await aiService.generateStudioText({
        studio: 'song',
        params: { theme, language, genre, mood, length },
      });
      setOutput(text);
      addHistoryEntry({
        title: `${mood} ${genre}: ${theme.slice(0, 38)}`,
        preview: text.replace(/[#*`]/g, '').slice(0, 120),
        fullContent: text,
        category: 'Songs',
        route: 'songs',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <StudioShell
      kicker="SONG STUDIO"
      title="Original Songwriting Studio"
      subtitle="10 modes, 10 song types, and 10 languages including Pakistani Punjabi & Saraiki."
      isGenerating={isGenerating}
      error={error}
      onRetry={generate}
      onDismissError={() => setError(null)}
      controls={
        <>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Mode / Mood (10 Options)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {SONG_MODES.map((m) => (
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
              Song Type (10 Types)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {SONG_TYPES.map((g) => (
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Language (10 Languages)
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageOption)}
                className="w-full rounded-xl border px-2.5 py-2 text-xs font-medium outline-none"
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
              <label className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Length
              </label>
              <select
                value={length}
                onChange={(e) => setLength(e.target.value)}
                className="w-full rounded-xl border px-2.5 py-2 text-xs font-medium outline-none"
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

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Song Theme &amp; Story
            </label>
            <textarea
              rows={4}
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              placeholder="Describe the story, hook concept, or emotion for your song..."
              className="w-full rounded-xl border p-3 text-sm outline-none accent-ring-focus"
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
            <Music className="h-4 w-4" />
            <span>{isGenerating ? 'Writing Lyrics...' : 'Write Original Song'}</span>
          </button>
        </>
      }
      output={
        output ? (
          <MarkdownOutputCard
            output={output}
            setOutput={setOutput}
            title={`${mood} ${genre} — ${theme.slice(0, 36)}`}
            category="Songs"
            route="songs"
            forceEditorialSerif
            forceRtl={RTL_LANGUAGES.has(language)}
            onRegenerate={generate}
            isGenerating={isGenerating}
          />
        ) : null
      }
      emptyPlaceholder={<EmptyEditorialPlaceholder label="Original verses, chorus & bridge." />}
    />
  );
};

// 5. NAAT STUDIO (New Function: Naat Sharif, Hamd, Manqabat, Salam, Nasheed across 10 languages & 10 modes)
const NAAT_TYPES = [
  'Naat Sharif',
  'Hamd',
  'Manqabat',
  'Salam',
  'Nasheed',
  'Dua',
  'Milad Naat',
  'Sufi Naat',
  'Madina Munawara',
  'Classic Qawwali Naat',
];

const NAAT_MODES = [
  'Devotional',
  'Heartfelt',
  'Peaceful',
  'Reverent',
  'Emotional',
  'Ishq-e-Rasool',
  'Melodic',
  'Classic',
  'Gentle',
  'Uplifting',
];

export const NaatStudioPage: React.FC = () => {
  const { addHistoryEntry, activeDraft, clearActiveDraft } = useErrorex();
  const [style, setStyle] = useState('Naat Sharif');
  const [mood, setMood] = useState('Devotional');
  const [language, setLanguage] = useState<LanguageOption>('Urdu');
  const [length, setLength] = useState('Medium');
  const [theme, setTheme] = useState('');
  const [output, setOutput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'naat') {
      setTheme(activeDraft.title);
      setOutput(activeDraft.content);
      clearActiveDraft();
    }
  }, [activeDraft, clearActiveDraft]);

  const generate = async () => {
    if (!theme.trim()) {
      setError("Tell ERROREX what you'd like to create first.");
      return;
    }
    setError(null);
    setIsGenerating(true);
    try {
      const text = await aiService.generateStudioText({
        studio: 'naat',
        params: { theme, language, style, mood, length },
      });
      setOutput(text);
      addHistoryEntry({
        title: `${style} (${language}): ${theme.slice(0, 36)}`,
        preview: text.replace(/[#*`]/g, '').slice(0, 120),
        fullContent: text,
        category: 'Naat',
        route: 'naat',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <StudioShell
      kicker="NAAT STUDIO"
      title="Naat & Devotional Poetry Studio"
      subtitle="Compose respectful Naat Sharif, Hamd, Manqabat, Salam & Nasheed across 10 languages."
      isGenerating={isGenerating}
      error={error}
      onRetry={generate}
      onDismissError={() => setError(null)}
      controls={
        <>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Mode (10 Modes)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {NAAT_MODES.map((m) => (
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
              Type (10 Types)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {NAAT_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setStyle(t)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: style === t ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: style === t ? 'var(--accent)' : 'var(--border-hairline)',
                    color: style === t ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Language (10 Languages)
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageOption)}
                className="w-full rounded-xl border px-2.5 py-2 text-xs font-medium outline-none"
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
              <label className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Length
              </label>
              <select
                value={length}
                onChange={(e) => setLength(e.target.value)}
                className="w-full rounded-xl border px-2.5 py-2 text-xs font-medium outline-none"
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

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Theme / Praise Focus
            </label>
            <textarea
              rows={4}
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              placeholder="e.g., Madina ki yaad, Shan-e-Mustafa ﷺ, Subh-e-Madina, Ramzan..."
              className="w-full rounded-xl border p-3 text-sm outline-none accent-ring-focus"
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
            <Sparkles className="h-4 w-4" />
            <span>{isGenerating ? 'Composing...' : `Compose ${style}`}</span>
          </button>
        </>
      }
      output={
        output ? (
          <MarkdownOutputCard
            output={output}
            setOutput={setOutput}
            title={`${style} — ${theme.slice(0, 36)}`}
            category="Naat"
            route="naat"
            forceEditorialSerif
            forceRtl={RTL_LANGUAGES.has(language)}
            onRegenerate={generate}
            isGenerating={isGenerating}
          />
        ) : null
      }
      emptyPlaceholder={<EmptyEditorialPlaceholder label="Respectful Naat, Hamd & Nasheed in clean typography." />}
    />
  );
};

// 6. SCRIPT STUDIO
const SCRIPT_PLATFORMS = ['YouTube', 'TikTok', 'Instagram Reels', 'YouTube Shorts', 'Facebook Reels', 'Podcast'];
const SCRIPT_MODES = ['Full Script', 'Viral Hooks (5)', 'Catchy Titles (8)', 'Video Description'];

export const ScriptStudioPage: React.FC = () => {
  const { addHistoryEntry, activeDraft, clearActiveDraft } = useErrorex();
  const [platform, setPlatform] = useState('YouTube');
  const [outputMode, setOutputMode] = useState('Full Script');
  const [topic, setTopic] = useState('');
  const [audience, setAudience] = useState('Creators & Viewers');
  const [duration, setDuration] = useState('45 seconds');
  const [tone, setTone] = useState('Creative');
  const [language, setLanguage] = useState<LanguageOption>('English');
  const [output, setOutput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'scripts') {
      setTopic(activeDraft.title);
      setOutput(activeDraft.content);
      clearActiveDraft();
    }
  }, [activeDraft, clearActiveDraft]);

  const generate = async () => {
    if (!topic.trim()) {
      setError("Tell ERROREX what you'd like to create first.");
      return;
    }
    setError(null);
    setIsGenerating(true);
    try {
      const text = await aiService.generateStudioText({
        studio: 'script',
        params: { platform, outputMode, topic, audience, duration, tone, language },
      });
      setOutput(text);
      addHistoryEntry({
        title: `${platform} ${outputMode}: ${topic.slice(0, 36)}`,
        preview: text.replace(/[#*`]/g, '').slice(0, 120),
        fullContent: text,
        category: 'Scripts',
        route: 'scripts',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <StudioShell
      kicker="SCRIPT & VIDEO STUDIO"
      title="Scripts, Hooks, Titles & Descriptions"
      subtitle="Create full YouTube, TikTok & Reels scripts, scroll-stopping hooks, viral titles, and SEO descriptions."
      isGenerating={isGenerating}
      error={error}
      onRetry={generate}
      onDismissError={() => setError(null)}
      controls={
        <>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Platform
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {SCRIPT_PLATFORMS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPlatform(p)}
                  className="rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: platform === p ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: platform === p ? 'var(--accent)' : 'var(--border-hairline)',
                    color: platform === p ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              What to Generate
            </label>
            <div className="grid grid-cols-2 gap-2">
              {SCRIPT_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setOutputMode(m)}
                  className="rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: outputMode === m ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: outputMode === m ? 'var(--accent)' : 'var(--border-hairline)',
                    color: outputMode === m ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Video Topic or Idea
            </label>
            <textarea
              rows={3}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="What is your video about?"
              className="w-full rounded-xl border p-3 text-sm outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Audience
              </label>
              <input
                type="text"
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Duration
              </label>
              <select
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {['15 seconds', '30 seconds', '45 seconds', '60 seconds', '3-5 minutes', '10+ minutes'].map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Tone
              </label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {['Creative', 'Storytelling', 'Educational', 'High-Energy', 'Professional', 'Emotional', 'Funny', 'Sad'].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Language
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageOption)}
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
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
          </div>

          <button
            type="button"
            onClick={generate}
            disabled={isGenerating}
            className="shine-btn flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-50"
          >
            <Video className="h-4 w-4" />
            <span>{isGenerating ? 'Generating...' : `Generate ${outputMode}`}</span>
          </button>
        </>
      }
      output={
        output ? (
          <MarkdownOutputCard
            output={output}
            setOutput={setOutput}
            title={`${platform} ${outputMode} — ${topic.slice(0, 32)}`}
            category="Scripts"
            route="scripts"
            forceRtl={RTL_LANGUAGES.has(language)}
            onRegenerate={generate}
            isGenerating={isGenerating}
          />
        ) : null
      }
      emptyPlaceholder={<EmptyEditorialPlaceholder label="Scripts, viral hooks, titles & descriptions ready to publish." />}
    />
  );
};

// 7. STORIES STUDIO (All story types across 10 languages)
const STORY_TYPES = [
  'Moral / Sabak Amoz',
  'Romantic',
  'Horror / Thriller',
  'Mystery / Suspense',
  'Fantasy / Magic',
  'Kids / Bedtime',
  'Family / Emotional',
  'Historical',
  'Adventure / Sci-Fi',
  'Islamic / Inspirational',
  'Comedy / Funny',
  'Real-Life / Social',
];

const STORY_TONES = [
  'Emotional',
  'Suspenseful',
  'Heartwarming',
  'Romantic',
  'Dark / Scary',
  'Inspirational',
  'Funny',
  'Sad',
  'Classic',
];

export const StoriesStudioPage: React.FC = () => {
  const { addHistoryEntry, activeDraft, clearActiveDraft, settings } = useErrorex();
  const [storyType, setStoryType] = useState('Moral / Sabak Amoz');
  const [tone, setTone] = useState('Emotional');
  const [language, setLanguage] = useState<LanguageOption>(settings.defaultLanguage || 'Urdu');
  const [length, setLength] = useState('Medium');
  const [idea, setIdea] = useState('');
  const [output, setOutput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'stories') {
      setIdea(activeDraft.title);
      setOutput(activeDraft.content);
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
      const text = await aiService.generateStudioText({
        studio: 'stories',
        params: { idea, storyType, tone, language, length },
      });
      setOutput(text);
      addHistoryEntry({
        title: `${storyType} Story (${language}): ${idea.slice(0, 34)}`,
        preview: text.replace(/[#*`]/g, '').slice(0, 120),
        fullContent: text,
        category: 'Stories',
        route: 'stories',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <StudioShell
      kicker="STORIES STUDIO"
      title="All-Genre Story Writer"
      subtitle="Craft Moral, Romantic, Horror, Mystery, Fantasy, Kids & Social stories across 10 languages."
      isGenerating={isGenerating}
      error={error}
      onRetry={generate}
      onDismissError={() => setError(null)}
      controls={
        <>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Story Type
            </label>
            <div className="flex flex-wrap gap-1.5">
              {STORY_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setStoryType(t)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: storyType === t ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: storyType === t ? 'var(--accent)' : 'var(--border-hairline)',
                    color: storyType === t ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Mood / Tone
            </label>
            <div className="flex flex-wrap gap-1.5">
              {STORY_TONES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTone(m)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: tone === m ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: tone === m ? 'var(--accent)' : 'var(--border-hairline)',
                    color: tone === m ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Language
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageOption)}
                className="w-full rounded-xl border px-2.5 py-2 text-xs font-medium outline-none"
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
              <label className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Length
              </label>
              <select
                value={length}
                onChange={(e) => setLength(e.target.value)}
                className="w-full rounded-xl border px-2.5 py-2 text-xs font-medium outline-none"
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

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Story Idea / Characters / Theme
            </label>
            <textarea
              rows={4}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              placeholder="e.g., Aik purani haveli ka raaz, ya ek imandar larke ki kahani..."
              className="w-full rounded-xl border p-3 text-sm outline-none accent-ring-focus"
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
            <BookOpen className="h-4 w-4" />
            <span>{isGenerating ? 'Writing Story...' : `Write ${storyType} Story`}</span>
          </button>
        </>
      }
      output={
        output ? (
          <MarkdownOutputCard
            output={output}
            setOutput={setOutput}
            title={`${storyType} Story — ${idea.slice(0, 32)}`}
            badgeLabel={`${storyType} · ${language} · ${length}`}
            category="Stories"
            route="stories"
            forceEditorialSerif
            forceRtl={RTL_LANGUAGES.has(language)}
            onRegenerate={generate}
            isGenerating={isGenerating}
          />
        ) : null
      }
      emptyPlaceholder={<EmptyEditorialPlaceholder label="Pick any story type & language to craft a memorable tale." />}
    />
  );
};

// 8. NOVELS STUDIO (User writes or picks pages, type, category, language & plot)
const NOVEL_PAGE_PRESETS = ['2 Pages', '5 Pages', '10 Pages', '15 Pages', '20 Pages'];

const NOVEL_TYPES = [
  'Romantic',
  'Cousin / Forced Marriage',
  'Suspense / Thriller',
  'Mystery / Crime',
  'Family / Social Drama',
  'Fantasy / Supernatural',
  'Historical / Royal',
  'Horror',
  'Psychological',
  'Sufi / Spiritual',
  'Adventure',
];

const NOVEL_CATEGORIES = [
  'Complete Mini Novel',
  'Chapter-by-Chapter Episode',
  'Season Part 1',
  'Digest Special Novel',
  'Synopsis + Chapter 1',
  'Character Profiles + Opening',
];

const NOVEL_TONES = [
  'Emotional & Deep',
  'Comedy & Funny',
  'Sad & Heart-Touching',
  'Suspenseful',
  'Classic Urdu Digest',
  'Poetic & Literary',
  'Fast-Paced',
  'Modern Best-Seller',
];

export const NovelsStudioPage: React.FC = () => {
  const { addHistoryEntry, activeDraft, clearActiveDraft, settings } = useErrorex();
  const [pages, setPages] = useState('5 Pages');
  const [novelType, setNovelType] = useState('Romantic');
  const [category, setCategory] = useState('Complete Mini Novel');
  const [tone, setTone] = useState('Emotional & Deep');
  const [language, setLanguage] = useState<LanguageOption>(settings.defaultLanguage || 'Urdu');
  const [plot, setPlot] = useState('');
  const [output, setOutput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'novels') {
      setPlot(activeDraft.title);
      setOutput(activeDraft.content);
      clearActiveDraft();
    }
  }, [activeDraft, clearActiveDraft]);

  const extractGeneratedTitle = (md: string, fallback: string) => {
    const headingMatch = md.match(/^#{1,3}\s+(.+)$/m);
    const cleaned = headingMatch?.[1]?.replace(/[*_`#]/g, '').trim();
    return cleaned ? cleaned.slice(0, 64) : fallback;
  };

  const generate = async () => {
    const safePages = pages.trim() || '5 Pages';
    const safeType = novelType.trim() || 'Romantic';
    const safeCategory = category.trim() || 'Complete Mini Novel';
    const trimmedPlot = plot.trim();

    setError(null);
    setIsGenerating(true);
    try {
      const text = await aiService.generateStudioText({
        studio: 'novels',
        params: {
          plot: trimmedPlot,
          pages: safePages,
          novelType: safeType,
          category: safeCategory,
          tone,
          language,
        },
      });
      setOutput(text);
      const fallbackTitle = trimmedPlot
        ? `${safeType} (${safePages}): ${trimmedPlot.slice(0, 32)}`
        : `${safeType} Novel (${safePages})`;
      addHistoryEntry({
        title: extractGeneratedTitle(text, fallbackTitle),
        preview: text.replace(/[#*`]/g, '').slice(0, 120),
        fullContent: text,
        category: 'Novels',
        route: 'novels',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <StudioShell
      kicker="NOVELS STUDIO"
      title="Novel & Digest Author"
      subtitle="Choose or type exact pages (1–30), novel type, category & language—every requested page written completely to the ending."
      isGenerating={isGenerating}
      error={error}
      onRetry={generate}
      onDismissError={() => setError(null)}
      controls={
        <>
          {/* Pages (Quick select + User custom input) */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Exact Pages (Pick Preset or Type 1–30 Pages)
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {NOVEL_PAGE_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPages(p)}
                  className="rounded-lg border px-2.5 py-1.5 font-mono-tabular text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: pages === p ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: pages === p ? 'var(--accent)' : 'var(--border-hairline)',
                    color: pages === p ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {p}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={pages}
              onChange={(e) => setPages(e.target.value)}
              placeholder="Write exact pages (e.g., 3 Pages, 8 Pages, 12 Pages, 25 Pages)..."
              className="w-full rounded-xl border px-3 py-2 text-xs outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          {/* Novel Type (Quick select + User custom input) */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Novel Type / Genre (Pick or Write Your Own)
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {NOVEL_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setNovelType(t)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: novelType === t ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: novelType === t ? 'var(--accent)' : 'var(--border-hairline)',
                    color: novelType === t ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={novelType}
              onChange={(e) => setNovelType(e.target.value)}
              placeholder="Or type custom novel genre/type..."
              className="w-full rounded-xl border px-3 py-2 text-xs outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          {/* Novel Category (Quick select + User custom input) */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Novel Category (Pick or Write Your Own)
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {NOVEL_CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: category === c ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: category === c ? 'var(--accent)' : 'var(--border-hairline)',
                    color: category === c ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Or type custom category (e.g., Weekly Episode, Trilogy Part 1)..."
              className="w-full rounded-xl border px-3 py-2 text-xs outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Language
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageOption)}
                className="w-full rounded-xl border px-2.5 py-2 text-xs font-medium outline-none"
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
              <label className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Style / Tone
              </label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full rounded-xl border px-2.5 py-2 text-xs font-medium outline-none"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              >
                {NOVEL_TONES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Novel Plot, Title &amp; Characters (Optional — or click Write directly)
            </label>
            <textarea
              rows={4}
              value={plot}
              onChange={(e) => setPlot(e.target.value)}
              placeholder="Optional: Hero Zara aur Ayan ki kahani, ya khaali chhor kar seedha Write Complete Novel click karein..."
              className="w-full rounded-xl border p-3 text-sm outline-none accent-ring-focus"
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
            <BookMarked className="h-4 w-4" />
            <span>{isGenerating ? 'Writing Complete Novel...' : `Write Complete ${pages || 'Novel'}`}</span>
          </button>
        </>
      }
      output={
        output ? (
          <MarkdownOutputCard
            output={output}
            setOutput={setOutput}
            title={extractGeneratedTitle(
              output,
              plot.trim()
                ? `${novelType || 'Novel'} — ${plot.trim().slice(0, 32)}`
                : `${novelType || 'Novel'} (${pages || '5 Pages'})`
            )}
            badgeLabel={`${novelType} · ${category} · ${pages} · ${language}`}
            category="Novels"
            route="novels"
            forceEditorialSerif
            forceRtl={RTL_LANGUAGES.has(language)}
            onRegenerate={generate}
            isGenerating={isGenerating}
          />
        ) : null
      }
      emptyPlaceholder={<EmptyEditorialPlaceholder label="Pick your pages, novel type & language and click Write Complete Novel." />}
    />
  );
};
