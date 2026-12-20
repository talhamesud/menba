import { APP_CONFIG } from '../config/appConfig';
import { normalizeFolderColor } from '../config/folderColors';
import {
  DEFAULT_DASHBOARD_RECENT_COUNT,
  DEFAULT_MOBILE_NAV_ICON_ONLY,
  DEFAULT_MOBILE_NAV_ITEMS,
  DEFAULT_MOBILE_VIEW_MODE,
  isValidMobileNavItemId,
  normalizeDashboardRecentCount,
  normalizeMobileNavIconOnly,
  normalizeMobileNavItems,
  normalizeMobileViewMode,
} from '../config/preferencesDefaults';
import { createSeedWorkspaceData } from '../data/seedData';
import type {
  CoverAspectRatio,
  CoverImageSource,
  ExportedMediaAsset,
  ExportedWorkspacePreferences,
  Folder,
  IWorkspaceRepository,
  Note,
  Reminder,
  WorkspaceData,
  WorkspacePreferences,
} from '../types/models';
import { buildExcerpt, htmlToPlainText, sanitizeRichHtml } from '../utils/formatters';
import { sanitizeImageAttribution } from './imageStore';

const DEFAULT_PREFERENCES: WorkspacePreferences = {
  theme: 'light',
  viewMode: 'cards',
  mobileViewMode: DEFAULT_MOBILE_VIEW_MODE,
  dashboardMobileViewMode: DEFAULT_MOBILE_VIEW_MODE,
  dashboardRecentCount: DEFAULT_DASHBOARD_RECENT_COUNT,
  mobileNavItems: [...DEFAULT_MOBILE_NAV_ITEMS],
  mobileNavIconOnly: DEFAULT_MOBILE_NAV_ICON_ONLY,
  sidebarCollapsed: false,
  inspectorOpen: true,
  expandedFolderIds: ['fld_saglik', 'fld_tasarim'],
  showNoteCardCovers: true,
};

const VALID_COVER_IMAGE_ID_RE = /^img_[a-zA-Z0-9_-]{4,80}$/;

function normalizeCoverRatio(value: unknown): CoverAspectRatio {
  if (value === '16:9' || value === '4:1' || value === '32:9') return value;
  return '32:9';
}

function normalizeCoverPercent(value: unknown, fallback = 50): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10));
}

function normalizeCoverScale(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(2.5, Math.round(value * 100) / 100));
}

function normalizeCoverSource(value: unknown): CoverImageSource | undefined {
  if (value === 'device' || value === 'atlas' || value === 'pixabay' || value === 'wikimedia') {
    return value;
  }
  return undefined;
}

function isValidFolder(item: unknown): item is Folder {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const f = item as Record<string, unknown>;
  return typeof f.id === 'string' && f.id.trim().length > 0 && typeof f.name === 'string';
}

function isValidNote(item: unknown): item is Note {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const n = item as Record<string, unknown>;
  return (
    typeof n.id === 'string' &&
    n.id.trim().length > 0 &&
    typeof n.title === 'string' &&
    typeof n.contentHtml === 'string'
  );
}

function isValidReminder(item: unknown): item is Reminder {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const r = item as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    r.id.trim().length > 0 &&
    typeof r.title === 'string' &&
    typeof r.dueDate === 'string'
  );
}

export function sanitizeFolderRecord(
  item: unknown,
  index = 0,
  fallbackNow = new Date().toISOString(),
): Folder | null {
  if (!isValidFolder(item)) return null;
  const f = item;
  const color = normalizeFolderColor((f as { color?: unknown }).color);
  const syncVersion =
    typeof f.syncVersion === 'number' && Number.isFinite(f.syncVersion) && f.syncVersion >= 1
      ? Math.floor(f.syncVersion)
      : 1;
  return {
    id: f.id,
    name: f.name.trim() || 'Adsız Klasör',
    parentId: typeof f.parentId === 'string' ? f.parentId : null,
    order: typeof f.order === 'number' ? f.order : index,
    ...(color ? { color } : {}),
    createdAt: typeof f.createdAt === 'string' ? f.createdAt : fallbackNow,
    updatedAt: typeof f.updatedAt === 'string' ? f.updatedAt : fallbackNow,
    syncVersion,
  };
}

