import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Check, LogOut, ShieldCheck, X } from 'lucide-react';
import type { AvailabilityStatus, UserPublicProfile } from '../types';
import { Avatar } from './Avatar';

interface ProfileModalProps {
  profile: UserPublicProfile;
  onClose: () => void;
  onSaveProfile: (updates: {
    displayName: string;
    bio: string;
    avatarUrl: string;
    status: AvailabilityStatus;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
}

const AVATAR_PRESETS = [
  { label: 'Initials', url: '' },
  { label: 'Sky Studio', url: '/src/assets/images/avatar_nova_1796925590634.jpg' },
  { label: 'Slate Studio', url: '/src/assets/images/avatar_marcus_1796925591310.jpg' },
  { label: 'Mist Studio', url: '/src/assets/images/avatar_elena_1796925591247.jpg' },
];

export function ProfileModal({
  profile,
  onClose,
  onSaveProfile,
  onSignOut,
}: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [status, setStatus] = useState<AvailabilityStatus>(profile.status);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = displayName.trim();
    if (!trimmed) {
      setError('Display name cannot be empty.');
      return;
    }
    setSaving(true);
    try {
      await onSaveProfile({
        displayName: trimmed,
        bio: bio.trim(),
        avatarUrl,
        status,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-sm"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md bg-white dark:bg-[#0D1726] border border-sky-100 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-sky-100 dark:border-slate-800 flex items-center justify-between">
          <h2
            id="profile-modal-title"
            className="font-display text-lg font-semibold text-slate-900 dark:text-white"
          >
            Your profile
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile dialog"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-sky-50 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="flex items-center gap-4">
            <Avatar
              name={displayName || profile.username}
              avatarUrl={avatarUrl}
              status={status}
              size="xl"
              showStatus
            />
            <div className="min-w-0 space-y-1">
              <div className="font-display font-semibold text-base text-slate-900 dark:text-white truncate">
                {displayName || profile.username}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                @{profile.username}
              </div>
              <div className="inline-flex items-center gap-1 text-xs text-sky-600 dark:text-sky-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>E2EE Identity Active</span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Avatar style
            </span>
            <div className="grid grid-cols-4 gap-2">
              {AVATAR_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setAvatarUrl(preset.url)}
                  className={`min-h-[40px] px-2 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap ${
                    avatarUrl === preset.url
                      ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                      : 'border-sky-100 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-sky-50/60 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-display-name"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Display name
            </label>
            <input
              id="profile-display-name"
              type="text"
              maxLength={64}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-sky-50/50 dark:bg-[#0F1B2E] border border-sky-200 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-bio"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Status note / Bio
            </label>
            <textarea
              id="profile-bio"
              rows={2}
              maxLength={240}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-sky-50/50 dark:bg-[#0F1B2E] border border-sky-200 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 resize-none focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-status"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Availability
            </label>
            <select
              id="profile-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as AvailabilityStatus)}
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-sky-50/50 dark:bg-[#0F1B2E] border border-sky-200 dark:border-slate-700/80 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
            >
              <option value="available">Available</option>
              <option value="busy">Busy</option>
              <option value="away">Away</option>
            </select>
          </div>

          {error && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <div className="pt-2 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[42px] px-3.5 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign out</span>
            </button>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-60 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              {savedNotice && <Check className="w-4 h-4" />}
              <span>{saving ? 'Saving...' : savedNotice ? 'Saved' : 'Save profile'}</span>
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
