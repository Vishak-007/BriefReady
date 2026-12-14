import type React from 'react';
import { useState } from 'react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Info, Loader2 } from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import {
  isSupabaseConfigured,
  resetPasswordForEmail,
  signInWithEmail,
  signUpWithEmail,
} from '../services/supabase';

export type AuthMode = 'signin' | 'signup';

interface SupabaseAuthPageProps {
  onAuthenticated: (user: User, mode: AuthMode) => void;
  /** Opens (or returns to) a temporary workspace: no sign-in, nothing stored. Hidden when omitted. */
  onStartTemporaryWorkspace?: () => void;
  /** True when a temporary workspace is already open in this tab, so the link reads "Back to…". */
  isTemporaryWorkspaceOpen?: boolean;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SupabaseAuthPage({
  onAuthenticated,
  onStartTemporaryWorkspace,
  isTemporaryWorkspaceOpen = false,
}: SupabaseAuthPageProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    if (nextMode === mode || submitting) return;
    setMode(nextMode);
    setError(null);
    setInfoNotice(null);
    setPassword('');
    setShowPassword(false);
  };

  const handleForgotPassword = async () => {
    setError(null);
    setInfoNotice(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !EMAIL_PATTERN.test(trimmedEmail)) {
      setError('Enter a valid email address first to send a password reset email.');
      return;
    }
    setSubmitting(true);
    try {
      await resetPasswordForEmail(trimmedEmail);
      setInfoNotice(`Password reset link sent to ${trimmedEmail}. Check your inbox.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setInfoNotice(null);

    if (!isSupabaseConfigured) {
      setError('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in frontend/.env.');
      return;
    }

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();

    if (mode === 'signup' && !trimmedName) {
      setError('Please enter your full name.');
      return;
    }

    if (!trimmedEmail || !EMAIL_PATTERN.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (!password) {
      setError('Please enter your password.');
      return;
    }

    if (mode === 'signup' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const signedInUser = await signInWithEmail(trimmedEmail, password);
        onAuthenticated(signedInUser, 'signin');
      } else {
        const result = await signUpWithEmail(trimmedEmail, password, trimmedName);
        if (result.needsEmailConfirmation) {
          setInfoNotice(
            `Account created! Check ${trimmedEmail} for a confirmation link, then sign in.`
          );
          setMode('signin');
          setPassword('');
        } else if (result.user) {
          onAuthenticated(result.user, 'signup');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-8.5rem)] flex items-center justify-center py-6 sm:py-10">
      <section
        aria-labelledby="supabase-auth-heading"
        className="max-w-[440px] w-full rounded-3xl bg-white/88 backdrop-blur-xl border border-white/90 shadow-[0_20px_50px_rgba(107,33,70,0.08)] p-7 sm:p-8 transition-[border-color,box-shadow] duration-300 hover:border-[#CFA6B8]/70"
      >
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#6B2146] mb-2">
          WELCOME TO BRIEFREADY
        </p>

        <h1
          id="supabase-auth-heading"
          className="font-display text-2xl sm:text-[1.75rem] font-semibold text-[#2A1C23] leading-tight [text-wrap:balance]"
        >
          {mode === 'signin' ? 'Sign in to your workspace' : 'Create your BriefReady account'}
        </h1>

        <p className="mt-1.5 text-sm text-[#5E4853] leading-relaxed">
          {mode === 'signin'
            ? 'Review verified client requirements, resolve gaps, and save briefs to your account.'
            : 'Start turning raw client messages into structured, quote-verified briefs.'}
        </p>

        <div
          role="tablist"
          aria-label="Authentication mode"
          className="mt-5 p-1 rounded-full bg-[#F3DCE6]/70 border border-[#CFA6B8]/45 grid grid-cols-2 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            onClick={() => switchMode('signin')}
            className={`px-3 py-2 rounded-full text-xs transition-all cursor-pointer ${
              mode === 'signin'
                ? 'bg-white text-[#2A1C23] font-semibold shadow-[0_2px_8px_rgba(107,33,70,0.08)]'
                : 'text-[#5E4853] font-medium hover:text-[#2A1C23]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => switchMode('signup')}
            className={`px-3 py-2 rounded-full text-xs transition-all cursor-pointer ${
              mode === 'signup'
                ? 'bg-white text-[#2A1C23] font-semibold shadow-[0_2px_8px_rgba(107,33,70,0.08)]'
                : 'text-[#5E4853] font-medium hover:text-[#2A1C23]'
            }`}
          >
            Create Account
          </button>
        </div>

        <form key={mode} onSubmit={handleSubmit} noValidate className="mt-5 space-y-4 workspace-view-enter">
          {mode === 'signup' && (
            <div>
              <label
                htmlFor="supabase-auth-fullname"
                className="block text-xs font-semibold text-[#2A1C23] mb-1.5"
              >
                Full Name
              </label>
              <input
                id="supabase-auth-fullname"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Alex Morgan"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white/95 border border-[#CFA6B8]/70 text-sm text-[#2A1C23] placeholder:text-[#9A7E8B] focus:outline-none focus:border-[#6B2146] focus:ring-3 focus:ring-[#E8C4D4]/75 transition-all"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="supabase-auth-email"
              className="block text-xs font-semibold text-[#2A1C23] mb-1.5"
            >
              Email address
            </label>
            <input
              id="supabase-auth-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError(null);
              }}
              placeholder="you@studio.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/95 border border-[#CFA6B8]/70 text-sm text-[#2A1C23] placeholder:text-[#9A7E8B] focus:outline-none focus:border-[#6B2146] focus:ring-3 focus:ring-[#E8C4D4]/75 transition-all"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="supabase-auth-password"
                className="block text-xs font-semibold text-[#2A1C23]"
              >
                Password
              </label>
              {mode === 'signin' && (
                <button
                  type="button"
                  onClick={() => void handleForgotPassword()}
                  disabled={submitting}
                  className="text-xs font-medium text-[#6B2146] hover:text-[#4A1D32] underline underline-offset-4 decoration-[#CFA6B8] hover:decoration-[#6B2146] transition-colors cursor-pointer disabled:opacity-50"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative">
              <input
                id="supabase-auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-white/95 border border-[#CFA6B8]/70 text-sm text-[#2A1C23] placeholder:text-[#9A7E8B] focus:outline-none focus:border-[#6B2146] focus:ring-3 focus:ring-[#E8C4D4]/75 transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#7A636E] hover:text-[#2A1C23] hover:bg-[#F3DCE6]/60 transition-colors cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-rose-50/90 border border-rose-200 text-rose-900 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {infoNotice && (
            <div
              role="status"
              className="px-3.5 py-2.5 rounded-xl bg-[#F3DCE6]/65 border border-[#CFA6B8]/70 text-[#2A1C23] text-xs flex items-start gap-2"
            >
              <Info className="w-4 h-4 text-[#6B2146] shrink-0 mt-0.5" aria-hidden="true" />
              <span className="leading-relaxed">{infoNotice}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold text-white bg-[#6B2146] hover:bg-[#571938] hover:-translate-y-0.5 shadow-[0_8px_20px_rgba(107,33,70,0.24)] transition-all cursor-pointer disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                {mode === 'signin' ? 'Signing in…' : 'Creating account…'}
              </>
            ) : (
              <>
                {mode === 'signin' ? 'Sign in' : 'Create account'}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </>
            )}
          </button>
        </form>

        {onStartTemporaryWorkspace && (
          <div className="mt-5">
            <div className="flex items-center gap-3 mb-4" aria-hidden="true">
              <span className="h-px flex-1 bg-[#CFA6B8]/45" />
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#9A7E8B]">or</span>
              <span className="h-px flex-1 bg-[#CFA6B8]/45" />
            </div>
            <button
              type="button"
              onClick={onStartTemporaryWorkspace}
              disabled={submitting}
              aria-describedby="work-without-login-note"
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold text-[#6B2146] bg-white hover:bg-[#F3DCE6]/60 border border-[#CFA6B8] hover:border-[#6B2146]/60 transition-all cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B2146]"
            >
              {isTemporaryWorkspaceOpen ? 'Back to your workspace without logging in' : 'Work without logging in'}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <p id="work-without-login-note" className="mt-2 text-center text-[11px] text-[#7A636E] leading-relaxed">
              Try BriefReady without an account. Nothing is saved — your work disappears when you close this tab.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
