import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  Copy,
  FileText,
  Film,
  Hash,
  Image as ImageIcon,
  Lightbulb,
  Pencil,
  RefreshCw,
  Share2,
} from 'lucide-react';
import { ErrorexThinkingState } from '../components/ErrorexLogo';
import { StudioShell } from '../components/StudioShell';
import { STUDIO_LANGUAGES } from '../constants/themes';
import { useErrorex } from '../context/ErrorexContext';
import {
  aiService,
  type HashtagsResult,
  type IdeaEntry,
  type ImagePromptResult,
  type SocialPostCard,
  type VideoPromptResult,
} from '../services/aiService';
import type { LanguageOption } from '../types/errorex';
import { copyToClipboard, isMostlyRtl } from '../utils/rtl';

// 6. SOCIAL MEDIA STUDIO
const SOCIAL_PLATFORMS = ['Instagram', 'Facebook', 'TikTok', 'YouTube', 'LinkedIn', 'X', 'WhatsApp'];

export const SocialMediaStudioPage: React.FC = () => {
  const { addHistoryEntry, saveFavorite, saveDraft, activeDraft, clearActiveDraft, showToast } = useErrorex();
  const [idea, setIdea] = useState('');
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(['Instagram']);
  const [tone, setTone] = useState('Creative');
  const [language, setLanguage] = useState<LanguageOption>('English');
  const [posts, setPosts] = useState<SocialPostCard[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'social') {
      setIdea(activeDraft.title);
      const chunks = activeDraft.content
        .split(/\n\s*---\s*\n/)
        .map((c) => c.trim())
        .filter(Boolean);
      if (chunks.length > 0) {
        setPosts(
          chunks.map((block) => {
            const lines = block.split('\n');
            const platformLine = lines[0]?.startsWith('### ') ? lines[0].slice(4).trim() : 'Saved Draft';
            const rest = lines.slice(lines[0]?.startsWith('### ') ? 1 : 0).join('\n').trim();
            return { platform: platformLine, headline: '', content: rest, hashtags: [] };
          })
        );
      }
      clearActiveDraft();
    }
  }, [activeDraft, clearActiveDraft]);

  const togglePlatform = (p: string) => {
    setSelectedPlatforms((prev) =>
      prev.includes(p) ? (prev.length > 1 ? prev.filter((item) => item !== p) : prev) : [...prev, p]
    );
  };

  const formatAllPosts = (list: SocialPostCard[]) =>
    list
      .map(
        (r) =>
          `### ${r.platform}\n${r.headline ? `**${r.headline}**\n` : ''}${r.content}${
            r.hashtags?.length ? `\n${r.hashtags.join(' ')}` : ''
          }`
      )
      .join('\n\n---\n\n');

  const generate = async () => {
    if (!idea.trim()) {
      setError("Tell ERROREX what you'd like to create first.");
      return;
    }
    setError(null);
    setIsGenerating(true);
    try {
      const result = await aiService.generateSocial({ idea, platforms: selectedPlatforms, tone, language });
      setPosts(result);
      const summaryText = formatAllPosts(result);
      addHistoryEntry({
        title: `Social: ${idea.slice(0, 44)}`,
        preview: summaryText.replace(/[#*]/g, '').slice(0, 120),
        fullContent: summaryText,
        category: 'Social',
        route: 'social',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const copyCard = async (post: SocialPostCard, idx: number) => {
    const text = `${post.headline ? `${post.headline}\n\n` : ''}${post.content}${
      post.hashtags?.length ? `\n\n${post.hashtags.join(' ')}` : ''
    }`;
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedIndex(idx);
      showToast('Copied ✓');
      window.setTimeout(() => setCopiedIndex(null), 1600);
    } else {
      showToast('Unable to copy');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-3.5 py-4 sm:px-6 md:px-8 md:py-7 space-y-4 sm:space-y-6">
      <div className="border-b pb-4 sm:pb-5" style={{ borderColor: 'var(--border-hairline)' }}>
        <p className="text-[11px] font-semibold tracking-[0.18em]" style={{ color: 'var(--accent)' }}>
          SOCIAL MEDIA STUDIO
        </p>
        <h1 className="font-editorial text-balance-editorial mt-1 text-2xl sm:text-4xl font-semibold" style={{ color: 'var(--text-primary)' }}>
          Create for Selected Platforms.
        </h1>
        <p className="mt-1 text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
          Select only the platform(s) you want and generate 6 tailored posts in one click.
        </p>
      </div>

      {/* Input Panel */}
      <div
        className="rounded-2xl border p-5 space-y-4"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
      >
        <div>
          <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Describe your social media idea...
          </label>
          <textarea
            rows={3}
            value={idea}
            onChange={(e) => setIdea(e.target.value)}
            placeholder="e.g., Launching my new minimalist clothing brand..."
            className="w-full rounded-xl border p-3.5 text-sm outline-none accent-ring-focus"
            style={{
              backgroundColor: 'var(--bg-input)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Select Platforms ({selectedPlatforms.length})
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SOCIAL_PLATFORMS.map((p) => {
                const active = selectedPlatforms.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => togglePlatform(p)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                      active ? 'shine-active-surface' : ''
                    }`}
                    style={{
                      backgroundColor: active ? undefined : 'var(--bg-elevated)',
                      borderColor: active ? 'var(--accent)' : 'var(--border-hairline)',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                    }}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2.5">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageOption)}
              className="rounded-xl border px-3 py-2 text-xs font-medium outline-none"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              {STUDIO_LANGUAGES.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="rounded-xl border px-3 py-2 text-xs font-medium outline-none"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              {['Creative', 'Professional', 'Persuasive', 'Emotional', 'Funny', 'Sad', 'Attitude'].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>

            <button
              type="button"
              onClick={generate}
              disabled={isGenerating}
              className="shine-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold disabled:opacity-50"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>{isGenerating ? 'Creating 6 Posts...' : 'Generate 6 Posts'}</span>
            </button>
          </div>
        </div>
      </div>

      {isGenerating && <ErrorexThinkingState />}

      {error && (
        <div className="rounded-xl border p-4" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }} role="alert">
          <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
            {error}
          </p>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={generate}
              className="shine-btn rounded-lg px-3.5 py-1.5 text-xs font-semibold"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setError(null)}
              className="rounded-lg border px-3.5 py-1.5 text-xs font-medium"
              style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
            >
              Back
            </button>
          </div>
        </div>
      )}

      {!isGenerating && posts.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              {posts.length} Platform Cards Generated
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={generate}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Regenerate</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  saveDraft({
                    title: `Social Campaign: ${idea.slice(0, 36)}`,
                    type: 'Social',
                    route: 'social',
                    content: formatAllPosts(posts),
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Save Draft</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyToClipboard(formatAllPosts(posts));
                  showToast(ok ? 'Copied All Platforms ✓' : 'Unable to copy');
                }}
                className="shine-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy All</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {posts.map((post, idx) => (
              <div
                key={`${post.platform}-${idx}`}
                className="flex flex-col justify-between rounded-2xl border p-5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                  boxShadow: 'var(--surface-shadow)',
                }}
              >
                <div>
                  <div className="mb-3 flex items-center justify-between border-b pb-2.5" style={{ borderColor: 'var(--border-hairline)' }}>
                    <h3 className="text-sm font-semibold tracking-wide" style={{ color: 'var(--accent)' }}>
                      {post.platform} · Post {String(idx + 1).padStart(2, '0')}
                    </h3>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => copyCard(post, idx)}
                        className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium"
                        style={{
                          borderColor: 'var(--border-hairline)',
                          color: copiedIndex === idx ? 'var(--accent)' : 'var(--text-secondary)',
                        }}
                      >
                        {copiedIndex === idx ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        <span>{copiedIndex === idx ? 'Copied ✓' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          saveFavorite({
                            title: `${post.platform} — ${idea.slice(0, 32)}`,
                            content: `${post.headline}\n\n${post.content}\n\n${(post.hashtags || []).join(' ')}`,
                            category: 'Social',
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium"
                        style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                      >
                        <Bookmark className="h-3 w-3" />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>

                  {post.headline && (
                    <p className="mb-2 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {post.headline}
                    </p>
                  )}
                  <p className="whitespace-pre-wrap text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {post.content}
                  </p>
                </div>

                {post.hashtags && post.hashtags.length > 0 && (
                  <p className="mt-4 pt-3 border-t text-xs leading-relaxed" style={{ borderColor: 'var(--border-hairline)', color: 'var(--accent)' }}>
                    {post.hashtags.join(' ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// 7. CONTENT IDEAS
export const ContentIdeasPage: React.FC = () => {
  const { addHistoryEntry, saveFavorite, saveDraft, activeDraft, clearActiveDraft, openDraftInStudio, showToast } = useErrorex();
  const [niche, setNiche] = useState('');
  const [count, setCount] = useState(10);
  const [language, setLanguage] = useState<LanguageOption>('English');
  const [ideas, setIdeas] = useState<IdeaEntry[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'ideas') {
      setNiche(activeDraft.title);
      const raw = activeDraft.content.trim();
      const doubleSplit = raw
        .split(/\n{2,}/)
        .map((b) => b.trim())
        .filter(Boolean);
      if (doubleSplit.length > 1) {
        setIdeas(
          doubleSplit.map((b) => {
            const [first, ...rest] = b.split('\n');
            const catMatch = first.match(/^(?:\d+\.\s*)?\[([^\]]+)\]\s*(.+)$/);
            return {
              category: catMatch ? catMatch[1].trim() : 'Saved Draft',
              title: (catMatch ? catMatch[2] : first.replace(/^\d+\.\s*(?:\[[^\]]+\]\s*)?/, '')).trim(),
              angle: rest.join(' ').trim() || first,
            };
          })
        );
      } else {
        const singleLines = raw
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        setIdeas(
          singleLines.map((line) => {
            const lineMatch = line.match(/^\[([^\]]+)\]\s*(.+?)\s*(?:—|--|-)\s*([\s\S]+)$/);
            if (lineMatch) {
              return {
                category: lineMatch[1].trim(),
                title: lineMatch[2].trim(),
                angle: lineMatch[3].trim(),
              };
            }
            return {
              category: 'Saved Idea',
              title: line.replace(/^\d+\.\s*/, '').trim(),
              angle: line,
            };
          })
        );
      }
      clearActiveDraft();
    }
  }, [activeDraft, clearActiveDraft]);

  const generate = async () => {
    if (!niche.trim()) {
      setError("Tell ERROREX what you'd like to create first.");
      return;
    }
    setError(null);
    setIsGenerating(true);
    try {
      const result = await aiService.generateIdeas({ niche, count, language });
      setIdeas(result);
      const summary = result.map((i) => `[${i.category}] ${i.title} — ${i.angle}`).join('\n');
      addHistoryEntry({
        title: `${count} Ideas: ${niche.slice(0, 40)}`,
        preview: summary.slice(0, 120),
        fullContent: summary,
        category: 'Ideas',
        route: 'ideas',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const allIdeasText = ideas.map((i, idx) => `${idx + 1}. [${i.category}] ${i.title}\n   ${i.angle}`).join('\n\n');

  return (
    <StudioShell
      kicker="CONTENT IDEAS"
      title="Creative Idea Generator"
      subtitle="Generate Post, Reel, TikTok, YouTube, Story, Promotional, and Educational ideas tailored to your niche."
      isGenerating={isGenerating}
      error={error}
      onRetry={generate}
      onDismissError={() => setError(null)}
      controls={
        <>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Enter your niche, business or topic...
            </label>
            <textarea
              rows={4}
              value={niche}
              onChange={(e) => setNiche(e.target.value)}
              placeholder="e.g., Luxury skincare brand, indie coffee roaster, personal finance creator..."
              className="w-full rounded-xl border p-3 text-sm outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Number of Ideas
            </label>
            <div className="grid grid-cols-4 gap-2">
              {[5, 10, 20, 30].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCount(c)}
                  className="rounded-xl border py-2 font-mono-tabular text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: count === c ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: count === c ? 'var(--accent)' : 'var(--border-hairline)',
                    color: count === c ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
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

          <button
            type="button"
            onClick={generate}
            disabled={isGenerating}
            className="shine-btn flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-50"
          >
            <Lightbulb className="h-4 w-4" />
            <span>{isGenerating ? 'Brainstorming...' : `Generate ${count} Ideas`}</span>
          </button>
        </>
      }
      output={
        ideas.length > 0 ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
              <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {ideas.length} Creative Ideas
              </span>
              <div className="flex items-center gap-2">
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
                  onClick={() =>
                    saveDraft({
                      title: `${ideas.length} Ideas: ${niche.slice(0, 32)}`,
                      type: 'Ideas',
                      route: 'ideas',
                      content: allIdeasText,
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
                    const ok = await copyToClipboard(allIdeasText);
                    showToast(ok ? 'Copied All Ideas ✓' : 'Unable to copy');
                  }}
                  className="shine-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy All</span>
                </button>
              </div>
            </div>

            {ideas.map((item, idx) => (
              <div
                key={idx}
                className="rounded-2xl border p-4 transition-colors"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-hairline)',
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold tracking-wider" style={{ color: 'var(--accent)' }}>
                      {String(idx + 1).padStart(2, '0')}. {item.category}
                    </p>
                    <h3 className="mt-1 text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {item.angle}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 pt-2.5 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
                  <button
                    type="button"
                    onClick={() =>
                      openDraftInStudio({
                        id: `idea-writer-${Date.now()}`,
                        title: `${item.title} (${item.category})`,
                        type: 'Writing',
                        route: 'writer',
                        content: `${item.title}\n\n${item.angle}`,
                        lastEdited: new Date().toISOString(),
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium"
                    style={{ borderColor: 'var(--border-hairline)', color: 'var(--accent)' }}
                  >
                    <span>Write in AI Writer</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(`${item.title}\n${item.angle}`);
                      showToast(ok ? 'Copied ✓' : 'Unable to copy');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium"
                    style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                  >
                    <Copy className="h-3 w-3" />
                    <span>Copy</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      saveFavorite({
                        title: item.title,
                        content: `${item.category}\n\n${item.title}\n${item.angle}`,
                        category: 'Ideas',
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium"
                    style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                  >
                    <Bookmark className="h-3 w-3" />
                    <span>Save</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : null
      }
      emptyPlaceholder={
        <div
          className="flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center"
          style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-surface)' }}
        >
          <p className="font-editorial text-2xl font-medium" style={{ color: 'var(--text-primary)' }}>
            Never run out of original concepts.
          </p>
        </div>
      }
    />
  );
};

// 8. HASHTAG GENERATOR
export const HashtagsPage: React.FC = () => {
  const { addHistoryEntry, saveFavorite, saveDraft, activeDraft, clearActiveDraft, showToast } = useErrorex();
  const [topic, setTopic] = useState('');
  const [platform, setPlatform] = useState('Instagram');
  const [language, setLanguage] = useState<LanguageOption>('English');
  const [result, setResult] = useState<HashtagsResult | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'hashtags') {
      setTopic(activeDraft.title);
      const tags = activeDraft.content
        .split(/\s+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t.replace(/^#+/, '')}`));
      if (tags.length > 0) {
        setResult({ highReach: tags, mediumReach: [], niche: [], relevant: [] });
      }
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
      const data = await aiService.generateHashtags({ topic, platform, language });
      setResult(data);
      const allTags = [...data.highReach, ...data.mediumReach, ...data.niche, ...data.relevant].join(' ');
      addHistoryEntry({
        title: `${platform} Hashtags: ${topic.slice(0, 38)}`,
        preview: allTags.slice(0, 120),
        fullContent: allTags,
        category: 'Hashtags',
        route: 'hashtags',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const copyAll = async () => {
    if (!result) return;
    const all = [...result.highReach, ...result.mediumReach, ...result.niche, ...result.relevant].join(' ');
    const ok = await copyToClipboard(all);
    showToast(ok ? 'Copied All Hashtags ✓' : 'Unable to copy');
  };

  const copyTier = async (tags: string[]) => {
    const ok = await copyToClipboard(tags.join(' '));
    showToast(ok ? 'Copied ✓' : 'Unable to copy');
  };

  return (
    <StudioShell
      kicker="HASHTAG GENERATOR"
      title="Strategic Hashtag Architecture"
      subtitle="Generate balanced High Reach, Medium Reach, Niche, and Relevant hashtags."
      isGenerating={isGenerating}
      error={error}
      onRetry={generate}
      onDismissError={() => setError(null)}
      controls={
        <>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              What is your topic?
            </label>
            <textarea
              rows={3}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Minimalist streetwear brand launch, Urdu poetry reel..."
              className="w-full rounded-xl border p-3 text-sm outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Platform
            </label>
            <div className="flex flex-wrap gap-1.5">
              {['Instagram', 'TikTok', 'YouTube', 'Facebook', 'X'].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPlatform(p)}
                  className="rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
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
              Language Context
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

          <button
            type="button"
            onClick={generate}
            disabled={isGenerating}
            className="shine-btn flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-50"
          >
            <Hash className="h-4 w-4" />
            <span>{isGenerating ? 'Curating Tags...' : 'Generate Hashtags'}</span>
          </button>
        </>
      }
      output={
        result ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {platform} · 4 Reach Tiers
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={generate}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Regenerate</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    saveFavorite({
                      title: `${platform} Hashtags — ${topic.slice(0, 32)}`,
                      content: [...result.highReach, ...result.mediumReach, ...result.niche, ...result.relevant].join(' '),
                      category: 'Hashtags',
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  <span>Save</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    saveDraft({
                      title: `${platform} Hashtags — ${topic.slice(0, 32)}`,
                      type: 'Hashtags',
                      route: 'hashtags',
                      content: [...result.highReach, ...result.mediumReach, ...result.niche, ...result.relevant].join(' '),
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Draft</span>
                </button>
                <button
                  type="button"
                  onClick={copyAll}
                  className="shine-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy All</span>
                </button>
              </div>
            </div>

            {[
              { label: 'High Reach', tags: result.highReach },
              { label: 'Medium Reach', tags: result.mediumReach },
              { label: 'Niche', tags: result.niche },
              { label: 'Relevant', tags: result.relevant },
            ].map((group) => (
              <div
                key={group.label}
                className="rounded-2xl border p-4"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
              >
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="text-xs font-semibold tracking-wider" style={{ color: 'var(--accent)' }}>
                    {group.label}
                  </h3>
                  <button
                    type="button"
                    onClick={() => copyTier(group.tags)}
                    className="text-[11px] font-medium hover:underline"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Copy group
                  </button>
                </div>
                <p className="text-sm leading-loose" style={{ color: 'var(--text-primary)' }}>
                  {group.tags.join('  ')}
                </p>
              </div>
            ))}
          </div>
        ) : null
      }
      emptyPlaceholder={
        <div
          className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center"
          style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-surface)' }}
        >
          <p className="font-editorial text-2xl font-medium" style={{ color: 'var(--text-primary)' }}>
            Balanced discovery tags ready to copy.
          </p>
        </div>
      }
    />
  );
};

// 9. AI REWRITER
const REWRITE_MODES = [
  'Professional',
  'Simple',
  'Friendly',
  'Emotional',
  'Funny',
  'Sad',
  'Shorter',
  'Longer',
  'More Engaging',
  'More Persuasive',
];

export const RewriterPage: React.FC = () => {
  const { addHistoryEntry, saveFavorite, saveDraft, activeDraft, clearActiveDraft, showToast } = useErrorex();
  const [originalText, setOriginalText] = useState('');
  const [mode, setMode] = useState('Professional');
  const [language, setLanguage] = useState('Same as original');
  const [rewritten, setRewritten] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'rewriter') {
      setOriginalText(activeDraft.content);
      if (activeDraft.id.startsWith('hist-open-')) {
        setRewritten(activeDraft.content);
      }
      clearActiveDraft();
    }
  }, [activeDraft, clearActiveDraft]);

  const rewrite = async () => {
    if (!originalText.trim()) {
      setError("Tell ERROREX what you'd like to create first.");
      return;
    }
    setError(null);
    setIsGenerating(true);
    try {
      const text = await aiService.generateStudioText({
        studio: 'rewriter',
        params: { originalText, mode, language },
      });
      setRewritten(text);
      addHistoryEntry({
        title: `Rewrite (${mode}): ${originalText.slice(0, 38)}`,
        preview: text.slice(0, 120),
        fullContent: text,
        category: 'Rewriter',
        route: 'rewriter',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleShare = async () => {
    if (!rewritten) return;
    try {
      if (navigator.share) {
        await navigator.share({ title: `ERROREX AI Rewrite (${mode})`, text: rewritten });
        return;
      }
      const ok = await copyToClipboard(rewritten);
      showToast(ok ? 'Shareable text copied ✓' : 'Unable to share right now');
    } catch {
      // Cancelled
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-3.5 py-4 sm:px-6 md:px-8 md:py-7 space-y-4 sm:space-y-6">
      <div className="border-b pb-4 sm:pb-5" style={{ borderColor: 'var(--border-hairline)' }}>
        <p className="text-[11px] font-semibold tracking-[0.18em]" style={{ color: 'var(--accent)' }}>
          AI REWRITER
        </p>
        <h1 className="font-editorial text-balance-editorial mt-1 text-2xl sm:text-4xl font-semibold" style={{ color: 'var(--text-primary)' }}>
          Transform Any Draft
        </h1>
        <p className="mt-1 text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
          Choose your mode and target language, then compare your original text with ERROREX&apos;s version.
        </p>
      </div>

      {/* Mode Selector */}
      <div className="flex flex-wrap items-center gap-1.5">
        {REWRITE_MODES.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className="rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors"
            style={{
              backgroundColor: mode === m ? 'var(--accent-soft)' : 'var(--bg-surface)',
              borderColor: mode === m ? 'var(--accent)' : 'var(--border-hairline)',
              color: mode === m ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            {m}
          </button>
        ))}
      </div>

      {/* Split Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Left: Original Text + Language Choice */}
        <div
          className="flex flex-col rounded-2xl border p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Original Text
            </h2>
            <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {originalText.length} chars
            </span>
          </div>
          <textarea
            rows={9}
            value={originalText}
            onChange={(e) => setOriginalText(e.target.value)}
            placeholder="Paste or type the text you want ERROREX to transform..."
            className="w-full flex-1 resize-none rounded-xl border p-3.5 text-sm leading-relaxed outline-none accent-ring-focus"
            style={{
              backgroundColor: 'var(--bg-input)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          />

          {/* Prominent Output Language Picker inside Rewriter box */}
          <div
            className="rounded-xl border p-3 space-y-2"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-hairline)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Rewrite Language
              </label>
              <span className="text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
                {language}
              </span>
            </div>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full rounded-xl border px-3 py-2 text-xs font-medium outline-none"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              {['Same as original', ...STUDIO_LANGUAGES].map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setOriginalText('')}
              className="rounded-xl border px-3.5 py-2 text-xs font-medium"
              style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
            >
              Clear
            </button>
            <button
              type="button"
              onClick={rewrite}
              disabled={isGenerating}
              className="shine-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{isGenerating ? 'Refining...' : `Rewrite (${mode})`}</span>
            </button>
          </div>
        </div>

        {/* Right: ERROREX Version */}
        <div
          className="flex flex-col rounded-2xl border p-5"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-semibold tracking-wider" style={{ color: 'var(--accent)' }}>
              ERROREX Version
            </h2>
            {rewritten && (
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {mode} · {language}
              </span>
            )}
          </div>

          {isGenerating ? (
            <div className="flex-1 py-8">
              <ErrorexThinkingState />
            </div>
          ) : error ? (
            <div className="flex-1 py-6 space-y-3" role="alert">
              <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                {error}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={rewrite}
                  className="shine-btn rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="rounded-lg border px-3.5 py-1.5 text-xs font-medium"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                >
                  Back
                </button>
              </div>
            </div>
          ) : (
            <div
              dir={
                ['Urdu', 'Pakistani Punjabi', 'Saraiki', 'Pashto', 'Sindhi', 'Arabic', 'Persian'].includes(language) ||
                /[\u0600-\u06FF]/.test(rewritten)
                  ? 'rtl'
                  : 'ltr'
              }
              className={`flex-1 rounded-xl border p-4 text-[15px] leading-relaxed whitespace-pre-wrap min-h-[260px] ${
                ['Urdu', 'Pakistani Punjabi', 'Saraiki', 'Pashto', 'Sindhi', 'Arabic', 'Persian'].includes(language) ||
                /[\u0600-\u06FF]/.test(rewritten)
                  ? 'font-urdu text-right'
                  : ''
              }`}
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-hairline)',
                color: rewritten ? 'var(--text-primary)' : 'var(--text-muted)',
              }}
            >
              {rewritten || 'Your transformed ERROREX version will appear here.'}
            </div>
          )}

          {rewritten && !isGenerating && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyToClipboard(rewritten);
                  if (ok) {
                    setCopied(true);
                    showToast('Copied ✓');
                    window.setTimeout(() => setCopied(false), 1600);
                  } else {
                    showToast('Unable to copy');
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium"
                style={{ borderColor: 'var(--border-hairline)', color: copied ? 'var(--accent)' : 'var(--text-primary)' }}
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied ✓' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={rewrite}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium"
                style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Regenerate</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  saveFavorite({
                    title: `Rewritten (${mode})`,
                    content: rewritten,
                    category: 'Rewriter',
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium"
                style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
              >
                <Bookmark className="h-3.5 w-3.5" />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  saveDraft({
                    title: `Rewrite Draft (${mode})`,
                    type: 'Rewriter',
                    route: 'rewriter',
                    content: rewritten,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium"
                style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Save Draft</span>
              </button>
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium"
                style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>Share</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// 10. IMAGE PROMPT GENERATOR (1, 2, 3, or 4 prompt options)
const IMAGE_STYLES = [
  'Cinematic',
  'Luxury',
  'Product Photography',
  'Portrait',
  'Advertisement',
  'Poster',
  'Minimal',
  'Fantasy',
  'Social Media',
];

export const ImagePromptPage: React.FC = () => {
  const { addHistoryEntry, saveFavorite, saveDraft, activeDraft, clearActiveDraft, showToast } = useErrorex();
  const [idea, setIdea] = useState('');
  const [style, setStyle] = useState('Cinematic');
  const [aspect, setAspect] = useState('16:9');
  const [count, setCount] = useState<1 | 2 | 3 | 4>(1);
  const [results, setResults] = useState<ImagePromptResult[]>([]);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'image-prompt') {
      setIdea(activeDraft.title);
      const raw = activeDraft.content.trim();
      const blocks = raw
        .split(/\n{2,}(?=\d+\.\s+)/)
        .map((b) => b.replace(/^\d+\.\s+/, '').trim())
        .filter(Boolean);
      const list = blocks.length > 0 ? blocks : [raw];
      setResults(
        list.map((promptText) => ({
          prompt: promptText,
          negativePrompt: 'blurry, distorted, low quality',
          lightingAndCamera: 'Saved Prompt',
          styleTags: ['Saved Prompt'],
        }))
      );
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
      const data = await aiService.generateImagePrompt({ idea, style, aspect, count });
      setResults(data);
      setEditingIdx(null);
      const summary = data.map((d, i) => `${i + 1}. ${d.prompt}`).join('\n\n');
      addHistoryEntry({
        title: `${style} (${data.length}) Prompt: ${idea.slice(0, 34)}`,
        preview: summary.slice(0, 120),
        fullContent: summary,
        category: 'Image Prompt',
        route: 'image-prompt',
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
      kicker="IMAGE PROMPT GENERATOR"
      title="Visual Prompt Director"
      subtitle="Choose 1, 2, 3, or 4 prompt ideas and generate studio-grade image prompts with lighting specs."
      isGenerating={isGenerating}
      error={error}
      onRetry={generate}
      onDismissError={() => setError(null)}
      controls={
        <>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Visual Idea
            </label>
            <textarea
              rows={4}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              placeholder="e.g., A luxury matte-black perfume bottle on warm travertine stone at golden hour..."
              className="w-full rounded-xl border p-3 text-sm outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              How Many Prompt Ideas?
            </label>
            <div className="grid grid-cols-4 gap-2">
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

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Visual Style
            </label>
            <div className="flex flex-wrap gap-1.5">
              {IMAGE_STYLES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStyle(s)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: style === s ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: style === s ? 'var(--accent)' : 'var(--border-hairline)',
                    color: style === s ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Aspect Ratio
            </label>
            <div className="grid grid-cols-4 gap-2">
              {['16:9', '4:3', '1:1', '9:16'].map((ratio) => (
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
            <ImageIcon className="h-4 w-4" />
            <span>{isGenerating ? `Creating ${count} Prompt${count > 1 ? 's' : ''}...` : `Create ${count} Image Prompt${count > 1 ? 's' : ''}`}</span>
          </button>
        </>
      }
      output={
        results.length > 0 ? (
          <div className="space-y-4">
            {results.map((item, idx) => {
              const isEditing = editingIdx === idx;
              return (
                <div
                  key={idx}
                  className="rounded-2xl border p-6 space-y-5"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                >
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold tracking-wider" style={{ color: 'var(--accent)' }}>
                        Prompt {String(idx + 1).padStart(2, '0')} · {style} · {aspect}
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
                              title: `${style} Image Prompt ${idx + 1}`,
                              content: item.prompt,
                              category: 'Image Prompt',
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
                              title: `${style} Image Prompt ${idx + 1}`,
                              type: 'Image Prompt',
                              route: 'image-prompt',
                              content: item.prompt,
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
                            const ok = await copyToClipboard(item.prompt);
                            showToast(ok ? `Copied Prompt ${idx + 1} ✓` : 'Unable to copy');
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
                        style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
                      >
                        {item.prompt}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <h4 className="mb-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                        Lighting &amp; Camera
                      </h4>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {item.lightingAndCamera}
                      </p>
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <h4 className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Negative Prompt
                        </h4>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyToClipboard(item.negativePrompt);
                            showToast(ok ? 'Copied Negative Prompt ✓' : 'Unable to copy');
                          }}
                          className="text-[11px] hover:underline"
                          style={{ color: 'var(--accent)' }}
                        >
                          Copy
                        </button>
                      </div>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {item.negativePrompt}
                      </p>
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
            Choose 1 to 4 prompt ideas and create instantly.
          </p>
        </div>
      }
    />
  );
};

// 13. VIDEO PROMPT STUDIO
const VIDEO_TYPES = [
  'Cinematic',
  'Product Promo / Ad',
  'Reels / TikTok',
  'YouTube Story',
  'Luxury Commercial',
  'Music Video',
  '3D Animation',
  'Motivational',
  'Islamic / Spiritual',
];

const VIDEO_DURATIONS = ['5 Seconds', '10 Seconds', '15 Seconds', '30 Seconds', '45 Seconds', '60 Seconds', '2+ Minutes'];

export const VideoPromptPage: React.FC = () => {
  const { addHistoryEntry, saveFavorite, saveDraft, activeDraft, clearActiveDraft, showToast, settings } = useErrorex();
  const [idea, setIdea] = useState('');
  const [language, setLanguage] = useState<LanguageOption>(settings.defaultLanguage || 'English');
  const [duration, setDuration] = useState('15 Seconds');
  const [videoType, setVideoType] = useState('Cinematic');
  const [aspect, setAspect] = useState('16:9');
  const [count, setCount] = useState<1 | 2 | 3 | 4>(1);
  const [results, setResults] = useState<VideoPromptResult[]>([]);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeDraft && activeDraft.route === 'video-prompt') {
      setIdea(activeDraft.title);
      const raw = activeDraft.content.trim();
      const blocks = raw
        .split(/\n{2,}(?=\d+\.\s+)/)
        .map((b) => b.trim())
        .filter(Boolean);
      const list = blocks.length > 0 ? blocks : [raw];
      setResults(
        list.map((block) => {
          const cleanBlock = block.replace(/^\d+\.\s+/, '').trim();
          const timelineMatch = cleanBlock.match(/Timeline:\s*([^\n]+)/i);
          const voMatch = cleanBlock.match(/Voiceover\/Text[^:]*:\s*([^\n]+)/i);
          const mainPrompt = cleanBlock
            .replace(/\nTimeline:\s*[^\n]+/i, '')
            .replace(/\nVoiceover\/Text[^:]*:\s*[^\n]+/i, '')
            .trim();
          return {
            prompt: mainPrompt || cleanBlock,
            sceneTimeline: timelineMatch ? timelineMatch[1].trim() : 'Saved preset',
            voiceoverOrText: voMatch ? voMatch[1].trim() : activeDraft.title,
            cameraAndAudio: 'Saved video prompt preset',
            negativePrompt: 'blurry, low quality, jitter',
          };
        })
      );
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
      const data = await aiService.generateVideoPrompt({
        idea,
        language,
        duration: duration.trim() || '15 Seconds',
        videoType,
        aspect,
        count,
      });
      setResults(data);
      setEditingIdx(null);
      const summary = data
        .map(
          (d, i) =>
            `${i + 1}. ${d.prompt}\nTimeline: ${d.sceneTimeline}\nVoiceover/Text (${language}): ${d.voiceoverOrText}`
        )
        .join('\n\n');
      addHistoryEntry({
        title: `${videoType} (${duration}) Video: ${idea.slice(0, 32)}`,
        preview: summary.slice(0, 120),
        fullContent: summary,
        category: 'Video Prompt',
        route: 'video-prompt',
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
      kicker="VIDEO PROMPT STUDIO"
      title="AI Video & Promo Director"
      subtitle="Choose language, video time, type, aspect ratio, and 1–4 prompt ideas for Veo, Sora, Runway, Reels, or Promo shoots."
      isGenerating={isGenerating}
      error={error}
      onRetry={generate}
      onDismissError={() => setError(null)}
      controls={
        <>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Video Idea / Concept
            </label>
            <textarea
              rows={4}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              placeholder="e.g., A luxury watch brand promo in rain with golden reflections and slow-motion reveal..."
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
                How Many Ideas?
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
              Video Time / Duration (Pick or Write Custom)
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {VIDEO_DURATIONS.map((d) => (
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
              placeholder="Or type custom duration (e.g., 90 Seconds, 3 Minutes)..."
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
              Video Type
            </label>
            <div className="flex flex-wrap gap-1.5">
              {VIDEO_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setVideoType(t)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: videoType === t ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: videoType === t ? 'var(--accent)' : 'var(--border-hairline)',
                    color: videoType === t ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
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
            <Film className="h-4 w-4" />
            <span>
              {isGenerating
                ? `Creating ${count} Video Prompt${count > 1 ? 's' : ''}...`
                : `Create ${count} Video Prompt${count > 1 ? 's' : ''}`}
            </span>
          </button>
        </>
      }
      output={
        results.length > 0 ? (
          <div className="space-y-4">
            {results.map((item, idx) => {
              const isEditing = editingIdx === idx;
              const voiceRtl = isMostlyRtl(item.voiceoverOrText);
              const fullBundle = `${item.prompt}\n\nTimeline (${duration}):\n${item.sceneTimeline}\n\nVoiceover / On-Screen (${language}):\n${item.voiceoverOrText}\n\nCamera & Audio:\n${item.cameraAndAudio}`;
              return (
                <div
                  key={idx}
                  className="rounded-2xl border p-6 space-y-5"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
                >
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold tracking-wider" style={{ color: 'var(--accent)' }}>
                        Prompt {String(idx + 1).padStart(2, '0')} · {videoType} · {duration} · {language} · {aspect}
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
                              title: `${videoType} (${duration}) Video Prompt ${idx + 1}`,
                              content: fullBundle,
                              category: 'Video Prompt',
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
                              title: `${videoType} (${duration}) Video Prompt ${idx + 1}`,
                              type: 'Video Prompt',
                              route: 'video-prompt',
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
                            showToast(ok ? `Copied Full Bundle ${idx + 1} ✓` : 'Unable to copy');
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
                            showToast(ok ? `Copied Video Prompt ${idx + 1} ✓` : 'Unable to copy');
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

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <h4 className="mb-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                        Scene Timeline ({duration})
                      </h4>
                      <p className="text-xs leading-relaxed whitespace-pre-line" style={{ color: 'var(--text-muted)' }}>
                        {item.sceneTimeline}
                      </p>
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <h4 className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Voiceover / On-Screen Text ({language})
                        </h4>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyToClipboard(item.voiceoverOrText);
                            showToast(ok ? 'Copied Voiceover / Text ✓' : 'Unable to copy');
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
                      <h4 className="mb-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                        Camera, Lighting &amp; Audio
                      </h4>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {item.cameraAndAudio}
                      </p>
                    </div>
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <h4 className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          Negative Prompt
                        </h4>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyToClipboard(item.negativePrompt);
                            showToast(ok ? 'Copied Negative Prompt ✓' : 'Unable to copy');
                          }}
                          className="text-[11px] hover:underline"
                          style={{ color: 'var(--accent)' }}
                        >
                          Copy
                        </button>
                      </div>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {item.negativePrompt}
                      </p>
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
            Select language, time, type &amp; create video prompts instantly.
          </p>
        </div>
      }
    />
  );
};
