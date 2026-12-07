import React, { useMemo, useState } from 'react';
import { Bookmark, Check, Clock, Copy, ExternalLink, Eye, FileText, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { EditorialMarkdown } from '../components/EditorialMarkdown';
import { useErrorex } from '../context/ErrorexContext';
import type { HistoryCategory, HistoryItem, NavRoute } from '../types/errorex';
import { copyToClipboard, formatRelativeDate } from '../utils/rtl';

const CATEGORY_ROUTE_MAP: Record<HistoryCategory, NavRoute> = {
  Chat: 'home',
  Writing: 'writer',
  Social: 'social',
  Poetry: 'poetry',
  Ghazal: 'ghazal',
  Songs: 'songs',
  Naat: 'naat',
  Stories: 'stories',
  Novels: 'novels',
  Scripts: 'scripts',
  Ideas: 'ideas',
  Hashtags: 'hashtags',
  Rewriter: 'rewriter',
  'Image Prompt': 'image-prompt',
  'Video Prompt': 'video-prompt',
  'Drama Episode': 'drama-episode',
  'Film Promote': 'film-promote',
  'Cartoon Promote': 'cartoon-promote',
};

function resolveHistoryRoute(item: HistoryItem): NavRoute {
  return item.route || CATEGORY_ROUTE_MAP[item.category] || 'home';
}

const HISTORY_CATEGORIES: Array<'All' | HistoryCategory> = [
  'All',
  'Chat',
  'Writing',
  'Social',
  'Poetry',
  'Ghazal',
  'Songs',
  'Naat',
  'Stories',
  'Novels',
  'Scripts',
  'Ideas',
  'Hashtags',
  'Rewriter',
  'Image Prompt',
  'Video Prompt',
  'Drama Episode',
  'Film Promote',
  'Cartoon Promote',
];

export const HistoryPage: React.FC = () => {
  const {
    history,
    threads,
    renameHistoryEntry,
    deleteHistoryEntry,
    setActiveThreadId,
    upsertThreadMessages,
    navigate,
    saveFavorite,
    openDraftInStudio,
    showToast,
  } = useErrorex();
  const [filter, setFilter] = useState<'All' | HistoryCategory>('All');
  const [search, setSearch] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [viewingItem, setViewingItem] = useState<HistoryItem | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((item) => {
      const catMatch = filter === 'All' || item.category === filter;
      const textMatch = !q || item.title.toLowerCase().includes(q) || item.preview.toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [history, filter, search]);

  const handleOpen = (item: HistoryItem) => {
    const targetRoute = resolveHistoryRoute(item);
    if (item.category === 'Chat' || targetRoute === 'home' || targetRoute === 'chat') {
      if (item.threadId && threads.some((t) => t.id === item.threadId)) {
        setActiveThreadId(item.threadId);
        navigate('home');
        return;
      }
      const restoredId = item.threadId || `hist-${item.id}`;
      upsertThreadMessages(restoredId, item.title || 'Saved Chat', [
        {
          id: `msg-${item.id}`,
          role: 'assistant',
          content: item.fullContent || item.preview || item.title,
          createdAt: item.date || new Date().toISOString(),
        },
      ]);
      navigate('home');
      return;
    }

    openDraftInStudio({
      id: `hist-open-${item.id}`,
      title: item.title,
      type: item.category,
      route: targetRoute,
      content: item.fullContent || item.preview || item.title,
      lastEdited: item.date,
    });
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-8 space-y-6">
      <div className="flex flex-col gap-4 border-b pb-5 sm:flex-row sm:items-end sm:justify-between" style={{ borderColor: 'var(--border-hairline)' }}>
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em]" style={{ color: 'var(--accent)' }}>
            MY SPACE
          </p>
          <h1 className="font-editorial mt-1.5 text-3xl sm:text-4xl font-semibold" style={{ color: 'var(--text-primary)' }}>
            History
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Recent chats, generated pieces, and studio creations stored locally.
          </p>
        </div>

        <div
          className="flex items-center gap-2 rounded-xl border px-3 py-2 sm:w-64"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
        >
          <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter history..."
            className="w-full bg-transparent text-xs outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap gap-1.5">
        {HISTORY_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setFilter(cat)}
            className="rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors"
            style={{
              backgroundColor: filter === cat ? 'var(--accent-soft)' : 'var(--bg-surface)',
              borderColor: filter === cat ? 'var(--accent)' : 'var(--border-hairline)',
              color: filter === cat ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            {cat}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div
          className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center"
          style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-surface)' }}
        >
          <Clock className="mb-3 h-6 w-6" style={{ color: 'var(--accent)' }} />
          <p className="font-editorial text-2xl font-medium" style={{ color: 'var(--text-primary)' }}>
            No history entries yet.
          </p>
          <p className="mt-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
            Start a chat or use any creative studio to build your history.
          </p>
          <button
            type="button"
            onClick={() => navigate('home')}
            className="mt-4 rounded-xl px-4 py-2 text-xs font-semibold"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            Start Creating
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border p-4 transition-colors"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                      {item.category}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{formatRelativeDate(item.date)}</span>
                  </div>

                  {renamingId === item.id ? (
                    <div className="mt-1.5 flex items-center gap-2">
                      <input
                        type="text"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            renameHistoryEntry(item.id, renameValue);
                            setRenamingId(null);
                            showToast('Renamed ✓');
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setRenamingId(null);
                          }
                        }}
                        className="flex-1 rounded-lg border px-2.5 py-1 text-sm outline-none"
                        style={{
                          backgroundColor: 'var(--bg-input)',
                          borderColor: 'var(--accent)',
                          color: 'var(--text-primary)',
                        }}
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => {
                          renameHistoryEntry(item.id, renameValue);
                          setRenamingId(null);
                          showToast('Renamed ✓');
                        }}
                        className="rounded-lg p-1.5"
                        style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                        aria-label="Save name"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        className="rounded-lg border p-1.5"
                        style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
                        aria-label="Cancel rename"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setViewingItem(item)}
                      className="mt-1 block w-full text-left group cursor-pointer"
                    >
                      <h3 className="truncate text-base font-semibold group-hover:underline" style={{ color: 'var(--text-primary)' }}>
                        {item.title}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                        {item.preview}
                      </p>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleOpen(item)}
                    className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer"
                    style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
                  >
                    <ExternalLink className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                    <span>Open</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewingItem(item)}
                    className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium cursor-pointer"
                    style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                    aria-label="Preview"
                    title="Quick preview"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">View</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingId(item.id);
                      setRenameValue(item.title);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium"
                    style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                    aria-label="Rename"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Rename</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteHistoryEntry(item.id)}
                    className="inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium"
                    style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
                    aria-label="Delete"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Delete</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Viewer Modal for Studio History Items */}
      {viewingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/65 backdrop-blur-xs" onClick={() => setViewingItem(null)} />
          <div
            className="relative z-10 max-h-[82vh] w-full max-w-2xl overflow-y-auto rounded-2xl border p-6 shadow-2xl"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }}
          >
            <div className="mb-4 flex items-start justify-between gap-4 border-b pb-3" style={{ borderColor: 'var(--border-hairline)' }}>
              <div>
                <p className="text-[11px] font-semibold" style={{ color: 'var(--accent)' }}>
                  {viewingItem.category}
                </p>
                <h2 className="font-editorial text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {viewingItem.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setViewingItem(null)}
                className="rounded-lg p-1.5"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <EditorialMarkdown content={viewingItem.fullContent} />

            <div className="mt-5 flex flex-wrap items-center gap-2 border-t pt-4" style={{ borderColor: 'var(--border-hairline)' }}>
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyToClipboard(viewingItem.fullContent);
                  showToast(ok ? 'Copied ✓' : 'Unable to copy');
                }}
                className="shine-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = viewingItem;
                  setViewingItem(null);
                  handleOpen(target);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium cursor-pointer"
                style={{ borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
              >
                <ExternalLink className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                <span>Open in Studio / Chat</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  saveFavorite({
                    title: viewingItem.title,
                    content: viewingItem.fullContent,
                    category: viewingItem.category,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium"
                style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
              >
                <Bookmark className="h-3.5 w-3.5" />
                <span>Save to Favorites</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const FavoritesPage: React.FC = () => {
  const { favorites, removeFavorite, navigate, showToast } = useErrorex();
  const [filter, setFilter] = useState<'All' | HistoryCategory>('All');

  const filtered = useMemo(
    () => (filter === 'All' ? favorites : favorites.filter((f) => f.category === filter)),
    [favorites, filter]
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-8 space-y-6">
      <div className="border-b pb-5" style={{ borderColor: 'var(--border-hairline)' }}>
        <p className="text-[11px] font-semibold tracking-[0.18em]" style={{ color: 'var(--accent)' }}>
          MY SPACE
        </p>
        <h1 className="font-editorial mt-1.5 text-3xl sm:text-4xl font-semibold" style={{ color: 'var(--text-primary)' }}>
          Favorites
        </h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Your curated library of saved chats, poetry, captions, songs, scripts, and ideas.
        </p>
      </div>

      {favorites.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {([
            'All',
            'Chat',
            'Poetry',
            'Ghazal',
            'Social',
            'Songs',
            'Naat',
            'Stories',
            'Novels',
            'Scripts',
            'Writing',
            'Ideas',
            'Hashtags',
            'Rewriter',
            'Image Prompt',
            'Video Prompt',
            'Drama Episode',
            'Film Promote',
            'Cartoon Promote',
          ] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter(cat)}
              className="rounded-xl border px-3 py-1.5 text-xs font-medium"
              style={{
                backgroundColor: filter === cat ? 'var(--accent-soft)' : 'var(--bg-surface)',
                borderColor: filter === cat ? 'var(--accent)' : 'var(--border-hairline)',
                color: filter === cat ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div
          className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center"
          style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-surface)' }}
        >
          <Bookmark className="mb-3 h-6 w-6" style={{ color: 'var(--accent)' }} />
          <p className="font-editorial text-2xl font-medium" style={{ color: 'var(--text-primary)' }}>
            {favorites.length === 0 ? 'No favorites saved yet.' : `No favorites in ${filter}.`}
          </p>
          <p className="mt-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
            {favorites.length === 0
              ? 'Click Save on any AI response or studio output to keep it here.'
              : 'Select All above to view your other saved favorites.'}
          </p>
          <button
            type="button"
            onClick={() => navigate('home')}
            className="mt-4 rounded-xl px-4 py-2 text-xs font-semibold"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            Create Something
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="flex flex-col justify-between rounded-2xl border p-5"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                    {item.category}
                  </span>
                  <span className="font-mono-tabular">{formatRelativeDate(item.createdAt)}</span>
                </div>
                <h3 className="font-editorial mt-1.5 text-xl font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {item.title}
                </h3>
                <div className="mt-3 max-h-56 overflow-y-auto pr-1">
                  <EditorialMarkdown content={item.content} />
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t pt-3" style={{ borderColor: 'var(--border-hairline)' }}>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await copyToClipboard(item.content);
                    showToast(ok ? 'Copied ✓' : 'Unable to copy');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
                >
                  <Copy className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => removeFavorite(item.id)}
                  className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const DraftsPage: React.FC = () => {
  const { drafts, saveDraft, deleteDraft, openDraftInStudio } = useErrorex();
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [showNew, setShowNew] = useState(false);

  const handleCreateDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    saveDraft({
      title: newTitle.trim() || 'Untitled Draft',
      type: 'Writing',
      route: 'writer',
      content: newContent.trim(),
    });
    setNewTitle('');
    setNewContent('');
    setShowNew(false);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-8 space-y-6">
      <div className="flex flex-col gap-3 border-b pb-5 sm:flex-row sm:items-end sm:justify-between" style={{ borderColor: 'var(--border-hairline)' }}>
        <div>
          <p className="text-[11px] font-semibold tracking-[0.18em]" style={{ color: 'var(--accent)' }}>
            MY SPACE
          </p>
          <h1 className="font-editorial mt-1.5 text-3xl sm:text-4xl font-semibold" style={{ color: 'var(--text-primary)' }}>
            Saved Drafts
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Resume unfinished writing, poetry, scripts, or notes right where you left off.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNew((p) => !p)}
          className="inline-flex items-center gap-1.5 self-start rounded-xl px-4 py-2 text-xs font-semibold"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New Draft</span>
        </button>
      </div>

      {showNew && (
        <form
          onSubmit={handleCreateDraft}
          className="rounded-2xl border p-5 space-y-3"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }}
        >
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Draft title..."
            className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
            style={{
              backgroundColor: 'var(--bg-input)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          />
          <textarea
            rows={5}
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="Write your unfinished thoughts or draft here..."
            className="w-full rounded-xl border p-3.5 text-sm outline-none"
            style={{
              backgroundColor: 'var(--bg-input)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
            }}
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="rounded-xl px-4 py-2 text-xs font-semibold"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              Save Draft
            </button>
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="rounded-xl border px-4 py-2 text-xs font-medium"
              style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {drafts.length === 0 ? (
        <div
          className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center"
          style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-surface)' }}
        >
          <FileText className="mb-3 h-6 w-6" style={{ color: 'var(--accent)' }} />
          <p className="font-editorial text-2xl font-medium" style={{ color: 'var(--text-primary)' }}>
            No saved drafts yet.
          </p>
          <p className="mt-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
            Save any response as a Draft or create a new draft above.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {drafts.map((draft) => (
            <div
              key={draft.id}
              className="flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-hairline)' }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                    {draft.type}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">Last edited {formatRelativeDate(draft.lastEdited)}</span>
                </div>
                <h3 className="mt-1 truncate text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {draft.title}
                </h3>
                <p className="mt-1 line-clamp-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {draft.content}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openDraftInStudio(draft)}
                  className="rounded-xl px-3.5 py-2 text-xs font-semibold"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  Open
                </button>
                <button
                  type="button"
                  onClick={() => deleteDraft(draft.id)}
                  className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
