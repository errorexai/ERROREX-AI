import React from 'react';
import { ErrorexThinkingState } from './ErrorexLogo';

interface StudioShellProps {
  kicker: string;
  title: string;
  subtitle: string;
  controls: React.ReactNode;
  output: React.ReactNode;
  isGenerating: boolean;
  error: string | null;
  onRetry?: () => void;
  onDismissError?: () => void;
  emptyPlaceholder?: React.ReactNode;
}

export const StudioShell: React.FC<StudioShellProps> = ({
  kicker,
  title,
  subtitle,
  controls,
  output,
  isGenerating,
  error,
  onRetry,
  onDismissError,
  emptyPlaceholder,
}) => {
  return (
    <div className="mx-auto max-w-6xl px-3.5 py-4 sm:px-6 md:px-8 md:py-7 space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="border-b pb-4 sm:pb-5" style={{ borderColor: 'var(--border-hairline)' }}>
        <p className="text-[11px] font-semibold tracking-[0.18em]" style={{ color: 'var(--accent)' }}>
          {kicker}
        </p>
        <h1
          className="font-editorial text-balance-editorial mt-1 text-2xl sm:text-4xl font-semibold tracking-tight"
          style={{ color: 'var(--text-primary)' }}
        >
          {title}
        </h1>
        <p className="mt-1 max-w-2xl text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
          {subtitle}
        </p>
      </div>

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div
          className="lg:col-span-5 rounded-2xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
            boxShadow: 'var(--surface-shadow)',
          }}
        >
          {controls}
        </div>

        <div className="lg:col-span-7 space-y-4">
          {isGenerating && <ErrorexThinkingState />}

          {error && (
            <div
              className="rounded-2xl border p-5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
              }}
              role="alert"
            >
              <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                {error}
              </p>
              <div className="mt-3 flex items-center gap-2">
                {onRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="rounded-xl px-4 py-2 text-xs font-semibold"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    Retry
                  </button>
                )}
                {onDismissError && (
                  <button
                    type="button"
                    onClick={onDismissError}
                    className="rounded-xl border px-4 py-2 text-xs font-medium"
                    style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-secondary)' }}
                  >
                    Back
                  </button>
                )}
              </div>
            </div>
          )}

          {!isGenerating && (output || emptyPlaceholder)}
        </div>
      </div>
    </div>
  );
};
