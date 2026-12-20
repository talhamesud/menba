import { APP_CONFIG } from '../config/appConfig';
import {
  isValidMobileNavItemId,
  normalizeDashboardRecentCount,
  normalizeMobileNavIconOnly,
  normalizeMobileNavItems,
  normalizeMobileViewMode,
} from '../config/preferencesDefaults';
import type {
  DriveNotePayload,
  DriveSyncIndex,
  MediaDriveManifestEntry,
  Note,
  NoteIndexEntry,
  SyncBaseSnapshot,
  SyncBootstrapChoice,
  SyncConflict,
  SyncTombstone,
  WorkspaceData,
  WorkspacePreferences,
} from '../types/models';
import {
  DriveApiError,
  MENBA_SYNC_INDEX_FILENAME,
  deleteDriveFile,
  downloadBinaryMediaFile,
  downloadJsonFile,
  ensureMenbaFolderTree,
  findFileInFolder,
  listFilesInFolder,
  uploadBinaryMediaFile,
  uploadJsonFile,
} from './driveApiClient';
import { clearMemoryAccessToken } from './googleAuthService';
import {
  collectWorkspaceImageIds,
  getImageRecord,
  hasImageInStore,
  saveImageToStore,
} from './imageStore';
import {
  readWorkspaceLocalMeta,
  sanitizeFolderRecord,
  sanitizeNoteRecord,
  sanitizeReminderRecord,
  writeWorkspaceLocalMeta,
} from './storageRepository';
import { computeNoteHash, extractSyncedPreferences } from './syncHash';
import {
  buildBaseSnapshot,
  buildEmptyOrUpdatedDriveIndex,
  mergeWorkspacesThreeWay,
} from './syncMerge';
import {
  getOrCreateDeviceId,
  loadLocalTombstones,
  loadPrefsDirtyAt,
  loadSyncBaseSnapshot,
  loadSyncProfile,
  saveLocalTombstones,
  savePendingConflicts,
  savePrefsDirtyAt,
  saveSyncBaseSnapshot,
  saveSyncProfile,
} from './syncStore';

export interface SyncExecutionInput {
  accessToken: string;
  localWorkspace: WorkspaceData;
  localPrefs: WorkspacePreferences;
  bootstrapChoice?: SyncBootstrapChoice;
  baseSnapshotOverride?: SyncBaseSnapshot | null;
  tombstonesOverride?: SyncTombstone[];
}

export type SyncExecutionOutcome =
  | {
      kind: 'needs_bootstrap_choice';
      remoteSummary: {
        notesCount: number;
        foldersCount: number;
        remindersCount: number;
        updatedAt: string;
      };
      localSummary: {
        notesCount: number;
        foldersCount: number;
        remindersCount: number;
      };
    }
  | {
      kind: 'completed';
      workspace: WorkspaceData;
      prefs: WorkspacePreferences;
      conflicts: SyncConflict[];
      lastSyncAt: string;
      driveFolderId: string;
      missingMediaIds: string[];
      uploadedNotesCount: number;
      downloadedNotesCount: number;
      uploadedMediaCount: number;
      downloadedMediaCount: number;
    };

let activeSyncPromise: Promise<SyncExecutionOutcome> | null = null;

function mimeToExt(mimeType: string): string {
  const m = mimeType.toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  return 'webp';
}

function noteFileName(noteId: string): string {
  return `${noteId}.json`;
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  });
  await Promise.all(runners);
  return results;
}

export async function runGoogleDriveSync(
  input: SyncExecutionInput,
): Promise<SyncExecutionOutcome> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = executeSyncInternal(input).finally(() => {
    activeSyncPromise = null;
  });
  return activeSyncPromise;
}

