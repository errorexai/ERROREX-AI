import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, Paperclip, X } from 'lucide-react';
import { EditorialMarkdown } from '../components/EditorialMarkdown';
import { ErrorexLogoMark, ErrorexSignatureVisual, ErrorexThinkingState, LivePenMotion } from '../components/ErrorexLogo';
import { ResultActionsBar } from '../components/ResultActionsBar';
import { useErrorex } from '../context/ErrorexContext';
import { aiService, type ChatEmotionMode } from '../services/aiService';
import type { ChatMessage, LanguageOption } from '../types/errorex';

const EMOTION_MODES: Array<{ id: ChatEmotionMode; emoji: string; label: string; hint: string }> = [
  { id: 'auto', emoji: '✨', label: 'Human (Auto)', hint: 'Reacts naturally like a real person' },
  { id: 'happy', emoji: '😄', label: 'Happy', hint: 'Cheerful, playful & warm' },
  { id: 'funny', emoji: '😂', label: 'Funny', hint: 'Witty jokes, teasing & hilarious banter' },
  { id: 'caring', emoji: '🥺', label: 'Caring', hint: 'Soft, affectionate & supportive' },
  { id: 'gussa', emoji: '😠', label: 'Gussa', hint: 'Fiery attitude & sharp replies' },
  { id: 'naraz', emoji: '😒', label: 'Naraz', hint: 'Hurt, sulking & nakhre' },
  { id: 'daant', emoji: '😤', label: 'Daant Mode', hint: 'Strict scolding with care' },
  { id: 'sad', emoji: '😔', label: 'Sad', hint: 'Emotional, quiet & sensitive' },
];

const CONVERSATION_STARTERS = [
  'Draft a compelling brand story and social media hook',
  'Compose an original poem, ghazal, or song lyrics',
  'Explore classical spiritual books with authentic photos',
];

interface ChatAttachment {
  name: string;
  content: string;
}

const ChatEmptyState = React.memo<{ onSelectStarter: (starter: string) => void }>(
  ({ onSelectStarter }) => (
    <section className="py-2 sm:py-6 text-center">
      <ErrorexSignatureVisual />

      <div className="mt-4 flex items-center justify-center gap-2 text-xs font-medium">
        <span className="tracking-wider font-semibold" style={{ color: 'var(--text-primary)' }}>
          ERROREX AI
        </span>
        <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>
          ·
        </span>
        <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--accent)' }}>
          <LivePenMotion size="sm" />
          <span>Online &amp; Ready</span>
        </span>
      </div>

      <h1
        className="font-editorial text-balance-editorial mx-auto mt-2.5 max-w-xl text-3xl sm:text-4xl font-semibold tracking-tight"
        style={{ color: 'var(--text-primary)' }}
      >
        How can I help you create today?
      </h1>
      <p className="mx-auto mt-2 max-w-md text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
        Write, compose, research books, or switch to live voice in one workspace.
      </p>

      <div className="mx-auto mt-5 sm:mt-7 grid max-w-xl grid-cols-1 gap-2.5">
        {CONVERSATION_STARTERS.map((starter) => (
          <button
            key={starter}
            type="button"
            onClick={() => onSelectStarter(starter)}
            className="flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left text-[13px] sm:text-sm transition-colors duration-150 hover:border-[var(--accent)] accent-ring-focus"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
              borderColor: 'var(--border-hairline)',
              color: 'var(--text-primary)',
              boxShadow: 'var(--surface-shadow)',
            }}
          >
            <span className="truncate">{starter}</span>
            <ArrowUp className="h-3.5 w-3.5 rotate-45 shrink-0" style={{ color: 'var(--accent)' }} />
          </button>
        ))}
      </div>
    </section>
  )
);
ChatEmptyState.displayName = 'ChatEmptyState';

