import {
  normalizeDashboardRecentCount,
  normalizeMobileNavIconOnly,
  normalizeMobileNavItems,
  normalizeMobileViewMode,
} from '../config/preferencesDefaults';
import type {
  AutoBackupMetadata,
  ExportedWorkspacePreferences,
  WorkspaceData,
  WorkspacePreferences,
} from '../types/models';
import {
  type DriveFileMeta,
  deleteDriveFile,
  downloadJsonFile,
  ensureMenbaFolderTree,
  listFilesInFolder,
  uploadJsonFile,
} from './driveApiClient';
import {
  collectWorkspaceImageIds,
  exportMediaAssetsForNotesVerified,
  getImageRecord,
} from './imageStore';
import { workspaceRepository } from './storageRepository';
import {
  computeFolderHash,
  computeNoteHash,
  computeReminderHash,
  computeSyncedPreferencesHash,
  deterministicHash,
} from './syncHash';
import { loadAutoBackupMeta, saveAutoBackupMeta } from './syncStore';

export const AUTO_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const MAX_AUTO_BACKUPS = 7;
export const AUTO_BACKUP_FILE_PREFIX = 'menba-auto-backup-';
export const AUTO_BACKUP_FILE_RE = /^menba-auto-backup-(.+)\.json$/i;

export interface AutoBackupEligibilityInput {
  meta: AutoBackupMetadata;
  isOnline: boolean;
  hasValidToken: boolean;
  syncCleanlyCompleted: boolean;
  currentFingerprint: string;
  nowMs?: number;
}

export type AutoBackupSkipReason =
  | 'disabled'
  | 'offline'
  | 'no_token'
  | 'sync_not_clean'
  | 'cooldown_not_elapsed'
  | 'no_changes';

export type AutoBackupEligibilityResult =
  | { eligible: true }
  | { eligible: false; reason: AutoBackupSkipReason };

export type AutoBackupRunOutcome =
  | { status: 'skipped'; reason: AutoBackupSkipReason; meta: AutoBackupMetadata }
  | { status: 'completed'; fileName: string; deletedCount: number; meta: AutoBackupMetadata }
  | { status: 'failed'; error: string; meta: AutoBackupMetadata };

export interface AutoBackupDriveOps {
  loadMeta: () => Promise<AutoBackupMetadata>;
  saveMeta: (meta: AutoBackupMetadata) => Promise<void>;
  ensureMenbaFolderTree: typeof ensureMenbaFolderTree;
  uploadJsonFile: typeof uploadJsonFile;
  downloadJsonFile: typeof downloadJsonFile;
  listFilesInFolder: typeof listFilesInFolder;
  deleteDriveFile: typeof deleteDriveFile;
}

const DEFAULT_AUTO_BACKUP_OPS: AutoBackupDriveOps = {
  loadMeta: loadAutoBackupMeta,
  saveMeta: saveAutoBackupMeta,
  ensureMenbaFolderTree,
  uploadJsonFile,
  downloadJsonFile,
  listFilesInFolder,
  deleteDriveFile,
};

export function isAutoBackupFileName(fileName: string): boolean {
  return AUTO_BACKUP_FILE_RE.test(fileName.trim());
}

export function formatAutoBackupFileName(nowIso: string): string {
  return `${AUTO_BACKUP_FILE_PREFIX}${nowIso.replace(/[:.]/g, '-')}.json`;
}

export function extractExportedPreferencesForBackup(
  prefs: WorkspacePreferences,
): ExportedWorkspacePreferences {
  return {
    theme: prefs.theme,
    viewMode: prefs.viewMode,
    mobileViewMode: normalizeMobileViewMode(prefs.mobileViewMode),
    dashboardMobileViewMode: normalizeMobileViewMode(
      prefs.dashboardMobileViewMode ?? prefs.mobileViewMode,
    ),
    dashboardRecentCount: normalizeDashboardRecentCount(prefs.dashboardRecentCount),
    mobileNavItems: normalizeMobileNavItems(prefs.mobileNavItems),
    mobileNavIconOnly: normalizeMobileNavIconOnly(prefs.mobileNavIconOnly),
    ...(prefs.dashboardHeading?.trim() ? { dashboardHeading: prefs.dashboardHeading.trim() } : {}),
    ...(prefs.quickAccessFolderIds !== undefined
      ? { quickAccessFolderIds: [...prefs.quickAccessFolderIds] }
      : {}),
    showNoteCardCovers: prefs.showNoteCardCovers !== false,
  };
}