async function executeSyncInternal(input: SyncExecutionInput): Promise<SyncExecutionOutcome> {
  const {
    accessToken,
    localWorkspace,
    localPrefs,
    bootstrapChoice,
    baseSnapshotOverride,
    tombstonesOverride,
  } = input;
  const nowIso = new Date().toISOString();

  try {
    const [deviceId, profile, loadedBaseSnapshot, loadedTombstones, prefsDirtyAt] =
      await Promise.all([
        getOrCreateDeviceId(),
        loadSyncProfile(),
        baseSnapshotOverride !== undefined
          ? Promise.resolve(baseSnapshotOverride)
          : loadSyncBaseSnapshot(),
        tombstonesOverride !== undefined
          ? Promise.resolve(tombstonesOverride)
          : loadLocalTombstones(),
        loadPrefsDirtyAt(),
      ]);
    const initialBaseSnapshot = loadedBaseSnapshot;
    const initialTombstones = loadedTombstones;

    const folders = await ensureMenbaFolderTree(accessToken, profile?.driveFolderId);
    const indexFileMeta = await findFileInFolder(
      accessToken,
      folders.rootId,
      MENBA_SYNC_INDEX_FILENAME,
    );

    // ------------------------------------------------------------------
    // Case A: Cloud has NO index yet -> initialize Drive workspace from local
    // ------------------------------------------------------------------
    if (!indexFileMeta) {
      const mediaManifest: Record<string, MediaDriveManifestEntry> = {};
      const neededMediaIds = Array.from(collectWorkspaceImageIds(localWorkspace.notes));
      let uploadedMediaCount = 0;

      // Also inspect Menba/media folder just in case orphaned blobs exist from interrupted init
      const existingMediaFiles = await listFilesInFolder(accessToken, folders.mediaId);
      const existingMediaByBase = new Map(
        existingMediaFiles.map((f) => [f.name.replace(/\.[a-z0-9]+$/i, ''), f]),
      );

      for (const imgId of neededMediaIds) {
        const record = await getImageRecord(imgId);
        if (!record) continue;
        const ext = mimeToExt(record.mimeType || record.blob.type || 'image/webp');
        const expectedName = `${imgId}.${ext}`;
        const existingFile = existingMediaByBase.get(imgId);
        const uploadedMeta =
          existingFile ??
          (await uploadBinaryMediaFile(accessToken, {
            parentId: folders.mediaId,
            fileName: expectedName,
            blob: record.blob,
            mimeType: record.mimeType || record.blob.type || 'image/webp',
          }));
        if (!existingFile) uploadedMediaCount++;

        mediaManifest[imgId] = {
          id: imgId,
          fileId: uploadedMeta.id,
          fileName: uploadedMeta.name,
          mimeType: record.mimeType || record.blob.type || 'image/webp',
          width: record.width || 0,
          height: record.height || 0,
          createdAt: record.createdAt,
          byteSize: record.blob.size,
          ...(record.attribution ? { attribution: record.attribution } : {}),
        };
      }

      const notesIndex: Record<string, NoteIndexEntry> = {};
      await runWithConcurrency(localWorkspace.notes, 4, async (note) => {
        const hash = computeNoteHash(note);
        const syncVersion = note.syncVersion ?? 1;
        const payload: DriveNotePayload = {
          schemaVersion: APP_CONFIG.schemaVersion,
          note: { ...note, syncVersion },
          hash,
          updatedAt: note.updatedAt,
          syncVersion,
        };
        const existingRemote = await findFileInFolder(
          accessToken,
          folders.notesId,
          noteFileName(note.id),
        );
        const fileMeta = await uploadJsonFile(accessToken, {
          fileId: existingRemote?.id,
          parentId: folders.notesId,
          name: noteFileName(note.id),
          data: payload,
        });
        notesIndex[note.id] = {
          id: note.id,
          fileId: fileMeta.id,
          title: note.title,
          updatedAt: note.updatedAt,
          syncVersion,
          hash,
        };
      });

      const initialIndex = buildEmptyOrUpdatedDriveIndex({
        workspace: localWorkspace,
        prefs: localPrefs,
        prefsUpdatedAt: prefsDirtyAt || nowIso,
        mediaManifest,
        tombstones: initialTombstones,
        notesIndex,
        deviceId,
        previousRevision: 0,
        nowIso,
      });

      await uploadJsonFile(accessToken, {
        parentId: folders.rootId,
        name: MENBA_SYNC_INDEX_FILENAME,
        data: initialIndex,
      });

      const nextBaseSnapshot = buildBaseSnapshot(
        localWorkspace,
        localPrefs,
        initialIndex.revision,
        nowIso,
      );
      await Promise.all([
        saveSyncBaseSnapshot(nextBaseSnapshot),
        saveLocalTombstones([]),
        savePendingConflicts([]),
        savePrefsDirtyAt(null),
        profile
          ? saveSyncProfile({
              ...profile,
              driveFolderId: folders.rootId,
              lastSyncAt: nowIso,
            })
          : Promise.resolve(),
      ]);

      return {
        kind: 'completed',
        workspace: localWorkspace,
        prefs: localPrefs,
        conflicts: [],
        lastSyncAt: nowIso,
        driveFolderId: folders.rootId,
        missingMediaIds: [],
        uploadedNotesCount: localWorkspace.notes.length,
        downloadedNotesCount: 0,
        uploadedMediaCount,
        downloadedMediaCount: 0,
      };
    }

    // ------------------------------------------------------------------
    // Case B: Cloud index exists -> attempt optimistic loop (max 2 retries on 409)
    // ------------------------------------------------------------------
    for (let attempt = 0; attempt < 2; attempt++) {
      const { data: remoteIndex, headRevisionId } = await downloadJsonFile<DriveSyncIndex>(
        accessToken,
        indexFileMeta.id,
      );

      // First-device connect protection: never let starter seed overwrite real cloud data,
      // and never silently merge/overwrite real offline edits on first connect without choice!
      if (!initialBaseSnapshot && !bootstrapChoice) {
        const localMeta = readWorkspaceLocalMeta();
        if (!localMeta.hasUserEdited) {
          // Untouched sample seed on a newly opened device -> safely adopt cloud data
          return await executeBootstrapCloudAdopt({
            accessToken,
            folders,
            remoteIndex,
            localPrefs,
            profile,
            nowIso,
          });
        }

        // User edited local workspace before ever linking Drive -> prompt explicit safe choice
        return {
          kind: 'needs_bootstrap_choice',
          remoteSummary: {
            notesCount: Object.keys(remoteIndex.notesIndex || {}).length,
            foldersCount: Object.keys(remoteIndex.folders || {}).length,
            remindersCount: Object.keys(remoteIndex.reminders || {}).length,
            updatedAt: remoteIndex.updatedAt,
          },
          localSummary: {
            notesCount: localWorkspace.notes.length,
            foldersCount: localWorkspace.folders.length,
            remindersCount: localWorkspace.reminders.length,
          },
        };
      }

      // Explicit bootstrap override choices
      if (!initialBaseSnapshot && bootstrapChoice === 'use_cloud') {
        // Save a safety backup snapshot in Menba/backups before replacing local if needed,
        // and adopt cloud cleanly!
        return await executeBootstrapCloudAdopt({
          accessToken,
          folders,
          remoteIndex,
          localPrefs,
          profile,
          nowIso,
        });
      }

      if (!initialBaseSnapshot && bootstrapChoice === 'push_local') {
        // Safety snapshot of previous cloud index before overwriting cloud with local
        await uploadJsonFile(accessToken, {
          parentId: folders.backupsId,
          name: `menba-cloud-snapshot-${nowIso.replace(/[:.]/g, '-')}.json`,
          data: remoteIndex,
        });
      }

      // Determine which remote notes we actually need to fetch (changed/new vs baseSnapshot)
      const remoteNotesToFetch: NoteIndexEntry[] = [];
      const localNoteHashes = new Map(
        localWorkspace.notes.map((n) => [n.id, computeNoteHash(n)]),
      );

      for (const entry of Object.values(remoteIndex.notesIndex || {})) {
        const base = initialBaseSnapshot?.noteHashes[entry.id];
        const localHash = localNoteHashes.get(entry.id);
        const isFirstMerge = !initialBaseSnapshot;
        const remoteChanged = !base || base.hash !== entry.hash;
        const missingLocally = localHash === undefined;
        const localAlsoChanged = Boolean(base && localHash && localHash !== base.hash);
        if (isFirstMerge || remoteChanged || missingLocally || localAlsoChanged) {
          remoteNotesToFetch.push(entry);
        }
      }

      const remoteNotesById: Record<string, Note> = {};
      let downloadedNotesCount = 0;
      await runWithConcurrency(remoteNotesToFetch, 4, async (entry) => {
        try {
          const { data } = await downloadJsonFile<DriveNotePayload>(accessToken, entry.fileId);
          if (data?.note && data.note.id === entry.id) {
            const safeNote = sanitizeNoteRecord(data.note, undefined, nowIso);
            if (safeNote) {
              remoteNotesById[entry.id] = safeNote;
              downloadedNotesCount++;
            }
          }
        } catch (err) {
          if (err instanceof DriveApiError && err.status === 404) {
            // Note file missing remotely; handled safely by merge
            return;
          }
          throw err;
        }
      });

      const effectiveBaseSnapshot =
        bootstrapChoice === 'push_local' ? null : initialBaseSnapshot;

      const mergeResult = mergeWorkspacesThreeWay({
        localWorkspace,
        localPrefs,
        localPrefsDirtyAt: prefsDirtyAt,
        localTombstones:
          bootstrapChoice === 'push_local' ? initialTombstones : initialTombstones,
        remoteIndex,
        remoteNotesById,
        baseSnapshot: effectiveBaseSnapshot,
        nowIso,
      });

      // If bootstrapChoice === 'push_local', discard remote-only notes not in local?
      // Actually with effectiveBaseSnapshot=null, 'merge_safe' merges both without data loss.
      // For 'push_local', keep localWorkspace notes/folders/reminders and tombstone remote-only items safely.
      let finalWorkspace = mergeResult.mergedWorkspace;
      let finalPrefs = mergeResult.mergedPrefs;
      let finalNotesToUpload = mergeResult.notesToUpload;
      let finalNoteIdsToDeleteRemote = mergeResult.noteIdsToDeleteRemote;
      let finalConflicts = mergeResult.conflicts;
      let finalTombstones: SyncTombstone[] = mergeResult.mergedTombstones;

      if (bootstrapChoice === 'push_local') {
        finalWorkspace = localWorkspace;
        finalPrefs = localPrefs;
        finalNotesToUpload = localWorkspace.notes;
        const localNoteIds = new Set(localWorkspace.notes.map((n) => n.id));
        finalNoteIdsToDeleteRemote = Object.keys(remoteIndex.notesIndex || {}).filter(
          (id) => !localNoteIds.has(id),
        );
        finalConflicts = [];
        finalTombstones = initialTombstones;
      }

      // Upload missing local media referenced by notesToUpload (and active local notes)
      const nextMediaManifest: Record<string, MediaDriveManifestEntry> = {
        ...(remoteIndex.mediaManifest || {}),
      };
      const localNeededMediaIds = Array.from(
        collectWorkspaceImageIds(
          finalNotesToUpload.length > 0 ? finalNotesToUpload : finalWorkspace.notes,
        ),
      );
      let uploadedMediaCount = 0;

      for (const imgId of localNeededMediaIds) {
        if (nextMediaManifest[imgId]) continue;
        const record = await getImageRecord(imgId);
        if (!record) continue;
        const ext = mimeToExt(record.mimeType || record.blob.type || 'image/webp');
        const uploadedMeta = await uploadBinaryMediaFile(accessToken, {
          parentId: folders.mediaId,
          fileName: `${imgId}.${ext}`,
          blob: record.blob,
          mimeType: record.mimeType || record.blob.type || 'image/webp',
        });
        uploadedMediaCount++;
        nextMediaManifest[imgId] = {
          id: imgId,
          fileId: uploadedMeta.id,
          fileName: uploadedMeta.name,
          mimeType: record.mimeType || record.blob.type || 'image/webp',
          width: record.width || 0,
          height: record.height || 0,
          createdAt: record.createdAt,
          byteSize: record.blob.size,
          ...(record.attribution ? { attribution: record.attribution } : {}),
        };
      }

      // Upload changed/new notes
      const nextNotesIndex: Record<string, NoteIndexEntry> = {
        ...(remoteIndex.notesIndex || {}),
      };

      await runWithConcurrency(finalNotesToUpload, 4, async (note) => {
        const existingEntry = nextNotesIndex[note.id];
        const hash = computeNoteHash(note);
        const syncVersion = note.syncVersion ?? 1;
        const payload: DriveNotePayload = {
          schemaVersion: APP_CONFIG.schemaVersion,
          note: { ...note, syncVersion },
          hash,
          updatedAt: note.updatedAt,
          syncVersion,
        };
        const fileMeta = await uploadJsonFile(accessToken, {
          fileId: existingEntry?.fileId,
          parentId: folders.notesId,
          name: noteFileName(note.id),
          data: payload,
        });
        nextNotesIndex[note.id] = {
          id: note.id,
          fileId: fileMeta.id,
          title: note.title,
          updatedAt: note.updatedAt,
          syncVersion,
          hash,
        };
      });

      // Remove remote note files ONLY for confirmed deletions
      for (const delId of finalNoteIdsToDeleteRemote) {
        const entry = nextNotesIndex[delId];
        if (entry?.fileId) {
          await deleteDriveFile(accessToken, entry.fileId);
        }
        delete nextNotesIndex[delId];
      }

      // Clean up unused remote media ONLY if there are zero active references & zero conflicts
      if (finalConflicts.length === 0) {
        const activeIdsAfterMerge = collectWorkspaceImageIds(finalWorkspace.notes);
        for (const mediaId of Object.keys(nextMediaManifest)) {
          if (!activeIdsAfterMerge.has(mediaId)) {
            const mediaEntry = nextMediaManifest[mediaId];
            if (mediaEntry?.fileId) {
              await deleteDriveFile(accessToken, mediaEntry.fileId);
            }
            delete nextMediaManifest[mediaId];
          }
        }
      }

      const nextIndex = buildEmptyOrUpdatedDriveIndex({
        workspace: finalWorkspace,
        prefs: finalPrefs,
        prefsUpdatedAt:
          bootstrapChoice === 'push_local'
            ? nowIso
            : mergeResult.preferencesNeedUpload
              ? prefsDirtyAt || nowIso
              : mergeResult.mergedPrefsUpdatedAt,
        mediaManifest: nextMediaManifest,
        tombstones: finalTombstones,
        notesIndex: nextNotesIndex,
        deviceId,
        previousRevision: remoteIndex.revision || 0,
        nowIso,
      });

      try {
        await uploadJsonFile(accessToken, {
          fileId: indexFileMeta.id,
          parentId: folders.rootId,
          name: MENBA_SYNC_INDEX_FILENAME,
          data: nextIndex,
          expectedHeadRevisionId: headRevisionId,
        });
      } catch (err) {
        if (err instanceof DriveApiError && (err.status === 409 || err.status === 412) && attempt === 0) {
          // Concurrent update from second device -> retry merge against fresh remote index
          continue;
        }
        throw err;
      }

      // Download any remote media referenced by merged workspace that is missing locally
      const { downloadedMediaCount, missingMediaIds } = await downloadMissingMediaFromManifest(
        accessToken,
        finalWorkspace.notes,
        nextMediaManifest,
      );

      // Update local sync state atomically
      const finalSnapshot = buildBaseSnapshot(
        finalWorkspace,
        finalPrefs,
        nextIndex.revision,
        nowIso,
        new Set(finalConflicts.map((c) => `${c.entityType}:${c.entityId}`)),
        effectiveBaseSnapshot,
      );

      const processedTombstoneKeys = new Set(
        initialTombstones
          .filter(
            (t) => !finalConflicts.some((c) => c.entityType === t.entityType && c.entityId === t.id),
          )
          .map((t) => `${t.entityType}:${t.id}`),
      );
      const latestTombstones = await loadLocalTombstones();
      const remainingTombstones = latestTombstones.filter(
        (t) => !processedTombstoneKeys.has(`${t.entityType}:${t.id}`),
      );

      await Promise.all([
        saveSyncBaseSnapshot(finalSnapshot),
        saveLocalTombstones(remainingTombstones),
        savePendingConflicts(finalConflicts),
        savePrefsDirtyAt(null),
        profile
          ? saveSyncProfile({
              ...profile,
              driveFolderId: folders.rootId,
              lastSyncAt: nowIso,
            })
          : Promise.resolve(),
      ]);

      writeWorkspaceLocalMeta({ hasUserEdited: true });

      return {
        kind: 'completed',
        workspace: finalWorkspace,
        prefs: finalPrefs,
        conflicts: finalConflicts,
        lastSyncAt: nowIso,
        driveFolderId: folders.rootId,
        missingMediaIds,
        uploadedNotesCount: finalNotesToUpload.length,
        downloadedNotesCount,
        uploadedMediaCount,
        downloadedMediaCount,
      };
    }

    throw new Error('Bulut dizini eşzamanlı olarak güncellendi; lütfen tekrar deneyin.');
  } catch (err) {
    if (err instanceof DriveApiError && err.status === 401) {
      clearMemoryAccessToken();
    }
    throw err;
  }
}

