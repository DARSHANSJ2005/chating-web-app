const DB_NAME = 'cirrus-keystore';
const STORE_NAME = 'keys';
const memoryFallback = new Map<string, string>();

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function savePrivateKey(uid: string, privateKeyJwk: string): Promise<void> {
  memoryFallback.set(uid, privateKeyJwk);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(privateKeyJwk, uid);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Memory fallback already populated
  }
}

export async function loadPrivateKey(uid: string): Promise<string | null> {
  if (memoryFallback.has(uid)) {
    return memoryFallback.get(uid) || null;
  }
  try {
    const db = await openDb();
    const val = await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(uid);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (val) {
      memoryFallback.set(uid, val);
    }
    return val;
  } catch {
    return null;
  }
}
