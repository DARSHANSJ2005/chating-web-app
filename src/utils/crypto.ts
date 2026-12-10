import type { KeyPairBundle } from '../types';

const subtle = globalThis.crypto.subtle;

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function generateIdentityKeyPair(): Promise<KeyPairBundle> {
  const keyPair = await subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );

  const publicJwk = await subtle.exportKey('jwk', keyPair.publicKey);
  const privateJwk = await subtle.exportKey('jwk', keyPair.privateKey);

  return {
    publicKeyJwk: JSON.stringify(publicJwk),
    privateKeyJwk: JSON.stringify(privateJwk),
  };
}

export async function deriveSharedSecretKey(
  privateKeyJwkStr: string,
  peerPublicKeyJwkStr: string
): Promise<CryptoKey> {
  const privateJwk = JSON.parse(privateKeyJwkStr) as JsonWebKey;
  const peerPublicJwk = JSON.parse(peerPublicKeyJwkStr) as JsonWebKey;

  const privateKey = await subtle.importKey(
    'jwk',
    privateJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );

  const peerPublicKey = await subtle.importKey(
    'jwk',
    peerPublicJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const sharedBits = await subtle.deriveBits(
    { name: 'ECDH', public: peerPublicKey },
    privateKey,
    256
  );

  const hkdfKey = await subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);

  return subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode('cirrus-e2ee-salt-v1'),
      info: new TextEncoder().encode('cirrus-aes-256-gcm'),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptMessageText(
  plaintext: string,
  sharedKey: CryptoKey
): Promise<{ ciphertext: string; iv: string }> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);

  const encryptedBuf = await subtle.encrypt(
    { name: 'AES-GCM', iv },
    sharedKey,
    encoded
  );

  return {
    ciphertext: toBase64(new Uint8Array(encryptedBuf)),
    iv: toBase64(iv),
  };
}

export async function decryptMessageText(
  ciphertextBase64: string,
  ivBase64: string,
  sharedKey: CryptoKey
): Promise<string> {
  const ciphertext = fromBase64(ciphertextBase64);
  const iv = fromBase64(ivBase64);

  const decryptedBuf = await subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(iv) },
    sharedKey,
    new Uint8Array(ciphertext)
  );

  return new TextDecoder().decode(decryptedBuf);
}

export async function wrapPrivateKeyWithPassphrase(
  privateKeyJwkStr: string,
  passphrase: string
): Promise<string> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));

  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const wrappingKey = await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const encrypted = await subtle.encrypt(
    { name: 'AES-GCM', iv },
    wrappingKey,
    new TextEncoder().encode(privateKeyJwkStr)
  );

  return `${toBase64(salt)}:${toBase64(iv)}:${toBase64(new Uint8Array(encrypted))}`;
}

export async function unwrapPrivateKeyWithPassphrase(
  wrappedPayload: string,
  passphrase: string
): Promise<string> {
  const parts = wrappedPayload.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid wrapped key format');
  }
  const [saltB64, ivB64, cipherB64] = parts;
  const salt = fromBase64(saltB64);
  const iv = fromBase64(ivB64);
  const cipher = fromBase64(cipherB64);

  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const unwrappingKey = await subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: new Uint8Array(salt),
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );

  const decrypted = await subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(iv) },
    unwrappingKey,
    new Uint8Array(cipher)
  );

  return new TextDecoder().decode(decrypted);
}

export async function computeSafetyFingerprint(
  pubKeyJwkA: string,
  pubKeyJwkB: string
): Promise<string> {
  const ordered = [pubKeyJwkA, pubKeyJwkB].sort().join('|');
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(ordered));
  const bytes = new Uint8Array(digest);
  const hex = Array.from(bytes.slice(0, 8))
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('');
  return `${hex.slice(0, 4)} · ${hex.slice(4, 8)} · ${hex.slice(8, 12)} · ${hex.slice(12, 16)}`;
}

export function buildCipherMaskPreview(ciphertextBase64: string): string {
  const clean = ciphertextBase64.replace(/[^a-zA-Z0-9]/g, '');
  const slice = clean.slice(0, 24).padEnd(24, 'X');
  return `${slice.slice(0, 6)} ${slice.slice(6, 12)} ${slice.slice(12, 18)} ${slice.slice(18, 24)}`;
}