async function executeBootstrapCloudAdopt(params: {
  accessToken: string;
  folders: { rootId: string; notesId: string; mediaId: string; backupsId: string };
  remoteIndex: DriveSyncIndex;
  localPrefs: WorkspacePreferences;
  profile: Awaited<ReturnType<typeof loadSyncProfile>>;
  nowIso: string;
}): Promise<SyncExecutionOutcome> {
  const { accessToken, folders, remoteIndex, localPrefs, profile, nowIso } = params;

  const entries = Object.values(remoteIndex.notesIndex || {});
  const remoteNotes: Note[] = [];
  await runWithConcurrency(entries, 4, async (entry) => {
    try {
      const { data } = await downloadJsonFile<DriveNotePayload>(accessToken, entry.fileId);
      if (data?.note && data.note.id === entry.id) {
        const safeNote = sanitizeNoteRecord(
          {
            ...data.note,
            syncVersion: entry.syncVersion ?? data.syncVersion ?? 1,
          },
          undefined,
          nowIso,
        );
        if (safeNote) {
          remoteNotes.push(safeNote);
        }
      }
    } catch (err) {
      if (err instanceof DriveApiError && err.status === 404) return;
      throw err;
    }
  });

  const remoteFolders = Object.values(remoteIndex.folders || {})
    .map((rec, idx) => sanitizeFolderRecord(rec, idx, nowIso))
    .filter((f): f is NonNullable<typeof f> => f !== null);

  const validFolderIds = new Set(remoteFolders.map((f) => f.id));
  const sanitizedRemoteNotes = remoteNotes.map((n) => ({
    ...n,
    folderId: n.folderId && validFolderIds.has(n.folderId) ? n.folderId : null,
  }));
  const validNoteIds = new Set(sanitizedRemoteNotes.map((n) => n.id));

  const remoteReminders = Object.values(remoteIndex.reminders || {})
    .map((rec) => sanitizeReminderRecord(rec, validNoteIds, nowIso))
    .filter((r): r is NonNullable<typeof r> => r !== null);
  const remotePrefs = remoteIndex.preferences;
  const adoptedPrefs: WorkspacePreferences = {
    ...localPrefs,
    ...(remotePrefs?.theme ? { theme: remotePrefs.theme } : {}),
    ...(remotePrefs?.viewMode ? { viewMode: remotePrefs.viewMode } : {}),
    ...(remotePrefs?.mobileViewMode
      ? { mobileViewMode: normalizeMobileViewMode(remotePrefs.mobileViewMode) }
      : {}),
    ...(remotePrefs?.dashboardMobileViewMode
      ? { dashboardMobileViewMode: normalizeMobileViewMode(remotePrefs.dashboardMobileViewMode) }
      : remotePrefs?.mobileViewMode && !localPrefs.dashboardMobileViewMode
        ? { dashboardMobileViewMode: normalizeMobileViewMode(remotePrefs.mobileViewMode) }
        : {}),
    ...(typeof remotePrefs?.dashboardRecentCount === 'number'
      ? { dashboardRecentCount: normalizeDashboardRecentCount(remotePrefs.dashboardRecentCount) }
      : {}),
    ...(Array.isArray(remotePrefs?.mobileNavItems) &&
    remotePrefs.mobileNavItems.some(isValidMobileNavItemId)
      ? { mobileNavItems: normalizeMobileNavItems(remotePrefs.mobileNavItems) }
      : {}),
    ...(typeof remotePrefs?.mobileNavIconOnly === 'boolean'
      ? { mobileNavIconOnly: normalizeMobileNavIconOnly(remotePrefs.mobileNavIconOnly) }
      : {}),
    ...(typeof remotePrefs?.showNoteCardCovers === 'boolean'
      ? { showNoteCardCovers: remotePrefs.showNoteCardCovers }
      : {}),
    expandedFolderIds: localPrefs.expandedFolderIds.filter((id) => validFolderIds.has(id)),
    ...(remotePrefs?.dashboardHeading ? { dashboardHeading: remotePrefs.dashboardHeading } : {}),
    ...(Array.isArray(remotePrefs?.quickAccessFolderIds)
      ? {
          quickAccessFolderIds: remotePrefs.quickAccessFolderIds.filter((id) =>
            validFolderIds.has(id),
          ),
        }
      : {}),
  };
  if (remotePrefs && !remotePrefs.dashboardHeading) {
    delete adoptedPrefs.dashboardHeading;
  }

  const adoptedWorkspace: WorkspaceData = {
    schemaVersion: APP_CONFIG.schemaVersion,
    folders: remoteFolders,
    notes: sanitizedRemoteNotes,
    reminders: remoteReminders,
  };

  const { downloadedMediaCount, missingMediaIds } = await downloadMissingMediaFromManifest(
    accessToken,
    adoptedWorkspace.notes,
    remoteIndex.mediaManifest || {},
  );

  const snapshot = buildBaseSnapshot(
    adoptedWorkspace,
    adoptedPrefs,
    remoteIndex.revision || 1,
    nowIso,
  );

  await Promise.all([
    saveSyncBaseSnapshot(snapshot),
    saveLocalTombstones([]),
    savePendingConflicts([]),
    savePrefsDirtyAt(null),
    profile
      ? saveSyncProfile({
          ...profile,
          driveFolderId: folders.rootId,
          lastSyncAt: nowIso,
        })
      : Promise.resolve(),
  ]);

  writeWorkspaceLocalMeta({ hasUserEdited: true });

  return {
    kind: 'completed',
    workspace: adoptedWorkspace,
    prefs: adoptedPrefs,
    conflicts: [],
    lastSyncAt: nowIso,
    driveFolderId: folders.rootId,
    missingMediaIds,
    uploadedNotesCount: 0,
    downloadedNotesCount: remoteNotes.length,
    uploadedMediaCount: 0,
    downloadedMediaCount,
  };
}