interface ChatMessageRowProps {
  msg: ChatMessage;
  index: number;
  threadTitle: string;
  isGenerating: boolean;
  isEditing: boolean;
  editingText: string;
  onChangeEditingText: (value: string) => void;
  onStartEdit: (msg: ChatMessage) => void;
  onSaveEdit: (messageId: string) => void;
  onCancelEdit: () => void;
  onRegenerate: (index: number) => void;
  onTransform: (
    index: number,
    action: 'improve' | 'shorter' | 'longer' | 'translate',
    targetLanguage?: LanguageOption
  ) => void;
}

const ChatMessageRow = React.memo<ChatMessageRowProps>(
  ({
    msg,
    index,
    threadTitle,
    isGenerating,
    isEditing,
    editingText,
    onChangeEditingText,
    onStartEdit,
    onSaveEdit,
    onCancelEdit,
    onRegenerate,
    onTransform,
  }) => {
    if (msg.role === 'user') {
      return (
        <div className="flex justify-end">
          <div
            className="max-w-[88%] sm:max-w-[75%] rounded-2xl border px-4 py-3.5"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <p className="whitespace-pre-wrap text-[15px] leading-relaxed" style={{ color: 'var(--text-primary)' }}>
              {msg.content}
            </p>
            {msg.attachmentName && (
              <p className="mt-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Attached: {msg.attachmentName}
              </p>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="flex justify-start">
        <div
          className="w-full rounded-2xl border px-5 py-5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
            boxShadow: 'var(--surface-shadow)',
          }}
        >
          <div className="mb-3 flex items-center gap-2">
            <ErrorexLogoMark size={20} />
            <span className="text-xs font-semibold tracking-wider" style={{ color: 'var(--text-primary)' }}>
              ERROREX AI
            </span>
          </div>

          {isEditing ? (
            <div className="space-y-3">
              <textarea
                value={editingText}
                onChange={(e) => onChangeEditingText(e.target.value)}
                rows={6}
                className="w-full rounded-xl border p-3 text-sm leading-relaxed outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSaveEdit(msg.id)}
                  className="shine-btn rounded-lg px-3 py-1.5 text-xs font-semibold"
                >
                  Save Changes
                </button>
                <button
                  type="button"
                  onClick={onCancelEdit}
                  className="rounded-lg border px-3 py-1.5 text-xs font-medium"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <EditorialMarkdown content={msg.content} />
          )}

          <ResultActionsBar
            content={msg.content}
            title={threadTitle}
            category="Chat"
            route="home"
            disabled={isGenerating}
            onRegenerate={() => onRegenerate(index)}
            onEdit={() => onStartEdit(msg)}
            onTransform={(action, targetLang) => onTransform(index, action, targetLang)}
          />
        </div>
      </div>
    );
  }
);
ChatMessageRow.displayName = 'ChatMessageRow';

interface ChatComposerProps {
  isGenerating: boolean;
  emotion: ChatEmotionMode;
  onSelectEmotion: (mode: ChatEmotionMode) => void;
  hasError: boolean;
  onClearError: () => void;
  onEmptySubmit: () => void;
  onSend: (promptText: string, attachment: ChatAttachment | null) => void;
  composerSeed: string;
  onConsumeSeed: () => void;
  showToast: (msg: string) => void;
}

const ChatComposer = React.memo<ChatComposerProps>(
  ({
    isGenerating,
    emotion,
    onSelectEmotion,
    hasError,
    onClearError,
    onEmptySubmit,
    onSend,
    composerSeed,
    onConsumeSeed,
    showToast,
  }) => {
    const [input, setInput] = useState('');
    const [attachment, setAttachment] = useState<ChatAttachment | null>(null);
    const [moodMenuOpen, setMoodMenuOpen] = useState(false);

    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
      if (composerSeed) {
        setInput(composerSeed);
        onConsumeSeed();
        textareaRef.current?.focus();
      }
    }, [composerSeed, onConsumeSeed]);

    const handleAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 512 * 1024) {
        showToast('Please attach a text file under 512 KB');
        e.target.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result.slice(0, 4000) : '';
        setAttachment({ name: file.name, content: text });
        if (hasError) onClearError();
        showToast(`Attached ${file.name}`);
      };
      reader.onerror = () => {
        showToast('Could not read the selected file.');
      };
      reader.readAsText(file);
      e.target.value = '';
    };

    const submit = () => {
      const promptText = input.trim();
      if (!promptText) {
        onEmptySubmit();
        textareaRef.current?.focus();
        return;
      }
      const attached = attachment;
      setInput('');
      setAttachment(null);
      onSend(promptText, attached);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (!isGenerating) submit();
      }
    };

    const activeEmotion = EMOTION_MODES.find((m) => m.id === emotion);

    return (
      <div
        className="shrink-0 border-t px-4 py-3.5 md:px-8"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-hairline)',
          contain: 'layout style',
          transform: 'translateZ(0)',
        }}
      >
        <div className="mx-auto max-w-4xl">
          <div
            className="rounded-2xl border p-3 accent-glow-border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
            }}
          >
            {attachment && (
              <div
                className="mb-2 flex items-center justify-between rounded-lg px-3 py-1.5 text-xs"
                style={{ backgroundColor: 'var(--accent-soft)' }}
              >
                <span className="truncate font-medium" style={{ color: 'var(--accent)' }}>
                  Attached: {attachment.name}
                </span>
                <button
                  type="button"
                  onClick={() => setAttachment(null)}
                  className="ml-2 p-0.5"
                  style={{ color: 'var(--text-secondary)' }}
                  aria-label="Remove attachment"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.csv,.json"
                onChange={handleAttachment}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border accent-ring-focus"
                style={{
                  borderColor: 'var(--border-hairline)',
                  backgroundColor: 'var(--bg-elevated)',
                  color: 'var(--text-secondary)',
                }}
                title="Attach text file"
                aria-label="Attach text file"
              >
                <Paperclip className="h-4 w-4" />
              </button>

              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setMoodMenuOpen((p) => !p)}
                  className="inline-flex h-10 items-center gap-1 rounded-xl border px-2.5 text-xs font-medium accent-ring-focus"
                  style={{
                    borderColor: emotion !== 'auto' ? 'var(--accent)' : 'var(--border-hairline)',
                    backgroundColor: emotion !== 'auto' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    color: emotion !== 'auto' ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                  title="Chat Mood / Emotions"
                  aria-label="Select chat emotion mood"
                >
                  <span className="text-sm leading-none">{activeEmotion?.emoji || '✨'}</span>
                  <span className="hidden sm:inline">
                    {emotion === 'auto' ? 'Mood' : activeEmotion?.label}
                  </span>
                </button>

                {moodMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setMoodMenuOpen(false)}
                      aria-hidden="true"
                    />
                    <div
                      className="absolute bottom-full left-0 mb-2 z-40 w-56 rounded-2xl border p-1.5 shadow-2xl"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-strong)',
                      }}
                    >
                      <p className="px-2.5 py-1 text-[10px] font-semibold tracking-wider" style={{ color: 'var(--text-muted)' }}>
                        CHAT EMOTIONS
                      </p>
                      <div className="space-y-0.5">
                        {EMOTION_MODES.map((m) => {
                          const active = emotion === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                onSelectEmotion(m.id);
                                setMoodMenuOpen(false);
                                showToast(`${m.emoji} ${m.label}`);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-black/5 dark:hover:bg-white/5"
                              style={{
                                backgroundColor: active ? 'var(--accent-soft)' : undefined,
                                color: active ? 'var(--accent)' : 'var(--text-primary)',
                              }}
                            >
                              <span className="text-base leading-none">{m.emoji}</span>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold leading-tight">{m.label}</p>
                                <p className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                  {m.hint}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>

              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (hasError) onClearError();
                }}
                onKeyDown={handleKeyDown}
                rows={1}
                placeholder="Baat karo, daanto, manao, ya kuch bhi pucho..."
                className="max-h-36 min-h-[40px] w-full resize-none bg-transparent px-2 py-2 text-[15px] leading-relaxed outline-none"
                style={{ color: 'var(--text-primary)' }}
              />

              {input.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setInput('');
                    textareaRef.current?.focus();
                  }}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border accent-ring-focus"
                  style={{
                    borderColor: 'var(--border-hairline)',
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-secondary)',
                  }}
                  title="Clear input"
                  aria-label="Clear input"
                >
                  <X className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={submit}
                disabled={isGenerating}
                className="shine-btn inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-semibold tracking-wide disabled:opacity-50 whitespace-nowrap shrink-0 accent-ring-focus"
              >
                <span>{isGenerating ? 'Replying...' : 'Send'}</span>
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
);
ChatComposer.displayName = 'ChatComposer';