export function computeWorkspaceDataFingerprint(
  workspace: WorkspaceData,
  prefs: WorkspacePreferences,
  mediaSignatures: Array<{ id: string; size: number; createdAt: string }> = [],
): string {
  const notePairs = [...workspace.notes]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((n) => [n.id, computeNoteHash(n)]);

  const folderPairs = [...workspace.folders]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((f) => [f.id, computeFolderHash(f)]);

  const reminderPairs = [...workspace.reminders]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((r) => [r.id, computeReminderHash(r)]);

  const mediaSorted = [...mediaSignatures]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((m) => [m.id, m.size, m.createdAt]);

  return deterministicHash(
    JSON.stringify({
      notes: notePairs,
      folders: folderPairs,
      reminders: reminderPairs,
      prefsHash: computeSyncedPreferencesHash(prefs),
      media: mediaSorted,
    }),
  );
}

export async function computeWorkspaceBackupFingerprint(
  workspace: WorkspaceData,
  prefs: WorkspacePreferences,
): Promise<string> {
  const imageIds = Array.from(collectWorkspaceImageIds(workspace.notes)).sort();
  const mediaSignatures = await Promise.all(
    imageIds.map(async (id) => {
      const record = await getImageRecord(id);
      return {
        id,
        size: record?.blob instanceof Blob ? record.blob.size : 0,
        createdAt: record?.createdAt ?? '',
      };
    }),
  );
  return computeWorkspaceDataFingerprint(workspace, prefs, mediaSignatures);
}

export function evaluateAutoBackupEligibility(
  input: AutoBackupEligibilityInput,
): AutoBackupEligibilityResult {
  const { meta, isOnline, hasValidToken, syncCleanlyCompleted, currentFingerprint } = input;
  const nowMs = input.nowMs ?? Date.now();

  if (!meta.enabled) {
    return { eligible: false, reason: 'disabled' };
  }
  if (!isOnline) {
    return { eligible: false, reason: 'offline' };
  }
  if (!hasValidToken) {
    return { eligible: false, reason: 'no_token' };
  }
  if (!syncCleanlyCompleted) {
    return { eligible: false, reason: 'sync_not_clean' };
  }

  if (meta.lastBackupAt) {
    const lastMs = Date.parse(meta.lastBackupAt);
    if (Number.isFinite(lastMs) && nowMs - lastMs < AUTO_BACKUP_INTERVAL_MS) {
      return { eligible: false, reason: 'cooldown_not_elapsed' };
    }
  }

  if (meta.lastBackupFingerprint && meta.lastBackupFingerprint === currentFingerprint) {
    return { eligible: false, reason: 'no_changes' };
  }

  return { eligible: true };
}