export function sanitizeNoteRecord(
  item: unknown,
  validFolderIds?: Set<string>,
  fallbackNow = new Date().toISOString(),
): Note | null {
  if (!isValidNote(item)) return null;
  const n = item;
  const cleanHtml = sanitizeRichHtml(n.contentHtml);
  const plainText = htmlToPlainText(cleanHtml);
  const rawCoverId =
    typeof n.coverImageId === 'string' && VALID_COVER_IMAGE_ID_RE.test(n.coverImageId.trim())
      ? n.coverImageId.trim()
      : null;
  const coverAttribution = rawCoverId ? sanitizeImageAttribution(n.coverAttribution) : undefined;
  const coverSource = rawCoverId ? normalizeCoverSource(n.coverSource) : undefined;
  const syncVersion =
    typeof n.syncVersion === 'number' && Number.isFinite(n.syncVersion) && n.syncVersion >= 1
      ? Math.floor(n.syncVersion)
      : 1;
  const folderId =
    typeof n.folderId === 'string' && (!validFolderIds || validFolderIds.has(n.folderId))
      ? n.folderId
      : null;
  return {
    id: n.id,
    title: n.title,
    contentHtml: cleanHtml,
    plainText,
    excerpt: buildExcerpt(plainText),
    folderId,
    tags: Array.isArray(n.tags)
      ? Array.from(
          new Set(
            n.tags
              .filter((t): t is string => typeof t === 'string')
              .map((t) => t.trim().toLowerCase())
              .filter(Boolean),
          ),
        )
      : [],
    isFavorite: Boolean(n.isFavorite),
    ...(rawCoverId
      ? {
          coverImageId: rawCoverId,
          coverAspectRatio: normalizeCoverRatio(n.coverAspectRatio),
          coverPositionX: normalizeCoverPercent(n.coverPositionX, 50),
          coverPositionY: normalizeCoverPercent(n.coverPositionY, 50),
          coverScale: normalizeCoverScale(n.coverScale),
          ...(coverSource ? { coverSource } : {}),
          ...(coverAttribution ? { coverAttribution } : {}),
        }
      : {}),
    createdAt: typeof n.createdAt === 'string' ? n.createdAt : fallbackNow,
    updatedAt: typeof n.updatedAt === 'string' ? n.updatedAt : fallbackNow,
    syncVersion,
  };
}

export function sanitizeReminderRecord(
  item: unknown,
  validNoteIds?: Set<string>,
  fallbackNow = new Date().toISOString(),
): Reminder | null {
  if (!isValidReminder(item)) return null;
  const r = item;
  const syncVersion =
    typeof r.syncVersion === 'number' && Number.isFinite(r.syncVersion) && r.syncVersion >= 1
      ? Math.floor(r.syncVersion)
      : 1;
  const noteId =
    typeof r.noteId === 'string' && (!validNoteIds || validNoteIds.has(r.noteId)) ? r.noteId : null;
  return {
    id: r.id,
    title: r.title.trim() || 'Hatırlatma',
    description: typeof r.description === 'string' ? r.description : '',
    dueDate: r.dueDate,
    dueTime: typeof r.dueTime === 'string' ? r.dueTime : '09:00',
    noteId,
    isCompleted: Boolean(r.isCompleted),
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : fallbackNow,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : fallbackNow,
    syncVersion,
  };
}

function normalizeWorkspace(raw: unknown): WorkspaceData {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Geçersiz yedek dosyası biçimi.');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.folders) || !Array.isArray(obj.notes)) {
    throw new Error('Yedek dosyasında klasör veya not verisi bulunamadı.');
  }

  const now = new Date().toISOString();

  const folders: Folder[] = obj.folders
    .map((f, index) => sanitizeFolderRecord(f, index, now))
    .filter((f): f is Folder => f !== null);

  const folderIdSet = new Set(folders.map((f) => f.id));

  const notes: Note[] = obj.notes
    .map((n) => sanitizeNoteRecord(n, folderIdSet, now))
    .filter((n): n is Note => n !== null);

  const noteIdSet = new Set(notes.map((n) => n.id));
  const rawReminders = Array.isArray(obj.reminders) ? obj.reminders : [];

  const reminders: Reminder[] = rawReminders
    .map((r) => sanitizeReminderRecord(r, noteIdSet, now))
    .filter((r): r is Reminder => r !== null);

  return {
    schemaVersion: APP_CONFIG.schemaVersion,
    folders,
    notes,
    reminders,
  };
}

const WORKSPACE_META_KEY = 'atlas_workspace_meta_v1';

export interface WorkspaceLocalMeta {
  hasUserEdited: boolean;
}

