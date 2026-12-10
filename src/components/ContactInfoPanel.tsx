import { Bell, BellOff, Clock, Lock, ShieldCheck, X } from 'lucide-react';
import type { UserPublicProfile } from '../types';
import { Avatar } from './Avatar';

interface ContactInfoPanelProps {
  peer: UserPublicProfile;
  safetyFingerprint: string;
  isMuted: boolean;
  onToggleMute: () => void;
  onClose: () => void;
}

export function ContactInfoPanel({
  peer,
  safetyFingerprint,
  isMuted,
  onToggleMute,
  onClose,
}: ContactInfoPanelProps) {
  return (
    <aside
      aria-label="Contact details and encryption verification"
      className="fixed inset-y-0 right-0 z-30 w-full max-w-xs lg:static lg:w-80 bg-white dark:bg-[#0B1422] border-l border-sky-100 dark:border-slate-800/90 flex flex-col h-full shrink-0"
    >
      <div className="px-5 py-4 border-b border-sky-100 dark:border-slate-800/90 flex items-center justify-between">
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          Chat details
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close chat details"
          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-sky-50 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <Avatar
            name={peer.displayName}
            avatarUrl={peer.avatarUrl}
            status={peer.status}
            size="xl"
            showStatus
          />
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              {peer.displayName}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              @{peer.username} · <span className="capitalize">{peer.status}</span>
            </p>
          </div>
          {peer.bio && (
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {peer.bio}
            </p>
          )}
        </div>

        <div className="pt-4 border-t border-sky-100 dark:border-slate-800/80 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <ShieldCheck className="w-4 h-4 text-sky-500" />
            <span>End-to-end encryption</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Messages are encrypted on your device using ECDH P-256 key exchange and AES-256-GCM before leaving your browser.
          </p>
          <div className="p-3 rounded-xl bg-sky-50/80 dark:bg-[#0F1B2E] border border-sky-100 dark:border-slate-800 space-y-1">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Shared safety fingerprint
            </div>
            <div className="font-mono text-xs font-medium text-sky-700 dark:text-sky-300 tabular-nums">
              {safetyFingerprint}
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-sky-100 dark:border-slate-800/80 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <Clock className="w-4 h-4 text-sky-500" />
            <span>1-minute temporary seal</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Every sent or received message stays readable for 60 seconds, then automatically seals into masked ciphertext. Press and hold any sealed bubble to temporarily reveal the original text.
          </p>
        </div>

        <div className="pt-4 border-t border-sky-100 dark:border-slate-800/80">
          <button
            type="button"
            onClick={onToggleMute}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-sky-200 dark:border-slate-700/80 hover:bg-sky-50 dark:hover:bg-slate-800/60 flex items-center justify-between text-sm font-medium text-slate-800 dark:text-slate-200 transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              {isMuted ? (
                <BellOff className="w-4 h-4 text-slate-400" />
              ) : (
                <Bell className="w-4 h-4 text-sky-500" />
              )}
              <span>{isMuted ? 'Notifications muted' : 'Notifications active'}</span>
            </span>
            <Lock className="w-3.5 h-3.5 text-slate-400" />
          </button>
        </div>
      </div>
    </aside>
  );
}