export const ChatWorkspacePage: React.FC<{ isHome: boolean }> = () => {
  const {
    activeThread,
    upsertThreadMessages,
    addHistoryEntry,
    composerSeed,
    setComposerSeed,
    showToast,
    settings,
  } = useErrorex();

  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingContent, setStreamingContent] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [emotion, setEmotion] = useState<ChatEmotionMode>('auto');

  const bottomRef = useRef<HTMLDivElement>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const messages = activeThread?.messages || [];

  useEffect(() => {
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    setIsGenerating(false);
    setStreamingContent('');
    setErrorMessage(null);
    setLastFailedPrompt(null);
    setEditingMessageId(null);
  }, [activeThread?.id]);

  useEffect(() => {
    return () => {
      chatAbortRef.current?.abort();
      chatAbortRef.current = null;
    };
  }, []);

  const scrollToBottom = useCallback(() => {
    window.setTimeout(() => {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 40);
  }, []);

  const sendMessage = useCallback(
    async (promptText: string, attached: ChatAttachment | null = null, isRetry = false) => {
      const cleanPrompt = promptText.trim();
      if (!cleanPrompt) return;

      setErrorMessage(null);
      setLastFailedPrompt(null);
      setStreamingContent('');

      const threadId = activeThread?.id || `thread-${Date.now()}`;
      const threadTitle =
        activeThread?.title && !activeThread.isDemo
          ? activeThread.title
          : cleanPrompt.slice(0, 52) + (cleanPrompt.length > 52 ? '...' : '');

      const lastMsg = messages[messages.length - 1];
      const isRetryingLastUserMsg = Boolean(
        isRetry && lastMsg && lastMsg.role === 'user' && lastMsg.content === cleanPrompt
      );

      const userMsg: ChatMessage = {
        id: `msg-${Date.now()}-u`,
        role: 'user',
        content: cleanPrompt,
        createdAt: new Date().toISOString(),
        attachmentName: attached?.name,
      };

      const nextMessages = isRetryingLastUserMsg ? messages : [...messages, userMsg];
      if (!isRetryingLastUserMsg) {
        upsertThreadMessages(threadId, threadTitle, nextMessages);
      }

      setIsGenerating(true);
      scrollToBottom();

      const historyForModel = (isRetryingLastUserMsg ? messages.slice(0, -1) : messages)
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content }));

      chatAbortRef.current?.abort();
      const abortController = new AbortController();
      chatAbortRef.current = abortController;

      try {
        const finalText = await aiService.chatStream(
          {
            prompt: cleanPrompt,
            language: settings.defaultLanguage || 'English',
            tone: settings.defaultTone || 'Creative',
            length: settings.defaultLength || 'Medium',
            emotion,
            attachmentText: attached?.content,
            history: historyForModel,
          },
          (partial) => {
            setStreamingContent(partial);
            bottomRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
          },
          abortController.signal
        );

        if (abortController.signal.aborted) return;

        if (!finalText) {
          throw new Error('Something went wrong. Please try again.');
        }

        const assistantMsg: ChatMessage = {
          id: `msg-${Date.now()}-a`,
          role: 'assistant',
          content: finalText,
          createdAt: new Date().toISOString(),
        };

        const completed = [...nextMessages, assistantMsg];
        upsertThreadMessages(threadId, threadTitle, completed);
        addHistoryEntry({
          title: threadTitle,
          preview: finalText.replace(/[#*`]/g, '').slice(0, 120),
          fullContent: finalText,
          category: 'Chat',
          route: 'home',
          threadId,
        });
        scrollToBottom();
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || abortController.signal.aborted) {
          return;
        }
        const msg = err instanceof Error ? err.message : 'Something went wrong. Please try again.';
        setErrorMessage(msg);
        setLastFailedPrompt(cleanPrompt);
      } finally {
        if (chatAbortRef.current === abortController) {
          chatAbortRef.current = null;
          setIsGenerating(false);
          setStreamingContent('');
        }
      }
    },
    [
      activeThread?.id,
      activeThread?.isDemo,
      activeThread?.title,
      addHistoryEntry,
      emotion,
      messages,
      scrollToBottom,
      settings.defaultLanguage,
      settings.defaultLength,
      settings.defaultTone,
      upsertThreadMessages,
    ]
  );

  const handleSelectStarter = useCallback(
    (starter: string) => {
      if (!isGenerating) {
        void sendMessage(starter, null);
      }
    },
    [isGenerating, sendMessage]
  );

  const handleComposerSend = useCallback(
    (promptText: string, attached: ChatAttachment | null) => {
      void sendMessage(promptText, attached);
    },
    [sendMessage]
  );

  const handleRegenerate = useCallback(
    async (assistantIndex: number) => {
      const precedingUser = [...messages]
        .slice(0, assistantIndex)
        .reverse()
        .find((m) => m.role === 'user');
      if (!precedingUser || !activeThread) return;

      chatAbortRef.current?.abort();
      const abortController = new AbortController();
      chatAbortRef.current = abortController;

      setIsGenerating(true);
      setStreamingContent('');
      setErrorMessage(null);
      try {
        const aiText = await aiService.chatStream(
          {
            prompt: precedingUser.content,
            language: settings.defaultLanguage || 'English',
            tone: settings.defaultTone || 'Creative',
            length: settings.defaultLength || 'Medium',
            emotion,
            history: messages.slice(0, Math.max(0, assistantIndex - 1)).map((m) => ({
              role: m.role,
              content: m.content,
            })),
          },
          (partial) => setStreamingContent(partial),
          abortController.signal
        );
        if (abortController.signal.aborted) return;
        if (!aiText?.trim()) {
          throw new Error('Something went wrong. Please try again.');
        }
        const updated = messages.map((m, idx) =>
          idx === assistantIndex ? { ...m, content: aiText, createdAt: new Date().toISOString() } : m
        );
        upsertThreadMessages(activeThread.id, activeThread.title, updated);
        showToast('Regenerated ✓');
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || abortController.signal.aborted) {
          return;
        }
        setErrorMessage(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      } finally {
        if (chatAbortRef.current === abortController) {
          chatAbortRef.current = null;
          setIsGenerating(false);
          setStreamingContent('');
        }
      }
    },
    [
      activeThread,
      emotion,
      messages,
      settings.defaultLanguage,
      settings.defaultLength,
      settings.defaultTone,
      showToast,
      upsertThreadMessages,
    ]
  );

  const handleTransform = useCallback(
    async (
      assistantIndex: number,
      action: 'improve' | 'shorter' | 'longer' | 'translate',
      targetLanguage?: LanguageOption
    ) => {
      const targetMsg = messages[assistantIndex];
      if (!targetMsg || !activeThread) return;

      setIsGenerating(true);
      setErrorMessage(null);
      try {
        const aiText = await aiService.chat({
          prompt: targetMsg.content,
          language: targetLanguage || 'English',
          tone: 'Creative',
          length: 'Medium',
          transformAction: action,
          targetLanguage,
        });
        if (!aiText?.trim()) {
          throw new Error('Something went wrong. Please try again.');
        }

        const updated = messages.map((m, idx) =>
          idx === assistantIndex
            ? {
                ...m,
                content: aiText,
                createdAt: new Date().toISOString(),
              }
            : m
        );
        upsertThreadMessages(activeThread.id, activeThread.title, updated);
        showToast(action === 'translate' ? `Translated to ${targetLanguage} ✓` : 'Updated ✓');
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      } finally {
        setIsGenerating(false);
      }
    },
    [activeThread, messages, showToast, upsertThreadMessages]
  );

  const handleStartEdit = useCallback((msg: ChatMessage) => {
    setEditingMessageId(msg.id);
    setEditingText(msg.content);
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingMessageId(null);
  }, []);

  const handleSaveEdit = useCallback(
    (messageId: string) => {
      if (!activeThread) return;
      const updated = messages.map((m) => (m.id === messageId ? { ...m, content: editingText } : m));
      upsertThreadMessages(activeThread.id, activeThread.title, updated);
      setEditingMessageId(null);
      showToast('Saved edit ✓');
    },
    [activeThread, editingText, messages, showToast, upsertThreadMessages]
  );

  const handleClearError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  const handleEmptySubmit = useCallback(() => {
    setErrorMessage("Tell ERROREX what you'd like to ask or chat about first.");
  }, []);

  const handleConsumeSeed = useCallback(() => {
    setComposerSeed('');
  }, [setComposerSeed]);

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col">
      {/* Main Scrollable Q&A Chat Canvas */}
      <div className="flex-1 overflow-y-auto px-3.5 py-4 sm:px-6 md:px-8 md:py-6">
        <div className="mx-auto max-w-4xl space-y-5">
          {messages.length === 0 ? (
            <ChatEmptyState onSelectStarter={handleSelectStarter} />
          ) : (
            <section className="space-y-5 pb-4" aria-label="Conversation">
              {messages.map((msg, idx) => (
                <ChatMessageRow
                  key={msg.id}
                  msg={msg}
                  index={idx}
                  threadTitle={activeThread?.title || 'ERROREX Chat'}
                  isGenerating={isGenerating}
                  isEditing={editingMessageId === msg.id}
                  editingText={editingMessageId === msg.id ? editingText : ''}
                  onChangeEditingText={setEditingText}
                  onStartEdit={handleStartEdit}
                  onSaveEdit={handleSaveEdit}
                  onCancelEdit={handleCancelEdit}
                  onRegenerate={handleRegenerate}
                  onTransform={handleTransform}
                />
              ))}

              {/* Live Streaming Assistant Reply */}
              {isGenerating && streamingContent && (
                <div className="flex justify-start">
                  <div
                    className="w-full rounded-2xl border px-5 py-5"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-hairline)',
                      boxShadow: 'var(--surface-shadow)',
                    }}
                  >
                    <div className="mb-3 flex items-center gap-2">
                      <ErrorexLogoMark size={20} />
                      <span className="text-xs font-semibold tracking-wider" style={{ color: 'var(--text-primary)' }}>
                        ERROREX AI
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--accent)' }}>
                        <LivePenMotion active size="sm" />
                        <span>Writing...</span>
                      </span>
                    </div>
                    <EditorialMarkdown content={streamingContent} />
                  </div>
                </div>
              )}

              {isGenerating && !streamingContent && <ErrorexThinkingState />}

              <div ref={bottomRef} />
            </section>
          )}

          {errorMessage && (
            <div
              className="mx-auto max-w-2xl rounded-xl border p-4"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
              }}
              role="alert"
            >
              <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                {errorMessage}
              </p>
              <div className="mt-3 flex items-center gap-2">
                {lastFailedPrompt && (
                  <button
                    type="button"
                    onClick={() => void sendMessage(lastFailedPrompt, null, true)}
                    className="shine-btn rounded-lg px-3 py-1.5 text-xs font-semibold"
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClearError}
                  className="rounded-lg border px-3 py-1.5 text-xs font-medium"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                >
                  Back
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <ChatComposer
        isGenerating={isGenerating}
        emotion={emotion}
        onSelectEmotion={setEmotion}
        hasError={Boolean(errorMessage)}
        onClearError={handleClearError}
        onEmptySubmit={handleEmptySubmit}
        onSend={handleComposerSend}
        composerSeed={composerSeed}
        onConsumeSeed={handleConsumeSeed}
        showToast={showToast}
      />
    </div>
  );
};
