import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  addDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  writeBatch,
  type Unsubscribe,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  generateIdentityKeyPair,
  wrapPrivateKeyWithPassphrase,
  unwrapPrivateKeyWithPassphrase,
} from '../utils/crypto';
import { loadPrivateKey, savePrivateKey } from '../utils/keyStore';
import {
  getDeterministicChatId,
  normalizeUsername,
  usernameToFirebaseEmail,
} from '../utils/messageLifecycle';
import type {
  AuthTransport,
  AvailabilityStatus,
  ChatRecord,
  EncryptedMessageRecord,
  NotificationPrefs,
  NotificationRecord,
  ThemeMode,
  UserPrivateSettings,
  UserPublicProfile,
} from '../types';

export interface AuthSession {
  transport: AuthTransport;
  token?: string;
  profile: UserPublicProfile;
  settings: UserPrivateSettings;
  privateKeyJwk: string;
}

function toMillis(val: unknown): number {
  if (typeof val === 'number') return val;
  if (val && typeof val === 'object' && 'toMillis' in val) {
    return (val as Timestamp).toMillis();
  }
  return Date.now();
}

async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string } = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  headers.set('X-Requested-With', 'CirrusClient');
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

type BackendMode = 'express' | 'firebase';
let cachedBackendModePromise: Promise<BackendMode> | null = null;

export async function detectBackendMode(): Promise<BackendMode> {
  if (!cachedBackendModePromise) {
    cachedBackendModePromise = (async () => {
      try {
        const res = await fetch('/api/health', { credentials: 'include' });
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          return 'firebase';
        }
        const body = (await res.json()) as { mode?: string };
        return body.mode === 'express' ? 'express' : 'firebase';
      } catch {
        return 'firebase';
      }
    })();
  }
  return cachedBackendModePromise;
}

function mapFirebaseAuthError(err: unknown): Error {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return new Error(
        'Enable Email/Password sign-in in Firebase Console (Authentication → Sign-in method → Email/Password) to create username/password accounts on this host, or use Continue with Google below.'
      );
    case 'auth/email-already-in-use':
      return new Error('That username is already registered. Try signing in instead.');
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return new Error('Invalid username or password.');
    case 'auth/weak-password':
      return new Error('Password must be at least 6 characters long.');
    case 'auth/too-many-requests':
      return new Error('Too many sign-in attempts. Please wait a moment and try again.');
    case 'auth/unauthorized-domain':
      return new Error(
        `Add "${typeof window !== 'undefined' ? window.location.hostname : 'this domain'}" under Firebase Console → Authentication → Settings → Authorized domains.`
      );
    case 'auth/popup-closed-by-user':
      return new Error('Sign-in window was closed before completing authentication.');
    default:
      return err instanceof Error ? err : new Error('Authentication failed.');
  }
}

export async function registerWithUsernamePassword(params: {
  username: string;
  password: string;
  displayName?: string;
  preferFirebase?: boolean;
}): Promise<AuthSession> {
  const keys = await generateIdentityKeyPair();
  const wrappedPrivateKey = await wrapPrivateKeyWithPassphrase(
    keys.privateKeyJwk,
    params.password
  );

  const backendMode = params.preferFirebase ? 'firebase' : await detectBackendMode();

  if (backendMode === 'firebase') {
    try {
      const email = usernameToFirebaseEmail(params.username);
      const cred = await createUserWithEmailAndPassword(auth, email, params.password);
      const uid = cred.user.uid;
      const cleanName = normalizeUsername(params.username);
      const profile: UserPublicProfile = {
        uid,
        username: cleanName,
        displayName: params.displayName?.trim() || cleanName,
        bio: 'End-to-end encrypted on Cirrus',
        avatarUrl: '',
        status: 'available',
        publicKeyJwk: keys.publicKeyJwk,
        discoverable: true,
        updatedAt: Date.now(),
      };
      const settings: UserPrivateSettings = {
        uid,
        theme: 'light',
        notifyBrowser: false,
        notifySound: true,
        notifyPreview: true,
        wrappedPrivateKey,
      };
      await savePrivateKey(uid, keys.privateKeyJwk);
      await bootstrapFirebaseUser(profile, settings, email);
      return {
        transport: 'firebase',
        profile,
        settings,
        privateKeyJwk: keys.privateKeyJwk,
      };
    } catch (err) {
      throw mapFirebaseAuthError(err);
    }
  }

  const data = await apiFetch<{
    token: string;
    profile: UserPublicProfile;
    settings: UserPrivateSettings;
  }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username: params.username,
      password: params.password,
      displayName: params.displayName,
      publicKeyJwk: keys.publicKeyJwk,
      wrappedPrivateKey,
    }),
  });

  await savePrivateKey(data.profile.uid, keys.privateKeyJwk);

  return {
    transport: 'server',
    token: data.token,
    profile: data.profile,
    settings: data.settings,
    privateKeyJwk: keys.privateKeyJwk,
  };
}

