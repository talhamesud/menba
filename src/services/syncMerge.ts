import { APP_CONFIG } from '../config/appConfig';
import {
  isValidMobileNavItemId,
  normalizeDashboardRecentCount,
  normalizeMobileNavIconOnly,
  normalizeMobileNavItems,
  normalizeMobileViewMode,
} from '../config/preferencesDefaults';
import type {
  ConflictResolutionChoice,
  DriveSyncIndex,
  Folder,
  FolderSyncRecord,
  Note,
  Reminder,
  ReminderSyncRecord,
  SyncBaseSnapshot,
  SyncConflict,
  SyncTombstone,
  WorkspaceData,
  WorkspacePreferences,
} from '../types/models';
import { collectWorkspaceImageIds } from './imageStore';
import {
  computeFolderHash,
  computeNoteHash,
  computeReminderHash,
  computeSyncedPreferencesHash,
  extractSyncedPreferences,
} from './syncHash';

const TOMBSTONE_RETENTION_MS = 60 * 24 * 60 * 60 * 1000; // 60 days

function parseMs(iso?: string | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export function buildTombstoneMap(tombstones: SyncTombstone[]): Map<string, SyncTombstone> {
  const map = new Map<string, SyncTombstone>();
  for (const t of tombstones) {
    const key = `${t.entityType}:${t.id}`;
    const prev = map.get(key);
    if (!prev || parseMs(t.deletedAt) >= parseMs(prev.deletedAt)) {
      map.set(key, t);
    }
  }
  return map;
}

export function pruneExpiredTombstones(
  tombstones: SyncTombstone[],
  nowMs = Date.now(),
): SyncTombstone[] {
  return tombstones.filter((t) => {
    const deletedMs = parseMs(t.deletedAt);
    return deletedMs > 0 && nowMs - deletedMs <= TOMBSTONE_RETENTION_MS;
  });
}

export interface ThreeWayMergeInput {
  localWorkspace: WorkspaceData;
  localPrefs: WorkspacePreferences;
  localPrefsDirtyAt: string | null;
  localTombstones: SyncTombstone[];
  remoteIndex: DriveSyncIndex;
  remoteNotesById: Record<string, Note>;
  baseSnapshot: SyncBaseSnapshot | null;
  nowIso: string;
}

export interface ThreeWayMergeResult {
  mergedWorkspace: WorkspaceData;
  mergedPrefs: WorkspacePreferences;
  nextBaseSnapshot: SyncBaseSnapshot;
  notesToUpload: Note[];
  noteIdsToDeleteRemote: string[];
  mergedTombstones: SyncTombstone[];
  conflicts: SyncConflict[];
  preferencesNeedUpload: boolean;
  mergedPrefsUpdatedAt: string;
  unusedRemoteMediaIds: string[];
  activeImageIds: Set<string>;
}

function toFolderFromRecord(rec: FolderSyncRecord): Folder {
  return {
    id: rec.id,
    name: rec.name,
    parentId: rec.parentId,
    order: rec.order,
    ...(rec.color ? { color: rec.color } : {}),
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    syncVersion: rec.syncVersion,
  };
}

function toReminderFromRecord(rec: ReminderSyncRecord): Reminder {
  return {
    id: rec.id,
    title: rec.title,
    description: rec.description,
    dueDate: rec.dueDate,
    dueTime: rec.dueTime,
    noteId: rec.noteId,
    isCompleted: rec.isCompleted,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    syncVersion: rec.syncVersion,
  };
}

export function countLocalPendingChanges(
  workspace: WorkspaceData,
  prefs: WorkspacePreferences,
  localTombstones: SyncTombstone[],
  baseSnapshot: SyncBaseSnapshot | null,
): number {
  if (!baseSnapshot) {
    return (
      workspace.notes.length +
      workspace.folders.length +
      workspace.reminders.length +
      localTombstones.length
    );
  }

  let count = localTombstones.length;

  const seenNotes = new Set<string>();
  for (const note of workspace.notes) {
    seenNotes.add(note.id);
    const base = baseSnapshot.noteHashes[note.id];
    if (!base || base.hash !== computeNoteHash(note)) {
      count++;
    }
  }
  for (const id of Object.keys(baseSnapshot.noteHashes)) {
    if (!seenNotes.has(id) && !localTombstones.some((t) => t.entityType === 'note' && t.id === id)) {
      count++;
    }
  }

  const seenFolders = new Set<string>();
  for (const folder of workspace.folders) {
    seenFolders.add(folder.id);
    const base = baseSnapshot.folderHashes[folder.id];
    if (!base || base.hash !== computeFolderHash(folder)) {
      count++;
    }
  }
  for (const id of Object.keys(baseSnapshot.folderHashes)) {
    if (!seenFolders.has(id) && !localTombstones.some((t) => t.entityType === 'folder' && t.id === id)) {
      count++;
    }
  }

  const seenReminders = new Set<string>();
  for (const reminder of workspace.reminders) {
    seenReminders.add(reminder.id);
    const base = baseSnapshot.reminderHashes[reminder.id];
    if (!base || base.hash !== computeReminderHash(reminder)) {
      count++;
    }
  }
  for (const id of Object.keys(baseSnapshot.reminderHashes)) {
    if (
      !seenReminders.has(id) &&
      !localTombstones.some((t) => t.entityType === 'reminder' && t.id === id)
    ) {
      count++;
    }
  }

  if (
    baseSnapshot.preferencesHash &&
    baseSnapshot.preferencesHash !== computeSyncedPreferencesHash(prefs)
  ) {
    count++;
  }

  return count;
}

export function mergeWorkspacesThreeWay(input: ThreeWayMergeInput): ThreeWayMergeResult {
  const {
    localWorkspace,
    localPrefs,
    localPrefsDirtyAt,
    localTombstones,
    remoteIndex,
    remoteNotesById,
    baseSnapshot,
    nowIso,
  } = input;

  const localTombstoneMap = buildTombstoneMap(localTombstones);
  const remoteTombstoneMap = buildTombstoneMap(remoteIndex.tombstones || []);

  const conflicts: SyncConflict[] = [];
  const nextTombstones = new Map<string, SyncTombstone>();

  // ------------------------------------------------------------------
  // 1. Merge Folders
  // ------------------------------------------------------------------
  const localFoldersMap = new Map(localWorkspace.folders.map((f) => [f.id, f]));
  const remoteFoldersMap = new Map(
    Object.values(remoteIndex.folders || {}).map((rec) => [rec.id, rec]),
  );
  const allFolderIds = new Set<string>([
    ...localFoldersMap.keys(),
    ...remoteFoldersMap.keys(),
  ]);

  const mergedFolders: Folder[] = [];

  for (const id of allFolderIds) {
    const local = localFoldersMap.get(id);
    const remoteRec = remoteFoldersMap.get(id);
    const remote = remoteRec ? toFolderFromRecord(remoteRec) : undefined;
    const base = baseSnapshot?.folderHashes[id];
    const localTomb = localTombstoneMap.get(`folder:${id}`);
    const remoteTomb = remoteTombstoneMap.get(`folder:${id}`);

    const localHash = local ? computeFolderHash(local) : null;
    const remoteHash = remoteRec ? remoteRec.hash : null;

    if (local && remote) {
      const localChanged = !base || localHash !== base.hash;
      const remoteChanged = !base || remoteHash !== base.hash;

      if (!localChanged && !remoteChanged) {
        mergedFolders.push(local);
      } else if (localChanged && !remoteChanged) {
        mergedFolders.push({
          ...local,
          syncVersion: Math.max(local.syncVersion ?? 1, remote.syncVersion ?? 1) + 1,
        });
      } else if (!localChanged && remoteChanged) {
        mergedFolders.push(remote);
      } else if (localHash === remoteHash) {
        mergedFolders.push({
          ...remote,
          updatedAt:
            parseMs(local.updatedAt) > parseMs(remote.updatedAt)
              ? local.updatedAt
              : remote.updatedAt,
          syncVersion: Math.max(local.syncVersion ?? 1, remote.syncVersion ?? 1),
        });
      } else {
        // Both modified differently -> newer wins for folder metadata OR conflict if names/parents diverge
        conflicts.push({
          id: `conflict_folder_${id}`,
          entityType: 'folder',
          entityId: id,
          kind: 'both_modified',
          title: local.name || remote.name,
          detectedAt: nowIso,
          localUpdatedAt: local.updatedAt,
          remoteUpdatedAt: remote.updatedAt,
          ...(remoteHash ? { remoteHash } : {}),
          localFolder: local,
          remoteFolder: remote,
        });
        // Preserve local until user resolves conflict
        mergedFolders.push(local);
      }
      continue;
    }

    if (local && !remote) {
      if (remoteTomb && parseMs(remoteTomb.deletedAt) >= parseMs(local.updatedAt)) {
        if (base && localHash === base.hash) {
          // Deleted remotely, untouched locally -> delete locally too
          nextTombstones.set(`folder:${id}`, remoteTomb);
        } else if (base && localHash !== base.hash) {
          // Local modified after base while remote deleted
          conflicts.push({
            id: `conflict_folder_${id}`,
            entityType: 'folder',
            entityId: id,
            kind: 'local_edited_remote_deleted',
            title: local.name,
            detectedAt: nowIso,
            localUpdatedAt: local.updatedAt,
            remoteUpdatedAt: remoteTomb.deletedAt,
            localFolder: local,
          });
          mergedFolders.push(local);
        } else {
          // No base snapshot and remote tomb is newer -> keep tomb
          nextTombstones.set(`folder:${id}`, remoteTomb);
        }
      } else {
        // Created locally (or local is newer than remoteTomb)
        mergedFolders.push(local);
      }
      continue;
    }

    if (!local && remote) {
      if (localTomb && parseMs(localTomb.deletedAt) >= parseMs(remote.updatedAt)) {
        if (!base || remoteHash === base.hash) {
          nextTombstones.set(`folder:${id}`, localTomb);
        } else {
          conflicts.push({
            id: `conflict_folder_${id}`,
            entityType: 'folder',
            entityId: id,
            kind: 'local_deleted_remote_edited',
            title: remote.name,
            detectedAt: nowIso,
            localUpdatedAt: localTomb.deletedAt,
            remoteUpdatedAt: remote.updatedAt,
            ...(remoteHash ? { remoteHash } : {}),
            remoteFolder: remote,
          });
          mergedFolders.push(remote);
        }
      } else {
        // New remote folder
        mergedFolders.push(remote);
      }
    }
  }

  // Ensure folder parentId integrity (no dangling parent references or self-cycles)
  const mergedFolderIdSet = new Set(mergedFolders.map((f) => f.id));
  const sanitizedFolders = mergedFolders.map((f) => ({
    ...f,
    parentId: f.parentId && f.parentId !== f.id && mergedFolderIdSet.has(f.parentId) ? f.parentId : null,
  }));

  // ------------------------------------------------------------------
  // 2. Merge Notes
  // ------------------------------------------------------------------
  const localNotesMap = new Map(localWorkspace.notes.map((n) => [n.id, n]));
  const remoteEntriesMap = new Map(Object.entries(remoteIndex.notesIndex || {}));
  const allNoteIds = new Set<string>([...localNotesMap.keys(), ...remoteEntriesMap.keys()]);

  const mergedNotes: Note[] = [];
  const notesToUpload: Note[] = [];
  const noteIdsToDeleteRemote: string[] = [];

  for (const id of allNoteIds) {
    const local = localNotesMap.get(id);
    const remoteEntry = remoteEntriesMap.get(id);
    const remote = remoteNotesById[id];
    const base = baseSnapshot?.noteHashes[id];
    const localTomb = localTombstoneMap.get(`note:${id}`);
    const remoteTomb = remoteTombstoneMap.get(`note:${id}`);

    const localHash = local ? computeNoteHash(local) : null;
    const remoteHash = remoteEntry ? remoteEntry.hash : null;

    if (local && remoteEntry) {
      const localChanged = !base || localHash !== base.hash;
      const remoteChanged = !base || remoteHash !== base.hash;

      if (!localChanged && !remoteChanged) {
        mergedNotes.push(local);
      } else if (localChanged && !remoteChanged) {
        const bumped: Note = {
          ...local,
          syncVersion: Math.max(local.syncVersion ?? 1, remoteEntry.syncVersion ?? 1) + 1,
        };
        mergedNotes.push(bumped);
        notesToUpload.push(bumped);
      } else if (!localChanged && remoteChanged) {
        if (remote) {
          mergedNotes.push({
            ...remote,
            syncVersion: remoteEntry.syncVersion,
          });
        } else {
          // Remote note download failed or missing -> keep local temporarily rather than losing note
          mergedNotes.push(local);
        }
      } else if (localHash === remoteHash) {
        // Identical content edited on both devices -> converge cleanly
        const converged: Note = {
          ...(remote ?? local),
          updatedAt:
            parseMs(local.updatedAt) > parseMs(remoteEntry.updatedAt)
              ? local.updatedAt
              : remoteEntry.updatedAt,
          syncVersion: Math.max(local.syncVersion ?? 1, remoteEntry.syncVersion ?? 1),
        };
        mergedNotes.push(converged);
      } else {
        // True conflict: both edited differently! Never overwrite either silently.
        if (remote) {
          conflicts.push({
            id: `conflict_note_${id}`,
            entityType: 'note',
            entityId: id,
            kind: 'both_modified',
            title: local.title || remote.title || 'Başlıksız Sayfa',
            detectedAt: nowIso,
            localUpdatedAt: local.updatedAt,
            remoteUpdatedAt: remote.updatedAt,
            ...(remoteHash ? { remoteHash } : {}),
            localNote: local,
            remoteNote: remote,
          });
        }
        // Keep local in active workspace safely until user resolves
        mergedNotes.push(local);
      }
      continue;
    }

    if (local && !remoteEntry) {
      if (remoteTomb) {
        const localWasUntouchedSinceBase = Boolean(base && localHash === base.hash);
        if (localWasUntouchedSinceBase) {
          // Deleted remotely, untouched locally -> apply remote deletion safely
          nextTombstones.set(`note:${id}`, remoteTomb);
        } else if (base && localHash !== base.hash) {
          // Conflict: edited locally while deleted remotely
          conflicts.push({
            id: `conflict_note_${id}`,
            entityType: 'note',
            entityId: id,
            kind: 'local_edited_remote_deleted',
            title: local.title || 'Başlıksız Sayfa',
            detectedAt: nowIso,
            localUpdatedAt: local.updatedAt,
            remoteUpdatedAt: remoteTomb.deletedAt,
            localNote: local,
          });
          mergedNotes.push(local);
        } else if (parseMs(remoteTomb.deletedAt) > parseMs(local.updatedAt)) {
          nextTombstones.set(`note:${id}`, remoteTomb);
        } else {
          // Re-created or newer locally
          mergedNotes.push(local);
          notesToUpload.push(local);
        }
      } else {
        // Brand new local note -> upload to Drive
        mergedNotes.push(local);
        notesToUpload.push(local);
      }
      continue;
    }

    if (!local && remoteEntry) {
      if (localTomb) {
        const remoteWasUntouchedSinceBase = Boolean(base && remoteHash === base.hash);
        if (remoteWasUntouchedSinceBase || (!base && parseMs(localTomb.deletedAt) >= parseMs(remoteEntry.updatedAt))) {
          // Deleted locally, untouched remotely -> propagate delete to Drive
          nextTombstones.set(`note:${id}`, localTomb);
          noteIdsToDeleteRemote.push(id);
        } else if (remote) {
          // Conflict: deleted locally while edited remotely
          conflicts.push({
            id: `conflict_note_${id}`,
            entityType: 'note',
            entityId: id,
            kind: 'local_deleted_remote_edited',
            title: remote.title || 'Başlıksız Sayfa',
            detectedAt: nowIso,
            localUpdatedAt: localTomb.deletedAt,
            remoteUpdatedAt: remote.updatedAt,
            ...(remoteHash ? { remoteHash } : {}),
            remoteNote: remote,
          });
          // Keep remote visible so nothing is silently lost until resolved
          mergedNotes.push(remote);
        } else {
          nextTombstones.set(`note:${id}`, localTomb);
          noteIdsToDeleteRemote.push(id);
        }
      } else {
        // Brand new remote note -> pull to local
        if (remote) {
          mergedNotes.push({
            ...remote,
            syncVersion: remoteEntry.syncVersion,
          });
        }
      }
    }
  }

  // Ensure folderId integrity on merged notes
  const sanitizedNotes = mergedNotes.map((n) => ({
    ...n,
    folderId: n.folderId && mergedFolderIdSet.has(n.folderId) ? n.folderId : null,
  }));
  const mergedNoteIdSet = new Set(sanitizedNotes.map((n) => n.id));

  // ------------------------------------------------------------------
  // 3. Merge Reminders
  // ------------------------------------------------------------------
  const localRemindersMap = new Map(localWorkspace.reminders.map((r) => [r.id, r]));
  const remoteRemindersMap = new Map(
    Object.values(remoteIndex.reminders || {}).map((rec) => [rec.id, rec]),
  );
  const allReminderIds = new Set<string>([
    ...localRemindersMap.keys(),
    ...remoteRemindersMap.keys(),
  ]);

  const mergedReminders: Reminder[] = [];

  for (const id of allReminderIds) {
    const local = localRemindersMap.get(id);
    const remoteRec = remoteRemindersMap.get(id);
    const remote = remoteRec ? toReminderFromRecord(remoteRec) : undefined;
    const base = baseSnapshot?.reminderHashes[id];
    const localTomb = localTombstoneMap.get(`reminder:${id}`);
    const remoteTomb = remoteTombstoneMap.get(`reminder:${id}`);

    const localHash = local ? computeReminderHash(local) : null;
    const remoteHash = remoteRec ? remoteRec.hash : null;

    if (local && remote) {
      const localChanged = !base || localHash !== base.hash;
      const remoteChanged = !base || remoteHash !== base.hash;

      if (!localChanged && !remoteChanged) {
        mergedReminders.push(local);
      } else if (localChanged && !remoteChanged) {
        mergedReminders.push({
          ...local,
          syncVersion: Math.max(local.syncVersion ?? 1, remote.syncVersion ?? 1) + 1,
        });
      } else if (!localChanged && remoteChanged) {
        mergedReminders.push(remote);
      } else if (localHash === remoteHash) {
        mergedReminders.push({
          ...remote,
          updatedAt:
            parseMs(local.updatedAt) > parseMs(remote.updatedAt)
              ? local.updatedAt
              : remote.updatedAt,
          syncVersion: Math.max(local.syncVersion ?? 1, remote.syncVersion ?? 1),
        });
      } else {
        conflicts.push({
          id: `conflict_reminder_${id}`,
          entityType: 'reminder',
          entityId: id,
          kind: 'both_modified',
          title: local.title || remote.title,
          detectedAt: nowIso,
          localUpdatedAt: local.updatedAt,
          remoteUpdatedAt: remote.updatedAt,
          ...(remoteHash ? { remoteHash } : {}),
          localReminder: local,
          remoteReminder: remote,
        });
        mergedReminders.push(local);
      }
      continue;
    }

    if (local && !remote) {
      if (remoteTomb && base && localHash === base.hash) {
        nextTombstones.set(`reminder:${id}`, remoteTomb);
      } else if (remoteTomb && base && localHash !== base.hash) {
        conflicts.push({
          id: `conflict_reminder_${id}`,
          entityType: 'reminder',
          entityId: id,
          kind: 'local_edited_remote_deleted',
          title: local.title,
          detectedAt: nowIso,
          localUpdatedAt: local.updatedAt,
          remoteUpdatedAt: remoteTomb.deletedAt,
          localReminder: local,
        });
        mergedReminders.push(local);
      } else if (remoteTomb && parseMs(remoteTomb.deletedAt) > parseMs(local.updatedAt)) {
        nextTombstones.set(`reminder:${id}`, remoteTomb);
      } else {
        mergedReminders.push(local);
      }
      continue;
    }

    if (!local && remote) {
      if (localTomb && (!base || remoteHash === base.hash) && parseMs(localTomb.deletedAt) >= parseMs(remote.updatedAt)) {
        nextTombstones.set(`reminder:${id}`, localTomb);
      } else if (localTomb && base && remoteHash !== base.hash) {
        conflicts.push({
          id: `conflict_reminder_${id}`,
          entityType: 'reminder',
          entityId: id,
          kind: 'local_deleted_remote_edited',
          title: remote.title,
          detectedAt: nowIso,
          localUpdatedAt: localTomb.deletedAt,
          remoteUpdatedAt: remote.updatedAt,
          ...(remoteHash ? { remoteHash } : {}),
          remoteReminder: remote,
        });
        mergedReminders.push(remote);
      } else {
        mergedReminders.push(remote);
      }
    }
  }

  const sanitizedReminders = mergedReminders.map((r) => ({
    ...r,
    noteId: r.noteId && mergedNoteIdSet.has(r.noteId) ? r.noteId : null,
  }));

  // ------------------------------------------------------------------
  // 4. Merge Tombstones (union active tombstones that are NOT recreated as active entities)
  // ------------------------------------------------------------------
  const activeEntityKeys = new Set<string>([
    ...sanitizedFolders.map((f) => `folder:${f.id}`),
    ...sanitizedNotes.map((n) => `note:${n.id}`),
    ...sanitizedReminders.map((r) => `reminder:${r.id}`),
  ]);

  for (const t of [...localTombstones, ...(remoteIndex.tombstones || [])]) {
    const key = `${t.entityType}:${t.id}`;
    if (activeEntityKeys.has(key)) continue;
    const prev = nextTombstones.get(key);
    if (!prev || parseMs(t.deletedAt) >= parseMs(prev.deletedAt)) {
      nextTombstones.set(key, t);
    }
  }

  const mergedTombstones = pruneExpiredTombstones(
    Array.from(nextTombstones.values()),
    parseMs(nowIso) || Date.now(),
  );

  // ------------------------------------------------------------------
  // 5. Merge Synced Preferences
  // ------------------------------------------------------------------
  let mergedPrefs: WorkspacePreferences = {
    ...localPrefs,
    expandedFolderIds: localPrefs.expandedFolderIds.filter((id) => mergedFolderIdSet.has(id)),
    ...(localPrefs.quickAccessFolderIds !== undefined
      ? {
          quickAccessFolderIds: localPrefs.quickAccessFolderIds.filter((id) =>
            mergedFolderIdSet.has(id),
          ),
        }
      : {}),
  };

  const localPrefsHash = computeSyncedPreferencesHash(mergedPrefs);
  const remotePrefs = remoteIndex.preferences;
  let preferencesNeedUpload = false;
  let mergedPrefsUpdatedAt = localPrefsDirtyAt || nowIso;

  if (!remotePrefs) {
    preferencesNeedUpload = true;
  } else {
    const basePrefHash = baseSnapshot?.preferencesHash;
    const localPrefsChanged = !basePrefHash || localPrefsHash !== basePrefHash;
    const remotePrefsChanged = !basePrefHash || remotePrefs.hash !== basePrefHash;

    if (!localPrefsChanged && remotePrefsChanged) {
      mergedPrefs = applyRemoteSyncedPreferences(mergedPrefs, remotePrefs, mergedFolderIdSet);
      mergedPrefsUpdatedAt = remotePrefs.updatedAt;
    } else if (localPrefsChanged && !remotePrefsChanged) {
      preferencesNeedUpload = true;
    } else if (localPrefsChanged && remotePrefsChanged && localPrefsHash !== remotePrefs.hash) {
      if (parseMs(remotePrefs.updatedAt) > parseMs(localPrefsDirtyAt)) {
        mergedPrefs = applyRemoteSyncedPreferences(mergedPrefs, remotePrefs, mergedFolderIdSet);
        mergedPrefsUpdatedAt = remotePrefs.updatedAt;
      } else {
        preferencesNeedUpload = true;
      }
    } else {
      mergedPrefsUpdatedAt = remotePrefs.updatedAt;
    }
  }

  // ------------------------------------------------------------------
  // 6. Media References & Remote Cleanup Safety
  // ------------------------------------------------------------------
  const activeImageIds = collectWorkspaceImageIds(sanitizedNotes);
  // Also preserve images referenced inside any unresolved note conflicts!
  for (const c of conflicts) {
    if (c.localNote) {
      for (const imgId of collectWorkspaceImageIds([c.localNote])) activeImageIds.add(imgId);
    }
    if (c.remoteNote) {
      for (const imgId of collectWorkspaceImageIds([c.remoteNote])) activeImageIds.add(imgId);
    }
  }

  const unusedRemoteMediaIds = Object.keys(remoteIndex.mediaManifest || {}).filter(
    (imgId) => !activeImageIds.has(imgId),
  );

  // Build next base snapshot ONLY for entities that do NOT have pending conflicts
  const conflictedEntityKeys = new Set(conflicts.map((c) => `${c.entityType}:${c.entityId}`));
  const nextBaseSnapshot = buildBaseSnapshot(
    {
      schemaVersion: APP_CONFIG.schemaVersion,
      folders: sanitizedFolders,
      notes: sanitizedNotes,
      reminders: sanitizedReminders,
    },
    mergedPrefs,
    remoteIndex.revision + 1,
    nowIso,
    conflictedEntityKeys,
    baseSnapshot,
  );

  return {
    mergedWorkspace: {
      schemaVersion: APP_CONFIG.schemaVersion,
      folders: sanitizedFolders,
      notes: sanitizedNotes,
      reminders: sanitizedReminders,
    },
    mergedPrefs,
    nextBaseSnapshot,
    notesToUpload,
    noteIdsToDeleteRemote,
    mergedTombstones,
    conflicts,
    preferencesNeedUpload,
    mergedPrefsUpdatedAt,
    unusedRemoteMediaIds,
    activeImageIds,
  };
}

function applyRemoteSyncedPreferences(
  current: WorkspacePreferences,
  remote: NonNullable<DriveSyncIndex['preferences']>,
  validFolderIds: Set<string>,
): WorkspacePreferences {
  const next: WorkspacePreferences = {
    ...current,
    ...(remote.theme ? { theme: remote.theme } : {}),
    ...(remote.viewMode ? { viewMode: remote.viewMode } : {}),
    ...(remote.mobileViewMode
      ? { mobileViewMode: normalizeMobileViewMode(remote.mobileViewMode) }
      : {}),
    ...(remote.dashboardMobileViewMode
      ? { dashboardMobileViewMode: normalizeMobileViewMode(remote.dashboardMobileViewMode) }
      : {}),
    ...(typeof remote.dashboardRecentCount === 'number'
      ? { dashboardRecentCount: normalizeDashboardRecentCount(remote.dashboardRecentCount) }
      : {}),
    ...(Array.isArray(remote.mobileNavItems) &&
    remote.mobileNavItems.some(isValidMobileNavItemId)
      ? { mobileNavItems: normalizeMobileNavItems(remote.mobileNavItems) }
      : {}),
    ...(typeof remote.mobileNavIconOnly === 'boolean'
      ? { mobileNavIconOnly: normalizeMobileNavIconOnly(remote.mobileNavIconOnly) }
      : {}),
    ...(typeof remote.showNoteCardCovers === 'boolean'
      ? { showNoteCardCovers: remote.showNoteCardCovers }
      : {}),
  };

  if (remote.dashboardHeading) {
    next.dashboardHeading = remote.dashboardHeading;
  } else {
    delete next.dashboardHeading;
  }

  if (Array.isArray(remote.quickAccessFolderIds)) {
    next.quickAccessFolderIds = remote.quickAccessFolderIds.filter((id) => validFolderIds.has(id));
  } else {
    delete next.quickAccessFolderIds;
  }

  return next;
}

export function buildBaseSnapshot(
  workspace: WorkspaceData,
  prefs: WorkspacePreferences,
  revision: number,
  syncedAt: string,
  skipConflictKeys?: Set<string>,
  previousSnapshot?: SyncBaseSnapshot | null,
): SyncBaseSnapshot {
  const noteHashes: SyncBaseSnapshot['noteHashes'] = {};
  for (const n of workspace.notes) {
    if (skipConflictKeys?.has(`note:${n.id}`) && previousSnapshot?.noteHashes[n.id]) {
      noteHashes[n.id] = previousSnapshot.noteHashes[n.id];
      continue;
    }
    noteHashes[n.id] = {
      hash: computeNoteHash(n),
      syncVersion: n.syncVersion ?? 1,
      updatedAt: n.updatedAt,
    };
  }

  const folderHashes: SyncBaseSnapshot['folderHashes'] = {};
  for (const f of workspace.folders) {
    if (skipConflictKeys?.has(`folder:${f.id}`) && previousSnapshot?.folderHashes[f.id]) {
      folderHashes[f.id] = previousSnapshot.folderHashes[f.id];
      continue;
    }
    folderHashes[f.id] = {
      hash: computeFolderHash(f),
      syncVersion: f.syncVersion ?? 1,
      updatedAt: f.updatedAt,
    };
  }

  const reminderHashes: SyncBaseSnapshot['reminderHashes'] = {};
  for (const r of workspace.reminders) {
    if (skipConflictKeys?.has(`reminder:${r.id}`) && previousSnapshot?.reminderHashes[r.id]) {
      reminderHashes[r.id] = previousSnapshot.reminderHashes[r.id];
      continue;
    }
    reminderHashes[r.id] = {
      hash: computeReminderHash(r),
      syncVersion: r.syncVersion ?? 1,
      updatedAt: r.updatedAt,
    };
  }

  return {
    revision,
    syncedAt,
    noteHashes,
    folderHashes,
    reminderHashes,
    preferencesHash: computeSyncedPreferencesHash(prefs),
  };
}

function ensureStrictlyNewerIso(nowIso: string, otherIso?: string | null): string {
  const nowMs = parseMs(nowIso) || Date.now();
  const otherMs = parseMs(otherIso);
  const targetMs = otherMs >= nowMs ? otherMs + 1 : nowMs;
  return new Date(targetMs).toISOString();
}

function generateDistinctId(
  prefix: string,
  existingIds: Set<string>,
  createUniqueId: (prefix: string) => string,
): string {
  for (let i = 0; i < 16; i++) {
    const candidate = createUniqueId(prefix);
    if (candidate && !existingIds.has(candidate)) {
      return candidate;
    }
  }
  let suffix = 1;
  let fallback = `${prefix}_${Date.now().toString(36)}_${suffix}`;
  while (existingIds.has(fallback)) {
    suffix++;
    fallback = `${prefix}_${Date.now().toString(36)}_${suffix}`;
  }
  return fallback;
}

export function resolveConflictInWorkspace(params: {
  conflict: SyncConflict;
  choice: ConflictResolutionChoice;
  workspace: WorkspaceData;
  nowIso: string;
  createUniqueId: (prefix: string) => string;
}): {
  nextWorkspace: WorkspaceData;
  addedTombstone?: SyncTombstone;
  removedTombstoneKey?: { entityType: SyncConflict['entityType']; id: string };
  createdCopyId?: string;
} {
  const { conflict, choice, workspace, nowIso, createUniqueId } = params;
  const effectiveNowIso = ensureStrictlyNewerIso(nowIso, conflict.remoteUpdatedAt);

  if (conflict.entityType === 'note') {
    const existingNoteIds = new Set(workspace.notes.map((n) => n.id));
    const localNote =
      conflict.kind === 'local_deleted_remote_edited'
        ? conflict.localNote
        : (conflict.localNote ?? workspace.notes.find((n) => n.id === conflict.entityId));
    const remoteNote = conflict.remoteNote;

    if (choice === 'keep_local') {
      if (conflict.kind === 'local_deleted_remote_edited') {
        return {
          nextWorkspace: {
            ...workspace,
            notes: workspace.notes.filter((n) => n.id !== conflict.entityId),
            reminders: workspace.reminders.map((r) =>
              r.noteId === conflict.entityId
                ? { ...r, noteId: null, updatedAt: effectiveNowIso }
                : r,
            ),
          },
          addedTombstone: {
            entityType: 'note',
            id: conflict.entityId,
            deletedAt: effectiveNowIso,
          },
        };
      }
      if (!localNote) return { nextWorkspace: workspace };
      const bumped: Note = {
        ...localNote,
        tags: [...localNote.tags],
        updatedAt: effectiveNowIso,
        syncVersion: Math.max(localNote.syncVersion ?? 1, remoteNote?.syncVersion ?? 1) + 1,
      };
      const exists = workspace.notes.some((n) => n.id === bumped.id);
      return {
        nextWorkspace: {
          ...workspace,
          notes: exists
            ? workspace.notes.map((n) => (n.id === bumped.id ? bumped : n))
            : [bumped, ...workspace.notes],
        },
        removedTombstoneKey: { entityType: 'note', id: conflict.entityId },
      };
    }

    if (choice === 'keep_remote') {
      if (conflict.kind === 'local_edited_remote_deleted' || !remoteNote) {
        return {
          nextWorkspace: {
            ...workspace,
            notes: workspace.notes.filter((n) => n.id !== conflict.entityId),
            reminders: workspace.reminders.map((r) =>
              r.noteId === conflict.entityId
                ? { ...r, noteId: null, updatedAt: effectiveNowIso }
                : r,
            ),
          },
          addedTombstone: {
            entityType: 'note',
            id: conflict.entityId,
            deletedAt: conflict.remoteUpdatedAt || effectiveNowIso,
          },
        };
      }
      const nextNote: Note = {
        ...remoteNote,
        tags: [...remoteNote.tags],
        syncVersion: Math.max(localNote?.syncVersion ?? 1, remoteNote.syncVersion ?? 1),
      };
      const exists = workspace.notes.some((n) => n.id === nextNote.id);
      return {
        nextWorkspace: {
          ...workspace,
          notes: exists
            ? workspace.notes.map((n) => (n.id === nextNote.id ? nextNote : n))
            : [nextNote, ...workspace.notes],
        },
        removedTombstoneKey: { entityType: 'note', id: conflict.entityId },
      };
    }

    // keep_both: keep remote under original ID (or honor remote deletion if remote deleted)
    // and save local version as a brand-new unique conflict copy!
    const dateSuffix = nowIso.slice(0, 16).replace('T', ' ');
    let nextNotes = [...workspace.notes];
    let addedTombstone: SyncTombstone | undefined;
    let createdCopyId: string | undefined;

    if (remoteNote) {
      const updatedRemote: Note = {
        ...remoteNote,
        tags: [...remoteNote.tags],
        syncVersion: Math.max(localNote?.syncVersion ?? 1, remoteNote.syncVersion ?? 1),
      };
      const idx = nextNotes.findIndex((n) => n.id === updatedRemote.id);
      if (idx >= 0) {
        nextNotes[idx] = updatedRemote;
      } else {
        nextNotes.unshift(updatedRemote);
      }
    } else if (conflict.kind === 'local_edited_remote_deleted') {
      nextNotes = nextNotes.filter((n) => n.id !== conflict.entityId);
      addedTombstone = {
        entityType: 'note',
        id: conflict.entityId,
        deletedAt: conflict.remoteUpdatedAt || effectiveNowIso,
      };
    }

    if (localNote) {
      const copyId = generateDistinctId('note', existingNoteIds, createUniqueId);
      createdCopyId = copyId;
      const baseTitle = localNote.title.trim() || 'Başlıksız Sayfa';
      const copyNote: Note = {
        ...localNote,
        id: copyId,
        tags: [...localNote.tags],
        title: `${baseTitle} (Çakışma Kopyası · ${dateSuffix})`,
        createdAt: nowIso,
        updatedAt: effectiveNowIso,
        syncVersion: 1,
      };
      nextNotes = [copyNote, ...nextNotes];
    }

    return {
      nextWorkspace: {
        ...workspace,
        notes: nextNotes,
        ...(addedTombstone
          ? {
              reminders: workspace.reminders.map((r) =>
                r.noteId === conflict.entityId
                  ? { ...r, noteId: null, updatedAt: effectiveNowIso }
                  : r,
              ),
            }
          : {}),
      },
      ...(addedTombstone ? { addedTombstone } : {}),
      ...(remoteNote ? { removedTombstoneKey: { entityType: 'note', id: conflict.entityId } } : {}),
      ...(createdCopyId ? { createdCopyId } : {}),
    };
  }

  if (conflict.entityType === 'folder') {
    const existingFolderIds = new Set(workspace.folders.map((f) => f.id));
    const localFolder =
      conflict.kind === 'local_deleted_remote_edited'
        ? conflict.localFolder
        : (conflict.localFolder ?? workspace.folders.find((f) => f.id === conflict.entityId));
    const remoteFolder = conflict.remoteFolder;

    if (choice === 'keep_local') {
      if (conflict.kind === 'local_deleted_remote_edited') {
        return {
          nextWorkspace: {
            ...workspace,
            folders: workspace.folders.filter((f) => f.id !== conflict.entityId),
            notes: workspace.notes.map((n) =>
              n.folderId === conflict.entityId
                ? { ...n, folderId: null, updatedAt: effectiveNowIso }
                : n,
            ),
          },
          addedTombstone: {
            entityType: 'folder',
            id: conflict.entityId,
            deletedAt: effectiveNowIso,
          },
        };
      }
      if (!localFolder) return { nextWorkspace: workspace };
      const bumped: Folder = {
        ...localFolder,
        updatedAt: effectiveNowIso,
        syncVersion: Math.max(localFolder.syncVersion ?? 1, remoteFolder?.syncVersion ?? 1) + 1,
      };
      return {
        nextWorkspace: {
          ...workspace,
          folders: workspace.folders.some((f) => f.id === bumped.id)
            ? workspace.folders.map((f) => (f.id === bumped.id ? bumped : f))
            : [...workspace.folders, bumped],
        },
        removedTombstoneKey: { entityType: 'folder', id: conflict.entityId },
      };
    }

    if (choice === 'keep_remote') {
      if (!remoteFolder || conflict.kind === 'local_edited_remote_deleted') {
        return {
          nextWorkspace: {
            ...workspace,
            folders: workspace.folders.filter((f) => f.id !== conflict.entityId),
            notes: workspace.notes.map((n) =>
              n.folderId === conflict.entityId
                ? { ...n, folderId: null, updatedAt: effectiveNowIso }
                : n,
            ),
          },
          addedTombstone: {
            entityType: 'folder',
            id: conflict.entityId,
            deletedAt: conflict.remoteUpdatedAt || effectiveNowIso,
          },
        };
      }
      return {
        nextWorkspace: {
          ...workspace,
          folders: workspace.folders.some((f) => f.id === remoteFolder.id)
            ? workspace.folders.map((f) => (f.id === remoteFolder.id ? remoteFolder : f))
            : [...workspace.folders, remoteFolder],
        },
        removedTombstoneKey: { entityType: 'folder', id: conflict.entityId },
      };
    }

    // keep_both for folder
    let nextFolders = [...workspace.folders];
    let addedTombstone: SyncTombstone | undefined;
    let createdCopyId: string | undefined;

    if (remoteFolder) {
      const idx = nextFolders.findIndex((f) => f.id === remoteFolder.id);
      if (idx >= 0) nextFolders[idx] = remoteFolder;
      else nextFolders.push(remoteFolder);
    } else if (conflict.kind === 'local_edited_remote_deleted') {
      nextFolders = nextFolders.filter((f) => f.id !== conflict.entityId);
      addedTombstone = {
        entityType: 'folder',
        id: conflict.entityId,
        deletedAt: conflict.remoteUpdatedAt || effectiveNowIso,
      };
    }
    if (localFolder) {
      const copyId = generateDistinctId('fld', existingFolderIds, createUniqueId);
      createdCopyId = copyId;
      nextFolders.push({
        ...localFolder,
        id: copyId,
        name: `${localFolder.name} (Çakışma Kopyası)`,
        createdAt: nowIso,
        updatedAt: effectiveNowIso,
        syncVersion: 1,
      });
    }
    return {
      nextWorkspace: {
        ...workspace,
        folders: nextFolders,
        ...(addedTombstone
          ? {
              notes: workspace.notes.map((n) =>
                n.folderId === conflict.entityId
                  ? { ...n, folderId: null, updatedAt: effectiveNowIso }
                  : n,
              ),
            }
          : {}),
      },
      ...(addedTombstone ? { addedTombstone } : {}),
      ...(remoteFolder
        ? { removedTombstoneKey: { entityType: 'folder', id: conflict.entityId } }
        : {}),
      ...(createdCopyId ? { createdCopyId } : {}),
    };
  }

  // Reminder conflict
  const existingReminderIds = new Set(workspace.reminders.map((r) => r.id));
  const localRem =
    conflict.kind === 'local_deleted_remote_edited'
      ? conflict.localReminder
      : (conflict.localReminder ?? workspace.reminders.find((r) => r.id === conflict.entityId));
  const remoteRem = conflict.remoteReminder;

  if (choice === 'keep_local') {
    if (conflict.kind === 'local_deleted_remote_edited') {
      return {
        nextWorkspace: {
          ...workspace,
          reminders: workspace.reminders.filter((r) => r.id !== conflict.entityId),
        },
        addedTombstone: {
          entityType: 'reminder',
          id: conflict.entityId,
          deletedAt: effectiveNowIso,
        },
      };
    }
    if (!localRem) return { nextWorkspace: workspace };
    const bumped: Reminder = {
      ...localRem,
      updatedAt: effectiveNowIso,
      syncVersion: Math.max(localRem.syncVersion ?? 1, remoteRem?.syncVersion ?? 1) + 1,
    };
    return {
      nextWorkspace: {
        ...workspace,
        reminders: workspace.reminders.some((r) => r.id === bumped.id)
          ? workspace.reminders.map((r) => (r.id === bumped.id ? bumped : r))
          : [bumped, ...workspace.reminders],
      },
      removedTombstoneKey: { entityType: 'reminder', id: conflict.entityId },
    };
  }

  if (choice === 'keep_remote') {
    if (!remoteRem || conflict.kind === 'local_edited_remote_deleted') {
      return {
        nextWorkspace: {
          ...workspace,
          reminders: workspace.reminders.filter((r) => r.id !== conflict.entityId),
        },
        addedTombstone: {
          entityType: 'reminder',
          id: conflict.entityId,
          deletedAt: conflict.remoteUpdatedAt || effectiveNowIso,
        },
      };
    }
    return {
      nextWorkspace: {
        ...workspace,
        reminders: workspace.reminders.some((r) => r.id === remoteRem.id)
          ? workspace.reminders.map((r) => (r.id === remoteRem.id ? remoteRem : r))
          : [remoteRem, ...workspace.reminders],
      },
      removedTombstoneKey: { entityType: 'reminder', id: conflict.entityId },
    };
  }

  let nextReminders = [...workspace.reminders];
  let addedTombstone: SyncTombstone | undefined;
  let createdCopyId: string | undefined;

  if (remoteRem) {
    const idx = nextReminders.findIndex((r) => r.id === remoteRem.id);
    if (idx >= 0) nextReminders[idx] = remoteRem;
    else nextReminders.unshift(remoteRem);
  } else if (conflict.kind === 'local_edited_remote_deleted') {
    nextReminders = nextReminders.filter((r) => r.id !== conflict.entityId);
    addedTombstone = {
      entityType: 'reminder',
      id: conflict.entityId,
      deletedAt: conflict.remoteUpdatedAt || effectiveNowIso,
    };
  }
  if (localRem) {
    const copyId = generateDistinctId('rem', existingReminderIds, createUniqueId);
    createdCopyId = copyId;
    nextReminders.unshift({
      ...localRem,
      id: copyId,
      title: `${localRem.title} (Çakışma Kopyası)`,
      createdAt: nowIso,
      updatedAt: effectiveNowIso,
      syncVersion: 1,
    });
  }
  return {
    nextWorkspace: {
      ...workspace,
      reminders: nextReminders,
    },
    ...(addedTombstone ? { addedTombstone } : {}),
    ...(remoteRem
      ? { removedTombstoneKey: { entityType: 'reminder', id: conflict.entityId } }
      : {}),
    ...(createdCopyId ? { createdCopyId } : {}),
  };
}

/**
 * Aligns the local base snapshot entry for a resolved conflict so the next 3-way merge
 * converges cleanly instead of re-detecting the exact same conflict.
 */
export function updateBaseSnapshotForResolvedConflict(params: {
  baseSnapshot: SyncBaseSnapshot | null;
  conflict: SyncConflict;
  choice: ConflictResolutionChoice;
  nowIso: string;
}): SyncBaseSnapshot | null {
  const { baseSnapshot, conflict, choice, nowIso } = params;
  if (!baseSnapshot) return null;

  const nextNoteHashes = { ...baseSnapshot.noteHashes };
  const nextFolderHashes = { ...baseSnapshot.folderHashes };
  const nextReminderHashes = { ...baseSnapshot.reminderHashes };

  const shouldRemoveBase =
    (conflict.kind === 'local_edited_remote_deleted' &&
      (choice === 'keep_local' || choice === 'keep_remote' || choice === 'keep_both')) ||
    (conflict.kind === 'local_deleted_remote_edited' && choice === 'keep_local');

  if (conflict.entityType === 'note') {
    if (shouldRemoveBase || !conflict.remoteNote) {
      delete nextNoteHashes[conflict.entityId];
    } else {
      const targetHash = conflict.remoteHash ?? computeNoteHash(conflict.remoteNote);
      nextNoteHashes[conflict.entityId] = {
        hash: targetHash,
        syncVersion: conflict.remoteNote.syncVersion ?? 1,
        updatedAt: conflict.remoteUpdatedAt || conflict.remoteNote.updatedAt || nowIso,
      };
    }
  } else if (conflict.entityType === 'folder') {
    if (shouldRemoveBase || !conflict.remoteFolder) {
      delete nextFolderHashes[conflict.entityId];
    } else {
      const targetHash = conflict.remoteHash ?? computeFolderHash(conflict.remoteFolder);
      nextFolderHashes[conflict.entityId] = {
        hash: targetHash,
        syncVersion: conflict.remoteFolder.syncVersion ?? 1,
        updatedAt: conflict.remoteUpdatedAt || conflict.remoteFolder.updatedAt || nowIso,
      };
    }
  } else {
    if (shouldRemoveBase || !conflict.remoteReminder) {
      delete nextReminderHashes[conflict.entityId];
    } else {
      const targetHash = conflict.remoteHash ?? computeReminderHash(conflict.remoteReminder);
      nextReminderHashes[conflict.entityId] = {
        hash: targetHash,
        syncVersion: conflict.remoteReminder.syncVersion ?? 1,
        updatedAt: conflict.remoteUpdatedAt || conflict.remoteReminder.updatedAt || nowIso,
      };
    }
  }

  return {
    ...baseSnapshot,
    noteHashes: nextNoteHashes,
    folderHashes: nextFolderHashes,
    reminderHashes: nextReminderHashes,
  };
}

export function buildEmptyOrUpdatedDriveIndex(params: {
  workspace: WorkspaceData;
  prefs: WorkspacePreferences;
  prefsUpdatedAt: string;
  mediaManifest: DriveSyncIndex['mediaManifest'];
  tombstones: SyncTombstone[];
  notesIndex: DriveSyncIndex['notesIndex'];
  deviceId: string;
  previousRevision: number;
  nowIso: string;
}): DriveSyncIndex {
  const folders: DriveSyncIndex['folders'] = {};
  for (const f of params.workspace.folders) {
    folders[f.id] = {
      id: f.id,
      name: f.name,
      parentId: f.parentId,
      order: f.order,
      ...(f.color ? { color: f.color } : {}),
      createdAt: f.createdAt,
      updatedAt: f.updatedAt,
      syncVersion: f.syncVersion ?? 1,
      hash: computeFolderHash(f),
    };
  }

  const reminders: DriveSyncIndex['reminders'] = {};
  for (const r of params.workspace.reminders) {
    reminders[r.id] = {
      id: r.id,
      title: r.title,
      description: r.description,
      dueDate: r.dueDate,
      dueTime: r.dueTime,
      noteId: r.noteId,
      isCompleted: r.isCompleted,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      syncVersion: r.syncVersion ?? 1,
      hash: computeReminderHash(r),
    };
  }

  return {
    schemaVersion: APP_CONFIG.schemaVersion,
    appName: 'Menba',
    revision: params.previousRevision + 1,
    updatedAt: params.nowIso,
    lastUpdatedByDeviceId: params.deviceId,
    folders,
    reminders,
    notesIndex: params.notesIndex,
    tombstones: params.tombstones,
    mediaManifest: params.mediaManifest,
    preferences: extractSyncedPreferences(params.prefs, params.prefsUpdatedAt),
  };
}

export { computeNoteHash };
