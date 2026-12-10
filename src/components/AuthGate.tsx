import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, UserPlus } from 'lucide-react';
import { ErrorexLogoMark } from './ErrorexLogo';
import { useErrorex } from '../context/ErrorexContext';
import { aiService } from '../services/aiService';

export const AuthGate: React.FC = () => {
  const { loginUser, showToast } = useErrorex();
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (mode === 'signup' && trimmedName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!trimmedEmail || !/^[a-z0-9._%+-]+@gmail\.com$/i.test(trimmedEmail)) {
      setError('Please enter a valid Gmail address (e.g. yourname@gmail.com).');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const user =
        mode === 'signup'
          ? await aiService.signup({ name: trimmedName, email: trimmedEmail, password })
          : await aiService.login({ email: trimmedEmail, password });

      loginUser({
        id: user.id,
        name: user.name,
        email: user.email,
        isGuest: false,
        provider: 'email',
      });
      showToast(mode === 'signup' ? 'Gmail account created. Welcome to ERROREX AI ✓' : 'Signed in ✓');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="relative flex min-h-screen w-full items-center justify-center px-4 py-10"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      <div
        className="pointer-events-none fixed inset-0 z-0"
        style={{ backgroundImage: 'var(--accent-aura)', transform: 'translateZ(0)' }}
        aria-hidden="true"
      />

      <div
        className="relative z-10 w-full max-w-md rounded-2xl border p-6 sm:p-8 shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
        }}
      >
        <div className="flex items-center gap-3">
          <ErrorexLogoMark size={38} />
          <div>
            <p className="text-[11px] font-semibold tracking-[0.18em]" style={{ color: 'var(--accent)' }}>
              ERROREX AI
            </p>
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold" style={{ color: 'var(--text-primary)' }}>
              {mode === 'signup' ? 'Create Gmail Account' : 'Sign In'}
            </h1>
          </div>
        </div>

        <p className="mt-2.5 text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
          {mode === 'signup'
            ? 'Create your free @gmail.com account to access AI Chat, AI Voice, and all creative studios.'
            : 'Sign in with your @gmail.com address and password to continue.'}
        </p>

        <div
          className="mt-5 grid grid-cols-2 rounded-xl border p-1"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError('');
            }}
            className="rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap"
            style={{
              backgroundColor: mode === 'signup' ? 'var(--bg-surface)' : 'transparent',
              color: mode === 'signup' ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
          >
            Create Gmail Account
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className="rounded-lg py-2 text-xs font-semibold transition-colors whitespace-nowrap"
            style={{
              backgroundColor: mode === 'login' ? 'var(--bg-surface)' : 'transparent',
              color: mode === 'login' ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
          >
            Sign In
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5" noValidate>
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter your full name"
                className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Gmail Address
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="yourname@gmail.com"
              className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none accent-ring-focus"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Password
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-xl border px-3.5 py-2.5 pr-10 text-sm outline-none accent-ring-focus"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  borderColor: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((p) => !p)}
                className="absolute inset-y-0 right-2.5 flex items-center justify-center px-1"
                style={{ color: 'var(--text-muted)' }}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-xs font-medium text-rose-500" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="shine-btn mt-1 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-60 accent-ring-focus"
          >
            {mode === 'signup' ? <UserPlus className="h-4 w-4 shrink-0" /> : <Lock className="h-4 w-4 shrink-0" />}
            <span>
              {submitting
                ? mode === 'signup'
                  ? 'Creating Gmail Account...'
                  : 'Signing In...'
                : mode === 'signup'
                ? 'Create Gmail Account'
                : 'Sign In'}
            </span>
          </button>
        </form>

        <div
          className="mt-5 flex items-center justify-between border-t pt-4 text-xs"
          style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}
        >
          <span className="inline-flex items-center gap-1.5">
            <Mail className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
            <span>Gmail account only (@gmail.com)</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'signup' ? 'login' : 'signup');
              setError('');
            }}
            className="font-semibold hover:underline"
            style={{ color: 'var(--accent)' }}
          >
            {mode === 'signup' ? 'Already have an account?' : 'Create Gmail account'}
          </button>
        </div>
      </div>
    </div>
  );
};