export async function loginWithUsernamePassword(params: {
  username: string;
  password: string;
  preferFirebase?: boolean;
}): Promise<AuthSession> {
  const backendMode = params.preferFirebase ? 'firebase' : await detectBackendMode();

  if (backendMode === 'firebase') {
    try {
      const email = usernameToFirebaseEmail(params.username);
      const cred = await signInWithEmailAndPassword(auth, email, params.password);
      return await loadFirebaseSession(cred.user.uid, params.password);
    } catch (err) {
      throw mapFirebaseAuthError(err);
    }
  }

  const data = await apiFetch<{
    token: string;
    profile: UserPublicProfile;
    settings: UserPrivateSettings;
  }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      username: params.username,
      password: params.password,
    }),
  });

  let privateKeyJwk = await loadPrivateKey(data.profile.uid);
  if (!privateKeyJwk && data.settings.wrappedPrivateKey) {
    try {
      privateKeyJwk = await unwrapPrivateKeyWithPassphrase(
        data.settings.wrappedPrivateKey,
        params.password
      );
      await savePrivateKey(data.profile.uid, privateKeyJwk);
    } catch {
      privateKeyJwk = null;
    }
  }

  if (!privateKeyJwk) {
    const newKeys = await generateIdentityKeyPair();
    const wrapped = await wrapPrivateKeyWithPassphrase(newKeys.privateKeyJwk, params.password);
    privateKeyJwk = newKeys.privateKeyJwk;
    await savePrivateKey(data.profile.uid, privateKeyJwk);
    await apiFetch('/api/profile', {
      method: 'PATCH',
      token: data.token,
      body: JSON.stringify({
        publicKeyJwk: newKeys.publicKeyJwk,
        wrappedPrivateKey: wrapped,
      }),
    });
    data.profile.publicKeyJwk = newKeys.publicKeyJwk;
  }

  return {
    transport: 'server',
    token: data.token,
    profile: data.profile,
    settings: data.settings,
    privateKeyJwk,
  };
}

async function bootstrapFirebaseUser(
  profile: UserPublicProfile,
  settings: UserPrivateSettings,
  email: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'usernames', profile.username), {
      uid: profile.uid,
      username: profile.username,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'usersPublic', profile.uid), {
      ...profile,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'usersPrivate', profile.uid), {
      uid: profile.uid,
      email,
      wrappedPrivateKey: settings.wrappedPrivateKey || '',
      theme: settings.theme,
      notifyBrowser: settings.notifyBrowser,
      notifySound: settings.notifySound,
      notifyPreview: settings.notifyPreview,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `usersPublic/${profile.uid}`);
  }
}

