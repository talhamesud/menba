import type { ImageAttribution } from '../types/models';
import { blobToDataUrl, dataUrlToBlob } from '../utils/imageUtils';

export interface StoredImageRecord {
  id: string;
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  createdAt: string;
  attribution?: ImageAttribution;
}

export interface SerializedMediaAsset {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  attribution?: ImageAttribution;
}

const DB_NAME = 'atlas_media_db_v1';
const DB_VERSION = 1;
const STORE_NAME = 'images';
const IMAGE_ID_ATTR_RE = /data-atlas-image-id\s*=\s*["'](img_[a-zA-Z0-9_-]{4,80})["']/g;

let dbPromise: Promise<IDBDatabase | null> | null = null;
const objectUrlCache = new Map<string, string>();
const memoryFallbackStore = new Map<string, StoredImageRecord>();
const pendingUrlResolvers = new Map<string, Promise<string | null>>();
const imageStoreListeners = new Set<(imageId: string) => void>();

export function subscribeImageStoreUpdates(listener: (imageId: string) => void): () => void {
  imageStoreListeners.add(listener);
  return () => {
    imageStoreListeners.delete(listener);
  };
}

function notifyImageStoreUpdate(imageId: string): void {
  for (const listener of imageStoreListeners) {
    try {
      listener(imageId);
    } catch {
      // Ignore subscriber errors
    }
  }
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        resolve(null);
      };
      request.onblocked = () => {
        resolve(null);
      };
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function getFromDb(db: IDBDatabase, id: string): Promise<StoredImageRecord | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => resolve((req.result as StoredImageRecord | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function putInDb(db: IDBDatabase, record: StoredImageRecord): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function getAllKeysFromDb(db: IDBDatabase): Promise<string[]> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys();
      req.onsuccess = () => {
        const keys = Array.isArray(req.result)
          ? req.result.filter((k): k is string => typeof k === 'string')
          : [];
        resolve(keys);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

const VALID_IMAGE_ID_RE = /^img_[a-zA-Z0-9_-]{4,80}$/;

function getAllRecordsFromDb(db: IDBDatabase): Promise<StoredImageRecord[]> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result)
          ? req.result.filter(
              (item): item is StoredImageRecord =>
                Boolean(item) &&
                typeof item === 'object' &&
                typeof (item as StoredImageRecord).id === 'string' &&
                (item as StoredImageRecord).blob instanceof Blob,
            )
          : [];
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

function deleteKeysFromDb(db: IDBDatabase, ids: string[]): Promise<void> {
  if (ids.length === 0) return Promise.resolve();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      ids.forEach((id) => store.delete(id));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function extractImageIdsFromHtml(html: string): string[] {
  if (!html) return [];
  const ids = new Set<string>();
  let match: RegExpExecArray | null;
  IMAGE_ID_ATTR_RE.lastIndex = 0;
  while ((match = IMAGE_ID_ATTR_RE.exec(html)) !== null) {
    ids.add(match[1]);
  }
  return Array.from(ids);
}

export function collectWorkspaceImageIds(
  notes: Array<{ contentHtml: string; coverImageId?: string | null }>,
): Set<string> {
  const ids = new Set<string>();
  for (const note of notes) {
    for (const id of extractImageIdsFromHtml(note.contentHtml)) {
      ids.add(id);
    }
    if (typeof note.coverImageId === 'string' && VALID_IMAGE_ID_RE.test(note.coverImageId)) {
      ids.add(note.coverImageId);
    }
  }
  return ids;
}

export function sanitizeImageAttribution(raw: unknown): ImageAttribution | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const provider =
    obj.provider === 'pixabay' || obj.provider === 'wikimedia' ? obj.provider : null;
  if (!provider) return undefined;
  const photographerName =
    typeof obj.photographerName === 'string' ? obj.photographerName.trim().slice(0, 140) : '';
  if (!photographerName) return undefined;

  const normalizeHttps = (val: unknown): string | undefined => {
    if (typeof val !== 'string' || !val.trim()) return undefined;
    try {
      const parsed = new URL(val.trim());
      return parsed.protocol === 'https:' ? parsed.toString() : undefined;
    } catch {
      return undefined;
    }
  };

  const cleanText = (val: unknown, maxLen: number): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const cleaned = val.trim().slice(0, maxLen);
    return cleaned || undefined;
  };

  const photographerUrl = normalizeHttps(obj.photographerUrl);
  const sourceUrl = normalizeHttps(obj.sourceUrl);
  const licenseName = cleanText(obj.licenseName, 120);
  const licenseUrl = normalizeHttps(obj.licenseUrl);
  const fileName = cleanText(obj.fileName, 180);
  const description = cleanText(obj.description, 260);

  return {
    provider,
    photographerName,
    ...(photographerUrl ? { photographerUrl } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
    ...(licenseName ? { licenseName } : {}),
    ...(licenseUrl ? { licenseUrl } : {}),
    ...(fileName ? { fileName } : {}),
    ...(description ? { description } : {}),
  };
}

export async function saveImageToStore(input: {
  id: string;
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  attribution?: ImageAttribution;
}): Promise<{ storedInIdb: boolean; objectUrl: string; fallbackDataUrl?: string }> {
  const attribution = sanitizeImageAttribution(input.attribution);
  const record: StoredImageRecord = {
    id: input.id,
    blob: input.blob,
    mimeType: input.mimeType,
    width: input.width,
    height: input.height,
    createdAt: new Date().toISOString(),
    ...(attribution ? { attribution } : {}),
  };

  memoryFallbackStore.set(record.id, record);
  const existingUrl = objectUrlCache.get(record.id);
  const objectUrl = existingUrl || URL.createObjectURL(record.blob);
  objectUrlCache.set(record.id, objectUrl);

  const db = await openDatabase();
  if (db) {
    const ok = await putInDb(db, record);
    if (ok) {
      notifyImageStoreUpdate(record.id);
      return { storedInIdb: true, objectUrl };
    }
  }

  // Fallback for environments where IndexedDB is disabled
  const fallbackDataUrl = await blobToDataUrl(record.blob);
  notifyImageStoreUpdate(record.id);
  return { storedInIdb: false, objectUrl, fallbackDataUrl };
}

export async function hasImageInStore(id: string): Promise<boolean> {
  if (memoryFallbackStore.has(id)) return true;
  const record = await getImageRecord(id);
  return Boolean(record && record.blob instanceof Blob);
}

export async function getImageRecord(id: string): Promise<StoredImageRecord | null> {
  const cached = memoryFallbackStore.get(id);
  if (cached) return cached;

  const db = await openDatabase();
  if (!db) return null;

  const fromDb = await getFromDb(db, id);
  if (fromDb) {
    memoryFallbackStore.set(id, fromDb);
    return fromDb;
  }
  return null;
}

export async function getImageObjectUrl(id: string): Promise<string | null> {
  const cachedUrl = objectUrlCache.get(id);
  if (cachedUrl) return cachedUrl;

  const inflight = pendingUrlResolvers.get(id);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      const record = await getImageRecord(id);
      if (!record || !(record.blob instanceof Blob)) return null;
      const url = URL.createObjectURL(record.blob);
      objectUrlCache.set(id, url);
      return url;
    } finally {
      pendingUrlResolvers.delete(id);
    }
  })();

  pendingUrlResolvers.set(id, task);
  return task;
}

