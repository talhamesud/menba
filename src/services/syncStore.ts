import type {
  AutoBackupMetadata,
  GoogleSyncProfile,
  SyncBaseSnapshot,
  SyncConflict,
  SyncEntityType,
  SyncTombstone,
} from '../types/models';

const SYNC_DB_NAME = 'menba_sync_db_v1';
const SYNC_DB_VERSION = 1;
const KV_STORE = 'kv';

const KEY_PROFILE = 'google_sync_profile';
const KEY_DEVICE_ID = 'device_id';
const KEY_BASE_SNAPSHOT = 'sync_base_snapshot';
const KEY_TOMBSTONES = 'local_tombstones';
const KEY_CONFLICTS = 'pending_conflicts';
const KEY_PREFS_DIRTY_AT = 'prefs_dirty_at';
const KEY_AUTO_BACKUP_META = 'auto_backup_meta';

let syncDbPromise: Promise<IDBDatabase | null> | null = null;
const memoryFallback = new Map<string, unknown>();

function openSyncDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (syncDbPromise) return syncDbPromise;

  syncDbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(SYNC_DB_NAME, SYNC_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(KV_STORE)) {
          db.createObjectStore(KV_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          syncDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return syncDbPromise;
}

async function readKv<T>(key: string, fallback: T): Promise<T> {
  const db = await openSyncDatabase();
  if (!db) {
    return memoryFallback.has(key) ? (memoryFallback.get(key) as T) : fallback;
  }

  return new Promise<T>((resolve) => {
    try {
      const tx = db.transaction(KV_STORE, 'readonly');
      const store = tx.objectStore(KV_STORE);
      const req = store.get(key);
      req.onsuccess = () => {
        if (req.result === undefined) {
          resolve(memoryFallback.has(key) ? (memoryFallback.get(key) as T) : fallback);
        } else {
          memoryFallback.set(key, req.result);
          resolve(req.result as T);
        }
      };
      req.onerror = () => {
        resolve(memoryFallback.has(key) ? (memoryFallback.get(key) as T) : fallback);
      };
    } catch {
      resolve(memoryFallback.has(key) ? (memoryFallback.get(key) as T) : fallback);
    }
  });
}

async function writeKv<T>(key: string, value: T): Promise<void> {
  memoryFallback.set(key, value);
  const db = await openSyncDatabase();
  if (!db) return;

  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(KV_STORE, 'readwrite');
      const store = tx.objectStore(KV_STORE);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function writeKvStrict<T>(key: string, value: T): Promise<void> {
  const prevExists = memoryFallback.has(key);
  const prevValue = memoryFallback.get(key);
  const rollbackMemory = () => {
    if (prevExists) {
      memoryFallback.set(key, prevValue);
    } else {
      memoryFallback.delete(key);
    }
  };

  const db = await openSyncDatabase();
  if (!db) {
    rollbackMemory();
    throw new Error(
      'Kalıcı depolama (IndexedDB) kullanılamıyor veya açılamadı; senkronizasyon durumu güvenli şekilde kaydedilemedi.',
    );
  }

  memoryFallback.set(key, value);

  return new Promise<void>((resolve, reject) => {
    try {
      const tx = db.transaction(KV_STORE, 'readwrite');
      const store = tx.objectStore(KV_STORE);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        rollbackMemory();
        reject(tx.error ?? new Error('Senkronizasyon durumu IndexedDB’ye yazılamadı.'));
      };
      tx.onabort = () => {
        rollbackMemory();
        reject(tx.error ?? new Error('Senkronizasyon durumu yazma işlemi iptal edildi.'));
      };
    } catch (err) {
      rollbackMemory();
      reject(err instanceof Error ? err : new Error('Senkronizasyon durumu kaydedilemedi.'));
    }
  });
}

async function deleteKvStrict(key: string): Promise<void> {
  const prevExists = memoryFallback.has(key);
  const prevValue = memoryFallback.get(key);
  const rollbackMemory = () => {
    if (prevExists) {
      memoryFallback.set(key, prevValue);
    } else {
      memoryFallback.delete(key);
    }
  };

  const db = await openSyncDatabase();
  if (!db) {
    rollbackMemory();
    throw new Error(
      'Kalıcı depolama (IndexedDB) kullanılamıyor veya açılamadı; senkronizasyon kaydı güvenli şekilde silinemedi.',
    );
  }

  memoryFallback.delete(key);

  return new Promise<void>((resolve, reject) => {
    try {
      const tx = db.transaction(KV_STORE, 'readwrite');
      const store = tx.objectStore(KV_STORE);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        rollbackMemory();
        reject(tx.error ?? new Error('Senkronizasyon kaydı silinemedi.'));
      };
      tx.onabort = () => {
        rollbackMemory();
        reject(tx.error ?? new Error('Senkronizasyon kaydı silme işlemi iptal edildi.'));
      };
    } catch (err) {
      rollbackMemory();
      reject(err instanceof Error ? err : new Error('Senkronizasyon kaydı silinemedi.'));
    }
  });
}