export async function loadFirebaseSession(
  uid: string,
  passphraseForUnwrap?: string
): Promise<AuthSession> {
  const pubPath = `usersPublic/${uid}`;
  const privPath = `usersPrivate/${uid}`;

  let pubSnap;
  let privSnap;
  try {
    pubSnap = await getDoc(doc(db, 'usersPublic', uid));
    privSnap = await getDoc(doc(db, 'usersPrivate', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, pubPath);
  }

  if (!pubSnap.exists() || !privSnap.exists()) {
    const fbUser = auth.currentUser;
    const rawBase = (fbUser?.email?.split('@')[0] || fbUser?.displayName || `user_${uid.slice(0, 6)}`)
      .toLowerCase()
      .replace(/[^a-z0-9_.]/g, '_')
      .slice(0, 20);
    const username = `${rawBase.length >= 3 ? rawBase : 'user'}_${uid.slice(0, 4).toLowerCase()}`;
    const keys = await generateIdentityKeyPair();
    await savePrivateKey(uid, keys.privateKeyJwk);

    const profile: UserPublicProfile = {
      uid,
      username,
      displayName: fbUser?.displayName || username,
      bio: 'End-to-end encrypted on Cirrus',
      avatarUrl: fbUser?.photoURL || '',
      status: 'available',
      publicKeyJwk: keys.publicKeyJwk,
      discoverable: true,
      updatedAt: Date.now(),
    };
    const settings: UserPrivateSettings = {
      uid,
      theme: 'light',
      notifyBrowser: false,
      notifySound: true,
      notifyPreview: true,
    };

    await bootstrapFirebaseUser(profile, settings, fbUser?.email || '');
    return {
      transport: 'firebase',
      profile,
      settings,
      privateKeyJwk: keys.privateKeyJwk,
    };
  }

  const pubData = pubSnap.data();
  const privData = privSnap.data();

  let privateKeyJwk = await loadPrivateKey(uid);
  if (!privateKeyJwk && passphraseForUnwrap && typeof privData.wrappedPrivateKey === 'string' && privData.wrappedPrivateKey) {
    try {
      privateKeyJwk = await unwrapPrivateKeyWithPassphrase(
        privData.wrappedPrivateKey,
        passphraseForUnwrap
      );
      await savePrivateKey(uid, privateKeyJwk);
    } catch {
      privateKeyJwk = null;
    }
  }

  if (!privateKeyJwk) {
    const newKeys = await generateIdentityKeyPair();
    privateKeyJwk = newKeys.privateKeyJwk;
    await savePrivateKey(uid, privateKeyJwk);
    try {
      await updateDoc(doc(db, 'usersPublic', uid), {
        publicKeyJwk: newKeys.publicKeyJwk,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, pubPath);
    }
    pubData.publicKeyJwk = newKeys.publicKeyJwk;
  }

  return {
    transport: 'firebase',
    profile: {
      uid: pubData.uid,
      username: pubData.username,
      displayName: pubData.displayName,
      bio: pubData.bio || '',
      avatarUrl: pubData.avatarUrl || '',
      status: pubData.status || 'available',
      publicKeyJwk: pubData.publicKeyJwk,
      discoverable: Boolean(pubData.discoverable),
      updatedAt: toMillis(pubData.updatedAt),
    },
    settings: {
      uid,
      theme: privData.theme === 'dark' ? 'dark' : 'light',
      notifyBrowser: Boolean(privData.notifyBrowser),
      notifySound: privData.notifySound !== false,
      notifyPreview: privData.notifyPreview !== false,
      wrappedPrivateKey: privData.wrappedPrivateKey || undefined,
    },
    privateKeyJwk,
  };
}

export async function signInWithGoogleFirebase(): Promise<AuthSession> {
  try {
    const provider = new GoogleAuthProvider();
    const cred = await signInWithPopup(auth, provider);
    return await loadFirebaseSession(cred.user.uid);
  } catch (err) {
    throw mapFirebaseAuthError(err);
  }
}

export async function restoreServerSession(): Promise<AuthSession | null> {
  const backendMode = await detectBackendMode();
  if (backendMode !== 'express') {
    return null;
  }
  try {
    const data = await apiFetch<{
      authenticated: boolean;
      profile?: UserPublicProfile;
      settings?: UserPrivateSettings;
    }>('/api/auth/session');
    if (!data.authenticated || !data.profile || !data.settings) {
      return null;
    }
    const privateKeyJwk = await loadPrivateKey(data.profile.uid);
    if (!privateKeyJwk) return null;
    return {
      transport: 'server',
      profile: data.profile,
      settings: data.settings,
      privateKeyJwk,
    };
  } catch {
    return null;
  }
}

export async function logoutSession(transport: AuthTransport): Promise<void> {
  if (transport === 'firebase') {
    await firebaseSignOut(auth);
  } else {
    await apiFetch('/api/auth/logout', { method: 'POST' });
  }
}

export async function fetchServerDirectory(token?: string): Promise<UserPublicProfile[]> {
  const data = await apiFetch<{ users: UserPublicProfile[] }>('/api/users', { token });
  return data.users;
}

export async function fetchServerChats(token?: string): Promise<ChatRecord[]> {
  const data = await apiFetch<{ chats: ChatRecord[] }>('/api/chats', { token });
  return data.chats;
}

export async function fetchServerMessages(
  chatId: string,
  token?: string
): Promise<EncryptedMessageRecord[]> {
  const data = await apiFetch<{ messages: EncryptedMessageRecord[] }>(
    `/api/chats/${encodeURIComponent(chatId)}/messages`,
    { token }
  );
  return data.messages;
}

export async function fetchServerNotifications(token?: string): Promise<NotificationRecord[]> {
  const data = await apiFetch<{ notifications: NotificationRecord[] }>('/api/notifications', {
    token,
  });
  return data.notifications;
}

export async function ensureChatExists(
  session: AuthSession,
  peerUid: string
): Promise<ChatRecord> {
  if (session.transport === 'firebase') {
    const chatId = getDeterministicChatId(session.profile.uid, peerUid);
    const chatRef = doc(db, 'chats', chatId);
    try {
      const snap = await getDoc(chatRef);
      if (snap.exists()) {
        const d = snap.data();
        return {
          chatId,
          participantIds: d.participantIds as [string, string],
          lastMessageCipher: d.lastMessageCipher,
          lastMessageIv: d.lastMessageIv,
          lastSenderId: d.lastSenderId,
          createdAt: toMillis(d.createdAt),
          updatedAt: toMillis(d.updatedAt),
        };
      }
      const participants = [session.profile.uid, peerUid].sort() as [string, string];
      await setDoc(chatRef, {
        chatId,
        participantIds: participants,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        chatId,
        participantIds: participants,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `chats/${chatId}`);
    }
  }

  const data = await apiFetch<{ chat: ChatRecord }>('/api/chats', {
    method: 'POST',
    token: session.token,
    body: JSON.stringify({ peerUid }),
  });
  return data.chat;
}

export async function sendEncryptedMessage(params: {
  session: AuthSession;
  chatId: string;
  peerUid: string;
  ciphertext: string;
  iv: string;
  autoEncryptAfterSec?: number;
}): Promise<EncryptedMessageRecord | null> {
  const { session, chatId, peerUid, ciphertext, iv, autoEncryptAfterSec = 60 } = params;

  if (session.transport === 'firebase') {
    const messagesPath = `chats/${chatId}/messages`;
    try {
      await addDoc(collection(db, 'chats', chatId, 'messages'), {
        senderId: session.profile.uid,
        ciphertext,
        iv,
        autoEncryptAfterSec,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'chats', chatId), {
        lastMessageCipher: ciphertext,
        lastMessageIv: iv,
        lastSenderId: session.profile.uid,
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'usersPrivate', peerUid, 'notifications'), {
        recipientId: peerUid,
        senderId: session.profile.uid,
        senderName: session.profile.displayName,
        chatId,
        kind: 'message',
        summary: 'New encrypted message',
        read: false,
        createdAt: serverTimestamp(),
      });
      return null;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, messagesPath);
    }
  }

  const data = await apiFetch<{ message: EncryptedMessageRecord }>(
    `/api/chats/${encodeURIComponent(chatId)}/messages`,
    {
      method: 'POST',
      token: session.token,
      body: JSON.stringify({ ciphertext, iv, autoEncryptAfterSec }),
    }
  );
  return data.message;
}

export async function updateUserProfile(
  session: AuthSession,
  updates: {
    displayName: string;
    bio: string;
    avatarUrl: string;
    status: AvailabilityStatus;
  }
): Promise<UserPublicProfile> {
  if (session.transport === 'firebase') {
    const path = `usersPublic/${session.profile.uid}`;
    try {
      await updateDoc(doc(db, 'usersPublic', session.profile.uid), {
        displayName: updates.displayName.trim().slice(0, 64),
        bio: updates.bio.trim().slice(0, 240),
        avatarUrl: updates.avatarUrl.trim().slice(0, 512),
        status: updates.status,
        updatedAt: serverTimestamp(),
      });
      return {
        ...session.profile,
        ...updates,
        updatedAt: Date.now(),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const data = await apiFetch<{ profile: UserPublicProfile }>('/api/profile', {
    method: 'PATCH',
    token: session.token,
    body: JSON.stringify(updates),
  });
  return data.profile;
}

export async function updateUserSettings(
  session: AuthSession,
  updates: Partial<{ theme: ThemeMode } & NotificationPrefs>
): Promise<UserPrivateSettings> {
  if (session.transport === 'firebase') {
    const path = `usersPrivate/${session.profile.uid}`;
    try {
      await updateDoc(doc(db, 'usersPrivate', session.profile.uid), {
        ...updates,
        updatedAt: serverTimestamp(),
      });
      return { ...session.settings, ...updates };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const data = await apiFetch<{ settings: UserPrivateSettings }>('/api/settings', {
    method: 'PATCH',
    token: session.token,
    body: JSON.stringify(updates),
  });
  return data.settings;
}

export async function markAllNotificationsRead(
  session: AuthSession,
  notificationIds: string[]
): Promise<NotificationRecord[] | null> {
  if (session.transport === 'firebase') {
    const path = `usersPrivate/${session.profile.uid}/notifications`;
    try {
      const batch = writeBatch(db);
      for (const id of notificationIds) {
        batch.update(doc(db, 'usersPrivate', session.profile.uid, 'notifications', id), {
          read: true,
        });
      }
      await batch.commit();
      return null;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const data = await apiFetch<{ notifications: NotificationRecord[] }>(
    '/api/notifications/read-all',
    {
      method: 'POST',
      token: session.token,
    }
  );
  return data.notifications;
}

export function subscribeFirebaseUsers(
  onUpdate: (users: UserPublicProfile[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'usersPublic'),
    where('discoverable', '==', true),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: UserPublicProfile[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: data.uid,
          username: data.username,
          displayName: data.displayName,
          bio: data.bio || '',
          avatarUrl: data.avatarUrl || '',
          status: data.status || 'available',
          publicKeyJwk: data.publicKeyJwk,
          discoverable: Boolean(data.discoverable),
          updatedAt: toMillis(data.updatedAt),
        };
      });
      onUpdate(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'usersPublic')
  );
}

export function subscribeFirebaseChats(
  uid: string,
  onUpdate: (chats: ChatRecord[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'chats'),
    where('participantIds', 'array-contains', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ChatRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            chatId: data.chatId,
            participantIds: data.participantIds as [string, string],
            lastMessageCipher: data.lastMessageCipher,
            lastMessageIv: data.lastMessageIv,
            lastSenderId: data.lastSenderId,
            createdAt: toMillis(data.createdAt),
            updatedAt: toMillis(data.updatedAt),
          };
        })
        .sort((a, b) => b.updatedAt - a.updatedAt);
      onUpdate(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'chats')
  );
}

export function subscribeFirebaseMessages(
  chatId: string,
  onUpdate: (messages: EncryptedMessageRecord[]) => void
): Unsubscribe {
  const path = `chats/${chatId}/messages`;
  const q = query(
    collection(db, 'chats', chatId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: EncryptedMessageRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          chatId,
          senderId: data.senderId,
          ciphertext: data.ciphertext,
          iv: data.iv,
          autoEncryptAfterSec: data.autoEncryptAfterSec || 60,
          createdAt: toMillis(data.createdAt),
        };
      });
      onUpdate(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function subscribeFirebaseNotifications(
  uid: string,
  onUpdate: (notifications: NotificationRecord[]) => void
): Unsubscribe {
  const path = `usersPrivate/${uid}/notifications`;
  const q = query(
    collection(db, 'usersPrivate', uid, 'notifications'),
    where('recipientId', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: NotificationRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            recipientId: data.recipientId,
            senderId: data.senderId,
            senderName: data.senderName,
            chatId: data.chatId,
            kind: data.kind,
            summary: data.summary,
            read: Boolean(data.read),
            createdAt: toMillis(data.createdAt),
          };
        })
        .sort((a, b) => b.createdAt - a.createdAt);
      onUpdate(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path)
  );
}

export function connectServerEventStream(
  token: string | undefined,
  handlers: {
    onMessage: (payload: { chatId: string; message: EncryptedMessageRecord }) => void;
    onTyping: (payload: { chatId: string; senderId: string; isTyping: boolean }) => void;
    onNotification: (payload: NotificationRecord) => void;
  }
): () => void {
  const controller = new AbortController();

  async function run() {
    try {
      const headers: Record<string, string> = {};
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/events', {
        headers,
        credentials: 'include',
        signal: controller.signal,
      });
      if (!res.body) return;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() || '';

        for (const chunk of chunks) {
          const lines = chunk.split('\n');
          let eventName = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLine += line.slice(5).trim();
            }
          }
          if (!dataLine) continue;
          try {
            const parsed = JSON.parse(dataLine);
            if (eventName === 'message') handlers.onMessage(parsed);
            if (eventName === 'typing') handlers.onTyping(parsed);
            if (eventName === 'notification') handlers.onNotification(parsed);
          } catch {
            // Ignore malformed keepalive frames
          }
        }
      }
    } catch {
      // Stream aborted on unmount/logout
    }
  }

  void run();
  return () => controller.abort();
}