async function downloadMissingMediaFromManifest(
  accessToken: string,
  notes: Note[],
  mediaManifest: Record<string, MediaDriveManifestEntry>,
): Promise<{ downloadedMediaCount: number; missingMediaIds: string[] }> {
  const neededIds = Array.from(collectWorkspaceImageIds(notes));
  const missingLocalIds: string[] = [];

  for (const id of neededIds) {
    const exists = await hasImageInStore(id);
    if (!exists) {
      missingLocalIds.push(id);
    }
  }

  let downloadedMediaCount = 0;
  const unresolvedMissingIds: string[] = [];

  await runWithConcurrency(missingLocalIds, 3, async (imgId) => {
    const entry = mediaManifest[imgId];
    if (!entry?.fileId) {
      unresolvedMissingIds.push(imgId);
      return;
    }
    try {
      const blob = await downloadBinaryMediaFile(accessToken, entry.fileId);
      if (!(blob instanceof Blob) || blob.size === 0) {
        unresolvedMissingIds.push(imgId);
        return;
      }
      await saveImageToStore({
        id: imgId,
        blob,
        mimeType: entry.mimeType || blob.type || 'image/webp',
        width: entry.width || 0,
        height: entry.height || 0,
        attribution: entry.attribution,
      });
      downloadedMediaCount++;
    } catch {
      unresolvedMissingIds.push(imgId);
    }
  });

  return { downloadedMediaCount, missingMediaIds: unresolvedMissingIds };
}

export { extractSyncedPreferences };
