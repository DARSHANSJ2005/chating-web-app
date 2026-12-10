import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  generateIdentityKeyPair,
  deriveSharedSecretKey,
  encryptMessageText,
  decryptMessageText,
} from './src/utils/crypto';
import {
  getDeterministicChatId,
  normalizeUsername,
  validatePassword,
  validateUsername,
} from './src/utils/messageLifecycle';
import type {
  AvailabilityStatus,
  ChatRecord,
  EncryptedMessageRecord,
  NotificationRecord,
  ThemeMode,
  UserPrivateSettings,
  UserPublicProfile,
} from './src/types';

interface StoredAccount {
  uid: string;
  username: string;
  passwordHash: string;
  profile: UserPublicProfile;
  settings: UserPrivateSettings;
  botPrivateKeyJwk?: string;
}

const PORT = 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_COOKIE_NAME = 'cirrus_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const accountsByUid = new Map<string, StoredAccount>();
const uidByUsername = new Map<string, string>();
const chatsById = new Map<string, ChatRecord>();
const messagesByChatId = new Map<string, EncryptedMessageRecord[]>();
const notificationsByUid = new Map<string, NotificationRecord[]>();
const sseClientsByUid = new Map<string, Set<Response>>();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function signSessionToken(uid: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid, exp: Date.now() + SESSION_TTL_MS }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid: string;
      exp: number;
    };
    if (!parsed.uid || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed.uid;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

function pushSseEvent(uid: string, event: string, data: unknown): void {
  const clients = sseClientsByUid.get(uid);
  if (!clients || clients.size === 0) return;
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    res.write(frame);
  }
}

function isSameOriginMutation(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (!host) return false;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host === host;
  } catch {
    return false;
  }
}

