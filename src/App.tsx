/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DashboardView } from './components/DashboardView';
import { FolderModal } from './components/FolderModal';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { LibraryView } from './components/LibraryView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobilePageNavBar } from './components/MobilePageNavBar';
import { MobileQuickCreateModal } from './components/MobileQuickCreateModal';
import { MoveNoteModal } from './components/MoveNoteModal';
import { NotesCollectionView } from './components/NotesCollectionView';
import { PageEditorView } from './components/PageEditorView';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ReminderModal } from './components/ReminderModal';
import { RemindersView } from './components/RemindersView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import {
  AndroidFirefoxHandoffModal,
  DriveAuthHandoffOverlay,
  SyncBootstrapModal,
  SyncConflictModal,
} from './components/SyncModals';
import { TagsView } from './components/TagsView';
import { TopBar } from './components/TopBar';
import { APP_CONFIG } from './config/appConfig';
import { getFolderColorOption } from './config/folderColors';
import {
  normalizeDashboardRecentCount,
  normalizeMobileNavIconOnly,
  normalizeMobileNavItems,
  normalizeMobileViewMode,
} from './config/preferencesDefaults';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { fetchDriveUserInfo } from './services/driveApiClient';
import {
  extractExportedPreferencesForBackup,
  refreshDriveAutoBackupCount,
  runAutoDriveBackupIfEligible,
  verifyBackupPayloadIntegrity,
} from './services/driveBackupService';
import { runGoogleDriveSync } from './services/driveSyncEngine';
import {
  clearMemoryAccessToken,
  getAuthAvailability,
  getValidMemoryAccessToken,
  type HandoffSyncCompletion,
  HANDOFF_QUERY_PARAM,
  isAndroidFirefoxStandalonePwa,
  isDriveAuthHandoffTab,
  isValidGoogleWebClientId,
  preloadGisScript,
  publishHandoffSyncCompleted,
  readHandoffSyncCompleted,
  signInWithGoogleForDrive,
  signOutFromGoogleDrive,
  subscribeFirebaseAuthUser,
  subscribeHandoffSyncCompleted,
} from './services/googleAuthService';
import {
  exportMediaAssetsForNotesVerified,
  applyValidatedMediaAssetsAtomically,
  clearAllImagesFromStore,
  collectWorkspaceImageIds,
  pruneUnusedImages,
  restoreImageStoreSnapshot,
  snapshotAllImagesFromStore,
  validateMediaAssetsForImport,
} from './services/imageStore';
import {
  clearReminderNotificationKeysForId,
  checkAndDispatchDueReminders,
  type NotificationClickTarget,
} from './services/reminderNotifications';
import {
  savePreferencesStrict,
  saveWorkspaceStrict,
  validateAndParseImportedBackupJson,
  workspaceRepository,
  writeWorkspaceLocalMeta,
} from './services/storageRepository';
import { computeSyncedPreferencesHash } from './services/syncHash';
import {
  countLocalPendingChanges,
  resolveConflictInWorkspace,
  updateBaseSnapshotForResolvedConflict,
} from './services/syncMerge';
import {
  clearAllSyncState,
  loadAutoBackupMeta,
  loadLocalTombstones,
  loadPendingConflicts,
  loadSyncBaseSnapshot,
  loadSyncProfile,
  recordLocalTombstones,
  saveAutoBackupMeta,
  saveLocalTombstones,
  saveLocalTombstonesStrict,
  savePendingConflicts,
  savePendingConflictsStrict,
  savePrefsDirtyAt,
  saveSyncBaseSnapshotStrict,
  saveSyncProfile,
} from './services/syncStore';
import type {
  AutoBackupMetadata,
  ConflictResolutionChoice,
  CoverAspectRatio,
  CoverImageSource,
  Folder,
  FolderColorId,
  GoogleSyncProfile,
  ImageAttribution,
  MobileNavItemId,
  MobileNoteViewMode,
  NavSection,
  Note,
  Reminder,
  SyncBaseSnapshot,
  SyncBootstrapChoice,
  SyncConflict,
  SyncRunStatus,
  SyncStatusSummary,
  SyncTombstone,
  ThemeMode,
  ViewMode,
  WorkspaceData,
  WorkspacePreferences,
} from './types/models';
import {
  buildExcerpt,
  createId,
  getDescendantFolderIds,
  getFolderPath,
  htmlToPlainText,
} from './utils/formatters';

interface ConfirmState {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
}

type NavHistoryEntry =
  | { section: 'editor'; noteId: string }
  | { section: 'folder'; folderId: string }
  | { section: Exclude<NavSection, 'editor' | 'folder'> };

interface NavHistoryState {
  entries: NavHistoryEntry[];
  index: number;
}

const MAX_NAV_HISTORY = 80;

function isSameNavEntry(a: NavHistoryEntry | undefined, b: NavHistoryEntry | undefined): boolean {
  if (!a || !b || a.section !== b.section) return false;
  if (a.section === 'editor' && b.section === 'editor') return a.noteId === b.noteId;
  if (a.section === 'folder' && b.section === 'folder') return a.folderId === b.folderId;
  return true;
}

function isNavEntryValid(entry: NavHistoryEntry, notes: Note[], folders: Folder[]): boolean {
  if (entry.section === 'editor') {
    return notes.some((n) => n.id === entry.noteId);
  }
  if (entry.section === 'folder') {
    return folders.some((f) => f.id === entry.folderId);
  }
  return true;
}