export function readWorkspaceLocalMeta(): WorkspaceLocalMeta {
  try {
    const raw = localStorage.getItem(WORKSPACE_META_KEY);
    if (!raw) {
      // If workspace already existed before sync upgrade, treat as user-edited so we never discard existing notes
      const hasExistingWorkspace = Boolean(localStorage.getItem(APP_CONFIG.storageKeys.workspace));
      return { hasUserEdited: hasExistingWorkspace };
    }
    const parsed = JSON.parse(raw) as Partial<WorkspaceLocalMeta>;
    return { hasUserEdited: Boolean(parsed.hasUserEdited) };
  } catch {
    return { hasUserEdited: true };
  }
}

export function writeWorkspaceLocalMeta(meta: WorkspaceLocalMeta): void {
  try {
    localStorage.setItem(WORKSPACE_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors for meta flag
  }
}

export class LocalStorageWorkspaceRepository implements IWorkspaceRepository {
  loadWorkspace(): WorkspaceData {
    try {
      const saved = localStorage.getItem(APP_CONFIG.storageKeys.workspace);
      if (!saved) {
        const seeded = createSeedWorkspaceData();
        this.saveWorkspace(seeded);
        writeWorkspaceLocalMeta({ hasUserEdited: false });
        return seeded;
      }
      const parsed = JSON.parse(saved);
      if (!localStorage.getItem(WORKSPACE_META_KEY)) {
        writeWorkspaceLocalMeta({ hasUserEdited: true });
      }
      return normalizeWorkspace(parsed);
    } catch {
      const seeded = createSeedWorkspaceData();
      this.saveWorkspace(seeded);
      writeWorkspaceLocalMeta({ hasUserEdited: false });
      return seeded;
    }
  }

  saveWorkspace(data: WorkspaceData): void {
    try {
      localStorage.setItem(APP_CONFIG.storageKeys.workspace, JSON.stringify(data));
    } catch (error) {
      console.error('Menba çalışma alanı kaydedilemedi:', error);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('menba:save-error'));
      }
    }
  }

  loadPreferences(): WorkspacePreferences {
    try {
      const saved = localStorage.getItem(APP_CONFIG.storageKeys.preferences);
      const savedTheme = localStorage.getItem(APP_CONFIG.storageKeys.theme);
      if (!saved) {
        return {
          ...DEFAULT_PREFERENCES,
          theme: savedTheme === 'dark' ? 'dark' : 'light',
        };
      }
      const parsed = JSON.parse(saved) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {
          ...DEFAULT_PREFERENCES,
          theme: savedTheme === 'dark' ? 'dark' : 'light',
        };
      }

      const expandedFolderIds = Array.isArray(parsed.expandedFolderIds)
        ? Array.from(
            new Set(
              parsed.expandedFolderIds.filter(
                (id): id is string => typeof id === 'string' && id.trim().length > 0,
              ),
            ),
          )
        : DEFAULT_PREFERENCES.expandedFolderIds;

      const dashboardHeading =
        typeof parsed.dashboardHeading === 'string' && parsed.dashboardHeading.trim().length > 0
          ? parsed.dashboardHeading.trim()
          : undefined;

      const quickAccessFolderIds = Array.isArray(parsed.quickAccessFolderIds)
        ? Array.from(
            new Set(
              parsed.quickAccessFolderIds.filter(
                (id): id is string => typeof id === 'string' && id.trim().length > 0,
              ),
            ),
          )
        : undefined;

      return {
        ...DEFAULT_PREFERENCES,
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        viewMode: parsed.viewMode === 'list' ? 'list' : 'cards',
        mobileViewMode: normalizeMobileViewMode(parsed.mobileViewMode),
        dashboardMobileViewMode: normalizeMobileViewMode(
          parsed.dashboardMobileViewMode ?? parsed.mobileViewMode,
        ),
        dashboardRecentCount: normalizeDashboardRecentCount(parsed.dashboardRecentCount),
        mobileNavItems: normalizeMobileNavItems(parsed.mobileNavItems),
        mobileNavIconOnly: normalizeMobileNavIconOnly(parsed.mobileNavIconOnly),
        sidebarCollapsed: Boolean(parsed.sidebarCollapsed),
        inspectorOpen: parsed.inspectorOpen !== false,
        expandedFolderIds,
        showNoteCardCovers: parsed.showNoteCardCovers !== false,
        ...(dashboardHeading !== undefined ? { dashboardHeading } : {}),
        ...(quickAccessFolderIds !== undefined ? { quickAccessFolderIds } : {}),
      };
    } catch {
      return {
        ...DEFAULT_PREFERENCES,
        mobileNavItems: [...DEFAULT_MOBILE_NAV_ITEMS],
      };
    }
  }

  savePreferences(prefs: WorkspacePreferences): void {
    try {
      const normalized: WorkspacePreferences = {
        ...prefs,
        mobileViewMode: normalizeMobileViewMode(prefs.mobileViewMode),
        dashboardMobileViewMode: normalizeMobileViewMode(
          prefs.dashboardMobileViewMode ?? prefs.mobileViewMode,
        ),
        dashboardRecentCount: normalizeDashboardRecentCount(prefs.dashboardRecentCount),
        mobileNavItems: normalizeMobileNavItems(prefs.mobileNavItems),
        mobileNavIconOnly: normalizeMobileNavIconOnly(prefs.mobileNavIconOnly),
      };
      localStorage.setItem(APP_CONFIG.storageKeys.preferences, JSON.stringify(normalized));
      localStorage.setItem(APP_CONFIG.storageKeys.theme, normalized.theme);
    } catch (error) {
      console.error('Menba tercihleri kaydedilemedi:', error);
    }
  }

  resetToSeed(): WorkspaceData {
    const seeded = createSeedWorkspaceData();
    this.saveWorkspace(seeded);
    return seeded;
  }

  clearAll(): WorkspaceData {
    const empty: WorkspaceData = {
      schemaVersion: APP_CONFIG.schemaVersion,
      folders: [],
      notes: [],
      reminders: [],
    };
    this.saveWorkspace(empty);
    return empty;
  }

  exportJson(
    data: WorkspaceData,
    mediaAssets?: Record<string, ExportedMediaAsset>,
    exportedPreferences?: ExportedWorkspacePreferences,
  ): string {
    const hasMediaAssets = mediaAssets && Object.keys(mediaAssets).length > 0;
    const sanitizedPreferences: ExportedWorkspacePreferences = {};
    if (exportedPreferences) {
      if (exportedPreferences.theme === 'light' || exportedPreferences.theme === 'dark') {
        sanitizedPreferences.theme = exportedPreferences.theme;
      }
      if (exportedPreferences.viewMode === 'cards' || exportedPreferences.viewMode === 'list') {
        sanitizedPreferences.viewMode = exportedPreferences.viewMode;
      }
      if (
        exportedPreferences.mobileViewMode === 'grid' ||
        exportedPreferences.mobileViewMode === 'card' ||
        exportedPreferences.mobileViewMode === 'list'
      ) {
        sanitizedPreferences.mobileViewMode = exportedPreferences.mobileViewMode;
      }
      if (
        exportedPreferences.dashboardMobileViewMode === 'grid' ||
        exportedPreferences.dashboardMobileViewMode === 'card' ||
        exportedPreferences.dashboardMobileViewMode === 'list'
      ) {
        sanitizedPreferences.dashboardMobileViewMode = exportedPreferences.dashboardMobileViewMode;
      }
      if (typeof exportedPreferences.dashboardRecentCount === 'number') {
        sanitizedPreferences.dashboardRecentCount = normalizeDashboardRecentCount(
          exportedPreferences.dashboardRecentCount,
        );
      }
      if (Array.isArray(exportedPreferences.mobileNavItems)) {
        sanitizedPreferences.mobileNavItems = normalizeMobileNavItems(
          exportedPreferences.mobileNavItems,
        );
      }
      if (typeof exportedPreferences.mobileNavIconOnly === 'boolean') {
        sanitizedPreferences.mobileNavIconOnly = exportedPreferences.mobileNavIconOnly;
      }
      if (
        typeof exportedPreferences.dashboardHeading === 'string' &&
        exportedPreferences.dashboardHeading.trim().length > 0
      ) {
        sanitizedPreferences.dashboardHeading = exportedPreferences.dashboardHeading.trim();
      }
      if (Array.isArray(exportedPreferences.quickAccessFolderIds)) {
        sanitizedPreferences.quickAccessFolderIds = Array.from(
          new Set(
            exportedPreferences.quickAccessFolderIds.filter(
              (id): id is string => typeof id === 'string' && id.trim().length > 0,
            ),
          ),
        );
      }
      if (typeof exportedPreferences.showNoteCardCovers === 'boolean') {
        sanitizedPreferences.showNoteCardCovers = exportedPreferences.showNoteCardCovers;
      }
    }
    const hasPreferences = Object.keys(sanitizedPreferences).length > 0;
    return JSON.stringify(
      {
        ...data,
        appName: APP_CONFIG.appName,
        schemaVersion: APP_CONFIG.schemaVersion,
        exportedAt: new Date().toISOString(),
        ...(hasPreferences ? { preferences: sanitizedPreferences } : {}),
        ...(hasMediaAssets ? { mediaAssets } : {}),
      },
      null,
      2,
    );
  }

  parseImportedJson(raw: string): WorkspaceData {
    return validateAndParseImportedBackupJson(raw).workspace;
  }
}

