import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_ENCRYPT_DELAY_MS,
  getMessageLockState,
  validateUsername,
  validatePassword,
  getDeterministicChatId,
} from './messageLifecycle';

test('message stays fresh under 60 seconds and reveals remaining countdown', () => {
  const sentAt = 1_000_000;
  const status = getMessageLockState(sentAt, sentAt + 15_200, false);

  assert.equal(status.state, 'fresh');
  assert.equal(status.isExpired, false);
  assert.equal(status.isRevealed, true);
  assert.equal(status.secondsRemaining, 45);
});

test('message automatically becomes sealed at exactly 1 minute and reveals only while held', () => {
  const sentAt = 1_000_000;
  const afterMinute = sentAt + AUTO_ENCRYPT_DELAY_MS;

  const sealed = getMessageLockState(sentAt, afterMinute, false);
  assert.equal(sealed.state, 'sealed');
  assert.equal(sealed.isExpired, true);
  assert.equal(sealed.isRevealed, false);
  assert.equal(sealed.secondsRemaining, 0);

  const holding = getMessageLockState(sentAt, afterMinute + 5000, true);
  assert.equal(holding.state, 'holding');
  assert.equal(holding.isExpired, true);
  assert.equal(holding.isRevealed, true);

  const released = getMessageLockState(sentAt, afterMinute + 5500, false);
  assert.equal(released.state, 'sealed');
  assert.equal(released.isRevealed, false);
});

test('username and password validation enforce safe bounds', () => {
  assert.equal(validateUsername('Alice_01'), null);
  assert.ok(validateUsername('ab') !== null);
  assert.ok(validateUsername('bad name!') !== null);

  assert.equal(validatePassword('SkyVault2026'), null);
  assert.ok(validatePassword('12345') !== null);
});

test('deterministic chat ID is order-independent', () => {
  assert.equal(getDeterministicChatId('u_bob', 'u_alice'), 'u_alice__u_bob');
  assert.equal(getDeterministicChatId('u_alice', 'u_bob'), 'u_alice__u_bob');
});