function getBackupTimestampSortValue(file: DriveFileMeta): number {
  if (file.modifiedTime) {
    const parsed = Date.parse(file.modifiedTime);
    if (Number.isFinite(parsed)) return parsed;
  }
  // Fallback: parse ISO-like timestamp embedded in filename menba-auto-backup-YYYY-MM-DDTHH-MM-SS-SSSZ.json
  const match = file.name.match(/^menba-auto-backup-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})/i);
  if (match) {
    const reconstructed = `${match[1]}T${match[2]}:${match[3]}:${match[4]}Z`;
    const parsed = Date.parse(reconstructed);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function selectOldAutoBackupsToDelete(
  filesInBackupsFolder: DriveFileMeta[],
  maxKeep = MAX_AUTO_BACKUPS,
  protectedFileId?: string,
): { allAutoBackupsSortedOldestFirst: DriveFileMeta[]; toDelete: DriveFileMeta[] } {
  const autoBackups = filesInBackupsFolder.filter(
    (f) => !f.trashed && isAutoBackupFileName(f.name),
  );

  const sorted = [...autoBackups].sort((a, b) => {
    const ta = getBackupTimestampSortValue(a);
    const tb = getBackupTimestampSortValue(b);
    if (ta !== tb) return ta - tb;
    return a.name.localeCompare(b.name);
  });

  if (sorted.length <= maxKeep) {
    return { allAutoBackupsSortedOldestFirst: sorted, toDelete: [] };
  }

  const deleteCount = sorted.length - maxKeep;
  const candidates = protectedFileId ? sorted.filter((f) => f.id !== protectedFileId) : sorted;
  return {
    allAutoBackupsSortedOldestFirst: sorted,
    toDelete: candidates.slice(0, deleteCount),
  };
}

export function verifyBackupPayloadIntegrity(
  payloadOrRaw: unknown,
  expectedWorkspace: WorkspaceData,
  expectedMediaIds: string[],
): { ok: true } | { ok: false; reason: string } {
  let parsed: unknown = payloadOrRaw;
  if (typeof payloadOrRaw === 'string') {
    if (!payloadOrRaw.trim()) {
      return { ok: false, reason: 'Yedek JSON içeriği boş.' };
    }
    try {
      parsed = JSON.parse(payloadOrRaw);
    } catch {
      return { ok: false, reason: 'Yedek JSON ayrıştırılamadı.' };
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, reason: 'Yedek kökü geçerli bir nesne değil.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.notes) || !Array.isArray(obj.folders) || !Array.isArray(obj.reminders)) {
    return { ok: false, reason: 'Yedekte zorunlu not/klasör/hatırlatma listeleri eksik.' };
  }

  if (
    obj.notes.length !== expectedWorkspace.notes.length ||
    obj.folders.length !== expectedWorkspace.folders.length ||
    obj.reminders.length !== expectedWorkspace.reminders.length
  ) {
    return { ok: false, reason: 'Yedek kayıt sayıları çalışma alanı sürümüyle eşleşmiyor.' };
  }

  if (expectedMediaIds.length > 0) {
    if (!obj.mediaAssets || typeof obj.mediaAssets !== 'object' || Array.isArray(obj.mediaAssets)) {
      return { ok: false, reason: 'Yedekte beklenen medya bölümü eksik.' };
    }
    const assets = obj.mediaAssets as Record<string, unknown>;
    for (const mediaId of expectedMediaIds) {
      const entry = assets[mediaId];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        return { ok: false, reason: `Yedekte medya kaydı eksik (${mediaId}).` };
      }
      const dataUrl = (entry as Record<string, unknown>).dataUrl;
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        return { ok: false, reason: `Yedekte medya verisi geçersiz (${mediaId}).` };
      }
    }
  }

  return { ok: true };
}

export async function buildAutoBackupJsonText(
  workspace: WorkspaceData,
  prefs: WorkspacePreferences,
): Promise<{ rawJsonText: string; expectedMediaIds: string[] }> {
  const mediaReport = await exportMediaAssetsForNotesVerified(workspace.notes);
  if (mediaReport.missingIds.length > 0 || mediaReport.failedAssets.length > 0) {
    const failedParts = [
      ...mediaReport.missingIds.map((id) => `${id} (eksik)`),
      ...mediaReport.failedAssets.map((f) => `${f.id} (${f.reason})`),
    ];
    throw new Error(
      `Otomatik yedekleme medya doğrulamasından geçemedi: ${failedParts.join(', ')}`,
    );
  }

  const exportedPrefs = extractExportedPreferencesForBackup(prefs);
  const rawJsonText = workspaceRepository.exportJson(
    workspace,
    mediaReport.mediaAssets,
    exportedPrefs,
  );
  const localCheck = verifyBackupPayloadIntegrity(
    rawJsonText,
    workspace,
    mediaReport.expectedIds,
  );
  if (!localCheck.ok) {
    throw new Error(`Otomatik yedek bütünlük doğrulaması başarısız: ${localCheck.reason}`);
  }
  return { rawJsonText, expectedMediaIds: mediaReport.expectedIds };
}

