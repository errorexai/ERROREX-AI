import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Clock, Search, X } from 'lucide-react';
import { SEARCHABLE_TOOLS } from '../constants/themes';
import { useErrorex } from '../context/ErrorexContext';
import { formatRelativeDate } from '../utils/rtl';

export const SearchModal: React.FC = () => {
  const {
    isSearchOpen,
    setSearchOpen,
    navigate,
    history,
    threads,
    setActiveThreadId,
    upsertThreadMessages,
    openDraftInStudio,
  } = useErrorex();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isSearchOpen) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isSearchOpen]);

  const matchingTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SEARCHABLE_TOOLS.slice(0, 8);
    return SEARCHABLE_TOOLS.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.keywords.some((k) => k.includes(q))
    );
  }, [query]);

  const matchingHistory = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return history.slice(0, 4);
    return history
      .filter((h) => h.title.toLowerCase().includes(q) || h.preview.toLowerCase().includes(q))
      .slice(0, 5);
  }, [history, query]);

  if (!isSearchOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-xs"
        onClick={() => setSearchOpen(false)}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search ERROREX AI tools and history"
        className="relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
        }}
      >
        <div
          className="flex items-center gap-3 border-b px-4 py-3.5"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools, poetry, social, hashtags, history..."
            className="w-full bg-transparent text-sm outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <button
            type="button"
            onClick={() => setSearchOpen(false)}
            className="rounded-lg p-1.5 accent-ring-focus"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4">
          <div>
            <p className="px-2 pb-1.5 text-[11px] font-semibold tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Creative Tools & Workspaces
            </p>
            {matchingTools.length === 0 ? (
              <p className="px-2 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                No matching tools found. Try &ldquo;poetry&rdquo;, &ldquo;social&rdquo;, or &ldquo;songs&rdquo;.
              </p>
            ) : (
              <div className="space-y-1">
                {matchingTools.map((tool) => (
                  <button
                    key={tool.route}
                    type="button"
                    onClick={() => {
                      navigate(tool.route);
                      setSearchOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5 accent-ring-focus"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                        <span>{tool.label}</span>
                        <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          · {tool.section}
                        </span>
                      </div>
                      <p className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {tool.description}
                      </p>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                  </button>
                ))}
              </div>
            )}
          </div>

          {matchingHistory.length > 0 && (
            <div className="border-t pt-3" style={{ borderColor: 'var(--border-hairline)' }}>
              <p className="px-2 pb-1.5 text-[11px] font-semibold tracking-wider" style={{ color: 'var(--text-muted)' }}>
                Recent History
              </p>
              <div className="space-y-1">
                {matchingHistory.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      const targetRoute = item.route || 'home';
                      if (item.category === 'Chat' || targetRoute === 'home' || targetRoute === 'chat') {
                        if (item.threadId && threads.some((t) => t.id === item.threadId)) {
                          setActiveThreadId(item.threadId);
                          navigate('home');
                        } else {
                          upsertThreadMessages(item.threadId || `hist-${item.id}`, item.title || 'Saved Chat', [
                            {
                              id: `msg-${item.id}`,
                              role: 'assistant',
                              content: item.fullContent || item.preview || item.title,
                              createdAt: item.date || new Date().toISOString(),
                            },
                          ]);
                          navigate('home');
                        }
                      } else {
                        openDraftInStudio({
                          id: `hist-open-${item.id}`,
                          title: item.title,
                          type: item.category,
                          route: targetRoute,
                          content: item.fullContent || item.preview || item.title,
                          lastEdited: item.date,
                        });
                      }
                      setSearchOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-black/5 dark:hover:bg-white/5 accent-ring-focus"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Clock className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                          {item.title}
                        </p>
                        <p className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {item.category} · {formatRelativeDate(item.date)}
                        </p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
