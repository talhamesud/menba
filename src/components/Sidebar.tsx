import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Bell,
  Check,
  Cloud,
  CloudOff,
  FileText,
  FolderPlus,
  Home,
  Moon,
  PanelLeftClose,
  Plus,
  RefreshCw,
  Settings,
  Star,
  Sun,
  Tag,
  X,
} from 'lucide-react';
import type { FolderColorId } from '../config/folderColors';
import type { Folder, NavSection, Note, SyncStatusSummary, ThemeMode } from '../types/models';
import { formatRelativeTurkish } from '../utils/formatters';
import { BrandLogo } from './BrandLogo';
import { FolderTree } from './FolderTree';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  activeSection: NavSection;
  activeFolderId: string | null;
  folders: Folder[];
  notes: Note[];
  pendingRemindersCount: number;
  expandedFolderIds: string[];
  quickAccessFolderIds: string[];
  theme: ThemeMode;
  mobileOpen: boolean;
  syncStatus: SyncStatusSummary;
  onSyncButtonClick: () => void;
  onCloseMobile: () => void;
  onCollapseDesktop: () => void;
  onNavigate: (section: NavSection) => void;
  onSelectFolder: (folderId: string, options?: { toggleIfSelected?: boolean }) => void;
  onToggleFolderExpand: (folderId: string) => void;
  onToggleQuickAccess: (folderId: string) => void;
  onChangeFolderColor: (folderId: string, color?: FolderColorId) => void;
  onCreateFolder: (parentId: string | null) => void;
  onRenameFolder: (folder: Folder) => void;
  onDeleteFolder: (folder: Folder) => void;
  onReorderFolders: (updates: Array<{ id: string; order: number }>) => void;
  onToggleTheme: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  activeFolderId,
  folders,
  notes,
  pendingRemindersCount,
  expandedFolderIds,
  quickAccessFolderIds,
  theme,
  mobileOpen,
  syncStatus,
  onSyncButtonClick,
  onCloseMobile,
  onCollapseDesktop,
  onNavigate,
  onSelectFolder,
  onToggleFolderExpand,
  onToggleQuickAccess,
  onChangeFolderColor,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onReorderFolders,
  onToggleTheme,
}) => {
  const [reorderMode, setReorderMode] = useState(false);
  const [draftOrderMap, setDraftOrderMap] = useState<Record<string, number>>({});

  const canReorder = useMemo(() => {
    const counts = new Map<string | null, number>();
    for (const f of folders) {
      const key = f.parentId ?? null;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if ((counts.get(key) ?? 0) >= 2) return true;
    }
    return false;
  }, [folders]);

  const enterReorderMode = () => {
    const byParent = new Map<string | null, Folder[]>();
    for (const folder of folders) {
      const key = folder.parentId ?? null;
      const list = byParent.get(key) ?? [];
      list.push(folder);
      byParent.set(key, list);
    }
    const map: Record<string, number> = {};
    for (const list of byParent.values()) {
      list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'tr'));
      list.forEach((f, idx) => {
        map[f.id] = idx;
      });
    }
    setDraftOrderMap(map);
    setReorderMode(true);
  };

  const handleReorderSiblings = (_parentId: string | null, orderedIds: string[]) => {
    setDraftOrderMap((prev) => {
      const next = { ...prev };
      orderedIds.forEach((id, idx) => {
        next[id] = idx;
      });
      return next;
    });
  };

  const saveReorderMode = () => {
    const updates: Array<{ id: string; order: number }> = [];
    for (const folder of folders) {
      if (!Object.prototype.hasOwnProperty.call(draftOrderMap, folder.id)) continue;
      const nextOrder = draftOrderMap[folder.id];
      if (nextOrder !== folder.order) {
        updates.push({ id: folder.id, order: nextOrder });
      }
    }
    if (updates.length > 0) {
      onReorderFolders(updates);
    }
    setReorderMode(false);
    setDraftOrderMap({});
  };

  const cancelReorderMode = () => {
    setReorderMode(false);
    setDraftOrderMap({});
  };

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'dashboard', label: 'Ana Sayfa', icon: Home },
    { id: 'all-notes', label: 'Tüm Notlar', icon: FileText, count: notes.length },
    {
      id: 'favorites',
      label: 'Favoriler',
      icon: Star,
      count: notes.filter((n) => n.isFavorite).length,
    },
    {
      id: 'reminders',
      label: 'Hatırlatmalar',
      icon: Bell,
      count: pendingRemindersCount,
    },
    { id: 'tags', label: 'Etiketler', icon: Tag },
  ];

  const renderSidebarContent = (includeFolders: boolean) => (
    <div className="flex h-full flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] select-none">
      {/* Brand Header */}
      <div className="flex h-14 items-center justify-between px-4 border-b border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={() => {
            onNavigate('dashboard');
            onCloseMobile();
          }}
          className="flex items-center rounded-lg py-1 focus-visible:outline-2"
        >
          <BrandLogo />
        </button>

        <button
          type="button"
          onClick={onCollapseDesktop}
          title="Kenar çubuğunu daralt"
          aria-label="Kenar çubuğunu daralt"
          className="hidden lg:flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Menüyü kapat"
          className="flex lg:hidden h-10 w-10 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Scrollable Nav (Desktop includes Kütüphanem folder tree; Mobile drawer keeps general navigation only) */}
      <div className="flex-1 overflow-y-auto px-3 py-3.5 space-y-6">
        <nav aria-label="Ana gezinme" className="space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  onCloseMobile();
                }}
                className={`flex w-full min-h-[38px] items-center justify-between rounded-lg px-3 py-2 text-[13.5px] transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] font-medium'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="h-4 w-4 shrink-0 opacity-85" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="tabular-nums text-[11.5px] text-[var(--text-muted)]">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {includeFolders && (
          <div>
            <div className="mb-1.5 flex items-center justify-between px-3">
              <span className="text-[12px] font-semibold text-[var(--text-muted)]">
                Kütüphanem
              </span>
              <div className="flex items-center gap-0.5">
                {reorderMode ? (
                  <>
                    <button
                      type="button"
                      onClick={cancelReorderMode}
                      title="İptal"
                      aria-label="Klasör sıralamasını iptal et"
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={saveReorderMode}
                      title="Sıralamayı Kaydet"
                      aria-label="Klasör sıralamasını kaydet"
                      className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--accent-soft)] text-[var(--accent-text)] hover:opacity-90 transition-colors"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                  </>
                ) : (
                  <>
                    {canReorder && (
                      <button
                        type="button"
                        onClick={enterReorderMode}
                        title="Sıralamayı Değiştir"
                        aria-label="Klasör sıralamasını değiştir"
                        className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        <ArrowUpDown className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onCreateFolder(null)}
                      title="Yeni klasör oluştur"
                      aria-label="Yeni klasör oluştur"
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {reorderMode && (
              <p className="mx-1 mb-1.5 rounded-lg bg-[var(--accent-soft)]/55 px-2.5 py-1.5 text-[11px] leading-snug text-[var(--accent-text)]">
                Tutamaçtan sürükleyip kaydedin.
              </p>
            )}

            {folders.length === 0 ? (
              <div className="px-3 py-3 text-xs text-[var(--text-muted)]">
                Henüz klasör yok.
              </div>
            ) : (
              <FolderTree
                activeSection={activeSection}
                activeFolderId={activeFolderId}
                folders={folders}
                notes={notes}
                expandedFolderIds={expandedFolderIds}
                quickAccessFolderIds={quickAccessFolderIds}
                variant="sidebar"
                idPrefix="sidebar"
                reorderMode={reorderMode}
                draftOrderMap={reorderMode ? draftOrderMap : undefined}
                onReorderSiblings={handleReorderSiblings}
                onSelectFolder={onSelectFolder}
                onToggleFolderExpand={onToggleFolderExpand}
                onToggleQuickAccess={onToggleQuickAccess}
                onChangeFolderColor={onChangeFolderColor}
                onCreateFolder={onCreateFolder}
                onRenameFolder={onRenameFolder}
                onDeleteFolder={onDeleteFolder}
                onAfterSelectFolder={onCloseMobile}
              />
            )}

            {!reorderMode && (
              <button
                type="button"
                onClick={() => onCreateFolder(null)}
                className="mt-2 flex w-full min-h-[36px] items-center gap-2 rounded-lg px-3 py-1.5 text-[13px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              >
                <FolderPlus className="h-3.5 w-3.5 shrink-0" />
                <span>Yeni Klasör</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bottom Utility Area */}
      <div className="border-t border-[var(--border-subtle)] p-3 space-y-1.5">
        <button
          type="button"
          onClick={() => {
            onSyncButtonClick();
            onCloseMobile();
          }}
          className="flex w-full min-h-[36px] items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
        >
          <span className="flex items-center gap-2 min-w-0">
            {syncStatus.runStatus === 'syncing' ? (
              <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent-text)]" />
            ) : syncStatus.conflictsCount > 0 ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger)]" />
            ) : !syncStatus.isOnline ? (
              <CloudOff className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]" />
            ) : (
              <Cloud
                className={`h-3.5 w-3.5 shrink-0 ${
                  syncStatus.connectionState === 'connected'
                    ? 'text-[var(--accent-text)]'
                    : 'text-[var(--text-muted)]'
                }`}
              />
            )}
            <span className="truncate">
              {syncStatus.connectionState === 'disconnected'
                ? 'Drive Eşitleme'
                : syncStatus.runStatus === 'syncing'
                  ? 'Eşitleniyor…'
                  : syncStatus.conflictsCount > 0
                    ? `Çakışma (${syncStatus.conflictsCount})`
                    : syncStatus.connectionState === 'reauth_needed'
                      ? 'Oturumu Yenile'
                      : !syncStatus.isOnline
                        ? 'Çevrimdışı'
                        : syncStatus.lastSyncAt
                          ? `Eşitlendi · ${formatRelativeTurkish(syncStatus.lastSyncAt)}`
                          : 'Drive Bağlı'}
            </span>
          </span>
          {syncStatus.pendingChangesCount > 0 && syncStatus.connectionState !== 'disconnected' && (
            <span className="tabular-nums text-[11px] font-semibold text-[var(--accent-text)] shrink-0">
              {syncStatus.pendingChangesCount}
            </span>
          )}
        </button>

        <PWAInstallButton variant="sidebar" />
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onNavigate('settings');
              onCloseMobile();
            }}
            className={`flex flex-1 min-h-[38px] items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
              activeSection === 'settings'
                ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Settings className="h-4 w-4 shrink-0" />
            <span>Ayarlar</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'light' ? 'Koyu temaya geç' : 'Açık temaya geç'}
            aria-label={theme === 'light' ? 'Koyu temaya geç' : 'Açık temaya geç'}
            className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[252px] shrink-0 h-screen sticky top-0">
        {renderSidebarContent(true)}
      </aside>

      {/* Mobile Slide-Over General Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            aria-label="Genel gezinme menüsü"
            className="relative z-10 w-[280px] max-w-[85vw] h-full shadow-2xl"
          >
            {renderSidebarContent(false)}
          </aside>
        </div>
      )}
    </>
  );
};
