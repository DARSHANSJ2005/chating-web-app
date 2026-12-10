import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Lock, Eye, EyeOff, Sun, Moon, ShieldCheck, ArrowRight } from 'lucide-react';
import type { ThemeMode } from '../types';
import { validatePassword, validateUsername } from '../utils/messageLifecycle';

interface AuthScreenProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onRegister: (params: { username: string; password: string; displayName: string }) => Promise<void>;
  onLogin: (params: { username: string; password: string }) => Promise<void>;
  onGoogleLogin: () => Promise<void>;
}

export function AuthScreen({
  theme,
  onToggleTheme,
  onRegister,
  onLogin,
  onGoogleLogin,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const uErr = validateUsername(username);
    if (uErr) {
      setError(uErr);
      return;
    }

    const pErr = validatePassword(password);
    if (pErr) {
      setError(pErr);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'register') {
        await onRegister({
          username: username.trim(),
          password,
          displayName: displayName.trim() || username.trim(),
        });
      } else {
        await onLogin({
          username: username.trim(),
          password,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogle() {
    setError(null);
    setSubmitting(true);
    try {
      await onGoogleLogin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F4F9FF] dark:bg-[#070D17] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      <div className="relative lg:w-1/2 xl:w-[54%] min-h-[260px] lg:min-h-screen overflow-hidden bg-gradient-to-br from-sky-100 via-white to-sky-200 dark:from-[#0B1728] dark:via-[#0E1E33] dark:to-[#07101C]">
        <img
          src="/src/assets/images/auth_sky_backdrop_1796925591246.jpg"
          alt="Serene frosted sky-blue architectural space"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-85 dark:opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-sky-950/75 via-sky-900/25 to-white/15 dark:from-[#070D17]/95 dark:via-[#070D17]/60 dark:to-transparent" />

        <div className="relative z-10 h-full flex flex-col justify-between p-6 sm:p-10 lg:p-14">
          <div className="flex items-center justify-between">
            <span className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Cirrus
            </span>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-sky-200/70 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-lg space-y-5 pt-12 lg:pt-0 text-white"
          >
            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight tracking-tight [text-wrap:balance]">
              Private messaging that seals itself.
            </h1>
            <p className="text-sm sm:text-base text-sky-50/90 leading-relaxed max-w-md">
              End-to-end encrypted conversations with automatic 1-minute temporary sealing. Press and hold any sealed bubble whenever you need to read the original message.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs sm:text-sm text-sky-100/90">
              <span>ECDH + AES-256-GCM</span>
              <span aria-hidden="true">·</span>
              <span>Auto-seals in 60s</span>
              <span aria-hidden="true">·</span>
              <span>Hold to reveal</span>
            </div>
          </motion.div>
        </div>
      </div>

      <div className="flex-1 flex flex-col justify-between p-6 sm:p-10 lg:p-14 bg-white dark:bg-[#0B1422] border-t lg:border-t-0 lg:border-l border-sky-100 dark:border-slate-800/80">
        <div className="hidden lg:flex justify-end">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="min-h-[40px] px-3.5 rounded-xl border border-sky-200 dark:border-slate-700/80 bg-sky-50/60 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 hover:bg-sky-100/80 dark:hover:bg-slate-800 text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-4 h-4 text-sky-400" />
                <span>Light mode</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-sky-600" />
                <span>Dark mode</span>
              </>
            )}
          </button>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-md mx-auto my-auto py-4 space-y-6"
        >
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-[-0.01em]">
              {mode === 'login' ? 'Sign in to Cirrus' : 'Create your account'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {mode === 'login'
                ? 'Enter your username and password to unlock your encrypted inbox.'
                : 'Choose your own username and password. Your encryption keys are generated locally.'}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 p-1 rounded-xl bg-sky-50 dark:bg-slate-900 border border-sky-100 dark:border-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#132136] text-sky-700 dark:text-sky-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#132136] text-sky-700 dark:text-sky-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="auth-username"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Username
              </label>
              <input
                id="auth-username"
                name="username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. alex_sky"
                required
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-sky-50/50 dark:bg-[#0F1B2E] border border-sky-200 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
              />
            </div>

            {mode === 'register' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-display-name"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Display name
                </label>
                <input
                  id="auth-display-name"
                  name="displayName"
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How contacts see your name"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-sky-50/50 dark:bg-[#0F1B2E] border border-sky-200 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  required
                  className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-sky-50/50 dark:bg-[#0F1B2E] border border-sky-200 dark:border-slate-700/80 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 text-sm"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-60 text-white font-medium text-sm inline-flex items-center justify-center gap-2 transition-colors shadow-sm shadow-sky-500/20"
            >
              <Lock className="w-4 h-4" />
              <span>
                {submitting
                  ? mode === 'login'
                    ? 'Unlocking...'
                    : 'Generating keys...'
                  : mode === 'login'
                    ? 'Sign in'
                    : 'Create encrypted account'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-sky-100 dark:border-slate-800" />
            <span className="px-3 text-xs text-slate-500 dark:text-slate-400">or</span>
            <div className="flex-grow border-t border-sky-100 dark:border-slate-800" />
          </div>

          <button
            type="button"
            onClick={handleGoogle}
            disabled={submitting}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-sky-200 dark:border-slate-700/80 bg-white dark:bg-[#0F1B2E] hover:bg-sky-50/70 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-200 text-sm font-medium inline-flex items-center justify-center gap-2.5 transition-colors"
          >
            <ShieldCheck className="w-4 h-4 text-sky-500" />
            <span>Continue with Google (Firebase Cloud)</span>
          </button>
        </motion.div>

        <p className="text-xs text-slate-500 dark:text-slate-500 text-center lg:text-left">
          Messages auto-encrypt 60 seconds after delivery. Press and hold to reveal temporarily.
        </p>
      </div>
    </div>
  );
}