export interface ParsedBackupPayload {
  workspace: WorkspaceData;
  rawMediaAssets: unknown;
  importedPrefs: ExportedWorkspacePreferences | undefined;
}

export function validateAndParseImportedBackupJson(raw: string): ParsedBackupPayload {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error('Yedek dosyası boş veya okunamıyor.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('JSON dosyası bozuk veya geçerli JSON biçiminde değil.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Geçersiz yedek dosyası biçimi.');
  }

  const obj = parsed as Record<string, unknown>;

  if (
    obj.schemaVersion !== undefined &&
    (typeof obj.schemaVersion !== 'number' ||
      !Number.isFinite(obj.schemaVersion) ||
      obj.schemaVersion < 1)
  ) {
    throw new Error('Yedek dosyasındaki şema sürümü (schemaVersion) geçersiz.');
  }

  if (!Array.isArray(obj.folders) || !Array.isArray(obj.notes)) {
    throw new Error('Yedek dosyasında zorunlu klasör veya not dizisi eksik.');
  }

  if (obj.reminders !== undefined && !Array.isArray(obj.reminders)) {
    throw new Error('Yedek dosyasındaki hatırlatmalar alanı geçersiz.');
  }

  if (
    obj.preferences !== undefined &&
    (!obj.preferences || typeof obj.preferences !== 'object' || Array.isArray(obj.preferences))
  ) {
    throw new Error('Yedek dosyasındaki tercihler (preferences) bölümü geçersiz.');
  }

  if (
    obj.mediaAssets !== undefined &&
    (!obj.mediaAssets || typeof obj.mediaAssets !== 'object' || Array.isArray(obj.mediaAssets))
  ) {
    throw new Error('Yedek dosyasındaki medya (mediaAssets) bölümü geçersiz.');
  }

  const now = new Date().toISOString();
  const seenFolderIds = new Set<string>();
  const folders: Folder[] = [];

  for (let i = 0; i < obj.folders.length; i++) {
    const sanitized = sanitizeFolderRecord(obj.folders[i], i, now);
    if (!sanitized) {
      throw new Error(`Yedek dosyasında geçersiz klasör kaydı bulundu (sıra: ${i + 1}).`);
    }
    if (seenFolderIds.has(sanitized.id)) {
      throw new Error(`Yedek dosyasında yinelenen klasör kimliği var (${sanitized.id}).`);
    }
    seenFolderIds.add(sanitized.id);
    folders.push(sanitized);
  }

  const folderIdSet = new Set(folders.map((f) => f.id));
  const seenNoteIds = new Set<string>();
  const notes: Note[] = [];

  for (let i = 0; i < obj.notes.length; i++) {
    const sanitized = sanitizeNoteRecord(obj.notes[i], folderIdSet, now);
    if (!sanitized) {
      throw new Error(`Yedek dosyasında geçersiz not kaydı bulundu (sıra: ${i + 1}).`);
    }
    if (seenNoteIds.has(sanitized.id)) {
      throw new Error(`Yedek dosyasında yinelenen not kimliği var (${sanitized.id}).`);
    }
    seenNoteIds.add(sanitized.id);
    notes.push(sanitized);
  }

  const noteIdSet = new Set(notes.map((n) => n.id));
  const rawReminders = Array.isArray(obj.reminders) ? obj.reminders : [];
  const seenReminderIds = new Set<string>();
  const reminders: Reminder[] = [];

  for (let i = 0; i < rawReminders.length; i++) {
    const sanitized = sanitizeReminderRecord(rawReminders[i], noteIdSet, now);
    if (!sanitized) {
      throw new Error(`Yedek dosyasında geçersiz hatırlatma kaydı bulundu (sıra: ${i + 1}).`);
    }
    if (seenReminderIds.has(sanitized.id)) {
      throw new Error(`Yedek dosyasında yinelenen hatırlatma kimliği var (${sanitized.id}).`);
    }
    seenReminderIds.add(sanitized.id);
    reminders.push(sanitized);
  }

  const workspace: WorkspaceData = {
    schemaVersion: APP_CONFIG.schemaVersion,
    folders,
    notes,
    reminders,
  };

  return {
    workspace,
    rawMediaAssets: obj.mediaAssets,
    importedPrefs: parsePreferencesObject(obj.preferences),
  };
}

