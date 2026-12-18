const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export const MENBA_ROOT_FOLDER_NAME = 'Menba';
export const MENBA_NOTES_FOLDER_NAME = 'notes';
export const MENBA_MEDIA_FOLDER_NAME = 'media';
export const MENBA_BACKUPS_FOLDER_NAME = 'backups';
export const MENBA_SYNC_INDEX_FILENAME = 'menba-sync-index.json';

export class DriveApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
    this.code = code;
  }
}

export interface DriveUserInfo {
  emailAddress: string;
  displayName?: string;
}

export interface DriveFileMeta {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  headRevisionId?: string;
  size?: string;
  trashed?: boolean;
}

export interface MenbaDriveFolders {
  rootId: string;
  notesId: string;
  mediaId: string;
  backupsId: string;
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function parseDriveError(resp: Response): Promise<DriveApiError> {
  let rawMessage = '';
  let reason = '';
  try {
    const json = (await resp.json()) as {
      error?: { message?: string; errors?: Array<{ reason?: string }> };
    };
    rawMessage = json.error?.message || '';
    reason = json.error?.errors?.[0]?.reason || '';
  } catch {
    // Ignore non-JSON body
  }

  if (resp.status === 401) {
    return new DriveApiError(
      'Google Drive oturum süreniz doldu veya erişim yetkisi geçersiz. Lütfen yeniden bağlanın.',
      401,
      reason || 'unauthorized',
    );
  }
  if (resp.status === 403) {
    if (reason === 'storageQuotaExceeded') {
      return new DriveApiError(
        'Google Drive depolama kotanız dolu görünüyor. Yer açtıktan sonra tekrar deneyin.',
        403,
        reason,
      );
    }
    if (reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded') {
      return new DriveApiError(
        'Google Drive istek sınırına ulaşıldı. Biraz sonra tekrar denenecek.',
        429,
        reason,
      );
    }
    return new DriveApiError(
      rawMessage || 'Google Drive dosya erişimi reddedildi. Uygulama izinlerini kontrol edin.',
      403,
      reason,
    );
  }
  if (resp.status === 404) {
    return new DriveApiError('İstenen Google Drive dosyası veya klasörü bulunamadı.', 404, reason);
  }
  if (resp.status === 412 || resp.status === 409) {
    return new DriveApiError(
      'Bulut dizini başka bir cihaz tarafından güncellendi; yeniden birleştiriliyor.',
      resp.status,
      reason,
    );
  }
  if (resp.status === 429) {
    return new DriveApiError(
      'Google Drive geçici hız sınırına ulaşıldı. Kısa süre sonra tekrar deneyin.',
      429,
      reason,
    );
  }
  return new DriveApiError(
    rawMessage || `Google Drive hatası (HTTP ${resp.status}).`,
    resp.status,
    reason,
  );
}

async function driveFetch(
  accessToken: string,
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${accessToken}`);
  const resp = await fetch(url, { ...init, headers });
  if (!resp.ok) {
    throw await parseDriveError(resp);
  }
  return resp;
}

export async function fetchDriveUserInfo(accessToken: string): Promise<DriveUserInfo> {
  const url = `${DRIVE_API_BASE}/about?fields=user(displayName,emailAddress)`;
  const resp = await driveFetch(accessToken, url);
  const data = (await resp.json()) as {
    user?: { emailAddress?: string; displayName?: string };
  };
  const emailAddress = data.user?.emailAddress?.trim() || '';
  if (!emailAddress) {
    throw new DriveApiError('Google hesap e-posta bilgisi alınamadı.', 502);
  }
  return {
    emailAddress,
    ...(data.user?.displayName ? { displayName: data.user.displayName.trim() } : {}),
  };
}

export async function getFileMeta(
  accessToken: string,
  fileId: string,
): Promise<DriveFileMeta | null> {
  try {
    const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(
      fileId,
    )}?fields=id,name,mimeType,modifiedTime,headRevisionId,size,trashed`;
    const resp = await driveFetch(accessToken, url);
    const meta = (await resp.json()) as DriveFileMeta;
    if (meta.trashed) return null;
    return meta;
  } catch (err) {
    if (err instanceof DriveApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function findFolderByName(
  accessToken: string,
  name: string,
  parentId?: string,
): Promise<DriveFileMeta | null> {
  const escaped = escapeDriveQueryValue(name);
  const parentClause = parentId
    ? `'${escapeDriveQueryValue(parentId)}' in parents`
    : `'root' in parents`;
  const q = `mimeType = 'application/vnd.google-apps.folder' and name = '${escaped}' and trashed = false and ${parentClause}`;
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(
    q,
  )}&fields=files(id,name,mimeType,modifiedTime)&orderBy=createdTime asc&pageSize=10`;
  const resp = await driveFetch(accessToken, url);
  const data = (await resp.json()) as { files?: DriveFileMeta[] };
  return data.files?.[0] ?? null;
}

export async function createFolder(
  accessToken: string,
  name: string,
  parentId?: string,
): Promise<DriveFileMeta> {
  const metadata: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
    ...(parentId ? { parents: [parentId] } : {}),
  };
  const resp = await driveFetch(
    accessToken,
    `${DRIVE_API_BASE}/files?fields=id,name,mimeType,modifiedTime`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(metadata),
    },
  );
  return (await resp.json()) as DriveFileMeta;
}

async function ensureFolder(
  accessToken: string,
  name: string,
  parentId?: string,
  cachedId?: string,
): Promise<string> {
  if (cachedId) {
    const meta = await getFileMeta(accessToken, cachedId);
    if (meta && meta.mimeType === 'application/vnd.google-apps.folder') {
      return meta.id;
    }
  }
  const existing = await findFolderByName(accessToken, name, parentId);
  if (existing) return existing.id;
  const created = await createFolder(accessToken, name, parentId);
  return created.id;
}

export async function ensureMenbaFolderTree(
  accessToken: string,
  cachedRootFolderId?: string,
): Promise<MenbaDriveFolders> {
  const rootId = await ensureFolder(
    accessToken,
    MENBA_ROOT_FOLDER_NAME,
    undefined,
    cachedRootFolderId,
  );
  const [notesId, mediaId, backupsId] = await Promise.all([
    ensureFolder(accessToken, MENBA_NOTES_FOLDER_NAME, rootId),
    ensureFolder(accessToken, MENBA_MEDIA_FOLDER_NAME, rootId),
    ensureFolder(accessToken, MENBA_BACKUPS_FOLDER_NAME, rootId),
  ]);
  return { rootId, notesId, mediaId, backupsId };
}

export async function findFileInFolder(
  accessToken: string,
  parentId: string,
  fileName: string,
): Promise<DriveFileMeta | null> {
  const q = `name = '${escapeDriveQueryValue(fileName)}' and '${escapeDriveQueryValue(
    parentId,
  )}' in parents and trashed = false`;
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(
    q,
  )}&fields=files(id,name,mimeType,modifiedTime,headRevisionId,size)&pageSize=5`;
  const resp = await driveFetch(accessToken, url);
  const data = (await resp.json()) as { files?: DriveFileMeta[] };
  return data.files?.[0] ?? null;
}

export async function listFilesInFolder(
  accessToken: string,
  parentId: string,
): Promise<DriveFileMeta[]> {
  const files: DriveFileMeta[] = [];
  let pageToken: string | undefined;

  do {
    const q = `'${escapeDriveQueryValue(parentId)}' in parents and trashed = false`;
    const url = new URL(`${DRIVE_API_BASE}/files`);
    url.searchParams.set('q', q);
    url.searchParams.set('fields', 'nextPageToken,files(id,name,mimeType,modifiedTime,headRevisionId,size)');
    url.searchParams.set('pageSize', '200');
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const resp = await driveFetch(accessToken, url.toString());
    const data = (await resp.json()) as {
      nextPageToken?: string;
      files?: DriveFileMeta[];
    };
    if (Array.isArray(data.files)) {
      files.push(...data.files);
    }
    pageToken = data.nextPageToken;
  } while (pageToken);

  return files;
}

export async function downloadJsonFile<T>(
  accessToken: string,
  fileId: string,
): Promise<{ data: T; headRevisionId?: string }> {
  const [meta, contentResp] = await Promise.all([
    getFileMeta(accessToken, fileId),
    driveFetch(accessToken, `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`),
  ]);
  const data = (await contentResp.json()) as T;
  return {
    data,
    ...(meta?.headRevisionId ? { headRevisionId: meta.headRevisionId } : {}),
  };
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  contentBlob: Blob,
  contentType: string,
): { body: Blob; boundary: string } {
  const boundary = `menba_boundary_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const metaPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${contentType}\r\n\r\n`;
  const closing = `\r\n--${boundary}--`;
  const body = new Blob([metaPart, contentBlob, closing], {
    type: `multipart/related; boundary=${boundary}`,
  });
  return { body, boundary };
}

export async function uploadJsonFile(
  accessToken: string,
  params: {
    fileId?: string;
    parentId: string;
    name: string;
    data?: unknown;
    rawJsonText?: string;
    expectedHeadRevisionId?: string;
  },
): Promise<DriveFileMeta> {
  const jsonText =
    typeof params.rawJsonText === 'string' ? params.rawJsonText : JSON.stringify(params.data);
  const blob = new Blob([jsonText], { type: 'application/json; charset=UTF-8' });

  if (params.fileId) {
    // Check optimistic lock before overwriting an existing shared index file
    if (params.expectedHeadRevisionId) {
      const currentMeta = await getFileMeta(accessToken, params.fileId);
      if (
        currentMeta?.headRevisionId &&
        currentMeta.headRevisionId !== params.expectedHeadRevisionId
      ) {
        throw new DriveApiError(
          'Bulut dizini eşitleme sırasında başka bir cihazda değişti; yeniden birleştiriliyor.',
          409,
          'concurrent_modification',
        );
      }
    }

    const resp = await driveFetch(
      accessToken,
      `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(
        params.fileId,
      )}?uploadType=media&fields=id,name,mimeType,modifiedTime,headRevisionId,size`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: blob,
      },
    );
    return (await resp.json()) as DriveFileMeta;
  }

  const { body, boundary } = buildMultipartBody(
    {
      name: params.name,
      parents: [params.parentId],
      mimeType: 'application/json',
    },
    blob,
    'application/json; charset=UTF-8',
  );

  const resp = await driveFetch(
    accessToken,
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,headRevisionId,size`,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    },
  );
  return (await resp.json()) as DriveFileMeta;
}

export async function uploadBinaryMediaFile(
  accessToken: string,
  params: {
    parentId: string;
    fileName: string;
    blob: Blob;
    mimeType: string;
  },
): Promise<DriveFileMeta> {
  const safeMime = params.mimeType || params.blob.type || 'image/webp';
  const { body, boundary } = buildMultipartBody(
    {
      name: params.fileName,
      parents: [params.parentId],
      mimeType: safeMime,
    },
    params.blob,
    safeMime,
  );

  const resp = await driveFetch(
    accessToken,
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size`,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    },
  );
  return (await resp.json()) as DriveFileMeta;
}

export async function downloadBinaryMediaFile(
  accessToken: string,
  fileId: string,
): Promise<Blob> {
  const resp = await driveFetch(
    accessToken,
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
  );
  return resp.blob();
}

export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  try {
    await driveFetch(accessToken, `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
    });
  } catch (err) {
    if (err instanceof DriveApiError && err.status === 404) {
      return;
    }
    throw err;
  }
}
