import { motion } from 'motion/react';
import { Bell, CheckCheck, ShieldCheck, Volume2, X } from 'lucide-react';
import type { NotificationPrefs, NotificationRecord } from '../types';
import { formatRelativeTime } from '../utils/messageLifecycle';
import type { BrowserNotificationPermission } from '../utils/notifications';

interface NotificationsDrawerProps {
  notifications: NotificationRecord[];
  prefs: NotificationPrefs;
  browserPermission: BrowserNotificationPermission;
  onClose: () => void;
  onMarkAllRead: () => Promise<void>;
  onSelectNotification: (notif: NotificationRecord) => void;
  onUpdatePrefs: (updates: Partial<NotificationPrefs>) => Promise<void>;
  onRequestBrowserPermission: () => Promise<void>;
  onTestSound: () => void;
}

export function NotificationsDrawer({
  notifications,
  prefs,
  browserPermission,
  onClose,
  onMarkAllRead,
  onSelectNotification,
  onUpdatePrefs,
  onRequestBrowserPermission,
  onTestSound,
}: NotificationsDrawerProps) {
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="notifications-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-sm"
    >
      <motion.div
        initial={{ opacity: 0, x: 24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-md h-full bg-white dark:bg-[#0B1422] border-l border-sky-100 dark:border-slate-800 flex flex-col shadow-2xl"
      >
        <div className="px-5 py-4 border-b border-sky-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div>
            <h2
              id="notifications-drawer-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-white"
            >
              Notifications
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {unreadCount} unread · Real-time alerts & preferences
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-sky-50 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 border-b border-sky-100 dark:border-slate-800/80 space-y-3 bg-sky-50/40 dark:bg-[#0D1726]">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Notification channels
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Desktop & browser alerts
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {browserPermission === 'granted'
                  ? 'System notifications active'
                  : browserPermission === 'denied'
                    ? 'Blocked in browser settings'
                    : browserPermission === 'unsupported'
                      ? 'Unavailable in this browser'
                      : 'Receive alerts when tab is in background'}
              </div>
            </div>
            {browserPermission === 'granted' ? (
              <button
                type="button"
                role="switch"
                aria-checked={prefs.notifyBrowser}
                aria-label="Toggle desktop notifications"
                onClick={() => void onUpdatePrefs({ notifyBrowser: !prefs.notifyBrowser })}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                  prefs.notifyBrowser ? 'bg-sky-500' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                    prefs.notifyBrowser ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            ) : (
              <button
                type="button"
                disabled={browserPermission === 'denied' || browserPermission === 'unsupported'}
                onClick={() => void onRequestBrowserPermission()}
                className="min-h-[36px] px-3 rounded-lg bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap shrink-0"
              >
                Enable
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Sound chime
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Play subtle tone on new incoming messages
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onTestSound}
                aria-label="Test notification sound"
                title="Test chime"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-sky-200 dark:border-slate-700 text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-slate-800"
              >
                <Volume2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.notifySound}
                aria-label="Toggle notification sound chime"
                onClick={() => void onUpdatePrefs({ notifySound: !prefs.notifySound })}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                  prefs.notifySound ? 'bg-sky-500' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                    prefs.notifySound ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Hide message text in alerts
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Show sender name only for extra lockscreen privacy
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={!prefs.notifyPreview}
              aria-label="Toggle private notification preview"
              onClick={() => void onUpdatePrefs({ notifyPreview: !prefs.notifyPreview })}
              className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                !prefs.notifyPreview ? 'bg-sky-500' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                  !prefs.notifyPreview ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="px-5 py-3 border-b border-sky-100 dark:border-slate-800/80 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            Recent activity
          </span>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void onMarkAllRead()}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-sky-50 dark:divide-slate-800/60">
          {notifications.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              You are all caught up.
            </div>
          ) : (
            notifications.map((notif) => (
              <button
                key={notif.id}
                type="button"
                onClick={() => onSelectNotification(notif)}
                className={`w-full px-5 py-3.5 text-left flex items-start gap-3 hover:bg-sky-50/70 dark:hover:bg-slate-800/40 transition-colors ${
                  !notif.read ? 'bg-sky-50/50 dark:bg-sky-950/20' : ''
                }`}
              >
                <div className="mt-0.5 w-8 h-8 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  {notif.kind === 'security' ? (
                    <ShieldCheck className="w-4 h-4" />
                  ) : (
                    <Bell className="w-4 h-4" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {notif.senderName}
                    </span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                      {formatRelativeTime(notif.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
                    {notif.summary}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </motion.div>
    </div>
  );
}
