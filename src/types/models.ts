import type { FolderColorId } from '../config/folderColors';

export type { FolderColorId };

export type ThemeMode = 'light' | 'dark';
export type ViewMode = 'cards' | 'list';
export type MobileNoteViewMode = 'grid' | 'card' | 'list';
export type SortOrder = 'updatedDesc' | 'createdDesc' | 'titleAsc';

export type MobileNavItemId =
  | 'dashboard'
  | 'search'
  | 'all-notes'
  | 'favorites'
  | 'tags'
  | 'reminders'
  | 'library'
  | 'new'
  | 'settings';

export type NavSection =
  | 'dashboard'
  | 'all-notes'
  | 'favorites'
  | 'reminders'
  | 'tags'
  | 'library'
  | 'folder'
  | 'editor'
  | 'settings';

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  order: number;
  color?: FolderColorId;
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  deletedAt?: string | null;
}

export type CoverAspectRatio = '32:9' | '16:9' | '4:1';
export type CoverImageSource = 'device' | 'atlas' | 'pixabay' | 'wikimedia';

export interface Note {
  id: string;
  title: string;
  contentHtml: string;
  plainText: string;
  excerpt: string;
  folderId: string | null;
  tags: string[];
  isFavorite: boolean;
  coverImageId?: string | null;
  coverAspectRatio?: CoverAspectRatio;
  coverPositionX?: number;
  coverPositionY?: number;
  coverScale?: number;
  coverSource?: CoverImageSource;
  coverAttribution?: ImageAttribution;
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  deletedAt?: string | null;
}

export interface Reminder {
  id: string;
  title: string;
  description: string;
  dueDate: string; // YYYY-MM-DD
  dueTime: string; // HH:mm
  noteId: string | null;
  isCompleted: boolean;
  createdAt: string;
  updatedAt: string;
  syncVersion?: number;
  deletedAt?: string | null;
}

export interface WorkspaceData {
  schemaVersion: number;
  exportedAt?: string;
  folders: Folder[];
  notes: Note[];
  reminders: Reminder[];
}

export interface WorkspacePreferences {
  theme: ThemeMode;
  viewMode: ViewMode;
  mobileViewMode?: MobileNoteViewMode;
  dashboardMobileViewMode?: MobileNoteViewMode;
  dashboardRecentCount?: number;
  mobileNavItems?: MobileNavItemId[];
  mobileNavIconOnly?: boolean;
  sidebarCollapsed: boolean;
  inspectorOpen: boolean;
  expandedFolderIds: string[];
  dashboardHeading?: string;
  quickAccessFolderIds?: string[];
  showNoteCardCovers?: boolean;
}

export type StockProvider = 'pixabay' | 'wikimedia';
export type PixabayImageType = 'all' | 'photo' | 'illustration' | 'vector';
export type PixabayOrientation = 'all' | 'horizontal' | 'vertical';
export type PixabaySearchLang = 'tr' | 'en';

export interface ImageAttribution {
  provider: StockProvider;
  photographerName: string;
  photographerUrl?: string;
  sourceUrl?: string;
  licenseName?: string;
  licenseUrl?: string;
  fileName?: string;
  description?: string;
}

export interface StockImageItem {
  id: string;
  provider: StockProvider;
  previewUrl: string;
  insertUrl: string;
  width: number;
  height: number;
  alt: string;
  photographerName: string;
  photographerUrl?: string;
  sourceUrl?: string;
  licenseName?: string;
  licenseUrl?: string;
  licenseStatus?: 'verified' | 'missing';
  licenseCategory?: 'cc-by' | 'cc-by-sa' | 'public-domain' | 'pixabay' | 'other' | 'missing';
  attributionText?: string;
  fileName?: string;
  description?: string;
}

export interface StockProviderStatus {
  pixabay: boolean;
  wikimedia: boolean;
  pixabayWorkerConfigured?: boolean;
  pixabayReason?: 'ok' | 'worker_unconfigured' | 'missing_secret' | 'worker_unreachable';
}

export interface StockSearchResponse {
  items: StockImageItem[];
  page: number;
  hasMore: boolean;
  warnings: string[];
  configured: StockProviderStatus;
}

export interface ExportedMediaAsset {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
  attribution?: ImageAttribution;
}

export interface ExportedWorkspacePreferences {
  theme?: ThemeMode;
  viewMode?: ViewMode;
  mobileViewMode?: MobileNoteViewMode;
  dashboardMobileViewMode?: MobileNoteViewMode;
  dashboardRecentCount?: number;
  mobileNavItems?: MobileNavItemId[];
  mobileNavIconOnly?: boolean;
  dashboardHeading?: string;
  quickAccessFolderIds?: string[];
  showNoteCardCovers?: boolean;
}

// ============================================================
// Google Drive Cloud Sync Types
// ============================================================

export type SyncEntityType = 'note' | 'folder' | 'reminder';

export interface SyncTombstone {
  entityType: SyncEntityType;
  id: string;
  deletedAt: string;
  baseSyncVersion?: number;
}

