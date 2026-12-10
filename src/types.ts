export type AvailabilityStatus = 'available' | 'busy' | 'away';
export type ThemeMode = 'light' | 'dark';
export type AuthTransport = 'firebase' | 'server';

export interface UserPublicProfile {
  uid: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  status: AvailabilityStatus;
  publicKeyJwk: string;
  discoverable: boolean;
  isBot?: boolean;
  updatedAt: number;
}

export interface NotificationPrefs {
  notifyBrowser: boolean;
  notifySound: boolean;
  notifyPreview: boolean;
}

export interface UserPrivateSettings extends NotificationPrefs {
  uid: string;
  theme: ThemeMode;
  wrappedPrivateKey?: string;
}

export interface ChatRecord {
  chatId: string;
  participantIds: [string, string];
  lastMessageCipher?: string;
  lastMessageIv?: string;
  lastSenderId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface EncryptedMessageRecord {
  id: string;
  chatId: string;
  senderId: string;
  ciphertext: string;
  iv: string;
  autoEncryptAfterSec: number;
  createdAt: number;
}

export interface NotificationRecord {
  id: string;
  recipientId: string;
  senderId: string;
  senderName: string;
  chatId: string;
  kind: 'message' | 'security' | 'system';
  summary: string;
  read: boolean;
  createdAt: number;
}

export interface KeyPairBundle {
  publicKeyJwk: string;
  privateKeyJwk: string;
}