async function deleteKv(key: string): Promise<void> {
  memoryFallback.delete(key);
  const db = await openSyncDatabase();
  if (!db) return;

  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(KV_STORE, 'readwrite');
      const store = tx.objectStore(KV_STORE);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getOrCreateDeviceId(): Promise<string> {
  const existing = await readKv<string | null>(KEY_DEVICE_ID, null);
  if (existing && typeof existing === 'string') return existing;
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const deviceId = `dev_${randomPart}`;
  await writeKv(KEY_DEVICE_ID, deviceId);
  return deviceId;
}

export async function loadSyncProfile(): Promise<GoogleSyncProfile | null> {
  return readKv<GoogleSyncProfile | null>(KEY_PROFILE, null);
}

export async function saveSyncProfile(profile: GoogleSyncProfile | null): Promise<void> {
  if (!profile) {
    await deleteKv(KEY_PROFILE);
    return;
  }
  await writeKv(KEY_PROFILE, profile);
}

export async function loadSyncBaseSnapshot(): Promise<SyncBaseSnapshot | null> {
  return readKv<SyncBaseSnapshot | null>(KEY_BASE_SNAPSHOT, null);
}

export async function saveSyncBaseSnapshot(snapshot: SyncBaseSnapshot | null): Promise<void> {
  if (!snapshot) {
    await deleteKv(KEY_BASE_SNAPSHOT);
    return;
  }
  await writeKv(KEY_BASE_SNAPSHOT, snapshot);
}

export async function saveSyncBaseSnapshotStrict(snapshot: SyncBaseSnapshot | null): Promise<void> {
  if (!snapshot) {
    await deleteKvStrict(KEY_BASE_SNAPSHOT);
    return;
  }
  await writeKvStrict(KEY_BASE_SNAPSHOT, snapshot);
}

export async function loadLocalTombstones(): Promise<SyncTombstone[]> {
  const list = await readKv<SyncTombstone[]>(KEY_TOMBSTONES, []);
  return Array.isArray(list) ? list : [];
}

export async function saveLocalTombstones(tombstones: SyncTombstone[]): Promise<void> {
  await writeKv(KEY_TOMBSTONES, tombstones);
}

export async function saveLocalTombstonesStrict(tombstones: SyncTombstone[]): Promise<void> {
  await writeKvStrict(KEY_TOMBSTONES, tombstones);
}

export async function recordLocalTombstones(
  entries: Array<{ entityType: SyncEntityType; id: string; deletedAt: string; baseSyncVersion?: number }>,
): Promise<SyncTombstone[]> {
  if (entries.length === 0) return loadLocalTombstones();
  const current = await loadLocalTombstones();
  const byKey = new Map<string, SyncTombstone>();
  for (const item of current) {
    byKey.set(`${item.entityType}:${item.id}`, item);
  }
  for (const entry of entries) {
    byKey.set(`${entry.entityType}:${entry.id}`, entry);
  }
  const next = Array.from(byKey.values());
  await saveLocalTombstones(next);
  return next;
}

export async function removeLocalTombstonesForIds(
  entityType: SyncEntityType,
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  const idSet = new Set(ids);
  const current = await loadLocalTombstones();
  const filtered = current.filter((t) => !(t.entityType === entityType && idSet.has(t.id)));
  if (filtered.length !== current.length) {
    await saveLocalTombstones(filtered);
  }
}

export async function loadPendingConflicts(): Promise<SyncConflict[]> {
  const list = await readKv<SyncConflict[]>(KEY_CONFLICTS, []);
  return Array.isArray(list) ? list : [];
}

export async function savePendingConflicts(conflicts: SyncConflict[]): Promise<void> {
  await writeKv(KEY_CONFLICTS, conflicts);
}

export async function savePendingConflictsStrict(conflicts: SyncConflict[]): Promise<void> {
  await writeKvStrict(KEY_CONFLICTS, conflicts);
}

export async function loadPrefsDirtyAt(): Promise<string | null> {
  return readKv<string | null>(KEY_PREFS_DIRTY_AT, null);
}

export async function savePrefsDirtyAt(timestamp: string | null): Promise<void> {
  if (!timestamp) {
    await deleteKv(KEY_PREFS_DIRTY_AT);
    return;
  }
  await writeKv(KEY_PREFS_DIRTY_AT, timestamp);
}

const DEFAULT_AUTO_BACKUP_META: AutoBackupMetadata = {
  enabled: true,
};

export async function loadAutoBackupMeta(): Promise<AutoBackupMetadata> {
  const raw = await readKv<Partial<AutoBackupMetadata> | null>(KEY_AUTO_BACKUP_META, null);
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_AUTO_BACKUP_META };
  }
  return {
    enabled: raw.enabled !== false,
    ...(typeof raw.lastBackupAt === 'string' ? { lastBackupAt: raw.lastBackupAt } : {}),
    ...(typeof raw.lastBackupFingerprint === 'string'
      ? { lastBackupFingerprint: raw.lastBackupFingerprint }
      : {}),
    ...(typeof raw.lastAttemptAt === 'string' ? { lastAttemptAt: raw.lastAttemptAt } : {}),
    ...(typeof raw.driveBackupCount === 'number' && Number.isFinite(raw.driveBackupCount)
      ? { driveBackupCount: raw.driveBackupCount }
      : {}),
    ...(typeof raw.lastBackupFileName === 'string'
      ? { lastBackupFileName: raw.lastBackupFileName }
      : {}),
    ...(typeof raw.lastError === 'string' ? { lastError: raw.lastError } : {}),
  };
}

export async function saveAutoBackupMeta(meta: AutoBackupMetadata): Promise<void> {
  await writeKv(KEY_AUTO_BACKUP_META, meta);
}

export async function clearAllSyncState(): Promise<void> {
  await Promise.all([
    deleteKv(KEY_PROFILE),
    deleteKv(KEY_BASE_SNAPSHOT),
    deleteKv(KEY_TOMBSTONES),
    deleteKv(KEY_CONFLICTS),
    deleteKv(KEY_PREFS_DIRTY_AT),
    deleteKv(KEY_AUTO_BACKUP_META),
  ]);
}