export interface SyncedWorkspacePreferences {
  theme?: ThemeMode;
  viewMode?: ViewMode;
  mobileViewMode?: MobileNoteViewMode;
  dashboardMobileViewMode?: MobileNoteViewMode;
  dashboardRecentCount?: number;
  mobileNavItems?: MobileNavItemId[];
  mobileNavIconOnly?: boolean;
  dashboardHeading?: string;
  quickAccessFolderIds?: string[];
  showNoteCardCovers?: boolean;
  updatedAt: string;
  hash: string;
}

export interface AutoBackupMetadata {
  enabled: boolean;
  lastBackupAt?: string;
  lastBackupFingerprint?: string;
  lastAttemptAt?: string;
  driveBackupCount?: number;
  lastBackupFileName?: string;
  lastError?: string;
}

export interface FolderSyncRecord {
  id: string;
  name: string;
  parentId: string | null;
  order: number;
  color?: FolderColorId;
  createdAt: string;
  updatedAt: string;
  syncVersion: number;
  hash: string;
}

export interface ReminderSyncRecord {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  dueTime: string;
  noteId: string | null;
  isCompleted: boolean;
  createdAt: string;
  updatedAt: string;
  syncVersion: number;
  hash: string;
}

export interface NoteIndexEntry {
  id: string;
  fileId: string;
  title: string;
  updatedAt: string;
  syncVersion: number;
  hash: string;
}

export interface DriveNotePayload {
  schemaVersion: number;
  note: Note;
  hash: string;
  updatedAt: string;
  syncVersion: number;
}

export interface MediaDriveManifestEntry {
  id: string;
  fileId: string;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  createdAt: string;
  byteSize?: number;
  attribution?: ImageAttribution;
}

export interface DriveSyncIndex {
  schemaVersion: number;
  appName: 'Menba';
  revision: number;
  updatedAt: string;
  lastUpdatedByDeviceId: string;
  folders: Record<string, FolderSyncRecord>;
  reminders: Record<string, ReminderSyncRecord>;
  notesIndex: Record<string, NoteIndexEntry>;
  tombstones: SyncTombstone[];
  mediaManifest: Record<string, MediaDriveManifestEntry>;
  preferences?: SyncedWorkspacePreferences;
}

export interface SyncBaseSnapshot {
  revision: number;
  syncedAt: string;
  noteHashes: Record<string, { hash: string; syncVersion: number; updatedAt: string }>;
  folderHashes: Record<string, { hash: string; syncVersion: number; updatedAt: string }>;
  reminderHashes: Record<string, { hash: string; syncVersion: number; updatedAt: string }>;
  preferencesHash?: string;
}

export type ConflictKind = 'both_modified' | 'local_edited_remote_deleted' | 'local_deleted_remote_edited';

export type ConflictResolutionChoice = 'keep_local' | 'keep_remote' | 'keep_both';

export interface SyncConflict {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  kind: ConflictKind;
  title: string;
  detectedAt: string;
  localUpdatedAt?: string;
  remoteUpdatedAt?: string;
  remoteHash?: string;
  localNote?: Note;
  remoteNote?: Note;
  localFolder?: Folder;
  remoteFolder?: Folder;
  localReminder?: Reminder;
  remoteReminder?: Reminder;
}

export type SyncAuthProviderKind = 'firebase' | 'gis';

export type SyncConnectionState =
  | 'disconnected'
  | 'reauth_needed'
  | 'connected';

export type SyncRunStatus =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'needs_auth'
  | 'conflict'
  | 'bootstrap_choice'
  | 'error';

export type SyncBootstrapChoice = 'merge_safe' | 'use_cloud' | 'push_local';

export interface GoogleSyncProfile {
  email: string;
  displayName?: string;
  providerKind: SyncAuthProviderKind;
  driveFolderId?: string;
  driveFolderName?: string;
  autoSyncEnabled: boolean;
  customClientId?: string;
  lastSyncAt?: string;
}

export interface SyncStatusSummary {
  connectionState: SyncConnectionState;
  runStatus: SyncRunStatus;
  isOnline: boolean;
  email?: string;
  displayName?: string;
  providerKind?: SyncAuthProviderKind;
  driveFolderId?: string;
  autoSyncEnabled: boolean;
  lastSyncAt?: string;
  pendingChangesCount: number;
  missingMediaCount: number;
  conflictsCount: number;
  statusMessage?: string;
  lastError?: string;
  authModeAvailable: {
    firebase: boolean;
    gis: boolean;
  };
}

/**
 * Persistence contract designed for seamless future migration
 * from localStorage to Firebase Firestore without rewriting UI components.
 */
export interface IWorkspaceRepository {
  loadWorkspace(): WorkspaceData;
  saveWorkspace(data: WorkspaceData): void;
  loadPreferences(): WorkspacePreferences;
  savePreferences(prefs: WorkspacePreferences): void;
  resetToSeed(): WorkspaceData;
  clearAll(): WorkspaceData;
  exportJson(
    data: WorkspaceData,
    mediaAssets?: Record<string, ExportedMediaAsset>,
    exportedPreferences?: ExportedWorkspacePreferences,
  ): string;
  parseImportedJson(raw: string): WorkspaceData;
}
