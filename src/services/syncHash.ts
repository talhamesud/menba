import {
  normalizeDashboardRecentCount,
  normalizeMobileNavIconOnly,
  normalizeMobileNavItems,
  normalizeMobileViewMode,
} from '../config/preferencesDefaults';
import type {
  Folder,
  Note,
  Reminder,
  SyncedWorkspacePreferences,
  WorkspacePreferences,
} from '../types/models';

/**
 * Fast, deterministic synchronous 64-bit-equivalent hash (dual FNV-1a + length)
 * that works identically in browser, PWA, SSR, and Node/tsx test runners without requiring crypto.subtle.
 */
export function deterministicHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `h_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}_${input.length}`;
}

export function computeNoteHash(note: Note): string {
  const canonical = {
    id: note.id,
    title: note.title,
    contentHtml: note.contentHtml,
    folderId: note.folderId ?? null,
    tags: [...note.tags].sort(),
    isFavorite: Boolean(note.isFavorite),
    coverImageId: note.coverImageId ?? null,
    coverAspectRatio: note.coverImageId ? note.coverAspectRatio ?? '32:9' : null,
    coverPositionX: note.coverImageId ? note.coverPositionX ?? 50 : null,
    coverPositionY: note.coverImageId ? note.coverPositionY ?? 50 : null,
    coverScale: note.coverImageId ? note.coverScale ?? 1 : null,
    coverSource: note.coverImageId ? note.coverSource ?? null : null,
    coverAttribution: note.coverImageId ? note.coverAttribution ?? null : null,
  };
  return deterministicHash(JSON.stringify(canonical));
}

export function computeFolderHash(folder: Folder): string {
  const canonical = {
    id: folder.id,
    name: folder.name,
    parentId: folder.parentId ?? null,
    order: folder.order,
    color: folder.color ?? null,
  };
  return deterministicHash(JSON.stringify(canonical));
}

export function computeReminderHash(reminder: Reminder): string {
  const canonical = {
    id: reminder.id,
    title: reminder.title,
    description: reminder.description,
    dueDate: reminder.dueDate,
    dueTime: reminder.dueTime,
    noteId: reminder.noteId ?? null,
    isCompleted: Boolean(reminder.isCompleted),
  };
  return deterministicHash(JSON.stringify(canonical));
}

export function computeSyncedPreferencesHash(
  prefs: Pick<
    WorkspacePreferences,
    | 'theme'
    | 'viewMode'
    | 'mobileViewMode'
    | 'dashboardMobileViewMode'
    | 'dashboardRecentCount'
    | 'mobileNavItems'
    | 'mobileNavIconOnly'
    | 'dashboardHeading'
    | 'quickAccessFolderIds'
    | 'showNoteCardCovers'
  >,
): string {
  const canonical = {
    theme: prefs.theme,
    viewMode: prefs.viewMode,
    mobileViewMode: normalizeMobileViewMode(prefs.mobileViewMode),
    dashboardMobileViewMode: normalizeMobileViewMode(
      prefs.dashboardMobileViewMode ?? prefs.mobileViewMode,
    ),
    dashboardRecentCount: normalizeDashboardRecentCount(prefs.dashboardRecentCount),
    mobileNavItems: normalizeMobileNavItems(prefs.mobileNavItems),
    mobileNavIconOnly: normalizeMobileNavIconOnly(prefs.mobileNavIconOnly),
    dashboardHeading: prefs.dashboardHeading?.trim() || '',
    quickAccessFolderIds: prefs.quickAccessFolderIds ?? null,
    showNoteCardCovers: prefs.showNoteCardCovers !== false,
  };
  return deterministicHash(JSON.stringify(canonical));
}

export function extractSyncedPreferences(
  prefs: WorkspacePreferences,
  updatedAt: string,
): SyncedWorkspacePreferences {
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
    updatedAt,
    hash: computeSyncedPreferencesHash(prefs),
  };
}
