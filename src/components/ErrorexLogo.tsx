import React, { useEffect, useId, useState } from 'react';

export const ErrorexLogoMark: React.FC<{ size?: number; className?: string }> = React.memo(({
  size = 28,
  className = '',
}) => {
  const gradId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--accent-highlight)" stopOpacity="0.85" />
          <stop offset="50%" stopColor="var(--accent)" stopOpacity="0.45" />
          <stop offset="100%" stopColor="var(--accent-deep)" stopOpacity="0.65" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="15"
        fill="var(--bg-elevated)"
        stroke={`url(#${gradId})`}
        strokeWidth="1.6"
      />
      {/* Architectural editorial E */}
      <path d="M18 19H44L39.5 24.5H24.5V29.5H38L34.2 35H24.5V40.5H43L39 46H18V19Z" fill="var(--text-primary)" />
      {/* Editorial quill nib accent */}
      <path d="M41.5 18.5L49 13L45 21.5L41.5 18.5Z" fill="var(--accent)" />
    </svg>
  );
});

export const LivePenMotion: React.FC<{ active?: boolean; size?: 'sm' | 'md'; className?: string }> = React.memo(({
  active = false,
  size = 'sm',
  className = '',
}) => {
  const penGradId = useId();
  const width = size === 'md' ? 34 : 26;
  const height = size === 'md' ? 22 : 18;
  const penClass = active ? 'live-pen-nib-fast' : 'live-pen-nib';
  const inkClass = active ? 'live-ink-stroke-fast' : 'live-ink-stroke';

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 32 22"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 overflow-visible ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={penGradId} x1="12" y1="2" x2="26" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--accent-highlight)" />
          <stop offset="55%" stopColor="var(--accent)" />
          <stop offset="100%" stopColor="var(--accent-deep)" />
        </linearGradient>
      </defs>

      {/* Smooth calligraphic ink trail */}
      <path
        d="M3 18.5C8 16.5 11.5 19.5 17 17.5C21.5 15.8 25 18.2 29 17"
        stroke="var(--accent)"
        strokeOpacity="0.3"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M3 18.5C8 16.5 11.5 19.5 17 17.5C21.5 15.8 25 18.2 29 17"
        stroke="var(--accent-highlight)"
        strokeWidth="1.6"
        strokeLinecap="round"
        className={inkClass}
      />

      {/* Gliding luxury fountain pen nib */}
      <g className={penClass}>
        <path
          d="M21.8 2.6L25.4 6.2L17.2 14.4L12.6 15.4L13.6 10.8L21.8 2.6Z"
          fill={`url(#${penGradId})`}
        />
        <path
          d="M12.6 15.4L16.4 11.6"
          stroke="var(--bg-surface)"
          strokeWidth="0.9"
          strokeLinecap="round"
        />
        <circle cx="17.1" cy="10.9" r="0.95" fill="var(--bg-surface)" />
      </g>
    </svg>
  );
});

export const ErrorexSignatureVisual: React.FC = React.memo(() => (
  <div className="relative mx-auto flex h-24 w-24 items-center justify-center">
    {/* Luminous shine aura without GPU blur filter */}
    <div
      className="pointer-events-none absolute -inset-3 rounded-full opacity-55"
      style={{ background: 'radial-gradient(circle, var(--accent-glow) 0%, transparent 68%)' }}
    />
    {/* Dual synchronized orbital rings */}
    <svg
      viewBox="0 0 120 120"
      className="pointer-events-none absolute inset-0 h-full w-full"
      fill="none"
      aria-hidden="true"
    >
      <circle
        cx="60"
        cy="60"
        r="53"
        stroke="var(--accent)"
        strokeOpacity="0.28"
        strokeWidth="0.9"
        strokeDasharray="6 8"
        className="live-sync-orbit"
      />
      <circle
        cx="60"
        cy="60"
        r="43"
        stroke="var(--accent-highlight)"
        strokeOpacity="0.32"
        strokeWidth="1"
        strokeDasharray="24 44"
        strokeLinecap="round"
        className="live-sync-orbit-reverse"
      />
      <path
        d="M18 76C34 56 86 56 102 76"
        stroke="var(--accent-highlight)"
        strokeOpacity="0.32"
        strokeWidth="1"
        strokeLinecap="round"
        className="live-ink-stroke"
      />
    </svg>
    {/* Subtle floating accent particles */}
    <span
      className="errorex-particle absolute top-2 right-4 h-1.5 w-1.5 rounded-full"
      style={{ backgroundColor: 'var(--accent-highlight)', animationDelay: '0s' }}
    />
    <span
      className="errorex-particle absolute bottom-3 left-3 h-1 w-1 rounded-full"
      style={{ backgroundColor: 'var(--accent)', animationDelay: '1.1s' }}
    />
    <ErrorexLogoMark size={52} className="relative z-10 shadow-sm" />
    {/* Graceful live pen gliding near lower-right arc */}
    <div className="pointer-events-none absolute -bottom-1 -right-2 z-20">
      <LivePenMotion size="md" />
    </div>
  </div>
));

export const ErrorexThinkingState: React.FC = () => {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setPhase((prev) => (prev === 0 ? 1 : 0));
    }, 1800);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div
      className="rounded-xl border px-5 py-4 transition-colors accent-glow-border"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-hairline)',
      }}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3">
        <div className="relative flex h-8 w-8 items-center justify-center">
          <ErrorexLogoMark size={24} />
          <span
            className="errorex-particle absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: 'var(--accent-highlight)' }}
          />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2.5">
            <LivePenMotion active size="sm" />
            <p className="text-sm font-medium tracking-wide" style={{ color: 'var(--text-primary)' }}>
              {phase === 0 ? 'ERROREX is writing...' : 'Creating something for you...'}
            </p>
          </div>
          <div className="mt-2 h-[2px] w-full max-w-xs rounded-full errorex-shimmer-line" />
        </div>
      </div>
    </div>
  );
};
