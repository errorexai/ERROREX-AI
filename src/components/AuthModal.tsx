import React from 'react';
import { LogOut, X } from 'lucide-react';
import { ErrorexLogoMark } from './ErrorexLogo';
import { useErrorex } from '../context/ErrorexContext';

export const AuthModal: React.FC = () => {
  const { isAuthModalOpen, setAuthModalOpen, profile, logoutUser } = useErrorex();

  if (!isAuthModalOpen || profile.isGuest) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-xs"
        onClick={() => setAuthModalOpen(false)}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ERROREX AI Account"
        className="relative z-10 w-full max-w-md rounded-2xl border p-6 shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
        }}
      >
        <button
          type="button"
          onClick={() => setAuthModalOpen(false)}
          className="absolute top-4 right-4 rounded-lg p-1.5 accent-ring-focus"
          style={{ color: 'var(--text-muted)' }}
          aria-label="Close modal"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-3">
          <ErrorexLogoMark size={34} />
          <div>
            <h2 className="font-editorial text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>
              Your Studio Account
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              100% Free AI Creative Studio
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-4">
          <div
            className="rounded-xl border p-4"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Signed in as
            </p>
            <p className="mt-1 text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              {profile.name}
            </p>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {profile.email}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={logoutUser}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors accent-ring-focus"
              style={{
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen(false)}
              className="shine-btn flex-1 rounded-xl px-4 py-2.5 text-xs font-semibold accent-ring-focus"
            >
              Return to Studio
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
