import React, { useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  FileText,
  Globe,
  Minimize2,
  Maximize2,
  Pencil,
  RefreshCw,
  Share2,
  Sparkles,
} from 'lucide-react';
import { STUDIO_LANGUAGES } from '../constants/themes';
import { useErrorex } from '../context/ErrorexContext';
import type { HistoryCategory, LanguageOption, NavRoute } from '../types/errorex';
import { copyToClipboard } from '../utils/rtl';

interface ResultActionsBarProps {
  content: string;
  title: string;
  category: HistoryCategory;
  route: NavRoute;
  onRegenerate?: () => void;
  onEdit?: () => void;
  onTransform?: (action: 'improve' | 'shorter' | 'longer' | 'translate', targetLanguage?: LanguageOption) => void;
  disabled?: boolean;
}

const TRANSLATE_LANGUAGES: LanguageOption[] = STUDIO_LANGUAGES;

export const ResultActionsBar: React.FC<ResultActionsBarProps> = ({
  content,
  title,
  category,
  route,
  onRegenerate,
  onEdit,
  onTransform,
  disabled = false,
}) => {
  const { saveFavorite, saveDraft, showToast } = useErrorex();
  const [copied, setCopied] = useState(false);
  const [savedFav, setSavedFav] = useState(false);
  const [showTranslateMenu, setShowTranslateMenu] = useState(false);

  const handleCopy = async () => {
    const ok = await copyToClipboard(content);
    if (ok) {
      setCopied(true);
      showToast('Copied ✓');
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      showToast('Unable to copy');
    }
  };

  const handleSaveFavorite = () => {
    saveFavorite({ title, content, category });
    setSavedFav(true);
    window.setTimeout(() => setSavedFav(false), 2000);
  };

  const handleSaveDraft = () => {
    saveDraft({ title, type: category, route, content });
  };

  const handleShare = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: `ERROREX AI — ${title}`, text: content });
        return;
      }
      const ok = await copyToClipboard(content);
      showToast(ok ? 'Shareable text copied ✓' : 'Unable to share right now');
    } catch {
      // User cancelled share sheet
    }
  };

  const btnClass =
    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 accent-ring-focus';

  return (
    <div className="relative mt-4 flex flex-wrap items-center gap-1.5 pt-3 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
      <button
        type="button"
        onClick={handleCopy}
        disabled={disabled}
        className={btnClass}
        style={{
          borderColor: 'var(--border-hairline)',
          backgroundColor: 'var(--bg-elevated)',
          color: copied ? 'var(--accent)' : 'var(--text-secondary)',
        }}
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        <span>{copied ? 'Copied ✓' : 'Copy'}</span>
      </button>

      {onRegenerate && (
        <button
          type="button"
          onClick={onRegenerate}
          disabled={disabled}
          className={btnClass}
          style={{
            borderColor: 'var(--border-hairline)',
            backgroundColor: 'var(--bg-elevated)',
            color: 'var(--text-secondary)',
          }}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Regenerate</span>
        </button>
      )}

      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          disabled={disabled}
          className={btnClass}
          style={{
            borderColor: 'var(--border-hairline)',
            backgroundColor: 'var(--bg-elevated)',
            color: 'var(--text-secondary)',
          }}
        >
          <Pencil className="h-3.5 w-3.5" />
          <span>Edit</span>
        </button>
      )}

      {onTransform && (
        <>
          <button
            type="button"
            onClick={() => onTransform('improve')}
            disabled={disabled}
            className={btnClass}
            style={{
              borderColor: 'var(--border-hairline)',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-secondary)',
            }}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Improve</span>
          </button>
          <button
            type="button"
            onClick={() => onTransform('shorter')}
            disabled={disabled}
            className={btnClass}
            style={{
              borderColor: 'var(--border-hairline)',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-secondary)',
            }}
          >
            <Minimize2 className="h-3.5 w-3.5" />
            <span>Shorter</span>
          </button>
          <button
            type="button"
            onClick={() => onTransform('longer')}
            disabled={disabled}
            className={btnClass}
            style={{
              borderColor: 'var(--border-hairline)',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-secondary)',
            }}
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>Longer</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowTranslateMenu((p) => !p)}
              disabled={disabled}
              className={btnClass}
              style={{
                borderColor: 'var(--border-hairline)',
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-secondary)',
              }}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Translate</span>
            </button>
            {showTranslateMenu && (
              <>
                <div
                  className="fixed inset-0 z-20"
                  onClick={() => setShowTranslateMenu(false)}
                  aria-hidden="true"
                />
                <div
                  className="absolute left-0 bottom-full mb-1.5 z-30 min-w-[145px] max-h-56 overflow-y-auto rounded-xl border p-1 shadow-lg"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                  }}
                >
                  {TRANSLATE_LANGUAGES.map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => {
                        setShowTranslateMenu(false);
                        onTransform('translate', lang);
                      }}
                      className="block w-full rounded-lg px-3 py-1.5 text-left text-xs font-medium transition-colors hover:opacity-85"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </>
      )}

      <button
        type="button"
        onClick={handleSaveFavorite}
        disabled={disabled}
        className={btnClass}
        style={{
          borderColor: savedFav ? 'var(--accent)' : 'var(--border-hairline)',
          backgroundColor: savedFav ? 'var(--accent-soft)' : 'var(--bg-elevated)',
          color: savedFav ? 'var(--accent)' : 'var(--text-secondary)',
        }}
      >
        <Bookmark className="h-3.5 w-3.5" />
        <span>{savedFav ? 'Saved ✓' : 'Save'}</span>
      </button>

      <button
        type="button"
        onClick={handleSaveDraft}
        disabled={disabled}
        className={btnClass}
        style={{
          borderColor: 'var(--border-hairline)',
          backgroundColor: 'var(--bg-elevated)',
          color: 'var(--text-secondary)',
        }}
      >
        <FileText className="h-3.5 w-3.5" />
        <span>Draft</span>
      </button>

      <button
        type="button"
        onClick={handleShare}
        disabled={disabled}
        className={btnClass}
        style={{
          borderColor: 'var(--border-hairline)',
          backgroundColor: 'var(--bg-elevated)',
          color: 'var(--text-secondary)',
        }}
      >
        <Share2 className="h-3.5 w-3.5" />
        <span>Share</span>
      </button>
    </div>
  );
};