function parsePreferencesObject(prefs: unknown): ExportedWorkspacePreferences | undefined {
  if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs)) return undefined;
  const obj = prefs as Record<string, unknown>;
  const result: ExportedWorkspacePreferences = {};
  if (obj.theme === 'light' || obj.theme === 'dark') {
    result.theme = obj.theme;
  }
  if (obj.viewMode === 'cards' || obj.viewMode === 'list') {
    result.viewMode = obj.viewMode;
  }
  if (obj.mobileViewMode === 'grid' || obj.mobileViewMode === 'card' || obj.mobileViewMode === 'list') {
    result.mobileViewMode = obj.mobileViewMode;
  }
  if (
    obj.dashboardMobileViewMode === 'grid' ||
    obj.dashboardMobileViewMode === 'card' ||
    obj.dashboardMobileViewMode === 'list'
  ) {
    result.dashboardMobileViewMode = obj.dashboardMobileViewMode;
  }
  if (typeof obj.dashboardRecentCount === 'number' && Number.isFinite(obj.dashboardRecentCount)) {
    result.dashboardRecentCount = normalizeDashboardRecentCount(obj.dashboardRecentCount);
  }
  if (Array.isArray(obj.mobileNavItems) && obj.mobileNavItems.some(isValidMobileNavItemId)) {
    result.mobileNavItems = normalizeMobileNavItems(obj.mobileNavItems);
  }
  if (typeof obj.mobileNavIconOnly === 'boolean') {
    result.mobileNavIconOnly = obj.mobileNavIconOnly;
  }
  if (typeof obj.dashboardHeading === 'string' && obj.dashboardHeading.trim().length > 0) {
    result.dashboardHeading = obj.dashboardHeading.trim();
  }
  if (Array.isArray(obj.quickAccessFolderIds)) {
    result.quickAccessFolderIds = Array.from(
      new Set(
        obj.quickAccessFolderIds.filter(
          (id): id is string => typeof id === 'string' && id.trim().length > 0,
        ),
      ),
    );
  }
  if (typeof obj.showNoteCardCovers === 'boolean') {
    result.showNoteCardCovers = obj.showNoteCardCovers;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

export function extractMediaAssetsFromBackupJson(raw: string): unknown {
  const parsed = JSON.parse(raw) as Record<string, unknown> | null;
  return parsed && typeof parsed === 'object' ? parsed.mediaAssets : undefined;
}

export function extractPreferencesFromBackupJson(
  raw: string,
): ExportedWorkspacePreferences | undefined {
  const parsed = JSON.parse(raw) as Record<string, unknown> | null;
  if (!parsed || typeof parsed !== 'object') return undefined;
  return parsePreferencesObject(parsed.preferences);
}

export function saveWorkspaceStrict(data: WorkspaceData): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(APP_CONFIG.storageKeys.workspace, JSON.stringify(data));
  } catch {
    throw new Error('Çalışma alanı tarayıcı depolamasına kaydedilemedi (depolama alanı dolu olabilir).');
  }
}

export function savePreferencesStrict(prefs: WorkspacePreferences): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const normalized: WorkspacePreferences = {
      ...prefs,
      mobileViewMode: normalizeMobileViewMode(prefs.mobileViewMode),
      dashboardMobileViewMode: normalizeMobileViewMode(
        prefs.dashboardMobileViewMode ?? prefs.mobileViewMode,
      ),
      dashboardRecentCount: normalizeDashboardRecentCount(prefs.dashboardRecentCount),
      mobileNavItems: normalizeMobileNavItems(prefs.mobileNavItems),
      mobileNavIconOnly: normalizeMobileNavIconOnly(prefs.mobileNavIconOnly),
    };
    localStorage.setItem(APP_CONFIG.storageKeys.preferences, JSON.stringify(normalized));
    localStorage.setItem(APP_CONFIG.storageKeys.theme, normalized.theme);
  } catch {
    throw new Error('Tercihler tarayıcı depolamasına kaydedilemedi.');
  }
}

export const workspaceRepository: IWorkspaceRepository = new LocalStorageWorkspaceRepository();