function pruneNavHistory(
  history: NavHistoryState,
  predicate: (entry: NavHistoryEntry) => boolean,
): NavHistoryState {
  const nextEntries: NavHistoryEntry[] = [];
  let nextIndex = 0;

  history.entries.forEach((entry, idx) => {
    if (!predicate(entry)) return;
    if (nextEntries.length > 0 && isSameNavEntry(nextEntries[nextEntries.length - 1], entry)) {
      if (idx <= history.index) {
        nextIndex = nextEntries.length - 1;
      }
      return;
    }
    nextEntries.push(entry);
    if (idx <= history.index) {
      nextIndex = nextEntries.length - 1;
    }
  });

  if (nextEntries.length === 0) {
    return { entries: [{ section: 'dashboard' }], index: 0 };
  }

  return {
    entries: nextEntries,
    index: Math.max(0, Math.min(nextIndex, nextEntries.length - 1)),
  };
}

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceData>(() =>
    workspaceRepository.loadWorkspace(),
  );
  const [prefs, setPrefs] = useState<WorkspacePreferences>(() =>
    workspaceRepository.loadPreferences(),
  );

  // Navigation state
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [navHistory, setNavHistory] = useState<NavHistoryState>({
    entries: [{ section: 'dashboard' }],
    index: 0,
  });
  const navHistoryRef = useRef<NavHistoryState>(navHistory);
  navHistoryRef.current = navHistory;
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [mobileEditorEditing, setMobileEditorEditing] = useState(false);
  const [mobileKeyboardOpen, setMobileKeyboardOpen] = useState(false);
  const [exitMobileEditingSignal, setExitMobileEditingSignal] = useState(0);
  const mobileEditorEditingRef = useRef(false);
  mobileEditorEditingRef.current = mobileEditorEditing;
  const isHandlingPopstateRef = useRef(false);
  const suppressNextEditPopstateRef = useRef(false);

  // Modals state
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState('');
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [folderModalState, setFolderModalState] = useState<{
    open: boolean;
    mode: 'create' | 'rename';
    parentId: string | null;
    targetFolder: Folder | null;
  }>({ open: false, mode: 'create', parentId: null, targetFolder: null });
  const [movingNote, setMovingNote] = useState<Note | null>(null);
  const [reminderModalState, setReminderModalState] = useState<{
    open: boolean;
    initialNoteId: string | null;
    editingReminder: Reminder | null;
  }>({ open: false, initialNoteId: null, editingReminder: null });
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [pendingEditorSearch, setPendingEditorSearch] = useState<{
    noteId: string;
    query: string;
    seq: number;
  } | null>(null);
  const editorSearchSeqRef = useRef(0);
  const lastRootBackPressAtRef = useRef(0);
  const exitingViaDoubleBackRef = useRef(false);

  // Google Drive Cloud Sync & Auto-Backup state
  const isOnline = useOnlineStatus();
  const [syncProfile, setSyncProfile] = useState<GoogleSyncProfile | null>(null);
  const [syncBaseSnapshot, setSyncBaseSnapshot] = useState<SyncBaseSnapshot | null>(null);
  const [localTombstones, setLocalTombstones] = useState<SyncTombstone[]>([]);
  const [syncConflicts, setSyncConflicts] = useState<SyncConflict[]>([]);
  const [syncRunStatus, setSyncRunStatus] = useState<SyncRunStatus>('idle');
  const [syncError, setSyncError] = useState<string | undefined>(undefined);
  const [missingMediaCount, setMissingMediaCount] = useState(0);
  const [hasMemoryToken, setHasMemoryToken] = useState(false);
  const [autoBackupMeta, setAutoBackupMeta] = useState<AutoBackupMetadata>({ enabled: true });
  const [externalSyncSeq, setExternalSyncSeq] = useState(0);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [isResolvingConflict, setIsResolvingConflict] = useState(false);
  const [conflictResolutionError, setConflictResolutionError] = useState<string | null>(null);
  const [isHandoffTabMode, setIsHandoffTabMode] = useState<boolean>(() => isDriveAuthHandoffTab());
  const [handoffModalOpen, setHandoffModalOpen] = useState(false);
  const [handoffChecking, setHandoffChecking] = useState(false);
  const [handoffAuthenticating, setHandoffAuthenticating] = useState(false);
  const [handoffCompletedInfo, setHandoffCompletedInfo] = useState<HandoffSyncCompletion | null>(
    null,
  );
  const [bootstrapPrompt, setBootstrapPrompt] = useState<{
    open: boolean;
    remoteSummary: {
      notesCount: number;
      foldersCount: number;
      remindersCount: number;
      updatedAt: string;
    } | null;
    localSummary: {
      notesCount: number;
      foldersCount: number;
      remindersCount: number;
    } | null;
  }>({ open: false, remoteSummary: null, localSummary: null });

  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const syncProfileRef = useRef(syncProfile);
  syncProfileRef.current = syncProfile;
  const syncConflictsRef = useRef<SyncConflict[]>([]);
  syncConflictsRef.current = syncConflicts;
  const resolvingConflictRef = useRef(false);
  const localMutationSeqRef = useRef(0);
  const lastCleanSyncSeqRef = useRef<number | null>(null);
  const syncInFlightRef = useRef(false);
  const localTombstonesRef = useRef<SyncTombstone[]>([]);
  localTombstonesRef.current = localTombstones;
  const syncBaseSnapshotRef = useRef<SyncBaseSnapshot | null>(null);
  syncBaseSnapshotRef.current = syncBaseSnapshot;
  const lastPrefsHashRef = useRef(computeSyncedPreferencesHash(prefs));
  const isApplyingSyncUpdateRef = useRef(false);
  const isHandoffTabModeRef = useRef(isHandoffTabMode);
  isHandoffTabModeRef.current = isHandoffTabMode;
  const handoffStartedAtRef = useRef<string | null>(null);
  const lastAppliedHandoffAtRef = useRef<string | null>(
    readHandoffSyncCompleted()?.completedAt ?? null,
  );

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const markLocalWorkspaceMutated = useCallback(() => {
    if (isApplyingSyncUpdateRef.current) return;
    localMutationSeqRef.current += 1;
    writeWorkspaceLocalMeta({ hasUserEdited: true });
  }, []);

  // Persist workspace data automatically
  useEffect(() => {
    workspaceRepository.saveWorkspace(workspace);
  }, [workspace]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSaveError = () => {
      showToast('Değişiklikler kaydedilemedi. Tarayıcı depolama alanı dolu olabilir.');
    };
    window.addEventListener('menba:save-error', handleSaveError);
    return () => window.removeEventListener('menba:save-error', handleSaveError);
  }, [showToast]);

  const workspaceNotesRef = useRef(workspace.notes);
  workspaceNotesRef.current = workspace.notes;
  const prevEditorScopeRef = useRef<{ section: string; noteId: string | null } | null>(null);

  // Gently clean orphaned IndexedDB images on initial startup and when leaving/switching notes
  // (never mid-edit on the same note so Undo/Redo history stays intact)
  useEffect(() => {
    const prevScope = prevEditorScopeRef.current;
    prevEditorScopeRef.current = { section: activeSection, noteId: activeNoteId };

    if (!prevScope) {
      void pruneUnusedImages(collectWorkspaceImageIds(workspaceNotesRef.current));
      return;
    }

    const leftEditedNote =
      prevScope.section === 'editor' &&
      prevScope.noteId !== null &&
      (activeSection !== 'editor' || activeNoteId !== prevScope.noteId);

    if (!leftEditedNote) return;

    const timer = window.setTimeout(() => {
      void pruneUnusedImages(collectWorkspaceImageIds(workspaceNotesRef.current));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [activeSection, activeNoteId]);

  // Persist preferences and sync dark mode class on <html>
  useEffect(() => {
    workspaceRepository.savePreferences(prefs);
    const root = document.documentElement;
    if (prefs.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    const nextPrefHash = computeSyncedPreferencesHash(prefs);
    if (!isApplyingSyncUpdateRef.current && nextPrefHash !== lastPrefsHashRef.current) {
      lastPrefsHashRef.current = nextPrefHash;
      localMutationSeqRef.current += 1;
      void savePrefsDirtyAt(new Date().toISOString());
    } else {
      lastPrefsHashRef.current = nextPrefHash;
    }
  }, [prefs]);

  // Global Ctrl+K / Cmd+K search shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchInitialQuery('');
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeNote = useMemo(
    () => workspace.notes.find((n) => n.id === activeNoteId) ?? null,
    [workspace.notes, activeNoteId],
  );

  const activeFolder = useMemo(
    () => workspace.folders.find((f) => f.id === activeFolderId) ?? null,
    [workspace.folders, activeFolderId],
  );

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const note of workspace.notes) {
      for (const tag of note.tags) set.add(tag);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [workspace.notes]);

  const pendingRemindersCount = useMemo(
    () => workspace.reminders.filter((r) => !r.isCompleted).length,
    [workspace.reminders],
  );

  const activeNoteReminders = useMemo(() => {
    if (!activeNoteId) return [];
    return workspace.reminders
      .filter((r) => r.noteId === activeNoteId)
      .sort((a, b) => {
        if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
        return `${a.dueDate}T${a.dueTime}`.localeCompare(`${b.dueDate}T${b.dueTime}`);
      });
  }, [workspace.reminders, activeNoteId]);

  // Automatic top-5 quick access IDs (used only while quickAccessFolderIds === undefined)
  const autoQuickAccessFolderIds = useMemo(() => {
    return workspace.folders
      .map((folder) => {
        const directCount = workspace.notes.filter((n) => n.folderId === folder.id).length;
        const descendants = new Set(getDescendantFolderIds(folder.id, workspace.folders));
        const totalCount = workspace.notes.filter(
          (n) => n.folderId && descendants.has(n.folderId),
        ).length;
        return { id: folder.id, directCount, totalCount };
      })
      .filter((item) => item.totalCount > 0)
      .sort((a, b) => b.directCount - a.directCount || b.totalCount - a.totalCount)
      .slice(0, 5)
      .map((item) => item.id);
  }, [workspace.folders, workspace.notes]);

  const effectiveQuickAccessFolderIds = useMemo(() => {
    if (prefs.quickAccessFolderIds === undefined) {
      return autoQuickAccessFolderIds;
    }
    const existingFolderIds = new Set(workspace.folders.map((f) => f.id));
    return prefs.quickAccessFolderIds.filter((id) => existingFolderIds.has(id));
  }, [prefs.quickAccessFolderIds, autoQuickAccessFolderIds, workspace.folders]);

  // Sync document title
  useEffect(() => {
    if (activeSection === 'editor' && activeNote) {
      document.title = `${activeNote.title || 'Başlıksız Sayfa'} — ${APP_CONFIG.appName}`;
    } else if (activeSection === 'folder' && activeFolder) {
      document.title = `${activeFolder.name} — ${APP_CONFIG.appName}`;
    } else {
      document.title = `${APP_CONFIG.appName} — ${APP_CONFIG.appSubtitle}`;
    }
  }, [activeSection, activeNote, activeFolder]);

  // Reset vertical scroll to top on mobile (< lg) only when navigating to a different target
  const navTargetKey =
    activeSection === 'editor'
      ? `editor:${activeNoteId ?? ''}`
      : activeSection === 'folder'
        ? `folder:${activeFolderId ?? ''}`
        : activeSection;
  const prevNavTargetKeyRef = useRef(navTargetKey);

  useLayoutEffect(() => {
    if (prevNavTargetKeyRef.current === navTargetKey) return;
    prevNavTargetKeyRef.current = navTargetKey;

    if (typeof window === 'undefined' || window.innerWidth >= 1024) return;

    const resetScroll = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };

    resetScroll();
    const frameId = window.requestAnimationFrame(resetScroll);
    return () => window.cancelAnimationFrame(frameId);
  }, [navTargetKey]);

  // Reset mobile editing/keyboard state whenever leaving editor
  useEffect(() => {
    if (activeSection !== 'editor') {
      setMobileEditorEditing(false);
      setMobileKeyboardOpen(false);
      mobileEditorEditingRef.current = false;
    }
  }, [activeSection]);

  // Clear transient editor search highlight whenever leaving the editor
  useEffect(() => {
    if (activeSection !== 'editor') {
      setPendingEditorSearch(null);
    }
  }, [activeSection]);

  // Seed initial browser history state at dashboard (index 0) + mobile double-back exit sentinel
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prevState =
      window.history.state && typeof window.history.state === 'object'
        ? (window.history.state as Record<string, unknown>)
        : {};
    if (typeof prevState.menbaNavIdx !== 'number') {
      const isMobile = window.innerWidth < 1024;
      if (isMobile && navHistoryRef.current.index === 0) {
        window.history.replaceState(
          { ...prevState, menbaNavIdx: 0, menbaEdit: false, menbaRootBase: true },
          '',
        );
        window.history.pushState(
          { menbaNavIdx: 0, menbaEdit: false, menbaRootGuard: true },
          '',
        );
      } else {
        window.history.replaceState(
          { ...prevState, menbaNavIdx: navHistoryRef.current.index, menbaEdit: false },
          '',
        );
      }
    }
  }, []);

  // Navigation helpers & handlers
  const applyNavEntry = useCallback((entry: NavHistoryEntry) => {
    if (entry.section === 'editor') {
      setActiveNoteId(entry.noteId);
      setActiveSection('editor');
    } else if (entry.section === 'folder') {
      setActiveFolderId(entry.folderId);
      setActiveSection('folder');
    } else {
      setActiveFolderId(null);
      setActiveSection(entry.section);
    }
  }, []);

  const pushNavHistory = useCallback((entry: NavHistoryEntry) => {
    const prev = navHistoryRef.current;
    const current = prev.entries[prev.index];
    if (isSameNavEntry(current, entry)) {
      return;
    }
    const truncated = prev.entries.slice(0, prev.index + 1);
    truncated.push(entry);
    const trimmed =
      truncated.length > MAX_NAV_HISTORY
        ? truncated.slice(truncated.length - MAX_NAV_HISTORY)
        : truncated;
    const next: NavHistoryState = {
      entries: trimmed,
      index: trimmed.length - 1,
    };
    navHistoryRef.current = next;
    setNavHistory(next);

    if (typeof window !== 'undefined' && !isHandlingPopstateRef.current) {
      const stateObj = window.history.state as { menbaEdit?: boolean } | null;
      if (stateObj?.menbaEdit) {
        window.history.replaceState({ menbaNavIdx: next.index, menbaEdit: false }, '');
      } else {
        window.history.pushState({ menbaNavIdx: next.index, menbaEdit: false }, '');
      }
    }
  }, []);

  const handleMobileEditingChange = useCallback((editing: boolean) => {
    setMobileEditorEditing(editing);
    mobileEditorEditingRef.current = editing;
    if (typeof window === 'undefined' || isHandlingPopstateRef.current) return;

    const stateObj = window.history.state as { menbaEdit?: boolean } | null;
    if (editing) {
      if (!stateObj?.menbaEdit) {
        window.history.pushState(
          { menbaNavIdx: navHistoryRef.current.index, menbaEdit: true },
          '',
        );
      }
    } else if (stateObj?.menbaEdit) {
      suppressNextEditPopstateRef.current = true;
      window.setTimeout(() => {
        suppressNextEditPopstateRef.current = false;
      }, 300);
      window.history.back();
    }
  }, []);

  // Synchronize Android hardware Back button / browser popstate with Menba editing mode & navHistory
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handlePopState = (event: PopStateEvent) => {
      if (exitingViaDoubleBackRef.current) {
        return;
      }

      if (suppressNextEditPopstateRef.current) {
        suppressNextEditPopstateRef.current = false;
        return;
      }

      const state =
        event.state && typeof event.state === 'object'
          ? (event.state as {
              menbaNavIdx?: unknown;
              menbaEdit?: unknown;
              menbaRootBase?: unknown;
              menbaRootGuard?: unknown;
            })
          : null;

      // 1. In mobile Editing mode, Back button exits editing safely without closing the note
      if (mobileEditorEditingRef.current && state?.menbaEdit !== true) {
        isHandlingPopstateRef.current = true;
        setExitMobileEditingSignal((s) => s + 1);
        if (
          typeof state?.menbaNavIdx === 'number' &&
          state.menbaNavIdx < navHistoryRef.current.index
        ) {
          window.history.pushState(
            { menbaNavIdx: navHistoryRef.current.index, menbaEdit: false },
            '',
          );
        }
        window.setTimeout(() => {
          isHandlingPopstateRef.current = false;
        }, 80);
        return;
      }

      const rawIdx = typeof state?.menbaNavIdx === 'number' ? state.menbaNavIdx : null;
      const { entries, index } = navHistoryRef.current;

      // 2. Mobile root double-back-to-exit at dashboard (index === 0)
      if (
        window.innerWidth < 1024 &&
        index === 0 &&
        entries[0]?.section === 'dashboard' &&
        (state?.menbaRootBase === true || rawIdx === null)
      ) {
        const now = Date.now();
        if (lastRootBackPressAtRef.current > 0 && now - lastRootBackPressAtRef.current < 2200) {
          lastRootBackPressAtRef.current = 0;
          exitingViaDoubleBackRef.current = true;
          window.history.back();
          window.setTimeout(() => {
            exitingViaDoubleBackRef.current = false;
          }, 1200);
          return;
        }
        lastRootBackPressAtRef.current = now;
        showToast('Çıkmak için tekrar geri tuşuna basın');
        window.history.pushState(
          { menbaNavIdx: 0, menbaEdit: false, menbaRootGuard: true },
          '',
        );
        return;
      }

      if (rawIdx === null || rawIdx === index) return;

      isHandlingPopstateRef.current = true;
      const current = entries[index];
      const currentNotes = workspaceRef.current.notes;
      const currentFolders = workspaceRef.current.folders;

      if (rawIdx < index) {
        let found = false;
        for (let i = Math.min(rawIdx, index - 1); i >= 0; i--) {
          const candidate = entries[i];
          if (
            !isSameNavEntry(candidate, current) &&
            isNavEntryValid(candidate, currentNotes, currentFolders)
          ) {
            const nextState = { entries, index: i };
            navHistoryRef.current = nextState;
            setNavHistory(nextState);
            applyNavEntry(candidate);
            found = true;
            break;
          }
        }
        if (!found) {
          const fallback: NavHistoryEntry = { section: 'dashboard' };
          const nextState: NavHistoryState = { entries: [fallback], index: 0 };
          navHistoryRef.current = nextState;
          setNavHistory(nextState);
          applyNavEntry(fallback);
          window.history.replaceState({ menbaNavIdx: 0, menbaEdit: false }, '');
        }
      } else {
        for (let i = Math.max(rawIdx, index + 1); i < entries.length; i++) {
          const candidate = entries[i];
          if (
            !isSameNavEntry(candidate, current) &&
            isNavEntryValid(candidate, currentNotes, currentFolders)
          ) {
            const nextState = { entries, index: i };
            navHistoryRef.current = nextState;
            setNavHistory(nextState);
            applyNavEntry(candidate);
            break;
          }
        }
      }

      window.setTimeout(() => {
        isHandlingPopstateRef.current = false;
      }, 0);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [applyNavEntry, showToast]);

  const canGoBack = useMemo(() => {
    const current = navHistory.entries[navHistory.index];
    for (let i = navHistory.index - 1; i >= 0; i--) {
      const candidate = navHistory.entries[i];
      if (
        !isSameNavEntry(candidate, current) &&
        isNavEntryValid(candidate, workspace.notes, workspace.folders)
      ) {
        return true;
      }
    }
    return false;
  }, [navHistory, workspace.notes, workspace.folders]);

  const canGoForward = useMemo(() => {
    const current = navHistory.entries[navHistory.index];
    for (let i = navHistory.index + 1; i < navHistory.entries.length; i++) {
      const candidate = navHistory.entries[i];
      if (
        !isSameNavEntry(candidate, current) &&
        isNavEntryValid(candidate, workspace.notes, workspace.folders)
      ) {
        return true;
      }
    }
    return false;
  }, [navHistory, workspace.notes, workspace.folders]);

  const handleNavigateBack = useCallback(() => {
    const { entries, index } = navHistoryRef.current;
    const current = entries[index];
    for (let i = index - 1; i >= 0; i--) {
      const candidate = entries[i];
      if (
        !isSameNavEntry(candidate, current) &&
        isNavEntryValid(candidate, workspace.notes, workspace.folders)
      ) {
        const stateObj =
          typeof window !== 'undefined'
            ? (window.history.state as { menbaNavIdx?: number; menbaEdit?: boolean } | null)
            : null;
        if (
          typeof window !== 'undefined' &&
          stateObj?.menbaNavIdx === index &&
          !stateObj?.menbaEdit &&
          i === index - 1
        ) {
          window.history.back();
          return;
        }
        const nextState = { entries, index: i };
        navHistoryRef.current = nextState;
        setNavHistory(nextState);
        applyNavEntry(candidate);
        if (typeof window !== 'undefined') {
          window.history.replaceState({ menbaNavIdx: i, menbaEdit: false }, '');
        }
        return;
      }
    }

    // Fallback if user is in editor/folder with no prior valid entry
    const fallback: NavHistoryEntry = { section: 'dashboard' };
    const nextState: NavHistoryState = { entries: [fallback], index: 0 };
    navHistoryRef.current = nextState;
    setNavHistory(nextState);
    applyNavEntry(fallback);
    if (typeof window !== 'undefined') {
      window.history.replaceState({ menbaNavIdx: 0, menbaEdit: false }, '');
    }
  }, [workspace.notes, workspace.folders, applyNavEntry]);

  const handleNavigateForward = useCallback(() => {
    const { entries, index } = navHistoryRef.current;
    const current = entries[index];
    for (let i = index + 1; i < entries.length; i++) {
      const candidate = entries[i];
      if (
        !isSameNavEntry(candidate, current) &&
        isNavEntryValid(candidate, workspace.notes, workspace.folders)
      ) {
        const stateObj =
          typeof window !== 'undefined'
            ? (window.history.state as { menbaNavIdx?: number; menbaEdit?: boolean } | null)
            : null;
        if (
          typeof window !== 'undefined' &&
          stateObj?.menbaNavIdx === index &&
          !stateObj?.menbaEdit &&
          i === index + 1
        ) {
          window.history.forward();
          return;
        }
        const nextState = { entries, index: i };
        navHistoryRef.current = nextState;
        setNavHistory(nextState);
        applyNavEntry(candidate);
        if (typeof window !== 'undefined') {
          window.history.replaceState({ menbaNavIdx: i, menbaEdit: false }, '');
        }
        return;
      }
    }
  }, [workspace.notes, workspace.folders, applyNavEntry]);

  const handleNavigate = useCallback(
    (section: NavSection) => {
      setActiveSection(section);
      if (section !== 'folder') {
        setActiveFolderId(null);
      }
      if (section !== 'editor' && section !== 'folder') {
        pushNavHistory({ section });
      }
    },
    [pushNavHistory],
  );

  const handleSelectFolder = useCallback(
    (folderId: string, options?: { toggleIfSelected?: boolean }) => {
      const isAlreadySelected = activeSection === 'folder' && activeFolderId === folderId;
      const hasChildren = workspace.folders.some((f) => f.parentId === folderId);

      if (isAlreadySelected && options?.toggleIfSelected) {
        if (hasChildren) {
          setPrefs((prev) => {
            const isExpanded = prev.expandedFolderIds.includes(folderId);
            return {
              ...prev,
              expandedFolderIds: isExpanded
                ? prev.expandedFolderIds.filter((id) => id !== folderId)
                : [...prev.expandedFolderIds, folderId],
            };
          });
        }
        return;
      }

      setActiveFolderId(folderId);
      setActiveSection('folder');
      pushNavHistory({ section: 'folder', folderId });
      // Expand ancestors and the clicked folder itself (if it has children)
      const trail = getFolderPath(folderId, workspace.folders);
      const ancestorIds = trail.slice(0, -1).map((f) => f.id);
      const idsToExpand = hasChildren ? [...ancestorIds, folderId] : ancestorIds;
      if (idsToExpand.length > 0) {
        setPrefs((prev) => ({
          ...prev,
          expandedFolderIds: Array.from(new Set([...prev.expandedFolderIds, ...idsToExpand])),
        }));
      }
    },
    [activeSection, activeFolderId, workspace.folders, pushNavHistory],
  );

  const handleOpenNote = useCallback(
    (noteId: string, searchQuery?: string) => {
      const trimmed = searchQuery?.trim() || '';
      if (trimmed) {
        editorSearchSeqRef.current += 1;
        setPendingEditorSearch({
          noteId,
          query: trimmed,
          seq: editorSearchSeqRef.current,
        });
      } else {
        setPendingEditorSearch(null);
      }
      setActiveNoteId(noteId);
      setActiveSection('editor');
      pushNavHistory({ section: 'editor', noteId });
    },
    [pushNavHistory],
  );

  // Foreground reminder notification scheduler + SW click listener + URL deep-link handler
  const handleNotificationClickTarget = useCallback(
    (target: NotificationClickTarget) => {
      if (target.noteId && workspaceRef.current.notes.some((n) => n.id === target.noteId)) {
        handleOpenNote(target.noteId);
      } else {
        setActiveFolderId(null);
        setActiveSection('reminders');
        pushNavHistory({ section: 'reminders' });
      }
    },
    [handleOpenNote, pushNavHistory],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Handle deep-link opened from a Service Worker notification when app was closed
    try {
      const url = new URL(window.location.href);
      const noteParam = url.searchParams.get('note');
      const reminderParam = url.searchParams.get('reminder');
      if (noteParam || reminderParam) {
        url.searchParams.delete('note');
        url.searchParams.delete('reminder');
        window.history.replaceState(window.history.state, '', url.toString());
        handleNotificationClickTarget({
          noteId: noteParam || null,
          reminderId: reminderParam || null,
        });
      }
    } catch {
      // Ignore malformed URL
    }

    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as
        | { type?: string; reminderId?: string | null; noteId?: string | null }
        | undefined;
      if (data?.type === 'MENBA_NOTIFICATION_CLICK') {
        handleNotificationClickTarget({
          reminderId: data.reminderId ?? null,
          noteId: data.noteId ?? null,
        });
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    const runCheck = () => {
      void checkAndDispatchDueReminders(
        workspaceRef.current.reminders,
        handleNotificationClickTarget,
      );
    };

    const initialTimer = window.setTimeout(runCheck, 1200);
    const intervalId = window.setInterval(runCheck, 25_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runCheck();
    };
    window.addEventListener('focus', runCheck);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('focus', runCheck);
      document.removeEventListener('visibilitychange', onVisibility);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
    };
  }, [handleNotificationClickTarget]);

  // Note CRUD
  const handleCreateNote = useCallback(
    (folderId: string | null = null) => {
      const targetFolderId =
        folderId !== undefined
          ? folderId
          : activeSection === 'folder'
            ? activeFolderId
            : null;
      const now = new Date().toISOString();
      const newNote: Note = {
        id: createId('note'),
        title: '',
        contentHtml: '<p><br></p>',
        plainText: '',
        excerpt: '',
        folderId: targetFolderId,
        tags: [],
        isFavorite: activeSection === 'favorites',
        createdAt: now,
        updatedAt: now,
        syncVersion: 1,
      };
      markLocalWorkspaceMutated();
      setWorkspace((prev) => ({
        ...prev,
        notes: [newNote, ...prev.notes],
      }));
      setActiveNoteId(newNote.id);
      setActiveSection('editor');
      pushNavHistory({ section: 'editor', noteId: newNote.id });
    },
    [activeSection, activeFolderId, pushNavHistory, markLocalWorkspaceMutated],
  );

  const handleUpdateNote = useCallback(
    (
      noteId: string,
      patch: {
        title?: string;
        contentHtml?: string;
        folderId?: string | null;
        tags?: string[];
        isFavorite?: boolean;
        coverImageId?: string | null;
        coverAspectRatio?: CoverAspectRatio;
        coverPositionX?: number;
        coverPositionY?: number;
        coverScale?: number;
        coverSource?: CoverImageSource;
        coverAttribution?: ImageAttribution | null;
      },
    ) => {
      const now = new Date().toISOString();
      markLocalWorkspaceMutated();
      setWorkspace((prev) => ({
        ...prev,
        notes: prev.notes.map((n) => {
          if (n.id !== noteId) return n;
          const nextHtml = patch.contentHtml !== undefined ? patch.contentHtml : n.contentHtml;
          const nextPlain =
            patch.contentHtml !== undefined ? htmlToPlainText(nextHtml) : n.plainText;

          const {
            coverImageId: _oldCoverId,
            coverAspectRatio: _oldRatio,
            coverPositionX: _oldX,
            coverPositionY: _oldY,
            coverScale: _oldScale,
            coverSource: _oldSource,
            coverAttribution: _oldAttr,
            ...baseNote
          } = n;

          const nextCoverId =
            patch.coverImageId !== undefined ? patch.coverImageId : n.coverImageId;

          const coverFields: Partial<Note> = nextCoverId
            ? {
                coverImageId: nextCoverId,
                coverAspectRatio:
                  patch.coverAspectRatio !== undefined
                    ? patch.coverAspectRatio
                    : n.coverAspectRatio ?? '32:9',
                coverPositionX:
                  patch.coverPositionX !== undefined
                    ? patch.coverPositionX
                    : n.coverPositionX ?? 50,
                coverPositionY:
                  patch.coverPositionY !== undefined
                    ? patch.coverPositionY
                    : n.coverPositionY ?? 50,
                coverScale:
                  patch.coverScale !== undefined ? patch.coverScale : n.coverScale ?? 1,
                ...(patch.coverSource !== undefined
                  ? { coverSource: patch.coverSource }
                  : n.coverSource
                    ? { coverSource: n.coverSource }
                    : {}),
                ...(patch.coverAttribution === null
                  ? {}
                  : patch.coverAttribution !== undefined
                    ? { coverAttribution: patch.coverAttribution }
                    : n.coverAttribution
                      ? { coverAttribution: n.coverAttribution }
                      : {}),
              }
            : {};

          return {
            ...baseNote,
            ...coverFields,
            title: patch.title !== undefined ? patch.title : n.title,
            contentHtml: nextHtml,
            plainText: nextPlain,
            excerpt:
              patch.contentHtml !== undefined ? buildExcerpt(nextPlain) : n.excerpt,
            folderId: patch.folderId !== undefined ? patch.folderId : n.folderId,
            tags: patch.tags !== undefined ? patch.tags : n.tags,
            isFavorite: patch.isFavorite !== undefined ? patch.isFavorite : n.isFavorite,
            updatedAt: now,
            syncVersion: (n.syncVersion ?? 1) + 1,
          };
        }),
      }));
    },
    [markLocalWorkspaceMutated],
  );

  const handleToggleFavorite = useCallback(
    (noteId: string) => {
      const now = new Date().toISOString();
      markLocalWorkspaceMutated();
      setWorkspace((prev) => ({
        ...prev,
        notes: prev.notes.map((n) =>
          n.id === noteId
            ? {
                ...n,
                isFavorite: !n.isFavorite,
                updatedAt: now,
                syncVersion: (n.syncVersion ?? 1) + 1,
              }
            : n,
        ),
      }));
    },
    [markLocalWorkspaceMutated],
  );

  const handleMoveNote = useCallback(
    (noteId: string, targetFolderId: string | null) => {
      handleUpdateNote(noteId, { folderId: targetFolderId });
      showToast('Not taşındı.');
    },
    [handleUpdateNote, showToast],
  );

  const handleRequestDeleteNote = useCallback(
    (note: Note) => {
      setConfirmState({
        title: 'Sayfayı silmek istiyor musunuz?',
        description: `“${note.title || 'Başlıksız Sayfa'}” kalıcı olarak silinecek. Bu işlem geri alınamaz.`,
        confirmLabel: 'Sayfayı Sil',
        destructive: true,
        onConfirm: () => {
          const now = new Date().toISOString();
          markLocalWorkspaceMutated();
          void recordLocalTombstones([
            {
              entityType: 'note',
              id: note.id,
              deletedAt: now,
              baseSyncVersion: note.syncVersion,
            },
          ]).then(setLocalTombstones);

          setWorkspace((prev) => ({
            ...prev,
            notes: prev.notes.filter((n) => n.id !== note.id),
            reminders: prev.reminders.map((r) =>
              r.noteId === note.id
                ? {
                    ...r,
                    noteId: null,
                    updatedAt: now,
                    syncVersion: (r.syncVersion ?? 1) + 1,
                  }
                : r,
            ),
          }));

          const pruned = pruneNavHistory(
            navHistoryRef.current,
            (entry) => !(entry.section === 'editor' && entry.noteId === note.id),
          );
          navHistoryRef.current = pruned;
          setNavHistory(pruned);
          if (typeof window !== 'undefined') {
            window.history.replaceState({ menbaNavIdx: pruned.index, menbaEdit: false }, '');
          }

          if (activeNoteId === note.id) {
            setActiveNoteId(null);
            const fallbackEntry = pruned.entries[pruned.index] ?? { section: 'dashboard' as const };
            applyNavEntry(fallbackEntry);
          }
          setConfirmState(null);
          showToast('Sayfa silindi.');
        },
      });
    },
    [activeNoteId, applyNavEntry, showToast, markLocalWorkspaceMutated],
  );

  // Folder CRUD
  const handleToggleFolderExpand = useCallback((folderId: string) => {
    setPrefs((prev) => {
      const exists = prev.expandedFolderIds.includes(folderId);
      return {
        ...prev,
        expandedFolderIds: exists
          ? prev.expandedFolderIds.filter((id) => id !== folderId)
          : [...prev.expandedFolderIds, folderId],
      };
    });
  }, []);

  const handleToggleQuickAccess = useCallback(
    (folderId: string) => {
      const targetFolder = workspace.folders.find((f) => f.id === folderId);
      if (!targetFolder) return;
      const existingFolderIds = new Set(workspace.folders.map((f) => f.id));
      const baseList =
        prefs.quickAccessFolderIds !== undefined
          ? prefs.quickAccessFolderIds.filter((id) => existingFolderIds.has(id))
          : autoQuickAccessFolderIds;
      const isAlreadyPinned = baseList.includes(folderId);
      const nextList = isAlreadyPinned
        ? baseList.filter((id) => id !== folderId)
        : [...baseList, folderId];

      setPrefs((prev) => ({
        ...prev,
        quickAccessFolderIds: nextList,
      }));
      showToast(
        isAlreadyPinned
          ? `“${targetFolder.name}” Hızlı Erişim'den çıkarıldı.`
          : `“${targetFolder.name}” Hızlı Erişim'e eklendi.`,
      );
    },
    [workspace.folders, prefs.quickAccessFolderIds, autoQuickAccessFolderIds, showToast],
  );

  const handleChangeFolderColor = useCallback(
    (folderId: string, color?: FolderColorId) => {
      const now = new Date().toISOString();
      markLocalWorkspaceMutated();
      setWorkspace((prev) => ({
        ...prev,
        folders: prev.folders.map((f) => {
          if (f.id !== folderId) return f;
          const { color: _ignoredColor, ...rest } = f;
          return {
            ...rest,
            ...(color ? { color } : {}),
            updatedAt: now,
            syncVersion: (f.syncVersion ?? 1) + 1,
          };
        }),
      }));
      const colorOption = getFolderColorOption(color);
      showToast(
        colorOption
          ? `Klasör rengi “${colorOption.label}” olarak güncellendi.`
          : 'Klasör rengi varsayılana döndürüldü.',
      );
    },
    [showToast, markLocalWorkspaceMutated],
  );

  const handleReorderFolders = useCallback(
    (updates: Array<{ id: string; order: number }>) => {
      if (updates.length === 0) return;
      const orderMap = new Map(updates.map((u) => [u.id, u.order]));
      const now = new Date().toISOString();
      markLocalWorkspaceMutated();
      setWorkspace((prev) => ({
        ...prev,
        folders: prev.folders.map((f) => {
          const nextOrder = orderMap.get(f.id);
          if (nextOrder === undefined || nextOrder === f.order) return f;
          return {
            ...f,
            order: nextOrder,
            updatedAt: now,
            syncVersion: (f.syncVersion ?? 1) + 1,
          };
        }),
      }));
      showToast('Klasör sıralaması kaydedildi.');
    },
    [showToast, markLocalWorkspaceMutated],
  );

  const handleFolderModalSubmit = useCallback(
    (name: string, parentId: string | null, color?: FolderColorId) => {
      const now = new Date().toISOString();
      markLocalWorkspaceMutated();
      if (folderModalState.mode === 'create') {
        const siblingCount = workspace.folders.filter((f) => f.parentId === parentId).length;
        const newFolder: Folder = {
          id: createId('fld'),
          name,
          parentId,
          order: siblingCount,
          ...(color ? { color } : {}),
          createdAt: now,
          updatedAt: now,
          syncVersion: 1,
        };
        setWorkspace((prev) => ({
          ...prev,
          folders: [...prev.folders, newFolder],
        }));
        if (parentId) {
          setPrefs((prev) => ({
            ...prev,
            expandedFolderIds: Array.from(new Set([...prev.expandedFolderIds, parentId])),
          }));
        }
        showToast(`“${name}” klasörü oluşturuldu.`);
      } else if (folderModalState.targetFolder) {
        const targetId = folderModalState.targetFolder.id;
        setWorkspace((prev) => ({
          ...prev,
          folders: prev.folders.map((f) => {
            if (f.id !== targetId) return f;
            const { color: _ignoredColor, ...rest } = f;
            return {
              ...rest,
              name,
              parentId,
              ...(color ? { color } : {}),
              updatedAt: now,
              syncVersion: (f.syncVersion ?? 1) + 1,
            };
          }),
        }));
        showToast('Klasör güncellendi.');
      }
    },
    [folderModalState, workspace.folders, showToast, markLocalWorkspaceMutated],
  );

  const handleRequestDeleteFolder = useCallback(
    (folder: Folder) => {
      const descendantIds = getDescendantFolderIds(folder.id, workspace.folders);
      const affectedNotesCount = workspace.notes.filter(
        (n) => n.folderId && descendantIds.includes(n.folderId),
      ).length;
      const subCount = descendantIds.length - 1;

      setConfirmState({
        title: `“${folder.name}” klasörünü sil?`,
        description:
          affectedNotesCount > 0
            ? `Bu klasör${subCount > 0 ? ` ve içindeki ${subCount} alt klasör` : ''} silinecek. İçindeki ${affectedNotesCount} not silinmez, “Klasörsüz (Genel)” alanına taşınır.`
            : `Bu klasör${subCount > 0 ? ` ve içindeki ${subCount} alt klasör` : ''} kalıcı olarak kaldırılacak.`,
        confirmLabel: 'Klasörü Sil',
        destructive: true,
        onConfirm: () => {
          const now = new Date().toISOString();
          const removeSet = new Set(descendantIds);
          markLocalWorkspaceMutated();
          void recordLocalTombstones(
            descendantIds.map((id) => ({
              entityType: 'folder' as const,
              id,
              deletedAt: now,
            })),
          ).then(setLocalTombstones);

          setWorkspace((prev) => ({
            ...prev,
            folders: prev.folders.filter((f) => !removeSet.has(f.id)),
            notes: prev.notes.map((n) =>
              n.folderId && removeSet.has(n.folderId)
                ? {
                    ...n,
                    folderId: null,
                    updatedAt: now,
                    syncVersion: (n.syncVersion ?? 1) + 1,
                  }
                : n,
            ),
          }));
          setPrefs((prev) => {
            const nextExpanded = prev.expandedFolderIds.filter((id) => !removeSet.has(id));
            const nextQuickAccess =
              prev.quickAccessFolderIds !== undefined
                ? prev.quickAccessFolderIds.filter((id) => !removeSet.has(id))
                : undefined;
            return {
              ...prev,
              expandedFolderIds: nextExpanded,
              ...(nextQuickAccess !== undefined ? { quickAccessFolderIds: nextQuickAccess } : {}),
            };
          });
          const pruned = pruneNavHistory(
            navHistoryRef.current,
            (entry) => !(entry.section === 'folder' && removeSet.has(entry.folderId)),
          );
          navHistoryRef.current = pruned;
          setNavHistory(pruned);
          if (typeof window !== 'undefined') {
            window.history.replaceState({ menbaNavIdx: pruned.index, menbaEdit: false }, '');
          }

          if (activeFolderId && removeSet.has(activeFolderId)) {
            setActiveFolderId(null);
            const fallbackEntry = pruned.entries[pruned.index] ?? { section: 'dashboard' as const };
            applyNavEntry(fallbackEntry);
          }
          setConfirmState(null);
          showToast('Klasör silindi.');
        },
      });
    },
    [
      workspace.folders,
      workspace.notes,
      activeFolderId,
      applyNavEntry,
      showToast,
      markLocalWorkspaceMutated,
    ],
  );

  // Tag global removal
  const handleRequestDeleteTagGlobally = useCallback(
    (tag: string) => {
      setConfirmState({
        title: `#${tag} etiketini kaldır?`,
        description: `Bu etiket tüm notlardan kaldırılacak. Notlarınızın içeriği etkilenmez.`,
        confirmLabel: 'Etiketi Kaldır',
        destructive: true,
        onConfirm: () => {
          const now = new Date().toISOString();
          markLocalWorkspaceMutated();
          setWorkspace((prev) => ({
            ...prev,
            notes: prev.notes.map((n) =>
              n.tags.includes(tag)
                ? {
                    ...n,
                    tags: n.tags.filter((t) => t !== tag),
                    updatedAt: now,
                    syncVersion: (n.syncVersion ?? 1) + 1,
                  }
                : n,
            ),
          }));
          setConfirmState(null);
          showToast(`#${tag} etiketi kaldırıldı.`);
        },
      });
    },
    [showToast, markLocalWorkspaceMutated],
  );

  // Reminder CRUD
  const handleSaveReminder = useCallback(
    (payload: {
      id?: string;
      title: string;
      description: string;
      dueDate: string;
      dueTime: string;
      noteId: string | null;
    }) => {
      const now = new Date().toISOString();
      markLocalWorkspaceMutated();
      if (payload.id) {
        clearReminderNotificationKeysForId(payload.id);
        setWorkspace((prev) => ({
          ...prev,
          reminders: prev.reminders.map((r) =>
            r.id === payload.id
              ? {
                  ...r,
                  title: payload.title,
                  description: payload.description,
                  dueDate: payload.dueDate,
                  dueTime: payload.dueTime,
                  noteId: payload.noteId,
                  updatedAt: now,
                  syncVersion: (r.syncVersion ?? 1) + 1,
                }
              : r,
          ),
        }));
        showToast('Hatırlatma güncellendi.');
      } else {
        const newReminder: Reminder = {
          id: createId('rem'),
          title: payload.title,
          description: payload.description,
          dueDate: payload.dueDate,
          dueTime: payload.dueTime,
          noteId: payload.noteId,
          isCompleted: false,
          createdAt: now,
          updatedAt: now,
          syncVersion: 1,
        };
        setWorkspace((prev) => ({
          ...prev,
          reminders: [newReminder, ...prev.reminders],
        }));
        showToast('Hatırlatma eklendi.');
      }
    },
    [showToast, markLocalWorkspaceMutated],
  );

  const handleToggleReminderComplete = useCallback(
    (reminderId: string) => {
      const now = new Date().toISOString();
      markLocalWorkspaceMutated();
      setWorkspace((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) =>
          r.id === reminderId
            ? {
                ...r,
                isCompleted: !r.isCompleted,
                updatedAt: now,
                syncVersion: (r.syncVersion ?? 1) + 1,
              }
            : r,
        ),
      }));
    },
    [markLocalWorkspaceMutated],
  );

  const handleRequestDeleteReminder = useCallback(
    (reminder: Reminder) => {
      setConfirmState({
        title: 'Hatırlatmayı sil?',
        description: `“${reminder.title}” hatırlatması kalıcı olarak silinecek.`,
        confirmLabel: 'Sil',
        destructive: true,
        onConfirm: () => {
          const now = new Date().toISOString();
          markLocalWorkspaceMutated();
          void recordLocalTombstones([
            {
              entityType: 'reminder',
              id: reminder.id,
              deletedAt: now,
              baseSyncVersion: reminder.syncVersion,
            },
          ]).then(setLocalTombstones);
          clearReminderNotificationKeysForId(reminder.id);
          setWorkspace((prev) => ({
            ...prev,
            reminders: prev.reminders.filter((r) => r.id !== reminder.id),
          }));
          setConfirmState(null);
          showToast('Hatırlatma silindi.');
        },
      });
    },
    [showToast, markLocalWorkspaceMutated],
  );

  // Settings / Backup actions
  const triggerJsonFileDownload = useCallback((jsonText: string, fileName: string) => {
    if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return;
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, []);

  const handleExportJson = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    try {
      const mediaReport = await exportMediaAssetsForNotesVerified(workspace.notes);
      if (mediaReport.failedAssets.length > 0) {
        const failedSummary = mediaReport.failedAssets
          .map((item) => `${item.id} (${item.reason})`)
          .join(', ');
        const msg = `Görsel dışa aktarma başarısız oldu: ${failedSummary}`;
        showToast(msg);
        return { ok: false, message: msg };
      }

      const json = workspaceRepository.exportJson(
        workspace,
        mediaReport.mediaAssets,
        extractExportedPreferencesForBackup(prefs),
      );
      const integrity = verifyBackupPayloadIntegrity(
        json,
        workspace,
        Object.keys(mediaReport.mediaAssets),
      );
      if (!integrity.ok) {
        const msg = `Dışa aktarılan yedek doğrulanamadı: ${integrity.reason}`;
        showToast(msg);
        return { ok: false, message: msg };
      }

      const today = new Date().toISOString().slice(0, 10);
      triggerJsonFileDownload(json, `${APP_CONFIG.appName.toLowerCase()}-yedek-${today}.json`);

      if (mediaReport.missingIds.length > 0) {
        const warnMsg = `Yedek indirildi ancak ${mediaReport.missingIds.length} görsel yerel depoda bulunamadığı için dahil edilemedi (${mediaReport.missingIds.join(', ')}).`;
        showToast(warnMsg);
        return { ok: false, message: warnMsg };
      }

      return {
        ok: true,
        message:
          mediaReport.expectedIds.length > 0
            ? `Yedek dosyası (.json) indirildi (${mediaReport.expectedIds.length} görsel doğrulandı).`
            : 'Yedek dosyası (.json) indirildi.',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'JSON yedeği oluşturulamadı.';
      showToast(msg);
      return { ok: false, message: msg };
    }
  }, [workspace, prefs, showToast, triggerJsonFileDownload]);

  const handleImportJsonFile = useCallback(
    async (rawText: string) => {
      try {
        // 1. Validate JSON syntax, required fields, and media readability BEFORE touching anything
        const {
          workspace: parsed,
          rawMediaAssets,
          importedPrefs,
        } = validateAndParseImportedBackupJson(rawText);
        const referencedImageIds = collectWorkspaceImageIds(parsed.notes);
        const validatedMedia = await validateMediaAssetsForImport(
          rawMediaAssets,
          referencedImageIds,
        );

        // 2. Build & download a full safety backup of current workspace + media + prefs first
        const prev = workspaceRef.current;
        const prevPrefs = prefsRef.current;
        const safetyMediaReport = await exportMediaAssetsForNotesVerified(prev.notes);
        if (safetyMediaReport.failedAssets.length > 0) {
          const failedSummary = safetyMediaReport.failedAssets
            .map((item) => `${item.id} (${item.reason})`)
            .join(', ');
          throw new Error(
            `Mevcut verilerin güvenlik yedeği oluşturulamadı (${failedSummary}). İçe aktarma iptal edildi.`,
          );
        }
        const safetyJson = workspaceRepository.exportJson(
          prev,
          safetyMediaReport.mediaAssets,
          extractExportedPreferencesForBackup(prevPrefs),
        );
        const safetyCheck = verifyBackupPayloadIntegrity(
          safetyJson,
          prev,
          Object.keys(safetyMediaReport.mediaAssets),
        );
        if (!safetyCheck.ok) {
          throw new Error(
            `Mevcut verilerin güvenlik yedeği doğrulanamadı (${safetyCheck.reason}). İçe aktarma iptal edildi.`,
          );
        }
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        triggerJsonFileDownload(
          safetyJson,
          `${APP_CONFIG.appName.toLowerCase()}-guvenlik-yedegi-${stamp}.json`,
        );

        // 3. Prepare next state + rollback snapshots before writing
        const validFolderIds = new Set(parsed.folders.map((f) => f.id));
        const now = new Date().toISOString();
        const nextNoteIds = new Set(parsed.notes.map((n) => n.id));
        const nextFolderIds = new Set(parsed.folders.map((f) => f.id));
        const nextReminderIds = new Set(parsed.reminders.map((r) => r.id));
        const removedTombstones: SyncTombstone[] = [
          ...prev.notes
            .filter((n) => !nextNoteIds.has(n.id))
            .map((n) => ({ entityType: 'note' as const, id: n.id, deletedAt: now })),
          ...prev.folders
            .filter((f) => !nextFolderIds.has(f.id))
            .map((f) => ({ entityType: 'folder' as const, id: f.id, deletedAt: now })),
          ...prev.reminders
            .filter((r) => !nextReminderIds.has(r.id))
            .map((r) => ({ entityType: 'reminder' as const, id: r.id, deletedAt: now })),
        ];

        const nextQuickAccess = Array.isArray(importedPrefs?.quickAccessFolderIds)
          ? importedPrefs.quickAccessFolderIds.filter((id) => validFolderIds.has(id))
          : prevPrefs.quickAccessFolderIds?.filter((id) => validFolderIds.has(id));
        const nextPrefs: WorkspacePreferences = {
          ...prevPrefs,
          ...(importedPrefs?.theme ? { theme: importedPrefs.theme } : {}),
          ...(importedPrefs?.viewMode ? { viewMode: importedPrefs.viewMode } : {}),
          ...(importedPrefs?.mobileViewMode
            ? { mobileViewMode: normalizeMobileViewMode(importedPrefs.mobileViewMode) }
            : {}),
          ...(importedPrefs?.dashboardMobileViewMode
            ? {
                dashboardMobileViewMode: normalizeMobileViewMode(
                  importedPrefs.dashboardMobileViewMode,
                ),
              }
            : importedPrefs?.mobileViewMode
              ? {
                  dashboardMobileViewMode: normalizeMobileViewMode(importedPrefs.mobileViewMode),
                }
              : {}),
          ...(typeof importedPrefs?.dashboardRecentCount === 'number'
            ? {
                dashboardRecentCount: normalizeDashboardRecentCount(
                  importedPrefs.dashboardRecentCount,
                ),
              }
            : {}),
          ...(Array.isArray(importedPrefs?.mobileNavItems)
            ? { mobileNavItems: normalizeMobileNavItems(importedPrefs.mobileNavItems) }
            : {}),
          ...(typeof importedPrefs?.mobileNavIconOnly === 'boolean'
            ? {
                mobileNavIconOnly: normalizeMobileNavIconOnly(
                  importedPrefs.mobileNavIconOnly,
                ),
              }
            : {}),
          ...(importedPrefs?.dashboardHeading
            ? { dashboardHeading: importedPrefs.dashboardHeading }
            : {}),
          expandedFolderIds: prevPrefs.expandedFolderIds.filter((id) => validFolderIds.has(id)),
          ...(typeof importedPrefs?.showNoteCardCovers === 'boolean'
            ? { showNoteCardCovers: importedPrefs.showNoteCardCovers }
            : {}),
          ...(nextQuickAccess !== undefined ? { quickAccessFolderIds: nextQuickAccess } : {}),
        };

        const prevTombstones = await loadLocalTombstones();
        const prevImageSnapshot = await snapshotAllImagesFromStore();

        // 4. Atomic write with full rollback on error
        try {
          const importedImagesCount = await applyValidatedMediaAssetsAtomically(validatedMedia);
          const nextTombstones =
            removedTombstones.length > 0
              ? await recordLocalTombstones(removedTombstones)
              : prevTombstones;

          saveWorkspaceStrict(parsed);
          savePreferencesStrict(nextPrefs);

          markLocalWorkspaceMutated();
          setLocalTombstones(nextTombstones);
          setWorkspace(parsed);
          setPrefs(nextPrefs);
          void pruneUnusedImages(referencedImageIds);
          setActiveNoteId(null);
          setActiveFolderId(null);
          setActiveSection('dashboard');
          const resetHistory: NavHistoryState = { entries: [{ section: 'dashboard' }], index: 0 };
          navHistoryRef.current = resetHistory;
          setNavHistory(resetHistory);

          return {
            ok: true,
            message:
              importedImagesCount > 0
                ? `Önceki verilerinizin güvenlik kopyası indirildi. Yedek başarıyla yüklendi (${parsed.notes.length} not, ${parsed.folders.length} klasör, ${importedImagesCount} görsel).`
                : `Önceki verilerinizin güvenlik kopyası indirildi. Yedek başarıyla yüklendi (${parsed.notes.length} not, ${parsed.folders.length} klasör).`,
          };
        } catch (commitError) {
          await restoreImageStoreSnapshot(
            prevImageSnapshot,
            validatedMedia.map((asset) => asset.id),
          ).catch(() => {});
          try {
            workspaceRepository.saveWorkspace(prev);
            workspaceRepository.savePreferences(prevPrefs);
          } catch {
            // Best-effort restore
          }
          await saveLocalTombstones(prevTombstones).catch(() => {});
          throw commitError;
        }
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : 'Geçersiz JSON dosyası.',
        };
      }
    },
    [markLocalWorkspaceMutated, triggerJsonFileDownload],
  );

  const handleRequestResetSeed = useCallback(() => {
    setConfirmState({
      title: 'Örnek verileri geri yükle?',
      description:
        'Mevcut notlarınız, klasörleriniz ve hatırlatmalarınız başlangıçtaki örnek kütüphane verileriyle değiştirilecek.',
      confirmLabel: 'Örnek Verileri Yükle',
      destructive: true,
      onConfirm: () => {
        const now = new Date().toISOString();
        const prev = workspaceRef.current;
        const seeded = workspaceRepository.resetToSeed();
        const seedNoteIds = new Set(seeded.notes.map((n) => n.id));
        const seedFolderIds = new Set(seeded.folders.map((f) => f.id));
        const seedReminderIds = new Set(seeded.reminders.map((r) => r.id));
        void recordLocalTombstones([
          ...prev.notes
            .filter((n) => !seedNoteIds.has(n.id))
            .map((n) => ({ entityType: 'note' as const, id: n.id, deletedAt: now })),
          ...prev.folders
            .filter((f) => !seedFolderIds.has(f.id))
            .map((f) => ({ entityType: 'folder' as const, id: f.id, deletedAt: now })),
          ...prev.reminders
            .filter((r) => !seedReminderIds.has(r.id))
            .map((r) => ({ entityType: 'reminder' as const, id: r.id, deletedAt: now })),
        ]).then(setLocalTombstones);
        markLocalWorkspaceMutated();
        void clearAllImagesFromStore();
        const validFolderIds = new Set(seeded.folders.map((f) => f.id));
        setWorkspace(seeded);
        setPrefs((prevPrefs) => ({
          ...prevPrefs,
          expandedFolderIds: prevPrefs.expandedFolderIds.filter((id) => validFolderIds.has(id)),
          ...(prevPrefs.quickAccessFolderIds !== undefined
            ? {
                quickAccessFolderIds: prevPrefs.quickAccessFolderIds.filter((id) =>
                  validFolderIds.has(id),
                ),
              }
            : {}),
        }));
        setActiveNoteId(null);
        setActiveFolderId(null);
        setActiveSection('dashboard');
        const resetHistory: NavHistoryState = { entries: [{ section: 'dashboard' }], index: 0 };
        navHistoryRef.current = resetHistory;
        setNavHistory(resetHistory);
        setConfirmState(null);
        showToast('Örnek veriler geri yüklendi.');
      },
    });
  }, [showToast, markLocalWorkspaceMutated]);

  const handleRequestClearAll = useCallback(() => {
    setConfirmState({
      title: 'Tüm yerel verileri temizle?',
      description:
        'Bu tarayıcıda saklanan tüm notlar, klasörler ve hatırlatmalar kalıcı olarak silinecek (Google Drive bağlıysa silme işlemi buluta da yansır). Önce JSON yedeği almanız önerilir.',
      confirmLabel: 'Tümünü Sil',
      destructive: true,
      onConfirm: () => {
        const now = new Date().toISOString();
        const prev = workspaceRef.current;
        void recordLocalTombstones([
          ...prev.notes.map((n) => ({ entityType: 'note' as const, id: n.id, deletedAt: now })),
          ...prev.folders.map((f) => ({ entityType: 'folder' as const, id: f.id, deletedAt: now })),
          ...prev.reminders.map((r) => ({
            entityType: 'reminder' as const,
            id: r.id,
            deletedAt: now,
          })),
        ]).then(setLocalTombstones);
        markLocalWorkspaceMutated();
        const empty = workspaceRepository.clearAll();
        void clearAllImagesFromStore();
        setWorkspace(empty);
        setPrefs((prevPrefs) => ({
          ...prevPrefs,
          expandedFolderIds: [],
          ...(prevPrefs.quickAccessFolderIds !== undefined ? { quickAccessFolderIds: [] } : {}),
        }));
        setActiveNoteId(null);
        setActiveFolderId(null);
        setActiveSection('dashboard');
        const resetHistory: NavHistoryState = { entries: [{ section: 'dashboard' }], index: 0 };
        navHistoryRef.current = resetHistory;
        setNavHistory(resetHistory);
        setConfirmState(null);
        showToast('Tüm veriler temizlendi.');
      },
    });
  }, [showToast, markLocalWorkspaceMutated]);

  const triggerAutoBackupCheck = useCallback(
    async (options?: {
      accessTokenOverride?: string;
      syncCleanlyCompleted?: boolean;
      workspaceOverride?: WorkspaceData;
      prefsOverride?: WorkspacePreferences;
      driveFolderIdOverride?: string;
    }) => {
      const token =
        options?.accessTokenOverride ?? getValidMemoryAccessToken()?.accessToken ?? null;
      const currentSeq = localMutationSeqRef.current;
      const hasNoPendingChanges =
        localTombstonesRef.current.length === 0 &&
        countLocalPendingChanges(
          workspaceRef.current,
          prefsRef.current,
          localTombstonesRef.current,
          syncBaseSnapshotRef.current,
        ) === 0;
      const syncClean =
        options?.syncCleanlyCompleted !== undefined
          ? options.syncCleanlyCompleted &&
            !syncInFlightRef.current &&
            missingMediaCount === 0 &&
            syncConflicts.length === 0 &&
            hasNoPendingChanges &&
            lastCleanSyncSeqRef.current === currentSeq
          : Boolean(
              syncProfileRef.current &&
                syncRunStatus === 'synced' &&
                !syncInFlightRef.current &&
                syncConflicts.length === 0 &&
                missingMediaCount === 0 &&
                !bootstrapPrompt.open &&
                hasNoPendingChanges &&
                lastCleanSyncSeqRef.current === currentSeq,
            );
      const outcome = await runAutoDriveBackupIfEligible({
        accessToken: token,
        driveRootFolderId: options?.driveFolderIdOverride ?? syncProfileRef.current?.driveFolderId,
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
        syncCleanlyCompleted: syncClean,
        workspace: options?.workspaceOverride ?? workspaceRef.current,
        prefs: options?.prefsOverride ?? prefsRef.current,
        canProceedCleanly: () =>
          !syncInFlightRef.current && localMutationSeqRef.current === currentSeq,
      });
      setAutoBackupMeta(outcome.meta);
      return outcome;
    },
    [syncRunStatus, syncConflicts.length, missingMediaCount, bootstrapPrompt.open],
  );

  // ------------------------------------------------------------
  // Google Drive Cloud Sync Execution & Lifecycle
  // ------------------------------------------------------------
  const executeDriveSync = useCallback(
    async (options?: {
      accessTokenOverride?: string;
      bootstrapChoice?: SyncBootstrapChoice;
      silentAuthOnly?: boolean;
      notifyOnSuccess?: boolean;
      workspaceOverride?: WorkspaceData;
      baseSnapshotOverride?: SyncBaseSnapshot | null;
      tombstonesOverride?: SyncTombstone[];
    }): Promise<boolean> => {
      if (syncInFlightRef.current) return false;
      if (!navigator.onLine) {
        setSyncRunStatus('offline');
        return false;
      }

      const tokenObj = options?.accessTokenOverride
        ? { accessToken: options.accessTokenOverride }
        : getValidMemoryAccessToken();

      if (!tokenObj) {
        setHasMemoryToken(false);
        if (syncProfileRef.current) {
          setSyncRunStatus(navigator.onLine ? 'needs_auth' : 'offline');
        }
        if (options?.notifyOnSuccess) {
          showToast(
            'Google Drive eşitlemesi için Ayarlar’dan “Google Oturumunu Yenile” düğmesine dokunun.',
          );
        }
        return false;
      }

      syncInFlightRef.current = true;
      setSyncRunStatus('syncing');
      setSyncError(undefined);
      const startMutationSeq = localMutationSeqRef.current;

      try {
        const outcome = await runGoogleDriveSync({
          accessToken: tokenObj.accessToken,
          localWorkspace: options?.workspaceOverride ?? workspaceRef.current,
          localPrefs: prefsRef.current,
          bootstrapChoice: options?.bootstrapChoice,
          baseSnapshotOverride: options?.baseSnapshotOverride,
          tombstonesOverride: options?.tombstonesOverride,
        });

        if (outcome.kind === 'needs_bootstrap_choice') {
          lastCleanSyncSeqRef.current = null;
          setBootstrapPrompt({
            open: true,
            remoteSummary: outcome.remoteSummary,
            localSummary: outcome.localSummary,
          });
          setSyncRunStatus('bootstrap_choice');
          return false;
        }

        // Only apply merged workspace/prefs if user didn't make concurrent edits mid-sync;
        // if user edited mid-sync, skip overwriting active workspace and trigger follow-up sync!
        const appliedCleanly = localMutationSeqRef.current === startMutationSeq;
        if (appliedCleanly) {
          isApplyingSyncUpdateRef.current = true;
          try {
            setWorkspace(outcome.workspace);
            setPrefs(outcome.prefs);
            lastPrefsHashRef.current = computeSyncedPreferencesHash(outcome.prefs);
            setExternalSyncSeq((s) => s + 1);
          } finally {
            window.setTimeout(() => {
              isApplyingSyncUpdateRef.current = false;
            }, 0);
          }
        } else {
          // Concurrent edit happened during sync -> defer backup & schedule quick follow-up sync
          lastCleanSyncSeqRef.current = null;
          window.setTimeout(() => {
            void executeDriveSync({ silentAuthOnly: true });
          }, 900);
        }

        const [nextSnapshot, nextTombstones, nextProfile] = await Promise.all([
          loadSyncBaseSnapshot(),
          loadLocalTombstones(),
          loadSyncProfile(),
        ]);
        setSyncBaseSnapshot(nextSnapshot);
        setLocalTombstones(nextTombstones);
        if (nextProfile) setSyncProfile(nextProfile);
        setSyncConflicts(outcome.conflicts);
        setMissingMediaCount(outcome.missingMediaIds.length);
        setBootstrapPrompt({ open: false, remoteSummary: null, localSummary: null });

        if (isHandoffTabModeRef.current) {
          const completion: HandoffSyncCompletion = {
            completedAt: outcome.lastSyncAt,
            status: outcome.conflicts.length > 0 ? 'conflict' : 'synced',
            uploadedNotesCount: outcome.uploadedNotesCount,
            downloadedNotesCount: outcome.downloadedNotesCount,
          };
          publishHandoffSyncCompleted(completion);
          if (outcome.conflicts.length === 0) {
            setHandoffCompletedInfo(completion);
          }
        }

        if (outcome.conflicts.length > 0) {
          lastCleanSyncSeqRef.current = null;
          setSyncRunStatus('conflict');
          setConflictModalOpen(true);
        } else {
          setSyncRunStatus('synced');
          if (options?.notifyOnSuccess) {
            showToast('Google Drive ile eşitlendi.');
          }
          const syncCompletelyClean =
            appliedCleanly &&
            outcome.missingMediaIds.length === 0 &&
            nextTombstones.length === 0;
          if (syncCompletelyClean) {
            lastCleanSyncSeqRef.current = startMutationSeq;
            // Trigger non-blocking 24h automatic Drive backup ONLY after clean sync
            // with zero conflicts, zero missing media, and zero mid-sync user edits
            void runAutoDriveBackupIfEligible({
              accessToken: tokenObj.accessToken,
              driveRootFolderId: outcome.driveFolderId,
              isOnline: navigator.onLine,
              syncCleanlyCompleted: true,
              workspace: outcome.workspace,
              prefs: outcome.prefs,
              canProceedCleanly: () =>
                !syncInFlightRef.current && localMutationSeqRef.current === startMutationSeq,
            }).then((backupOutcome) => {
              setAutoBackupMeta(backupOutcome.meta);
            });
          } else {
            lastCleanSyncSeqRef.current = null;
          }
        }
        return true;
      } catch (err) {
        lastCleanSyncSeqRef.current = null;
        const msg = err instanceof Error ? err.message : 'Google Drive eşitlemesi başarısız oldu.';
        setSyncError(msg);
        if (!getValidMemoryAccessToken()) {
          setHasMemoryToken(false);
          setSyncRunStatus(navigator.onLine ? 'needs_auth' : 'offline');
        } else {
          setSyncRunStatus('error');
        }
        if (options?.notifyOnSuccess) {
          showToast(msg);
        }
        return false;
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [showToast],
  );

  // Load persisted Drive profile, base snapshot, tombstones, conflicts, auto-backup meta and subscribe to Firebase Auth state
  useEffect(() => {
    let mounted = true;
    void (async () => {
      const [profile, base, tombs, conflicts, backupMeta] = await Promise.all([
        loadSyncProfile(),
        loadSyncBaseSnapshot(),
        loadLocalTombstones(),
        loadPendingConflicts(),
        loadAutoBackupMeta(),
      ]);
      if (!mounted) return;
      setSyncProfile(profile);
      setSyncBaseSnapshot(base);
      setLocalTombstones(tombs);
      setSyncConflicts(conflicts);
      setAutoBackupMeta(backupMeta);

      const existingToken = getValidMemoryAccessToken();
      if (profile && existingToken) {
        setHasMemoryToken(true);
        if (profile.autoSyncEnabled && navigator.onLine) {
          void executeDriveSync({
            accessTokenOverride: existingToken.accessToken,
            silentAuthOnly: true,
          });
        } else if (!navigator.onLine) {
          setSyncRunStatus('offline');
        }
      } else if (profile) {
        setHasMemoryToken(false);
        setSyncRunStatus(navigator.onLine ? 'needs_auth' : 'offline');
        if (navigator.onLine && getAuthAvailability(profile.customClientId).gis) {
          preloadGisScript();
        }
      }

      if (isHandoffTabModeRef.current && navigator.onLine) {
        if (getAuthAvailability(profile?.customClientId).gis) {
          preloadGisScript();
        }
      }
    })();

    const unsubscribeAuth = subscribeFirebaseAuthUser((fbUser) => {
      if (!mounted) return;
      if (fbUser?.email && syncProfileRef.current && !syncProfileRef.current.email) {
        const updated: GoogleSyncProfile = {
          ...syncProfileRef.current,
          email: fbUser.email,
          ...(fbUser.displayName ? { displayName: fbUser.displayName } : {}),
        };
        setSyncProfile(updated);
        void saveSyncProfile(updated);
      }
    });

    return () => {
      mounted = false;
      unsubscribeAuth();
    };
  }, [executeDriveSync]);

  // Auto-sync on local edits (debounced) when connected & token is active
  useEffect(() => {
    if (!syncProfile?.autoSyncEnabled || !isOnline || !hasMemoryToken || syncConflicts.length > 0) {
      return;
    }
    if (bootstrapPrompt.open) return;

    const pending = countLocalPendingChanges(
      workspace,
      prefs,
      localTombstones,
      syncBaseSnapshot,
    );
    if (pending === 0) return;

    const timer = window.setTimeout(() => {
      void executeDriveSync({ silentAuthOnly: true });
    }, 3800);
    return () => window.clearTimeout(timer);
  }, [
    workspace,
    prefs,
    localTombstones,
    syncProfile,
    syncBaseSnapshot,
    isOnline,
    hasMemoryToken,
    syncConflicts.length,
    bootstrapPrompt.open,
    executeDriveSync,
  ]);

  // Auto-sync on network reconnect, tab focus, and reasonable 60s background check while active
  useEffect(() => {
    if (!syncProfile?.autoSyncEnabled) return;

    const handleOnline = () => {
      if (hasMemoryToken && getValidMemoryAccessToken()) {
        void executeDriveSync({ silentAuthOnly: true });
      } else if (syncProfileRef.current) {
        setHasMemoryToken(false);
        setSyncRunStatus('needs_auth');
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (!getValidMemoryAccessToken()) {
        if (hasMemoryToken) {
          setHasMemoryToken(false);
          if (syncProfileRef.current) {
            setSyncRunStatus(navigator.onLine ? 'needs_auth' : 'offline');
          }
        }
        return;
      }
      if (navigator.onLine && hasMemoryToken) {
        const lastMs = syncProfileRef.current?.lastSyncAt
          ? Date.parse(syncProfileRef.current.lastSyncAt)
          : 0;
        if (Date.now() - lastMs > 15_000) {
          void executeDriveSync({ silentAuthOnly: true });
        }
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (!getValidMemoryAccessToken()) {
        if (hasMemoryToken) {
          setHasMemoryToken(false);
          if (syncProfileRef.current) {
            setSyncRunStatus(navigator.onLine ? 'needs_auth' : 'offline');
          }
        }
        return;
      }
      if (navigator.onLine && !syncInFlightRef.current) {
        void executeDriveSync({ silentAuthOnly: true });
      }
    }, 60_000);

    return () => {
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(intervalId);
    };
  }, [syncProfile?.autoSyncEnabled, hasMemoryToken, executeDriveSync]);

  const reloadSharedStateFromDisk = useCallback(
    async (options?: { manualCheck?: boolean }): Promise<boolean> => {
      if (options?.manualCheck) setHandoffChecking(true);
      try {
        const latestDone = readHandoffSyncCompleted();
        const [freshProfile, freshBase, freshTombs, freshConflicts] = await Promise.all([
          loadSyncProfile(),
          loadSyncBaseSnapshot(),
          loadLocalTombstones(),
          loadPendingConflicts(),
        ]);

        const handoffSince = handoffStartedAtRef.current;
        const doneAt = latestDone?.completedAt ?? null;
        const profileSyncAt = freshProfile?.lastSyncAt ?? null;

        const hasNewDoneMarker = Boolean(
          doneAt &&
            doneAt !== lastAppliedHandoffAtRef.current &&
            (!handoffSince || Date.parse(doneAt) >= Date.parse(handoffSince)),
        );
        const hasNewProfileSync = Boolean(
          handoffSince &&
            profileSyncAt &&
            Date.parse(profileSyncAt) >= Date.parse(handoffSince),
        );

        if (!hasNewDoneMarker && !hasNewProfileSync) {
          if (options?.manualCheck) {
            showToast('Henüz tamamlanan yeni bir tarayıcı eşitlemesi bulunamadı.');
          }
          return false;
        }

        const freshWorkspace = workspaceRepository.loadWorkspace();
        const freshPrefs = workspaceRepository.loadPreferences();
        isApplyingSyncUpdateRef.current = true;
        try {
          setWorkspace(freshWorkspace);
          setPrefs(freshPrefs);
          lastPrefsHashRef.current = computeSyncedPreferencesHash(freshPrefs);
          setExternalSyncSeq((s) => s + 1);
        } finally {
          window.setTimeout(() => {
            isApplyingSyncUpdateRef.current = false;
          }, 0);
        }

        setSyncProfile(freshProfile);
        setSyncBaseSnapshot(freshBase);
        setLocalTombstones(freshTombs);
        setSyncConflicts(freshConflicts);
        setMissingMediaCount(0);
        setSyncError(undefined);
        setSyncRunStatus(freshConflicts.length > 0 ? 'conflict' : 'synced');
        if (doneAt) {
          lastAppliedHandoffAtRef.current = doneAt;
        }
        handoffStartedAtRef.current = null;
        setHandoffModalOpen(false);
        if (freshConflicts.length > 0) {
          setConflictModalOpen(true);
        }
        showToast('Google Drive eşitlemesi tarayıcı sekmesinde tamamlandı ve güncellendi.');
        return true;
      } finally {
        if (options?.manualCheck) setHandoffChecking(false);
      }
    },
    [showToast],
  );

  // Sync updates back into Android Firefox PWA when returning from the browser handoff tab
  useEffect(() => {
    if (isHandoffTabMode) return;
    const unsubscribe = subscribeHandoffSyncCompleted(() => {
      void reloadSharedStateFromDisk();
    });

    const checkOnReturn = () => {
      if (document.visibilityState === 'hidden') return;
      if (handoffModalOpen || isAndroidFirefoxStandalonePwa()) {
        void reloadSharedStateFromDisk();
      }
    };

    document.addEventListener('visibilitychange', checkOnReturn);
    window.addEventListener('focus', checkOnReturn);

    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', checkOnReturn);
      window.removeEventListener('focus', checkOnReturn);
    };
  }, [isHandoffTabMode, handoffModalOpen, reloadSharedStateFromDisk]);

  const handleConnectGoogleDrive = useCallback(
    async (customClientId?: string) => {
      if (isAndroidFirefoxStandalonePwa()) {
        const trimmedCustom = (customClientId || '').trim();
        if (trimmedCustom && isValidGoogleWebClientId(trimmedCustom)) {
          if (syncProfileRef.current) {
            const updated: GoogleSyncProfile = {
              ...syncProfileRef.current,
              customClientId: trimmedCustom,
            };
            setSyncProfile(updated);
            await saveSyncProfile(updated);
          } else {
            try {
              localStorage.setItem('menba_custom_google_client_id', trimmedCustom);
            } catch {
              // Non-fatal
            }
          }
        }
        handoffStartedAtRef.current = new Date().toISOString();
        setSyncError(undefined);
        setHandoffModalOpen(true);
        return;
      }

      if (isHandoffTabModeRef.current) {
        setHandoffAuthenticating(true);
      }
      try {
        setSyncError(undefined);
        const session = await signInWithGoogleForDrive({
          customClientId: customClientId || syncProfileRef.current?.customClientId,
          preferredEmail: syncProfileRef.current?.email,
        });
        setHasMemoryToken(true);

        let email = session.email;
        let displayName = session.displayName;
        if (!email) {
          const userInfo = await fetchDriveUserInfo(session.accessToken);
          email = userInfo.emailAddress;
          displayName = userInfo.displayName;
        }

        const nextProfile: GoogleSyncProfile = {
          email: email || 'Google Hesabı',
          ...(displayName ? { displayName } : {}),
          providerKind: session.providerKind,
          driveFolderId: syncProfileRef.current?.driveFolderId,
          driveFolderName: 'Menba',
          autoSyncEnabled: syncProfileRef.current?.autoSyncEnabled ?? true,
          ...(customClientId || syncProfileRef.current?.customClientId
            ? { customClientId: customClientId || syncProfileRef.current?.customClientId }
            : {}),
          lastSyncAt: syncProfileRef.current?.lastSyncAt,
        };
        await saveSyncProfile(nextProfile);
        setSyncProfile(nextProfile);
        await executeDriveSync({
          accessTokenOverride: session.accessToken,
          notifyOnSuccess: true,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Google Drive bağlantısı kurulamadı.';
        setSyncError(msg);
        if (!getValidMemoryAccessToken()) {
          setHasMemoryToken(false);
          if (syncProfileRef.current) {
            setSyncRunStatus(navigator.onLine ? 'needs_auth' : 'offline');
          }
        }
        showToast(msg);
      } finally {
        if (isHandoffTabModeRef.current) {
          setHandoffAuthenticating(false);
        }
      }
    },
    [executeDriveSync, showToast],
  );

  const handleReconnectGoogleDrive = useCallback(async () => {
    await handleConnectGoogleDrive(syncProfileRef.current?.customClientId);
  }, [handleConnectGoogleDrive]);

  const handleSyncNow = useCallback(async () => {
    await executeDriveSync({ notifyOnSuccess: true });
  }, [executeDriveSync]);

  const handleToggleAutoSync = useCallback(
    (enabled: boolean) => {
      if (!syncProfileRef.current) return;
      const updated: GoogleSyncProfile = {
        ...syncProfileRef.current,
        autoSyncEnabled: enabled,
      };
      setSyncProfile(updated);
      void saveSyncProfile(updated);
      showToast(
        enabled ? 'Otomatik Google Drive eşitlemesi açıldı.' : 'Otomatik eşitleme duraklatıldı.',
      );
    },
    [showToast],
  );

  const handleSaveCustomGoogleClientId = useCallback(
    async (clientId: string) => {
      const trimmed = clientId.trim();
      if (trimmed && !isValidGoogleWebClientId(trimmed)) {
        showToast(
          'Geçersiz İstemci Kimliği: Yalnızca “.apps.googleusercontent.com” ile biten herkese açık Web Client ID girin (Client Secret girilmez).',
        );
        return;
      }

      if (syncProfileRef.current) {
        const updated: GoogleSyncProfile = {
          ...syncProfileRef.current,
          ...(trimmed ? { customClientId: trimmed } : { customClientId: undefined }),
        };
        setSyncProfile(updated);
        await saveSyncProfile(updated);
      } else {
        try {
          if (trimmed) {
            localStorage.setItem('menba_custom_google_client_id', trimmed);
          } else {
            localStorage.removeItem('menba_custom_google_client_id');
          }
        } catch {
          // Ignore
        }
      }
      showToast(trimmed ? 'Google İstemci Kimliği kaydedildi.' : 'Özel İstemci Kimliği temizlendi.');
    },
    [showToast],
  );

  const handleToggleAutoBackup = useCallback(
    (enabled: boolean) => {
      setAutoBackupMeta((prev) => {
        const next: AutoBackupMetadata = { ...prev, enabled };
        void saveAutoBackupMeta(next);
        return next;
      });
      showToast(
        enabled
          ? 'Otomatik Google Drive yedeklemesi açıldı.'
          : 'Otomatik Google Drive yedeklemesi devre dışı bırakıldı.',
      );
      if (enabled && syncRunStatus === 'synced' && hasMemoryToken && isOnline) {
        window.setTimeout(() => {
          void triggerAutoBackupCheck({ syncCleanlyCompleted: true });
        }, 100);
      }
    },
    [showToast, syncRunStatus, hasMemoryToken, isOnline, triggerAutoBackupCheck],
  );

  const handleRequestDisconnectGoogleDrive = useCallback(() => {
    setConfirmState({
      title: 'Google Drive bağlantısını kes?',
      description:
        'Bu cihazdaki yerel notlarınız, klasörleriniz ve görselleriniz silinmez. Yalnızca Google Drive bulut eşitlemesi durdurulur.',
      confirmLabel: 'Bağlantıyı Kes',
      destructive: true,
      onConfirm: () => {
        setConfirmState(null);
        void (async () => {
          await signOutFromGoogleDrive();
          clearMemoryAccessToken();
          await clearAllSyncState();
          setSyncProfile(null);
          setSyncBaseSnapshot(null);
          setLocalTombstones([]);
          setSyncConflicts([]);
          setAutoBackupMeta({ enabled: true });
          setHasMemoryToken(false);
          setSyncRunStatus('idle');
          setSyncError(undefined);
          setBootstrapPrompt({ open: false, remoteSummary: null, localSummary: null });
          showToast('Google Drive bağlantısı kesildi; yerel verileriniz korundu.');
        })();
      },
    });
  }, [showToast]);

  const handleSelectBootstrapChoice = useCallback(
    (choice: SyncBootstrapChoice) => {
      if (choice === 'use_cloud') {
        setConfirmState({
          title: 'Buluttaki verileri bu cihaza indir?',
          description:
            'Bu cihazdaki yerel notların yerine Google Drive’daki veriler yüklenecek. İsterseniz önce vazgeçip yerel JSON yedeği alabilirsiniz.',
          confirmLabel: 'Bulutu İndir',
          destructive: true,
          onConfirm: () => {
            setConfirmState(null);
            void executeDriveSync({ bootstrapChoice: 'use_cloud', notifyOnSuccess: true });
          },
        });
        return;
      }
      if (choice === 'push_local') {
        setConfirmState({
          title: 'Bu cihazdaki verileri buluta yaz?',
          description:
            'Google Drive’daki önceki dizinin anlık görüntüsü Menba/backups klasörüne yedeklenecek ve bu cihazdaki veriler ana kütüphane kabul edilecek.',
          confirmLabel: 'Buluta Yaz',
          destructive: true,
          onConfirm: () => {
            setConfirmState(null);
            void executeDriveSync({ bootstrapChoice: 'push_local', notifyOnSuccess: true });
          },
        });
        return;
      }
      void executeDriveSync({ bootstrapChoice: 'merge_safe', notifyOnSuccess: true });
    },
    [executeDriveSync],
  );

  const handleResolveConflict = useCallback(
    (conflictId: string, choice: ConflictResolutionChoice) => {
      if (resolvingConflictRef.current) return;
      const currentConflicts = syncConflictsRef.current;
      const target = currentConflicts.find((c) => c.id === conflictId);
      if (!target) {
        setConflictResolutionError('Çakışma kaydı artık bulunamadı. Lütfen pencereyi kapatıp tekrar eşitleyin.');
        return;
      }

      const applyResolution = async () => {
        if (resolvingConflictRef.current) return;
        resolvingConflictRef.current = true;
        setIsResolvingConflict(true);
        setConflictResolutionError(null);

        const prevWorkspace = workspaceRef.current;
        const prevBaseSnapshot = syncBaseSnapshotRef.current;
        const prevTombstones = localTombstonesRef.current;
        const prevConflicts = syncConflictsRef.current;

        let workspaceWritten = false;
        let baseWritten = false;
        let tombstonesWritten = false;

        try {
          const nowIso = new Date().toISOString();
          const {
            nextWorkspace,
            addedTombstone,
            removedTombstoneKey,
            createdCopyId,
          } = resolveConflictInWorkspace({
            conflict: target,
            choice,
            workspace: prevWorkspace,
            nowIso,
            createUniqueId: createId,
          });

          const nextBaseSnapshot = updateBaseSnapshotForResolvedConflict({
            baseSnapshot: prevBaseSnapshot,
            conflict: target,
            choice,
            nowIso,
          });

          const tombstoneMap = new Map<string, SyncTombstone>();
          for (const t of prevTombstones) {
            tombstoneMap.set(`${t.entityType}:${t.id}`, t);
          }
          if (removedTombstoneKey) {
            tombstoneMap.delete(`${removedTombstoneKey.entityType}:${removedTombstoneKey.id}`);
          }
          if (addedTombstone) {
            tombstoneMap.set(`${addedTombstone.entityType}:${addedTombstone.id}`, addedTombstone);
          }
          const nextTombstones = Array.from(tombstoneMap.values());
          const tombstonesChanged =
            Boolean(addedTombstone) ||
            (Boolean(removedTombstoneKey) && nextTombstones.length !== prevTombstones.length);

          const remaining = prevConflicts.filter((c) => c.id !== conflictId);

          // Persist strictly in safe order before updating UI / clearing conflict queue
          saveWorkspaceStrict(nextWorkspace);
          workspaceWritten = true;

          await saveSyncBaseSnapshotStrict(nextBaseSnapshot);
          baseWritten = true;

          if (tombstonesChanged) {
            await saveLocalTombstonesStrict(nextTombstones);
            tombstonesWritten = true;
          }

          await savePendingConflictsStrict(remaining);

          // Commit refs synchronously so immediate follow-up sync never reads stale data
          markLocalWorkspaceMutated();
          workspaceRef.current = nextWorkspace;
          syncBaseSnapshotRef.current = nextBaseSnapshot;
          localTombstonesRef.current = nextTombstones;
          syncConflictsRef.current = remaining;

          setWorkspace(nextWorkspace);
          setSyncBaseSnapshot(nextBaseSnapshot);
          if (tombstonesChanged) {
            setLocalTombstones(nextTombstones);
          }
          setExternalSyncSeq((s) => s + 1);
          setSyncConflicts(remaining);
          setConflictResolutionError(null);

          if (choice === 'keep_both' && createdCopyId) {
            showToast(
              remaining.length > 0
                ? `Çakışma kopyası oluşturuldu, iki sürüm de korundu. (${remaining.length} çakışma kaldı)`
                : 'Çakışma kopyası oluşturuldu, iki sürüm de korundu.',
            );
          } else if (remaining.length > 0) {
            showToast(`Çakışma çözüldü. (${remaining.length} çakışma kaldı)`);
          }

          if (remaining.length === 0) {
            setConflictModalOpen(false);
            setSyncRunStatus('idle');
            void executeDriveSync({
              notifyOnSuccess: true,
              workspaceOverride: nextWorkspace,
              baseSnapshotOverride: nextBaseSnapshot,
              tombstonesOverride: nextTombstones,
            });
          }
        } catch (err) {
          // Best-effort rollback so neither version is lost or left half-committed
          if (tombstonesWritten) {
            try {
              await saveLocalTombstonesStrict(prevTombstones);
            } catch {
              // ignore secondary rollback failure
            }
          }
          if (baseWritten) {
            try {
              await saveSyncBaseSnapshotStrict(prevBaseSnapshot);
            } catch {
              // ignore secondary rollback failure
            }
          }
          if (workspaceWritten) {
            try {
              saveWorkspaceStrict(prevWorkspace);
            } catch {
              // ignore secondary rollback failure
            }
          }
          const msg =
            err instanceof Error && err.message
              ? err.message
              : 'Çakışma çözümlenirken beklenmeyen bir hata oluştu. Hiçbir veri silinmedi.';
          setConflictResolutionError(msg);
          showToast(msg);
        } finally {
          resolvingConflictRef.current = false;
          setIsResolvingConflict(false);
        }
      };

      if (choice !== 'keep_both') {
        const confirmTitle =
          target.kind === 'local_deleted_remote_edited' && choice === 'keep_local'
            ? 'Bu cihazdaki silme işlemini koruyup Google Drive sürümünü sil?'
            : target.kind === 'local_edited_remote_deleted' && choice === 'keep_remote'
              ? 'Google Drive’daki silme işlemini uygulayıp bu cihazdaki sürümü sil?'
              : choice === 'keep_local'
                ? 'Bu cihazdaki sürümü koruyup diğerini üzerine yaz?'
                : 'Google Drive sürümünü koruyup bu cihazdakini değiştir?';
        setConfirmState({
          title: confirmTitle,
          description:
            target.kind === 'both_modified'
              ? 'Seçilmeyen taraftaki çakışan değişiklik yerine seçtiğiniz sürüm geçerli olacak. İki sürümü de korumak için “İkisini de Sakla” seçeneğini kullanabilirsiniz.'
              : 'Bu seçimden sonra bekleyen çakışma güncellenecek ve bir sonraki eşitlemede Google Drive ile tutarlı hale getirilecek.',
          confirmLabel: 'Onayla ve Uygula',
          destructive: true,
          onConfirm: () => {
            setConfirmState(null);
            void applyResolution();
          },
        });
        return;
      }

      void applyResolution();
    },
    [markLocalWorkspaceMutated, executeDriveSync, showToast],
  );

  const savedStandaloneClientId = useMemo(() => {
    if (syncProfile?.customClientId && isValidGoogleWebClientId(syncProfile.customClientId)) {
      return syncProfile.customClientId;
    }
    try {
      const stored = localStorage.getItem('menba_custom_google_client_id') || '';
      return isValidGoogleWebClientId(stored) ? stored : '';
    } catch {
      return '';
    }
  }, [syncProfile?.customClientId]);

  const syncStatusSummary: SyncStatusSummary = useMemo(() => {
    const authAvail = getAuthAvailability(savedStandaloneClientId);
    const pendingChangesCount = countLocalPendingChanges(
      workspace,
      prefs,
      localTombstones,
      syncBaseSnapshot,
    );
    const connectionState = !syncProfile
      ? 'disconnected'
      : hasMemoryToken
        ? 'connected'
        : 'reauth_needed';

    return {
      connectionState,
      runStatus: !isOnline ? 'offline' : syncRunStatus,
      isOnline,
      email: syncProfile?.email,
      displayName: syncProfile?.displayName,
      providerKind: syncProfile?.providerKind,
      driveFolderId: syncProfile?.driveFolderId,
      autoSyncEnabled: syncProfile?.autoSyncEnabled ?? true,
      lastSyncAt: syncProfile?.lastSyncAt,
      pendingChangesCount,
      missingMediaCount,
      conflictsCount: syncConflicts.length,
      lastError: syncError,
      authModeAvailable: {
        firebase: authAvail.firebase,
        gis: authAvail.gis,
      },
    };
  }, [
    savedStandaloneClientId,
    workspace,
    prefs,
    localTombstones,
    syncBaseSnapshot,
    syncProfile,
    hasMemoryToken,
    isOnline,
    syncRunStatus,
    missingMediaCount,
    syncConflicts.length,
    syncError,
  ]);

  useEffect(() => {
    if (activeSection === 'settings' && isOnline && syncStatusSummary.authModeAvailable.gis) {
      preloadGisScript();
    }
  }, [activeSection, isOnline, syncStatusSummary.authModeAvailable.gis]);

  // Periodically check 24h auto-backup eligibility while app stays open & cleanly synced
  useEffect(() => {
    if (
      !autoBackupMeta.enabled ||
      !syncProfile ||
      !hasMemoryToken ||
      !isOnline ||
      syncRunStatus !== 'synced' ||
      syncConflicts.length > 0 ||
      missingMediaCount > 0 ||
      bootstrapPrompt.open
    ) {
      return;
    }

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void triggerAutoBackupCheck({ syncCleanlyCompleted: true });
      }
    }, 5 * 60 * 1000);

    return () => window.clearInterval(intervalId);
  }, [
    autoBackupMeta.enabled,
    syncProfile,
    hasMemoryToken,
    isOnline,
    syncRunStatus,
    syncConflicts.length,
    missingMediaCount,
    bootstrapPrompt.open,
    triggerAutoBackupCheck,
  ]);

  // Refresh existing auto-backup count when opening Settings with an active Drive session
  useEffect(() => {
    if (activeSection !== 'settings' || !syncProfile || !hasMemoryToken || !isOnline) return;
    if (typeof autoBackupMeta.driveBackupCount === 'number') return;
    const tokenObj = getValidMemoryAccessToken();
    if (!tokenObj) return;
    void refreshDriveAutoBackupCount({
      accessToken: tokenObj.accessToken,
      driveRootFolderId: syncProfile.driveFolderId,
    })
      .then(setAutoBackupMeta)
      .catch(() => {
        // Non-fatal
      });
  }, [
    activeSection,
    syncProfile,
    hasMemoryToken,
    isOnline,
    autoBackupMeta.driveBackupCount,
  ]);

  // Derived TopBar context
  const topBarTitle = useMemo(() => {
    switch (activeSection) {
      case 'dashboard':
        return 'Ana Sayfa';
      case 'all-notes':
        return 'Tüm Notlar';
      case 'favorites':
        return 'Favoriler';
      case 'reminders':
        return 'Hatırlatmalar';
      case 'tags':
        return 'Etiketler';
      case 'library':
        return 'Kütüphane';
      case 'settings':
        return 'Ayarlar';
      case 'folder':
        return activeFolder?.name ?? 'Klasör';
      case 'editor':
        return activeNote?.title || 'Başlıksız Sayfa';
    }
  }, [activeSection, activeFolder, activeNote]);

  const breadcrumbFolders = useMemo(() => {
    if (activeSection === 'folder' && activeFolderId) {
      return getFolderPath(activeFolderId, workspace.folders);
    }
    if (activeSection === 'editor' && activeNote?.folderId) {
      return getFolderPath(activeNote.folderId, workspace.folders);
    }
    return [];
  }, [activeSection, activeFolderId, activeNote, workspace.folders]);

  const toggleTheme = () => {
    setPrefs((prev) => ({
      ...prev,
      theme: prev.theme === 'light' ? 'dark' : 'light',
    }));
  };

  const changeTheme = (theme: ThemeMode) => {
    setPrefs((prev) => ({ ...prev, theme }));
  };

  const changeViewMode = (viewMode: ViewMode) => {
    setPrefs((prev) => ({ ...prev, viewMode }));
  };

  const changeMobileViewMode = (mobileViewMode: MobileNoteViewMode) => {
    setPrefs((prev) => ({
      ...prev,
      mobileViewMode: normalizeMobileViewMode(mobileViewMode),
    }));
  };

  const changeDashboardMobileViewMode = (dashboardMobileViewMode: MobileNoteViewMode) => {
    setPrefs((prev) => ({
      ...prev,
      dashboardMobileViewMode: normalizeMobileViewMode(dashboardMobileViewMode),
    }));
  };

  const changeDashboardRecentCount = (dashboardRecentCount: number) => {
    setPrefs((prev) => ({
      ...prev,
      dashboardRecentCount: normalizeDashboardRecentCount(dashboardRecentCount),
    }));
  };

  const changeMobileNavItems = (mobileNavItems: MobileNavItemId[]) => {
    setPrefs((prev) => ({
      ...prev,
      mobileNavItems: normalizeMobileNavItems(mobileNavItems),
    }));
  };

  const changeMobileNavIconOnly = (mobileNavIconOnly: boolean) => {
    setPrefs((prev) => ({
      ...prev,
      mobileNavIconOnly: normalizeMobileNavIconOnly(mobileNavIconOnly),
    }));
  };

  const changeShowNoteCardCovers = (showNoteCardCovers: boolean) => {
    setPrefs((prev) => ({ ...prev, showNoteCardCovers }));
  };

  const handleChangeDashboardHeading = useCallback((rawHeading: string) => {
    const cleaned = rawHeading.replace(/\r?\n/g, ' ').trim();
    const isDefault = !cleaned || cleaned === APP_CONFIG.heroHeadline;
    setPrefs((prev) => {
      const { dashboardHeading: _ignored, ...rest } = prev;
      return isDefault ? rest : { ...rest, dashboardHeading: cleaned };
    });
  }, []);

  return (
    <div className="min-h-dvh flex bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-x-clip">
      {/* Desktop Sidebar & Mobile Drawer */}
      {(!prefs.sidebarCollapsed || mobileDrawerOpen) && (
        <Sidebar
          activeSection={activeSection}
          activeFolderId={activeFolderId}
          folders={workspace.folders}
          notes={workspace.notes}
          pendingRemindersCount={pendingRemindersCount}
          expandedFolderIds={prefs.expandedFolderIds}
          quickAccessFolderIds={effectiveQuickAccessFolderIds}
          theme={prefs.theme}
          mobileOpen={mobileDrawerOpen}
          syncStatus={syncStatusSummary}
          onSyncButtonClick={() => {
            if (syncConflicts.length > 0) {
              setConflictModalOpen(true);
            } else {
              handleNavigate('settings');
            }
          }}
          onCloseMobile={() => setMobileDrawerOpen(false)}
          onCollapseDesktop={() => setPrefs((prev) => ({ ...prev, sidebarCollapsed: true }))}
          onNavigate={handleNavigate}
          onSelectFolder={handleSelectFolder}
          onToggleFolderExpand={handleToggleFolderExpand}
          onToggleQuickAccess={handleToggleQuickAccess}
          onChangeFolderColor={handleChangeFolderColor}
          onCreateFolder={(parentId) =>
            setFolderModalState({ open: true, mode: 'create', parentId, targetFolder: null })
          }
          onRenameFolder={(folder) =>
            setFolderModalState({
              open: true,
              mode: 'rename',
              parentId: folder.parentId,
              targetFolder: folder,
            })
          }
          onDeleteFolder={handleRequestDeleteFolder}
          onReorderFolders={handleReorderFolders}
          onToggleTheme={toggleTheme}
        />
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeSection={activeSection}
          pageTitle={topBarTitle}
          breadcrumbFolders={breadcrumbFolders}
          sidebarCollapsed={prefs.sidebarCollapsed}
          inspectorOpen={prefs.inspectorOpen}
          showInspectorToggle={activeSection === 'editor'}
          theme={prefs.theme}
          onExpandSidebar={() => setPrefs((prev) => ({ ...prev, sidebarCollapsed: false }))}
          onOpenMobileMenu={() => setMobileDrawerOpen(true)}
          onOpenSearch={() => {
            setSearchInitialQuery('');
            setSearchOpen(true);
          }}
          onCreateNote={() => handleCreateNote()}
          onToggleInspector={() =>
            setPrefs((prev) => ({ ...prev, inspectorOpen: !prev.inspectorOpen }))
          }
          onToggleTheme={toggleTheme}
          onSelectFolder={handleSelectFolder}
          onNavigateDashboard={() => handleNavigate('dashboard')}
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          onNavigateBack={handleNavigateBack}
          onNavigateForward={handleNavigateForward}
        />

        <main
          className={`flex-1 min-w-0 ${
            activeSection === 'editor'
              ? 'pb-0'
              : 'pb-[calc(124px+env(safe-area-inset-bottom))] lg:pb-0'
          }`}
        >
          {activeSection === 'dashboard' && (
            <DashboardView
              notes={workspace.notes}
              folders={workspace.folders}
              reminders={workspace.reminders}
              dashboardHeading={prefs.dashboardHeading}
              quickAccessFolderIds={prefs.quickAccessFolderIds}
              showNoteCardCovers={prefs.showNoteCardCovers !== false}
              mobileViewMode={normalizeMobileViewMode(
                prefs.dashboardMobileViewMode ?? prefs.mobileViewMode,
              )}
              dashboardRecentCount={normalizeDashboardRecentCount(prefs.dashboardRecentCount)}
              onChangeDashboardHeading={handleChangeDashboardHeading}
              onOpenNote={handleOpenNote}
              onCreateNote={handleCreateNote}
              onCreateFolder={(parentId) =>
                setFolderModalState({ open: true, mode: 'create', parentId, targetFolder: null })
              }
              onSelectFolder={handleSelectFolder}
              onToggleFavorite={handleToggleFavorite}
              onOpenSearch={(q = '') => {
                setSearchInitialQuery(q);
                setSearchOpen(true);
              }}
              onNavigate={handleNavigate}
              onRequestDeleteNote={handleRequestDeleteNote}
              onRequestMoveNote={(note) => setMovingNote(note)}
            />
          )}

          {(activeSection === 'all-notes' ||
            activeSection === 'favorites' ||
            activeSection === 'folder') && (
            <NotesCollectionView
              mode={
                activeSection === 'favorites'
                  ? 'favorites'
                  : activeSection === 'folder'
                    ? 'folder'
                    : 'all'
              }
              folder={activeFolder}
              folders={workspace.folders}
              notes={workspace.notes}
              viewMode={prefs.viewMode}
              mobileViewMode={normalizeMobileViewMode(prefs.mobileViewMode)}
              showNoteCardCovers={prefs.showNoteCardCovers !== false}
              onChangeViewMode={changeViewMode}
              onChangeMobileViewMode={changeMobileViewMode}
              onOpenNote={handleOpenNote}
              onCreateNote={handleCreateNote}
              onToggleFavorite={handleToggleFavorite}
              onRequestDeleteNote={handleRequestDeleteNote}
              onRequestMoveNote={(note) => setMovingNote(note)}
              onSelectFolder={handleSelectFolder}
              onCreateSubfolder={(parentId) =>
                setFolderModalState({ open: true, mode: 'create', parentId, targetFolder: null })
              }
              onRenameFolder={(folder) =>
                setFolderModalState({
                  open: true,
                  mode: 'rename',
                  parentId: folder.parentId,
                  targetFolder: folder,
                })
              }
              onDeleteFolder={handleRequestDeleteFolder}
            />
          )}

          {activeSection === 'editor' && activeNote && (
            <PageEditorView
              key={`${activeNote.id}:${externalSyncSeq}`}
              note={activeNote}
              allNotes={workspace.notes}
              folders={workspace.folders}
              allTags={allTags}
              noteReminders={activeNoteReminders}
              inspectorOpen={prefs.inspectorOpen}
              onUpdateNote={handleUpdateNote}
              onOpenNote={handleOpenNote}
              onDeleteNote={handleRequestDeleteNote}
              onSelectFolder={handleSelectFolder}
              onNotify={showToast}
              onAddReminderForNote={(noteId) =>
                setReminderModalState({ open: true, initialNoteId: noteId, editingReminder: null })
              }
              onEditReminder={(reminder) =>
                setReminderModalState({
                  open: true,
                  initialNoteId: reminder.noteId,
                  editingReminder: reminder,
                })
              }
              onDeleteReminder={handleRequestDeleteReminder}
              onToggleReminderComplete={handleToggleReminderComplete}
              onMobileEditingChange={handleMobileEditingChange}
              onMobileKeyboardChange={setMobileKeyboardOpen}
              exitMobileEditingSignal={exitMobileEditingSignal}
              searchHighlight={
                pendingEditorSearch && pendingEditorSearch.noteId === activeNote.id
                  ? { query: pendingEditorSearch.query, seq: pendingEditorSearch.seq }
                  : null
              }
              onDismissSearchHighlight={() => setPendingEditorSearch(null)}
            />
          )}

          {activeSection === 'tags' && (
            <TagsView
              notes={workspace.notes}
              folders={workspace.folders}
              viewMode={prefs.viewMode}
              mobileViewMode={normalizeMobileViewMode(prefs.mobileViewMode)}
              showNoteCardCovers={prefs.showNoteCardCovers !== false}
              onChangeViewMode={changeViewMode}
              onChangeMobileViewMode={changeMobileViewMode}
              onOpenNote={handleOpenNote}
              onToggleFavorite={handleToggleFavorite}
              onRequestDeleteNote={handleRequestDeleteNote}
              onRequestMoveNote={(note) => setMovingNote(note)}
              onRequestDeleteTagGlobally={handleRequestDeleteTagGlobally}
            />
          )}

          {activeSection === 'library' && (
            <LibraryView
              activeSection={activeSection}
              activeFolderId={activeFolderId}
              folders={workspace.folders}
              notes={workspace.notes}
              expandedFolderIds={prefs.expandedFolderIds}
              quickAccessFolderIds={effectiveQuickAccessFolderIds}
              onSelectFolder={handleSelectFolder}
              onToggleFolderExpand={handleToggleFolderExpand}
              onToggleQuickAccess={handleToggleQuickAccess}
              onChangeFolderColor={handleChangeFolderColor}
              onCreateFolder={(parentId) =>
                setFolderModalState({ open: true, mode: 'create', parentId, targetFolder: null })
              }
              onRenameFolder={(folder) =>
                setFolderModalState({
                  open: true,
                  mode: 'rename',
                  parentId: folder.parentId,
                  targetFolder: folder,
                })
              }
              onDeleteFolder={handleRequestDeleteFolder}
              onReorderFolders={handleReorderFolders}
            />
          )}

          {activeSection === 'reminders' && (
            <RemindersView
              reminders={workspace.reminders}
              notes={workspace.notes}
              onOpenCreate={() =>
                setReminderModalState({ open: true, initialNoteId: null, editingReminder: null })
              }
              onEditReminder={(reminder) =>
                setReminderModalState({
                  open: true,
                  initialNoteId: reminder.noteId,
                  editingReminder: reminder,
                })
              }
              onToggleComplete={handleToggleReminderComplete}
              onRequestDelete={handleRequestDeleteReminder}
              onOpenNote={handleOpenNote}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              theme={prefs.theme}
              viewMode={prefs.viewMode}
              dashboardMobileViewMode={normalizeMobileViewMode(
                prefs.dashboardMobileViewMode ?? prefs.mobileViewMode,
              )}
              dashboardRecentCount={normalizeDashboardRecentCount(prefs.dashboardRecentCount)}
              mobileNavItems={normalizeMobileNavItems(prefs.mobileNavItems)}
              mobileNavIconOnly={normalizeMobileNavIconOnly(prefs.mobileNavIconOnly)}
              showNoteCardCovers={prefs.showNoteCardCovers !== false}
              notesCount={workspace.notes.length}
              foldersCount={workspace.folders.length}
              remindersCount={workspace.reminders.length}
              syncStatus={syncStatusSummary}
              autoBackupMeta={autoBackupMeta}
              customGoogleClientId={savedStandaloneClientId}
              onChangeTheme={changeTheme}
              onChangeViewMode={changeViewMode}
              onChangeDashboardMobileViewMode={changeDashboardMobileViewMode}
              onChangeDashboardRecentCount={changeDashboardRecentCount}
              onChangeMobileNavItems={changeMobileNavItems}
              onChangeMobileNavIconOnly={changeMobileNavIconOnly}
              onChangeShowNoteCardCovers={changeShowNoteCardCovers}
              onConnectGoogleDrive={handleConnectGoogleDrive}
              onReconnectGoogleDrive={handleReconnectGoogleDrive}
              onSyncNow={handleSyncNow}
              onToggleAutoSync={handleToggleAutoSync}
              onToggleAutoBackup={handleToggleAutoBackup}
              onSaveCustomGoogleClientId={handleSaveCustomGoogleClientId}
              onOpenConflictsModal={() => setConflictModalOpen(true)}
              onRequestDisconnectGoogleDrive={handleRequestDisconnectGoogleDrive}
              onExportJson={handleExportJson}
              onImportJsonFile={handleImportJsonFile}
              onRequestResetSeed={handleRequestResetSeed}
              onRequestClearAll={handleRequestClearAll}
            />
          )}
        </main>
      </div>

      {/* Smooth Upward-Fading Mobile Bottom Mist Gradient (no sharp edge or solid box) */}
      {!mobileKeyboardOpen && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-x-0 bottom-0 z-[29] lg:hidden menba-mobile-bottom-fade ${
            mobileEditorEditing
              ? 'h-[calc(76px+env(safe-area-inset-bottom))]'
              : 'h-[calc(148px+env(safe-area-inset-bottom))]'
          }`}
        />
      )}

      {/* Fixed Mobile Page Navigation Bar directly above MobileBottomNav (hidden while editing or keyboard open) */}
      {!mobileEditorEditing && !mobileKeyboardOpen && (
        <MobilePageNavBar
          activeSection={activeSection}
          pageTitle={topBarTitle}
          breadcrumbFolders={breadcrumbFolders}
          canGoBack={canGoBack}
          canGoForward={canGoForward}
          onNavigateBack={handleNavigateBack}
          onNavigateForward={handleNavigateForward}
          onSelectFolder={handleSelectFolder}
          onNavigateDashboard={() => handleNavigate('dashboard')}
        />
      )}

      {/* Mobile Bottom Navigation (hidden while soft keyboard is open so Android Firefox layout resize never overlaps editor toolbar) */}
      {!mobileKeyboardOpen && (
        <MobileBottomNav
          activeSection={activeSection}
          navItems={prefs.mobileNavItems}
          iconOnly={normalizeMobileNavIconOnly(prefs.mobileNavIconOnly)}
          isLibraryOpen={activeSection === 'library'}
          isSearchOpen={searchOpen}
          isQuickCreateOpen={quickCreateOpen}
          onNavigate={handleNavigate}
          onOpenSearch={() => {
            setSearchInitialQuery('');
            setSearchOpen(true);
          }}
          onOpenQuickCreate={() => setQuickCreateOpen(true)}
          onOpenLibrary={() => handleNavigate('library')}
        />
      )}

      {/* Global Modals */}
      <MobileQuickCreateModal
        open={quickCreateOpen}
        onClose={() => setQuickCreateOpen(false)}
        onCreateFolder={() =>
          setFolderModalState({ open: true, mode: 'create', parentId: null, targetFolder: null })
        }
        onCreateNote={() => handleCreateNote()}
      />

      <GlobalSearchModal
        open={searchOpen}
        initialQuery={searchInitialQuery}
        notes={workspace.notes}
        folders={workspace.folders}
        reminders={workspace.reminders}
        onClose={() => setSearchOpen(false)}
        onOpenNote={handleOpenNote}
        onSelectFolder={handleSelectFolder}
        onOpenReminders={() => handleNavigate('reminders')}
        onCreateNote={() => handleCreateNote()}
        onCreateFolder={() =>
          setFolderModalState({ open: true, mode: 'create', parentId: null, targetFolder: null })
        }
      />

      <FolderModal
        open={folderModalState.open}
        mode={folderModalState.mode}
        folders={workspace.folders}
        initialParentId={folderModalState.parentId}
        targetFolder={folderModalState.targetFolder}
        onClose={() => setFolderModalState((prev) => ({ ...prev, open: false }))}
        onSubmit={handleFolderModalSubmit}
      />

      <MoveNoteModal
        note={movingNote}
        folders={workspace.folders}
        onClose={() => setMovingNote(null)}
        onMove={handleMoveNote}
      />

      <ReminderModal
        open={reminderModalState.open}
        notes={workspace.notes}
        initialNoteId={reminderModalState.initialNoteId}
        editingReminder={reminderModalState.editingReminder}
        onClose={() => setReminderModalState((prev) => ({ ...prev, open: false }))}
        onSave={handleSaveReminder}
      />

      <SyncBootstrapModal
        open={bootstrapPrompt.open}
        isBusy={syncRunStatus === 'syncing'}
        localSummary={bootstrapPrompt.localSummary}
        remoteSummary={bootstrapPrompt.remoteSummary}
        onDownloadLocalBackupFirst={() => {
          void handleExportJson();
        }}
        onSelectChoice={handleSelectBootstrapChoice}
        onCancel={() => {
          setBootstrapPrompt({ open: false, remoteSummary: null, localSummary: null });
          setSyncRunStatus('idle');
        }}
      />

      <SyncConflictModal
        open={conflictModalOpen}
        conflicts={syncConflicts}
        isBusy={syncRunStatus === 'syncing' || isResolvingConflict}
        errorMessage={conflictResolutionError}
        onResolve={handleResolveConflict}
        onClose={() => {
          setConflictResolutionError(null);
          setConflictModalOpen(false);
        }}
      />

      <AndroidFirefoxHandoffModal
        open={handoffModalOpen}
        email={syncProfile?.email}
        pendingChangesCount={syncStatusSummary.pendingChangesCount}
        isChecking={handoffChecking}
        onCheckSyncStatus={() => reloadSharedStateFromDisk({ manualCheck: true })}
        onClose={() => setHandoffModalOpen(false)}
      />

      {isHandoffTabMode && (
        <DriveAuthHandoffOverlay
          syncStatus={syncStatusSummary}
          isAuthenticating={handoffAuthenticating}
          completedInfo={handoffCompletedInfo}
          onAuthenticateAndSync={() =>
            syncProfileRef.current ? handleReconnectGoogleDrive() : handleConnectGoogleDrive()
          }
          onReturnToPwa={() => {
            try {
              const clean = new URL(window.location.href);
              clean.searchParams.delete(HANDOFF_QUERY_PARAM);
              window.history.replaceState(null, '', clean.toString());
            } catch {
              // Ignore
            }
            window.close();
            return Boolean(window.closed);
          }}
          onOpenAppInTab={() => {
            try {
              const clean = new URL(window.location.href);
              clean.searchParams.delete(HANDOFF_QUERY_PARAM);
              window.history.replaceState(null, '', clean.toString());
            } catch {
              // Ignore
            }
            setHandoffCompletedInfo(null);
            setIsHandoffTabMode(false);
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        destructive={confirmState?.destructive}
        onConfirm={() => confirmState?.onConfirm()}
        onCancel={() => setConfirmState(null)}
      />

      {/* Quiet Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 sm:right-6 z-[80] max-w-[calc(100vw-2rem)] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-medium text-[var(--text-primary)] shadow-[var(--shadow-popover)] bottom-[calc(122px+env(safe-area-inset-bottom))] lg:bottom-6"
        >
          {toastMessage}
        </div>
      )}

      <OfflineIndicator hasEditorToolbar={activeSection === 'editor' && mobileEditorEditing} />
    </div>
  );
}
