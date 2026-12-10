export const AUTO_ENCRYPT_DELAY_MS = 60_000;

export interface MessageLockStatus {
  state: 'fresh' | 'sealed' | 'holding';
  isExpired: boolean;
  isRevealed: boolean;
  secondsRemaining: number;
}

export function getMessageLockState(
  createdAtMs: number,
  nowMs: number,
  isHeld: boolean,
  autoEncryptAfterSec = 60
): MessageLockStatus {
  const thresholdMs = autoEncryptAfterSec * 1000;
  const elapsed = Math.max(0, nowMs - createdAtMs);
  const isExpired = elapsed >= thresholdMs;

  if (!isExpired) {
    const secondsRemaining = Math.max(1, Math.ceil((thresholdMs - elapsed) / 1000));
    return {
      state: 'fresh',
      isExpired: false,
      isRevealed: true,
      secondsRemaining,
    };
  }

  if (isHeld) {
    return {
      state: 'holding',
      isExpired: true,
      isRevealed: true,
      secondsRemaining: 0,
    };
  }

  return {
    state: 'sealed',
    isExpired: true,
    isRevealed: false,
    secondsRemaining: 0,
  };
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(raw: string): string | null {
  const normalized = normalizeUsername(raw);
  if (normalized.length < 3 || normalized.length > 32) {
    return 'Username must be between 3 and 32 characters.';
  }
  if (!/^[a-z0-9_.]+$/.test(normalized)) {
    return 'Username may only contain letters, numbers, dots, and underscores.';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (password.length < 6) {
    return 'Password must be at least 6 characters long.';
  }
  if (password.length > 128) {
    return 'Password must be 128 characters or fewer.';
  }
  return null;
}

export function getDeterministicChatId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('__');
}

export function usernameToFirebaseEmail(username: string): string {
  return `${normalizeUsername(username)}@users.cirrus.app`;
}

export function formatMessageTime(tsMs: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(tsMs));
}

export function formatRelativeTime(tsMs: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - tsMs) / 1000));
  if (diffSec < 60) return 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
  }).format(new Date(tsMs));
}
