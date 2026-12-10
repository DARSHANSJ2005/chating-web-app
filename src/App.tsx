import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import {
  connectServerEventStream,
  ensureChatExists,
  fetchServerChats,
  fetchServerDirectory,
  fetchServerMessages,
  fetchServerNotifications,
  loadFirebaseSession,
  loginWithUsernamePassword,
  logoutSession,
  markAllNotificationsRead,
  registerWithUsernamePassword,
  restoreServerSession,
  sendEncryptedMessage,
  signInWithGoogleFirebase,
  subscribeFirebaseChats,
  subscribeFirebaseMessages,
  subscribeFirebaseNotifications,
  subscribeFirebaseUsers,
  updateUserProfile,
  updateUserSettings,
  type AuthSession,
} from './services/chatBackend';
import {
  computeSafetyFingerprint,
  deriveSharedSecretKey,
  encryptMessageText,
} from './utils/crypto';
import {
  getBrowserNotificationPermission,
  playNotificationChime,
  requestBrowserNotificationPermission,
  showBrowserNotification,
  type BrowserNotificationPermission,
} from './utils/notifications';
import type {
  AvailabilityStatus,
  ChatRecord,
  EncryptedMessageRecord,
  NotificationPrefs,
  NotificationRecord,
  ThemeMode,
  UserPublicProfile,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { ChatSidebar } from './components/ChatSidebar';
import { ChatThread } from './components/ChatThread';
import { ContactInfoPanel } from './components/ContactInfoPanel';
import { ProfileModal } from './components/ProfileModal';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { ToastStack, type ToastItem } from './components/ToastStack';

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  const saved = window.localStorage.getItem('cirrus-theme');
  if (saved === 'dark' || saved === 'light') return saved;
  return 'light';
}

