import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateIdentityKeyPair,
  deriveSharedSecretKey,
  encryptMessageText,
  decryptMessageText,
  wrapPrivateKeyWithPassphrase,
  unwrapPrivateKeyWithPassphrase,
  computeSafetyFingerprint,
  buildCipherMaskPreview,
} from './crypto';

test('ECDH + AES-256-GCM encrypts and decrypts symmetrically between two parties', async () => {
  const alice = await generateIdentityKeyPair();
  const bob = await generateIdentityKeyPair();

  const aliceShared = await deriveSharedSecretKey(alice.privateKeyJwk, bob.publicKeyJwk);
  const bobShared = await deriveSharedSecretKey(bob.privateKeyJwk, alice.publicKeyJwk);

  const original = 'Meet at the sky lounge at 18:30 — keep this private.';
  const { ciphertext, iv } = await encryptMessageText(original, aliceShared);

  assert.notEqual(ciphertext, original);
  assert.ok(iv.length >= 12);

  const decryptedByBob = await decryptMessageText(ciphertext, iv, bobShared);
  assert.equal(decryptedByBob, original);
});

test('wrapping and unwrapping private key with passphrase preserves key material', async () => {
  const alice = await generateIdentityKeyPair();
  const wrapped = await wrapPrivateKeyWithPassphrase(alice.privateKeyJwk, 'MySecretPass#99');
  const unwrapped = await unwrapPrivateKeyWithPassphrase(wrapped, 'MySecretPass#99');

  assert.equal(unwrapped, alice.privateKeyJwk);
  await assert.rejects(() => unwrapPrivateKeyWithPassphrase(wrapped, 'WrongPassphrase'));
});

test('safety fingerprint is symmetric regardless of participant order', async () => {
  const alice = await generateIdentityKeyPair();
  const bob = await generateIdentityKeyPair();

  const fpAB = await computeSafetyFingerprint(alice.publicKeyJwk, bob.publicKeyJwk);
  const fpBA = await computeSafetyFingerprint(bob.publicKeyJwk, alice.publicKeyJwk);

  assert.equal(fpAB, fpBA);
  assert.match(fpAB, /^[0-9A-F]{4} · [0-9A-F]{4} · [0-9A-F]{4} · [0-9A-F]{4}$/);
});

test('cipher mask preview produces formatted non-plaintext mask', () => {
  const mask = buildCipherMaskPreview('aGVsbG8td29ybGQtZW5jcnlwdGVkLXRleHQ=');
  assert.equal(mask.length, 27);
  assert.ok(!mask.includes('='));
});