interface AuthedRequest extends Request {
  authUid?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  let token: string | null = null;
  let usedCookie = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[SESSION_COOKIE_NAME]) {
      token = cookies[SESSION_COOKIE_NAME];
      usedCookie = true;
    }
  }

  if (usedCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const hasCustomHeader = req.headers['x-requested-with'] === 'CirrusClient';
    if (!hasCustomHeader && !isSameOriginMutation(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
  }

  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const uid = verifySessionToken(token);
  if (!uid || !accountsByUid.has(uid)) {
    res.status(401).json({ error: 'Session expired or invalid.' });
    return;
  }

  req.authUid = uid;
  next();
}

const SEEDED_CONTACTS = [
  {
    uid: 'contact_nova',
    username: 'nova_lin',
    displayName: 'Nova Lin',
    bio: 'Product Designer · Crafting calm, sky-lit interfaces and zero-trust workflows.',
    avatarUrl: '/src/assets/images/avatar_nova_1796925590634.jpg',
    status: 'available' as AvailabilityStatus,
    initialMessages: [
      {
        offsetMs: 185_000,
        text: 'Welcome to Cirrus! Messages older than 1 minute seal automatically — press and hold any locked bubble to reveal it.',
      },
      {
        offsetMs: 110_000,
        text: 'Everything in this thread uses ECDH P-256 + AES-256-GCM end-to-end encryption.',
      },
      {
        offsetMs: 25_000,
        text: 'Try sending me a message below and watch the 60-second auto-encrypt countdown!',
      },
    ],
    replies: [
      'Got your encrypted message loud and clear. Hold onto this bubble once it locks after 60 seconds!',
      'Verified on my end — the shared safety fingerprint matches cleanly.',
      'Love how quiet the sky-blue palette feels. Let me know if you want to test notifications too.',
    ],
  },
  {
    uid: 'contact_marcus',
    username: 'marcus_vance',
    displayName: 'Marcus Vance',
    bio: 'Security Architect · Reviewing key exchange fingerprints and ephemeral timers.',
    avatarUrl: '/src/assets/images/avatar_marcus_1796925591310.jpg',
    status: 'available' as AvailabilityStatus,
    initialMessages: [
      {
        offsetMs: 240_000,
        text: 'Key rotation check passed. Only ciphertext leaves your browser.',
      },
      {
        offsetMs: 95_000,
        text: 'Hold this message whenever you need to inspect the original security audit note.',
      },
    ],
    replies: [
      'Received and decrypted locally with our derived AES-256-GCM key.',
      'Remember: releasing your hold immediately re-seals the message content.',
    ],
  },
  {
    uid: 'contact_elena',
    username: 'elena_rostova',
    displayName: 'Elena Rostova',
    bio: 'Cloud Systems · Building low-latency delivery pipelines.',
    avatarUrl: '/src/assets/images/avatar_elena_1796925591247.jpg',
    status: 'away' as AvailabilityStatus,
    initialMessages: [
      {
        offsetMs: 300_000,
        text: 'Deployment window confirmed for 16:00 UTC. Keep the rollout token private.',
      },
    ],
    replies: [
      'Thanks for the update! Syncing the latest cluster status now.',
      'Got it — notification arrived cleanly on my end.',
    ],
  },
];

async function initSeededContacts(): Promise<void> {
  for (const seed of SEEDED_CONTACTS) {
    if (accountsByUid.has(seed.uid)) continue;
    const keys = await generateIdentityKeyPair();
    const now = Date.now();
    const account: StoredAccount = {
      uid: seed.uid,
      username: seed.username,
      passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
      profile: {
        uid: seed.uid,
        username: seed.username,
        displayName: seed.displayName,
        bio: seed.bio,
        avatarUrl: seed.avatarUrl,
        status: seed.status,
        publicKeyJwk: keys.publicKeyJwk,
        discoverable: true,
        isBot: true,
        updatedAt: now,
      },
      settings: {
        uid: seed.uid,
        theme: 'light',
        notifyBrowser: false,
        notifySound: true,
        notifyPreview: true,
      },
      botPrivateKeyJwk: keys.privateKeyJwk,
    };
    accountsByUid.set(seed.uid, account);
    uidByUsername.set(seed.username, seed.uid);
  }
}

async function seedUserStarterChats(user: StoredAccount): Promise<void> {
  const now = Date.now();
  const userNotifs: NotificationRecord[] = [];

  for (const seed of SEEDED_CONTACTS) {
    const contact = accountsByUid.get(seed.uid);
    if (!contact || !contact.botPrivateKeyJwk) continue;

    const chatId = getDeterministicChatId(user.uid, contact.uid);
    const sharedKey = await deriveSharedSecretKey(
      contact.botPrivateKeyJwk,
      user.profile.publicKeyJwk
    );

    const msgs: EncryptedMessageRecord[] = [];
    for (let i = 0; i < seed.initialMessages.length; i++) {
      const item = seed.initialMessages[i];
      const enc = await encryptMessageText(item.text, sharedKey);
      msgs.push({
        id: `msg_${crypto.randomUUID().slice(0, 12)}`,
        chatId,
        senderId: contact.uid,
        ciphertext: enc.ciphertext,
        iv: enc.iv,
        autoEncryptAfterSec: 60,
        createdAt: now - item.offsetMs,
      });
    }

    const lastMsg = msgs[msgs.length - 1];
    chatsById.set(chatId, {
      chatId,
      participantIds: [user.uid, contact.uid].sort() as [string, string],
      lastMessageCipher: lastMsg.ciphertext,
      lastMessageIv: lastMsg.iv,
      lastSenderId: lastMsg.senderId,
      createdAt: msgs[0].createdAt,
      updatedAt: lastMsg.createdAt,
    });
    messagesByChatId.set(chatId, msgs);

    if (seed.uid === 'contact_nova') {
      userNotifs.push({
        id: `notif_${crypto.randomUUID().slice(0, 10)}`,
        recipientId: user.uid,
        senderId: contact.uid,
        senderName: contact.profile.displayName,
        chatId,
        kind: 'message',
        summary: 'Sent you an encrypted welcome message',
        read: false,
        createdAt: now - 25_000,
      });
    }
  }

  userNotifs.push({
    id: `notif_${crypto.randomUUID().slice(0, 10)}`,
    recipientId: user.uid,
    senderId: user.uid,
    senderName: 'Cirrus Security',
    chatId: getDeterministicChatId(user.uid, 'contact_nova'),
    kind: 'security',
    summary: 'ECDH P-256 identity keys generated for end-to-end encryption',
    read: false,
    createdAt: now - 10_000,
  });

  notificationsByUid.set(user.uid, userNotifs);
}

async function scheduleBotReply(
  botAccount: StoredAccount,
  userAccount: StoredAccount,
  chatId: string,
  incomingCiphertext: string,
  incomingIv: string
): Promise<void> {
  if (!botAccount.botPrivateKeyJwk) return;
  const seedInfo = SEEDED_CONTACTS.find((c) => c.uid === botAccount.uid);
  if (!seedInfo) return;

  let userText = '';
  try {
    const sharedKey = await deriveSharedSecretKey(
      botAccount.botPrivateKeyJwk,
      userAccount.profile.publicKeyJwk
    );
    userText = await decryptMessageText(incomingCiphertext, incomingIv, sharedKey);
  } catch {
    userText = '';
  }

  setTimeout(() => {
    pushSseEvent(userAccount.uid, 'typing', {
      chatId,
      senderId: botAccount.uid,
      isTyping: true,
    });
  }, 350);

  setTimeout(async () => {
    try {
      const sharedKey = await deriveSharedSecretKey(
        botAccount.botPrivateKeyJwk!,
        userAccount.profile.publicKeyJwk
      );

      let replyText = seedInfo.replies[Math.floor(Math.random() * seedInfo.replies.length)];
      if (userText.toLowerCase().includes('hello') || userText.toLowerCase().includes('hi')) {
        replyText = `Hey ${userAccount.profile.displayName}! Your message arrived end-to-end encrypted. It will auto-seal after 60 seconds.`;
      } else if (userText.toLowerCase().includes('test')) {
        replyText = `Encryption test confirmed (${userText.slice(0, 28)}). Hold this bubble in 1 minute to verify re-lock!`;
      }

      const enc = await encryptMessageText(replyText, sharedKey);
      const now = Date.now();
      const message: EncryptedMessageRecord = {
        id: `msg_${crypto.randomUUID().slice(0, 12)}`,
        chatId,
        senderId: botAccount.uid,
        ciphertext: enc.ciphertext,
        iv: enc.iv,
        autoEncryptAfterSec: 60,
        createdAt: now,
      };

      const existingMsgs = messagesByChatId.get(chatId) || [];
      existingMsgs.push(message);
      messagesByChatId.set(chatId, existingMsgs);

      const chat = chatsById.get(chatId);
      if (chat) {
        chat.lastMessageCipher = enc.ciphertext;
        chat.lastMessageIv = enc.iv;
        chat.lastSenderId = botAccount.uid;
        chat.updatedAt = now;
      }

      const notif: NotificationRecord = {
        id: `notif_${crypto.randomUUID().slice(0, 10)}`,
        recipientId: userAccount.uid,
        senderId: botAccount.uid,
        senderName: botAccount.profile.displayName,
        chatId,
        kind: 'message',
        summary: 'New encrypted message',
        read: false,
        createdAt: now,
      };
      const userNotifs = notificationsByUid.get(userAccount.uid) || [];
      userNotifs.unshift(notif);
      notificationsByUid.set(userAccount.uid, userNotifs.slice(0, 50));

      pushSseEvent(userAccount.uid, 'typing', {
        chatId,
        senderId: botAccount.uid,
        isTyping: false,
      });
      pushSseEvent(userAccount.uid, 'message', { chatId, message });
      pushSseEvent(userAccount.uid, 'notification', notif);
    } catch (err) {
      console.error('Bot reply failed:', err);
    }
  }, 1450);
}

async function startServer() {
  await initSeededContacts();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: 'express', users: accountsByUid.size });
  });

  app.post('/api/auth/register', async (req: Request, res: Response) => {
    const { username, password, displayName, publicKeyJwk, wrappedPrivateKey } = req.body ?? {};
    if (
      typeof username !== 'string' ||
      typeof password !== 'string' ||
      typeof publicKeyJwk !== 'string'
    ) {
      res.status(400).json({ error: 'Username, password, and public key are required.' });
      return;
    }

    const uErr = validateUsername(username);
    if (uErr) {
      res.status(400).json({ error: uErr });
      return;
    }

    const pErr = validatePassword(password);
    if (pErr) {
      res.status(400).json({ error: pErr });
      return;
    }

    if (publicKeyJwk.length < 20 || publicKeyJwk.length > 800) {
      res.status(400).json({ error: 'Invalid public key payload.' });
      return;
    }

    const normalized = normalizeUsername(username);
    if (uidByUsername.has(normalized)) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }

    const cleanDisplayName =
      typeof displayName === 'string' && displayName.trim().length > 0
        ? displayName.trim().slice(0, 64)
        : normalized;

    const uid = `u_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const now = Date.now();
    const account: StoredAccount = {
      uid,
      username: normalized,
      passwordHash: hashPassword(password),
      profile: {
        uid,
        username: normalized,
        displayName: cleanDisplayName,
        bio: 'End-to-end encrypted on Cirrus',
        avatarUrl: '',
        status: 'available',
        publicKeyJwk,
        discoverable: true,
        updatedAt: now,
      },
      settings: {
        uid,
        theme: 'light',
        notifyBrowser: false,
        notifySound: true,
        notifyPreview: true,
        wrappedPrivateKey:
          typeof wrappedPrivateKey === 'string' && wrappedPrivateKey.length <= 2048
            ? wrappedPrivateKey
            : undefined,
      },
    };

    accountsByUid.set(uid, account);
    uidByUsername.set(normalized, uid);
    await seedUserStarterChats(account);

    const token = signSessionToken(uid);
    setSessionCookie(res, token);

    res.status(201).json({
      token,
      profile: account.profile,
      settings: account.settings,
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const normalized = normalizeUsername(username);
    const uid = uidByUsername.get(normalized);
    if (!uid) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const account = accountsByUid.get(uid);
    if (!account || !verifyPassword(password, account.passwordHash)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const token = signSessionToken(uid);
    setSessionCookie(res, token);

    res.json({
      token,
      profile: account.profile,
      settings: account.settings,
    });
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/session', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    let token: string | null = null;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else {
      const cookies = parseCookies(req.headers.cookie);
      if (cookies[SESSION_COOKIE_NAME]) {
        token = cookies[SESSION_COOKIE_NAME];
      }
    }
    if (!token) {
      res.json({ authenticated: false });
      return;
    }
    const uid = verifySessionToken(token);
    const account = uid ? accountsByUid.get(uid) : undefined;
    if (!account) {
      res.json({ authenticated: false });
      return;
    }
    res.json({
      authenticated: true,
      profile: account.profile,
      settings: account.settings,
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = accountsByUid.get(req.authUid!);
    if (!account) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({
      profile: account.profile,
      settings: account.settings,
    });
  });

  app.get('/api/users', requireAuth, (_req: AuthedRequest, res: Response) => {
    const users = Array.from(accountsByUid.values())
      .filter((a) => a.profile.discoverable)
      .map((a) => a.profile);
    res.json({ users });
  });

  app.patch('/api/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = accountsByUid.get(req.authUid!);
    if (!account) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const { displayName, bio, avatarUrl, status, publicKeyJwk, wrappedPrivateKey } = req.body ?? {};

    if (typeof displayName === 'string') {
      const trimmed = displayName.trim();
      if (trimmed.length < 1 || trimmed.length > 64) {
        res.status(400).json({ error: 'Display name must be 1 to 64 characters.' });
        return;
      }
      account.profile.displayName = trimmed;
    }

    if (typeof bio === 'string') {
      account.profile.bio = bio.trim().slice(0, 240);
    }

    if (typeof avatarUrl === 'string') {
      const cleanUrl = avatarUrl.trim();
      if (cleanUrl && !cleanUrl.startsWith('/src/assets/images/') && !cleanUrl.startsWith('https://')) {
        res.status(400).json({ error: 'Invalid avatar URL.' });
        return;
      }
      account.profile.avatarUrl = cleanUrl.slice(0, 512);
    }

    if (status === 'available' || status === 'busy' || status === 'away') {
      account.profile.status = status;
    }

    if (typeof publicKeyJwk === 'string' && publicKeyJwk.length >= 20 && publicKeyJwk.length <= 800) {
      account.profile.publicKeyJwk = publicKeyJwk;
    }

    if (typeof wrappedPrivateKey === 'string' && wrappedPrivateKey.length <= 2048) {
      account.settings.wrappedPrivateKey = wrappedPrivateKey;
    }

    account.profile.updatedAt = Date.now();
    res.json({ profile: account.profile, settings: account.settings });
  });

  app.patch('/api/settings', requireAuth, (req: AuthedRequest, res: Response) => {
    const account = accountsByUid.get(req.authUid!);
    if (!account) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const { theme, notifyBrowser, notifySound, notifyPreview } = req.body ?? {};
    if (theme === 'light' || theme === 'dark') {
      account.settings.theme = theme as ThemeMode;
    }
    if (typeof notifyBrowser === 'boolean') account.settings.notifyBrowser = notifyBrowser;
    if (typeof notifySound === 'boolean') account.settings.notifySound = notifySound;
    if (typeof notifyPreview === 'boolean') account.settings.notifyPreview = notifyPreview;

    res.json({ settings: account.settings });
  });

  app.get('/api/chats', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const chats = Array.from(chatsById.values())
      .filter((c) => c.participantIds.includes(uid))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    res.json({ chats });
  });

  app.post('/api/chats', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const { peerUid } = req.body ?? {};
    if (typeof peerUid !== 'string' || !accountsByUid.has(peerUid) || peerUid === uid) {
      res.status(400).json({ error: 'Valid recipient user is required.' });
      return;
    }

    const chatId = getDeterministicChatId(uid, peerUid);
    let chat = chatsById.get(chatId);
    if (!chat) {
      const now = Date.now();
      chat = {
        chatId,
        participantIds: [uid, peerUid].sort() as [string, string],
        createdAt: now,
        updatedAt: now,
      };
      chatsById.set(chatId, chat);
      messagesByChatId.set(chatId, []);
    }

    res.json({ chat });
  });

  app.get('/api/chats/:chatId/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const chatId = String(req.params.chatId);
    const chat = chatsById.get(chatId);
    if (!chat || !chat.participantIds.includes(uid)) {
      res.status(403).json({ error: 'Access denied for this conversation.' });
      return;
    }

    const messages = messagesByChatId.get(chatId) || [];
    res.json({ messages });
  });

  app.post('/api/chats/:chatId/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const chatId = String(req.params.chatId);
    const chat = chatsById.get(chatId);
    if (!chat || !chat.participantIds.includes(uid)) {
      res.status(403).json({ error: 'Access denied for this conversation.' });
      return;
    }

    const { ciphertext, iv, autoEncryptAfterSec } = req.body ?? {};
    if (
      typeof ciphertext !== 'string' ||
      ciphertext.length < 1 ||
      ciphertext.length > 8192 ||
      typeof iv !== 'string' ||
      iv.length < 8 ||
      iv.length > 128
    ) {
      res.status(400).json({ error: 'Valid encrypted ciphertext and IV are required.' });
      return;
    }

    const sec =
      typeof autoEncryptAfterSec === 'number' && autoEncryptAfterSec >= 10 && autoEncryptAfterSec <= 3600
        ? Math.floor(autoEncryptAfterSec)
        : 60;

    const now = Date.now();
    const message: EncryptedMessageRecord = {
      id: `msg_${crypto.randomUUID().slice(0, 12)}`,
      chatId,
      senderId: uid,
      ciphertext,
      iv,
      autoEncryptAfterSec: sec,
      createdAt: now,
    };

    const list = messagesByChatId.get(chatId) || [];
    list.push(message);
    messagesByChatId.set(chatId, list);

    chat.lastMessageCipher = ciphertext;
    chat.lastMessageIv = iv;
    chat.lastSenderId = uid;
    chat.updatedAt = now;

    const senderAccount = accountsByUid.get(uid)!;
    const peerUid = chat.participantIds.find((id) => id !== uid)!;
    const peerAccount = accountsByUid.get(peerUid);

    for (const participantId of chat.participantIds) {
      pushSseEvent(participantId, 'message', { chatId, message });
    }

    if (peerAccount && !peerAccount.profile.isBot) {
      const notif: NotificationRecord = {
        id: `notif_${crypto.randomUUID().slice(0, 10)}`,
        recipientId: peerUid,
        senderId: uid,
        senderName: senderAccount.profile.displayName,
        chatId,
        kind: 'message',
        summary: 'New encrypted message',
        read: false,
        createdAt: now,
      };
      const peerNotifs = notificationsByUid.get(peerUid) || [];
      peerNotifs.unshift(notif);
      notificationsByUid.set(peerUid, peerNotifs.slice(0, 50));
      pushSseEvent(peerUid, 'notification', notif);
    }

    if (peerAccount?.profile.isBot) {
      void scheduleBotReply(peerAccount, senderAccount, chatId, ciphertext, iv);
    }

    res.status(201).json({ message });
  });

  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const notifications = notificationsByUid.get(uid) || [];
    res.json({ notifications });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const list = notificationsByUid.get(uid) || [];
    for (const n of list) {
      n.read = true;
    }
    res.json({ notifications: list });
  });

  app.patch('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const notifId = String(req.params.id);
    const list = notificationsByUid.get(uid) || [];
    const target = list.find((n) => n.id === notifId);
    if (target) {
      target.read = true;
    }
    res.json({ notifications: list });
  });

  app.get('/api/events', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let clients = sseClientsByUid.get(uid);
    if (!clients) {
      clients = new Set();
      sseClientsByUid.set(uid, clients);
    }
    clients.add(res);

    res.write(`event: connected\ndata: ${JSON.stringify({ uid, connectedAt: Date.now() })}\n\n`);

    const heartbeat = setInterval(() => {
      res.write(`: ping\n\n`);
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      clients?.delete(res);
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cirrus server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