function CirrusWorkspace() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<AuthSession | null>(null);

  const [users, setUsers] = useState<UserPublicProfile[]>([]);
  const [chats, setChats] = useState<ChatRecord[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messagesByChat, setMessagesByChat] = useState<Record<string, EncryptedMessageRecord[]>>({});
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadByChat, setUnreadByChat] = useState<Record<string, number>>({});
  const [mutedChatIds, setMutedChatIds] = useState<Record<string, boolean>>({});
  const [typingByChat, setTypingByChat] = useState<Record<string, boolean>>({});

  const [sharedKey, setSharedKey] = useState<CryptoKey | null>(null);
  const [safetyFingerprint, setSafetyFingerprint] = useState('---- · ---- · ---- · ----');

  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [showInfoPanel, setShowInfoPanel] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showNotificationsDrawer, setShowNotificationsDrawer] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [browserPermission, setBrowserPermission] = useState<BrowserNotificationPermission>(() =>
    getBrowserNotificationPermission()
  );

  const activeChatIdRef = useRef(activeChatId);
  activeChatIdRef.current = activeChatId;
  const mutedChatIdsRef = useRef(mutedChatIds);
  mutedChatIdsRef.current = mutedChatIds;
  const sessionRef = useRef(session);
  sessionRef.current = session;

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem('cirrus-theme', theme);
  }, [theme]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  useEffect(() => {
    if (!session) {
      document.title = 'Cirrus — Private Encrypted Messaging';
      return;
    }
    const totalUnread =
      unreadNotificationsCount +
      Object.values(unreadByChat).reduce((acc, count) => acc + count, 0);
    document.title = totalUnread > 0 ? `(${totalUnread}) Cirrus` : 'Cirrus';
  }, [session, unreadNotificationsCount, unreadByChat]);

  useEffect(() => {
    let settled = false;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const fbSession = await loadFirebaseSession(fbUser.uid);
          setSession(fbSession);
          setTheme(fbSession.settings.theme);
        } catch (err) {
          console.error('Failed to restore Firebase session:', err);
        } finally {
          settled = true;
          setBooting(false);
        }
      } else {
        if (!settled) {
          const srvSession = await restoreServerSession();
          if (srvSession) {
            setSession(srvSession);
            setTheme(srvSession.settings.theme);
          }
          settled = true;
          setBooting(false);
        }
      }
    });
    return () => unsub();
  }, []);

  const triggerIncomingAlert = useCallback(
    (notif: NotificationRecord) => {
      const currentSession = sessionRef.current;
      if (!currentSession) return;
      if (mutedChatIdsRef.current[notif.chatId]) return;

      const prefs = currentSession.settings;
      if (prefs.notifySound) {
        playNotificationChime();
      }

      const previewBody = prefs.notifyPreview ? notif.summary : 'New encrypted message';

      if (prefs.notifyBrowser && document.hidden) {
        showBrowserNotification(notif.senderName, previewBody, () => {
          setActiveChatId(notif.chatId);
          setMobileShowThread(true);
        });
      }

      if (notif.chatId !== activeChatIdRef.current) {
        const toastId = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        setToasts((prev) => [
          {
            id: toastId,
            senderName: notif.senderName,
            summary: previewBody,
            chatId: notif.chatId,
          },
          ...prev.slice(0, 2),
        ]);
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== toastId));
        }, 5000);
      }
    },
    []
  );

  // Sync directory, chats, notifications, and live events
  useEffect(() => {
    if (!session) return;

    if (session.transport === 'firebase') {
      const unsubUsers = subscribeFirebaseUsers((list) => setUsers(list));
      const unsubChats = subscribeFirebaseChats(session.profile.uid, (list) => {
        setChats(list);
        if (!activeChatIdRef.current && list.length > 0) {
          setActiveChatId(list[0].chatId);
        }
      });
      let initialSnapshot = true;
      const seenNotifIds = new Set<string>();
      const unsubNotifs = subscribeFirebaseNotifications(session.profile.uid, (list) => {
        setNotifications(list);
        if (initialSnapshot) {
          for (const n of list) seenNotifIds.add(n.id);
          initialSnapshot = false;
          return;
        }
        for (const n of list) {
          if (!seenNotifIds.has(n.id)) {
            seenNotifIds.add(n.id);
            if (!n.read && n.senderId !== session.profile.uid) {
              triggerIncomingAlert(n);
            }
          }
        }
      });
      return () => {
        unsubUsers();
        unsubChats();
        unsubNotifs();
      };
    }

    let cancelled = false;
    async function loadInitialServerState() {
      if (!session) return;
      const [dirUsers, srvChats, srvNotifs] = await Promise.all([
        fetchServerDirectory(session.token),
        fetchServerChats(session.token),
        fetchServerNotifications(session.token),
      ]);
      if (cancelled) return;
      setUsers(dirUsers);
      setChats(srvChats);
      setNotifications(srvNotifs);
      if (srvChats.length > 0 && !activeChatIdRef.current) {
        setActiveChatId(srvChats[0].chatId);
      }
    }
    void loadInitialServerState();

    const closeStream = connectServerEventStream(session.token, {
      onMessage: ({ chatId, message }) => {
        setMessagesByChat((prev) => {
          const existing = prev[chatId] || [];
          if (existing.some((m) => m.id === message.id)) return prev;
          return { ...prev, [chatId]: [...existing, message] };
        });

        setChats((prev) => {
          const idx = prev.findIndex((c) => c.chatId === chatId);
          if (idx === -1) {
            void fetchServerChats(session.token).then((fresh) => setChats(fresh));
            return prev;
          }
          const updated = [...prev];
          updated[idx] = {
            ...updated[idx],
            lastMessageCipher: message.ciphertext,
            lastMessageIv: message.iv,
            lastSenderId: message.senderId,
            updatedAt: message.createdAt,
          };
          updated.sort((a, b) => b.updatedAt - a.updatedAt);
          return updated;
        });

        if (message.senderId !== session.profile.uid && chatId !== activeChatIdRef.current) {
          setUnreadByChat((prev) => ({
            ...prev,
            [chatId]: (prev[chatId] || 0) + 1,
          }));
        }
      },
      onTyping: ({ chatId, senderId, isTyping }) => {
        if (senderId === session.profile.uid) return;
        setTypingByChat((prev) => ({ ...prev, [chatId]: isTyping }));
      },
      onNotification: (notif) => {
        setNotifications((prev) => [notif, ...prev.filter((n) => n.id !== notif.id)]);
        triggerIncomingAlert(notif);
      },
    });

    return () => {
      cancelled = true;
      closeStream();
    };
  }, [session, triggerIncomingAlert]);

  // Load or subscribe to messages of the active chat
  useEffect(() => {
    if (!session || !activeChatId) return;

    if (session.transport === 'firebase') {
      return subscribeFirebaseMessages(activeChatId, (msgs) => {
        setMessagesByChat((prev) => ({ ...prev, [activeChatId]: msgs }));
      });
    }

    let cancelled = false;
    void fetchServerMessages(activeChatId, session.token).then((msgs) => {
      if (!cancelled) {
        setMessagesByChat((prev) => ({ ...prev, [activeChatId]: msgs }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [session, activeChatId]);

  const activeChat = useMemo(
    () => chats.find((c) => c.chatId === activeChatId) || null,
    [chats, activeChatId]
  );

  const activePeer = useMemo(() => {
    if (!activeChat || !session) return null;
    const peerUid = activeChat.participantIds.find((id) => id !== session.profile.uid);
    return users.find((u) => u.uid === peerUid) || null;
  }, [activeChat, session, users]);

  // Derive shared AES-256-GCM key whenever active peer changes
  useEffect(() => {
    let active = true;
    async function deriveKeys() {
      if (!session || !activePeer) {
        setSharedKey(null);
        setSafetyFingerprint('---- · ---- · ---- · ----');
        return;
      }
      try {
        const [derived, fp] = await Promise.all([
          deriveSharedSecretKey(session.privateKeyJwk, activePeer.publicKeyJwk),
          computeSafetyFingerprint(session.profile.publicKeyJwk, activePeer.publicKeyJwk),
        ]);
        if (active) {
          setSharedKey(derived);
          setSafetyFingerprint(fp);
        }
      } catch {
        if (active) {
          setSharedKey(null);
        }
      }
    }
    void deriveKeys();
    return () => {
      active = false;
    };
  }, [session, activePeer]);

  async function handleToggleTheme() {
    const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    if (session) {
      try {
        const updated = await updateUserSettings(session, { theme: nextTheme });
        setSession((prev) => (prev ? { ...prev, settings: updated } : prev));
      } catch {
        // Local theme already applied
      }
    }
  }

  async function handleRegister(params: {
    username: string;
    password: string;
    displayName: string;
  }) {
    const newSession = await registerWithUsernamePassword(params);
    setSession(newSession);
    setTheme(newSession.settings.theme);
  }

  async function handleLogin(params: { username: string; password: string }) {
    const loggedIn = await loginWithUsernamePassword(params);
    setSession(loggedIn);
    setTheme(loggedIn.settings.theme);
  }

  async function handleGoogleLogin() {
    const fbSession = await signInWithGoogleFirebase();
    setSession(fbSession);
    setTheme(fbSession.settings.theme);
  }

  async function handleSignOut() {
    if (!session) return;
    await logoutSession(session.transport);
    setSession(null);
    setChats([]);
    setUsers([]);
    setMessagesByChat({});
    setNotifications([]);
    setActiveChatId(null);
    setShowProfileModal(false);
    setShowNotificationsDrawer(false);
    setShowInfoPanel(false);
  }

  function handleSelectChat(chatId: string) {
    setActiveChatId(chatId);
    setMobileShowThread(true);
    setUnreadByChat((prev) => {
      if (!prev[chatId]) return prev;
      const copy = { ...prev };
      delete copy[chatId];
      return copy;
    });
  }

  async function handleStartChatWithUser(peerUid: string) {
    if (!session) return;
    const chat = await ensureChatExists(session, peerUid);
    setChats((prev) => {
      if (prev.some((c) => c.chatId === chat.chatId)) return prev;
      return [chat, ...prev];
    });
    handleSelectChat(chat.chatId);
  }

  async function handleSendMessage(plaintext: string) {
    if (!session || !activeChat || !activePeer || !sharedKey) return;
    const { ciphertext, iv } = await encryptMessageText(plaintext, sharedKey);
    const created = await sendEncryptedMessage({
      session,
      chatId: activeChat.chatId,
      peerUid: activePeer.uid,
      ciphertext,
      iv,
      autoEncryptAfterSec: 60,
    });

    if (created) {
      setMessagesByChat((prev) => {
        const list = prev[activeChat.chatId] || [];
        if (list.some((m) => m.id === created.id)) return prev;
        return { ...prev, [activeChat.chatId]: [...list, created] };
      });
    }
  }

  async function handleSaveProfile(updates: {
    displayName: string;
    bio: string;
    avatarUrl: string;
    status: AvailabilityStatus;
  }) {
    if (!session) return;
    const updatedProfile = await updateUserProfile(session, updates);
    setSession((prev) => (prev ? { ...prev, profile: updatedProfile } : prev));
    setUsers((prev) =>
      prev.map((u) => (u.uid === updatedProfile.uid ? updatedProfile : u))
    );
  }

  async function handleUpdateNotificationPrefs(updates: Partial<NotificationPrefs>) {
    if (!session) return;
    const updatedSettings = await updateUserSettings(session, updates);
    setSession((prev) => (prev ? { ...prev, settings: updatedSettings } : prev));
  }

  async function handleRequestBrowserPermission() {
    const result = await requestBrowserNotificationPermission();
    setBrowserPermission(result);
    if (result === 'granted') {
      await handleUpdateNotificationPrefs({ notifyBrowser: true });
    }
  }

  async function handleMarkAllRead() {
    if (!session) return;
    const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
    if (unreadIds.length === 0) return;
    const res = await markAllNotificationsRead(session, unreadIds);
    if (res) {
      setNotifications(res);
    } else {
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    }
  }

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F9FF] dark:bg-[#070D17] text-slate-700 dark:text-slate-300">
        <div className="text-center space-y-2">
          <div className="font-display text-xl font-bold text-sky-600 dark:text-sky-400">
            Cirrus
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Restoring encrypted workspace...
          </p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <AuthScreen
        theme={theme}
        onToggleTheme={() => void handleToggleTheme()}
        onRegister={handleRegister}
        onLogin={handleLogin}
        onGoogleLogin={handleGoogleLogin}
      />
    );
  }

  const activeMessages = activeChat ? messagesByChat[activeChat.chatId] || [] : [];
  const isActiveMuted = activeChat ? Boolean(mutedChatIds[activeChat.chatId]) : false;

  return (
    <div className="h-screen w-full overflow-hidden flex bg-[#F4F9FF] dark:bg-[#070D17] text-slate-900 dark:text-slate-100">
      <div className={`${mobileShowThread ? 'hidden lg:flex' : 'flex'} w-full lg:w-auto h-full`}>
        <ChatSidebar
          currentUser={session.profile}
          users={users}
          chats={chats}
          activeChatId={activeChatId}
          unreadNotifications={unreadNotificationsCount}
          unreadByChat={unreadByChat}
          theme={theme}
          onSelectChat={handleSelectChat}
          onStartChatWithUser={(uid) => void handleStartChatWithUser(uid)}
          onOpenProfile={() => setShowProfileModal(true)}
          onOpenNotifications={() => setShowNotificationsDrawer(true)}
          onToggleTheme={() => void handleToggleTheme()}
        />
      </div>

      <div
        className={`${
          mobileShowThread ? 'flex' : 'hidden lg:flex'
        } flex-1 h-full min-w-0 relative`}
      >
        <ChatThread
          currentUser={session.profile}
          peer={activePeer}
          messages={activeMessages}
          sharedKey={sharedKey}
          safetyFingerprint={safetyFingerprint}
          isPeerTyping={activeChat ? Boolean(typingByChat[activeChat.chatId]) : false}
          isMuted={isActiveMuted}
          showInfoPanel={showInfoPanel}
          onBackToList={() => setMobileShowThread(false)}
          onToggleMute={() => {
            if (!activeChat) return;
            setMutedChatIds((prev) => ({
              ...prev,
              [activeChat.chatId]: !prev[activeChat.chatId],
            }));
          }}
          onToggleInfoPanel={() => setShowInfoPanel((prev) => !prev)}
          onSendMessage={handleSendMessage}
        />

        {showInfoPanel && activePeer && (
          <ContactInfoPanel
            peer={activePeer}
            safetyFingerprint={safetyFingerprint}
            isMuted={isActiveMuted}
            onToggleMute={() => {
              if (!activeChat) return;
              setMutedChatIds((prev) => ({
                ...prev,
                [activeChat.chatId]: !prev[activeChat.chatId],
              }));
            }}
            onClose={() => setShowInfoPanel(false)}
          />
        )}
      </div>

      <ToastStack
        toasts={toasts}
        onSelect={(chatId, toastId) => {
          handleSelectChat(chatId);
          setToasts((prev) => prev.filter((t) => t.id !== toastId));
        }}
        onDismiss={(toastId) =>
          setToasts((prev) => prev.filter((t) => t.id !== toastId))
        }
      />

      {showProfileModal && (
        <ProfileModal
          profile={session.profile}
          onClose={() => setShowProfileModal(false)}
          onSaveProfile={handleSaveProfile}
          onSignOut={handleSignOut}
        />
      )}

      {showNotificationsDrawer && (
        <NotificationsDrawer
          notifications={notifications}
          prefs={{
            notifyBrowser: session.settings.notifyBrowser,
            notifySound: session.settings.notifySound,
            notifyPreview: session.settings.notifyPreview,
          }}
          browserPermission={browserPermission}
          onClose={() => setShowNotificationsDrawer(false)}
          onMarkAllRead={handleMarkAllRead}
          onSelectNotification={(notif) => {
            if (notif.chatId) handleSelectChat(notif.chatId);
            setShowNotificationsDrawer(false);
          }}
          onUpdatePrefs={handleUpdateNotificationPrefs}
          onRequestBrowserPermission={handleRequestBrowserPermission}
          onTestSound={playNotificationChime}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CirrusWorkspace />
    </ErrorBoundary>
  );
}