export async function hydrateImagesInElement(root: HTMLElement): Promise<void> {
  const imgs = Array.from(root.querySelectorAll<HTMLImageElement>('img[data-atlas-image-id]'));
  if (imgs.length === 0) return;

  await Promise.all(
    imgs.map(async (img) => {
      const id = (img.getAttribute('data-atlas-image-id') || '').trim();
      if (!id) return;
      const currentSrc = img.getAttribute('src') || '';
      const cachedUrl = objectUrlCache.get(id);
      if (cachedUrl && currentSrc === cachedUrl) return;

      const resolvedUrl = await getImageObjectUrl(id);
      if (resolvedUrl && img.isConnected) {
        if (img.getAttribute('src') !== resolvedUrl) {
          img.setAttribute('src', resolvedUrl);
        }
        img.removeAttribute('data-image-missing');
      } else if (!currentSrc && img.isConnected) {
        img.setAttribute('data-image-missing', 'true');
      }
    }),
  );
}

export interface StoredImageLibraryEntry {
  record: StoredImageRecord;
  objectUrl: string;
}

export async function listStoredImages(allowedIds?: Set<string>): Promise<StoredImageLibraryEntry[]> {
  const byId = new Map<string, StoredImageRecord>();

  for (const [id, record] of memoryFallbackStore.entries()) {
    if (record.blob instanceof Blob && (!allowedIds || allowedIds.has(id))) {
      byId.set(id, record);
    }
  }

  const db = await openDatabase();
  if (db) {
    const dbRecords = await getAllRecordsFromDb(db);
    for (const record of dbRecords) {
      if (!allowedIds || allowedIds.has(record.id)) {
        memoryFallbackStore.set(record.id, record);
        if (!byId.has(record.id)) {
          byId.set(record.id, record);
        }
      }
    }
  }

  const sorted = Array.from(byId.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  const entries: StoredImageLibraryEntry[] = [];
  for (const record of sorted) {
    let url = objectUrlCache.get(record.id);
    if (!url) {
      url = URL.createObjectURL(record.blob);
      objectUrlCache.set(record.id, url);
    }
    entries.push({ record, objectUrl: url });
  }
  return entries;
}

export async function exportMediaAssetsForNotes(
  notes: Array<{ contentHtml: string; coverImageId?: string | null }>,
): Promise<Record<string, SerializedMediaAsset>> {
  const ids = Array.from(collectWorkspaceImageIds(notes));
  const result: Record<string, SerializedMediaAsset> = {};

  await Promise.all(
    ids.map(async (id) => {
      const record = await getImageRecord(id);
      if (!record || !(record.blob instanceof Blob)) return;
      try {
        const dataUrl = await blobToDataUrl(record.blob);
        const attribution = sanitizeImageAttribution(record.attribution);
        result[id] = {
          dataUrl,
          mimeType: record.mimeType || record.blob.type || 'image/webp',
          width: record.width || 0,
          height: record.height || 0,
          ...(attribution ? { attribution } : {}),
        };
      } catch {
        // Ignore single unreadable asset
      }
    }),
  );

  return result;
}

export async function importMediaAssetsFromBackup(rawAssets: unknown): Promise<number> {
  if (!rawAssets || typeof rawAssets !== 'object' || Array.isArray(rawAssets)) {
    return 0;
  }

  const entries = Object.entries(rawAssets as Record<string, unknown>);
  let importedCount = 0;

  for (const [id, rawItem] of entries) {
    if (!/^img_[a-zA-Z0-9_-]{4,80}$/.test(id)) continue;
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as Record<string, unknown>;
    if (typeof item.dataUrl !== 'string') continue;

    const blob = dataUrlToBlob(item.dataUrl);
    if (!blob) continue;

    const width = typeof item.width === 'number' && item.width > 0 ? Math.round(item.width) : 0;
    const height = typeof item.height === 'number' && item.height > 0 ? Math.round(item.height) : 0;
    const mimeType = typeof item.mimeType === 'string' && item.mimeType ? item.mimeType : blob.type;
    const attribution = sanitizeImageAttribution(item.attribution);

    await saveImageToStore({ id, blob, mimeType, width, height, attribution });
    importedCount++;
  }

  return importedCount;
}

export async function pruneUnusedImages(activeIds: Set<string>): Promise<void> {
  for (const id of Array.from(memoryFallbackStore.keys())) {
    if (!activeIds.has(id)) {
      memoryFallbackStore.delete(id);
      const cachedUrl = objectUrlCache.get(id);
      if (cachedUrl) {
        URL.revokeObjectURL(cachedUrl);
        objectUrlCache.delete(id);
      }
    }
  }

  const db = await openDatabase();
  if (!db) return;

  const allKeys = await getAllKeysFromDb(db);
  const unused = allKeys.filter((id) => !activeIds.has(id));
  if (unused.length > 0) {
    await deleteKeysFromDb(db, unused);
  }
}

export async function clearAllImagesFromStore(): Promise<void> {
  await pruneUnusedImages(new Set());
}