let inFlightAutoBackup: Promise<AutoBackupRunOutcome> | null = null;

export async function runAutoDriveBackupIfEligible(params: {
  accessToken: string | null;
  driveRootFolderId?: string;
  isOnline: boolean;
  syncCleanlyCompleted: boolean;
  workspace: WorkspaceData;
  prefs: WorkspacePreferences;
  nowIso?: string;
  expectedSyncedFingerprint?: string;
  canProceedCleanly?: () => boolean;
  ops?: Partial<AutoBackupDriveOps>;
}): Promise<AutoBackupRunOutcome> {
  if (inFlightAutoBackup) {
    return inFlightAutoBackup;
  }

  const ops: AutoBackupDriveOps = {
    ...DEFAULT_AUTO_BACKUP_OPS,
    ...params.ops,
  };

  const isStillClean = () => (params.canProceedCleanly ? params.canProceedCleanly() : true);

  const task = (async (): Promise<AutoBackupRunOutcome> => {
    const nowIso = params.nowIso ?? new Date().toISOString();
    const nowMs = Date.parse(nowIso) || Date.now();
    const currentMeta = await ops.loadMeta();

    if (!currentMeta.enabled) {
      return { status: 'skipped', reason: 'disabled', meta: currentMeta };
    }
    if (!params.isOnline) {
      return { status: 'skipped', reason: 'offline', meta: currentMeta };
    }
    if (!params.accessToken) {
      return { status: 'skipped', reason: 'no_token', meta: currentMeta };
    }
    if (!params.syncCleanlyCompleted || !isStillClean()) {
      return { status: 'skipped', reason: 'sync_not_clean', meta: currentMeta };
    }

    // Check cooldown before expensive fingerprint/media serialization if cooldown hasn't passed
    if (currentMeta.lastBackupAt) {
      const lastMs = Date.parse(currentMeta.lastBackupAt);
      if (Number.isFinite(lastMs) && nowMs - lastMs < AUTO_BACKUP_INTERVAL_MS) {
        return { status: 'skipped', reason: 'cooldown_not_elapsed', meta: currentMeta };
      }
    }

    const currentFingerprint = await computeWorkspaceBackupFingerprint(
      params.workspace,
      params.prefs,
    );

    if (
      !isStillClean() ||
      (params.expectedSyncedFingerprint &&
        params.expectedSyncedFingerprint !== currentFingerprint)
    ) {
      return { status: 'skipped', reason: 'sync_not_clean', meta: currentMeta };
    }

    const eligibility = evaluateAutoBackupEligibility({
      meta: currentMeta,
      isOnline: params.isOnline,
      hasValidToken: Boolean(params.accessToken),
      syncCleanlyCompleted: params.syncCleanlyCompleted && isStillClean(),
      currentFingerprint,
      nowMs,
    });

    if (!eligibility.eligible) {
      return { status: 'skipped', reason: eligibility.reason, meta: currentMeta };
    }

    try {
      const folders = await ops.ensureMenbaFolderTree(
        params.accessToken,
        params.driveRootFolderId,
      );
      const { rawJsonText, expectedMediaIds } = await buildAutoBackupJsonText(
        params.workspace,
        params.prefs,
      );

      // Abort safely before uploading if local edits started while preparing payload
      if (!isStillClean()) {
        return { status: 'skipped', reason: 'sync_not_clean', meta: currentMeta };
      }

      const fileName = formatAutoBackupFileName(nowIso);

      // 1. Upload new backup FIRST
      const uploadedMeta = await ops.uploadJsonFile(params.accessToken, {
        parentId: folders.backupsId,
        name: fileName,
        rawJsonText,
      });

      if (!uploadedMeta?.id) {
        throw new Error('Google Drive yedek dosyası oluşturulamadı.');
      }

      // 2. Re-download & verify uploaded JSON backup readability + integrity BEFORE touching old backups
      try {
        const downloaded = await ops.downloadJsonFile<Record<string, unknown>>(
          params.accessToken,
          uploadedMeta.id,
        );
        const remoteCheck = verifyBackupPayloadIntegrity(
          downloaded?.data,
          params.workspace,
          expectedMediaIds,
        );
        if (!remoteCheck.ok) {
          throw new Error(remoteCheck.reason);
        }
      } catch (verifyError) {
        // Clean up ONLY the broken newly uploaded file; never delete any old backups
        await ops.deleteDriveFile(params.accessToken, uploadedMeta.id).catch(() => {});
        const reason =
          verifyError instanceof Error && verifyError.message
            ? verifyError.message
            : 'Yüklenen yedek dosyası doğrulanamadı.';
        throw new Error(`Google Drive yedek doğrulaması başarısız (${reason}); eski yedekler korundu.`);
      }

      // 3. ONLY AFTER verified upload & re-download check, enforce max 7 auto-backups retention
      let driveBackupCount = (currentMeta.driveBackupCount ?? 0) + 1;
      let deletedCount = 0;
      try {
        const listedFiles = await ops.listFilesInFolder(params.accessToken, folders.backupsId);
        const withUploaded = listedFiles.some((f) => f.id === uploadedMeta.id)
          ? listedFiles
          : [...listedFiles, uploadedMeta];
        const { allAutoBackupsSortedOldestFirst, toDelete } = selectOldAutoBackupsToDelete(
          withUploaded,
          MAX_AUTO_BACKUPS,
          uploadedMeta.id,
        );

        for (const oldFile of toDelete) {
          try {
            await ops.deleteDriveFile(params.accessToken, oldFile.id);
            deletedCount++;
          } catch {
            // Keep going; remaining count reflects actual deletes
          }
        }
        driveBackupCount = Math.max(
          1,
          allAutoBackupsSortedOldestFirst.length - deletedCount,
        );
      } catch {
        // Upload & verification succeeded even if listing/cleanup momentarily failed; keep new backup safely
      }

      // Record fingerprint strictly for the verified uploaded snapshot (never post-sync unsynced edits)
      const nextMeta: AutoBackupMetadata = {
        enabled: currentMeta.enabled,
        lastBackupAt: nowIso,
        lastBackupFingerprint: currentFingerprint,
        lastAttemptAt: nowIso,
        driveBackupCount,
        lastBackupFileName: uploadedMeta.name || fileName,
      };
      await ops.saveMeta(nextMeta);

      return {
        status: 'completed',
        fileName: nextMeta.lastBackupFileName!,
        deletedCount,
        meta: nextMeta,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error && error.message.trim()
          ? error.message.trim()
          : 'Otomatik Google Drive yedeği oluşturulamadı.';
      // Keep lastBackupAt and lastBackupFingerprint untouched on failure!
      const failedMeta: AutoBackupMetadata = {
        ...currentMeta,
        lastAttemptAt: nowIso,
        lastError: errorMessage,
      };
      await ops.saveMeta(failedMeta);
      return {
        status: 'failed',
        error: errorMessage,
        meta: failedMeta,
      };
    }
  })();

  inFlightAutoBackup = task;
  try {
    return await task;
  } finally {
    inFlightAutoBackup = null;
  }
}

export async function refreshDriveAutoBackupCount(params: {
  accessToken: string;
  driveRootFolderId?: string;
}): Promise<AutoBackupMetadata> {
  const currentMeta = await loadAutoBackupMeta();
  const folders = await ensureMenbaFolderTree(params.accessToken, params.driveRootFolderId);
  const files = await listFilesInFolder(params.accessToken, folders.backupsId);
  const autoCount = files.filter((f) => !f.trashed && isAutoBackupFileName(f.name)).length;
  const nextMeta: AutoBackupMetadata = {
    ...currentMeta,
    driveBackupCount: autoCount,
  };
  await saveAutoBackupMeta(nextMeta);
  return nextMeta;
}
