import {
  DEFAULT_SETTINGS,
  type Conversation,
  type DoomsSettings,
  type GalleryImage,
  type StorageStats,
} from '../types/dooms';

const DB_NAME = 'dooms-ai-db';
const DB_VERSION = 1;
const STORE_CONVERSATIONS = 'conversations';
const STORE_IMAGES = 'images';
const STORE_SETTINGS = 'settings';

const LS_CONVS_KEY = 'dooms-ai-convs-fallback';
const LS_SETTINGS_KEY = 'dooms-ai-settings-fallback';

let dbPromise: Promise<IDBDatabase> | null = null;
const pendingConvSaves = new Map<string, number>();

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      dbPromise = null;
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }

    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      dbPromise = null;
      reject(err instanceof Error ? err : new Error('Failed to open IndexedDB.'));
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CONVERSATIONS)) {
        const convStore = db.createObjectStore(STORE_CONVERSATIONS, { keyPath: 'id' });
        convStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_IMAGES)) {
        const imgStore = db.createObjectStore(STORE_IMAGES, { keyPath: 'id' });
        imgStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => {
        dbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open IndexedDB.'));
    };

    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('IndexedDB open request was blocked.'));
    };
  });

  return dbPromise;
}

function wrapRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}

function waitTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted.'));
  });
}

async function runWithTransaction<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore, tx: IDBTransaction) => Promise<T>
): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    let db: IDBDatabase;
    try {
      db = await openDatabase();
      if (!db.objectStoreNames.contains(storeName)) {
        db.close();
        dbPromise = null;
        continue;
      }
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      return await executor(store, tx);
    } catch (err) {
      dbPromise = null;
      if (attempt === 1) {
        throw err;
      }
    }
  }
  throw new Error(`Unable to open transaction for store "${storeName}".`);
}

function readFallbackConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(LS_CONVS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeFallbackConversations(updater: (prev: Conversation[]) => Conversation[]): void {
  try {
    const next = updater(readFallbackConversations());
    localStorage.setItem(LS_CONVS_KEY, JSON.stringify(next.slice(0, 30)));
  } catch {
    // Ignore localStorage quota failures
  }
}

export async function getAllConversations(): Promise<Conversation[]> {
  try {
    const items = await runWithTransaction(STORE_CONVERSATIONS, 'readonly', (store) =>
      wrapRequest<Conversation[]>(store.getAll())
    );
    return items.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return readFallbackConversations().sort((a, b) => b.updatedAt - a.updatedAt);
  }
}

async function persistConversationNow(conversation: Conversation): Promise<void> {
  writeFallbackConversations((prev) => {
    const filtered = prev.filter((c) => c.id !== conversation.id);
    return [conversation, ...filtered].sort((a, b) => b.updatedAt - a.updatedAt);
  });

  try {
    await runWithTransaction(STORE_CONVERSATIONS, 'readwrite', async (store, tx) => {
      store.put(conversation);
      await waitTransaction(tx);
    });
  } catch {
    // Fallback already mirrored safely in localStorage/memory
  }
}

export async function saveConversation(conversation: Conversation): Promise<void> {
  // Coalesce high-frequency streaming updates (e.g. every SSE delta) to avoid IDB transaction churn on WebKit
  const existingTimer = pendingConvSaves.get(conversation.id);
  if (existingTimer !== undefined) {
    window.clearTimeout(existingTimer);
  }

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      pendingConvSaves.delete(conversation.id);
      void persistConversationNow(conversation).finally(resolve);
    }, 180);
    pendingConvSaves.set(conversation.id, timer);
  });
}

export async function deleteConversation(id: string): Promise<void> {
  const existingTimer = pendingConvSaves.get(id);
  if (existingTimer !== undefined) {
    window.clearTimeout(existingTimer);
    pendingConvSaves.delete(id);
  }
  writeFallbackConversations((prev) => prev.filter((c) => c.id !== id));

  try {
    await runWithTransaction(STORE_CONVERSATIONS, 'readwrite', async (store, tx) => {
      store.delete(id);
      await waitTransaction(tx);
    });
  } catch {
    // Fallback already updated
  }
}

export async function clearAllConversations(): Promise<void> {
  for (const timer of pendingConvSaves.values()) {
    window.clearTimeout(timer);
  }
  pendingConvSaves.clear();
  writeFallbackConversations(() => []);

  try {
    await runWithTransaction(STORE_CONVERSATIONS, 'readwrite', async (store, tx) => {
      store.clear();
      await waitTransaction(tx);
    });
  } catch {
    // Fallback already cleared
  }
}

export async function getAllImages(): Promise<GalleryImage[]> {
  try {
    const items = await runWithTransaction(STORE_IMAGES, 'readonly', (store) =>
      wrapRequest<GalleryImage[]>(store.getAll())
    );
    return items.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function saveImage(image: GalleryImage): Promise<void> {
  try {
    await runWithTransaction(STORE_IMAGES, 'readwrite', async (store, tx) => {
      store.put(image);
      await waitTransaction(tx);
    });
  } catch {
    // Keep UI responsive even if storage quota is full
  }
}

export async function deleteImage(id: string): Promise<void> {
  try {
    await runWithTransaction(STORE_IMAGES, 'readwrite', async (store, tx) => {
      store.delete(id);
      await waitTransaction(tx);
    });
  } catch {
    // Ignore storage error
  }
}

export async function clearAllImages(): Promise<void> {
  try {
    await runWithTransaction(STORE_IMAGES, 'readwrite', async (store, tx) => {
      store.clear();
      await waitTransaction(tx);
    });
  } catch {
    // Ignore storage error
  }
}

export async function getSettings(): Promise<DoomsSettings> {
  try {
    const record = await runWithTransaction(STORE_SETTINGS, 'readonly', (store) =>
      wrapRequest<{ key: string; value: DoomsSettings } | undefined>(
        store.get('user-preferences')
      )
    );
    if (record?.value) {
      return { ...DEFAULT_SETTINGS, ...record.value };
    }
  } catch {
    try {
      const raw = localStorage.getItem(LS_SETTINGS_KEY);
      if (raw) {
        return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<DoomsSettings>) };
      }
    } catch {
      // Ignore fallback error
    }
  }
  return DEFAULT_SETTINGS;
}

export async function saveSettings(settings: DoomsSettings): Promise<void> {
  try {
    localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore localStorage error
  }
  try {
    await runWithTransaction(STORE_SETTINGS, 'readwrite', async (store, tx) => {
      store.put({ key: 'user-preferences', value: settings });
      await waitTransaction(tx);
    });
  } catch {
    // Fallback already written
  }
}

export async function getStorageStats(): Promise<StorageStats> {
  const [conversations, images] = await Promise.all([
    getAllConversations(),
    getAllImages(),
  ]);
  const messageCount = conversations.reduce((acc, c) => acc + c.messages.length, 0);

  let estimatedBytes = 0;
  let quotaBytes: number | null = null;

  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const estimate = await navigator.storage.estimate();
      if (typeof estimate.usage === 'number') {
        estimatedBytes = estimate.usage;
      }
      if (typeof estimate.quota === 'number') {
        quotaBytes = estimate.quota;
      }
    } catch {
      // Ignore estimate errors
    }
  }

  if (estimatedBytes === 0) {
    const convSize = new Blob([JSON.stringify(conversations)]).size;
    const imgSize = images.reduce((acc, img) => acc + img.dataUrl.length, 0);
    estimatedBytes = convSize + imgSize;
  }

  return {
    conversationCount: conversations.length,
    messageCount,
    imageCount: images.length,
    estimatedBytes,
    quotaBytes,
  };
}
