import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudOff,
  FileText,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  Home,
  Moon,
  MoreHorizontal,
  Palette,
  PanelLeftClose,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Settings,
  Star,
  Sun,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { getFolderIconClass, type FolderColorId } from '../config/folderColors';
import type { Folder, NavSection, Note, SyncStatusSummary, ThemeMode } from '../types/models';
import { formatRelativeTurkish, getDescendantFolderIds } from '../utils/formatters';
import { BrandLogo } from './BrandLogo';
import { FolderColorPicker } from './FolderColorPicker';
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
  onToggleTheme,
}) => {
  const [openMenuFolderId, setOpenMenuFolderId] = useState<string | null>(null);
  const [colorPickerOpen, setColorPickerOpen] = useState(false);

  const closeMenu = () => {
    setOpenMenuFolderId(null);
    setColorPickerOpen(false);
  };

  const expandedSet = useMemo(() => new Set(expandedFolderIds), [expandedFolderIds]);
  const quickAccessSet = useMemo(() => new Set(quickAccessFolderIds), [quickAccessFolderIds]);

  const folderNoteCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const folder of folders) {
      const descendants = new Set(getDescendantFolderIds(folder.id, folders));
      const count = notes.filter((n) => n.folderId && descendants.has(n.folderId)).length;
      counts.set(folder.id, count);
    }
    return counts;
  }, [folders, notes]);

  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, Folder[]>();
    for (const folder of folders) {
      const key = folder.parentId ?? null;
      const list = map.get(key) ?? [];
      list.push(folder);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'tr'));
    }
    return map;
  }, [folders]);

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

  const renderFolderTree = (parentId: string | null, depth = 0): React.ReactNode => {
    const list = childrenByParent.get(parentId) ?? [];
    if (list.length === 0) return null;

    return list.map((folder) => {
      const children = childrenByParent.get(folder.id) ?? [];
      const hasChildren = children.length > 0;
      const isExpanded = expandedSet.has(folder.id);
      const isActive = activeSection === 'folder' && activeFolderId === folder.id;
      const count = folderNoteCounts.get(folder.id) ?? 0;
      const isMenuOpen = openMenuFolderId === folder.id;
      const isInQuickAccess = quickAccessSet.has(folder.id);
      const folderIconClass = getFolderIconClass(folder.color);

      return (
        <div key={folder.id} className="relative">
          <div
            className={`group flex items-center gap-1 rounded-lg pr-1.5 transition-colors ${
              isActive
                ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
            style={{ paddingLeft: `${8 + depth * 14}px` }}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (hasChildren) onToggleFolderExpand(folder.id);
              }}
              aria-label={isExpanded ? 'Klasörü daralt' : 'Klasörü genişlet'}
              className={`flex h-7 w-6 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] ${
                hasChildren ? 'visible' : 'invisible'
              }`}
            >
              {isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectFolder(folder.id, { toggleIfSelected: true });
                if (!(isActive && hasChildren)) {
                  onCloseMobile();
                }
              }}
              className="flex min-h-[36px] flex-1 min-w-0 items-center gap-2 py-1.5 text-left text-[13.5px]"
            >
              {isActive || isExpanded ? (
                <FolderOpen className={`h-4 w-4 shrink-0 ${folderIconClass}`} />
              ) : (
                <FolderIcon className={`h-4 w-4 shrink-0 ${folderIconClass}`} />
              )}
              <span className="truncate">{folder.name}</span>
            </button>

            <span
              className={`tabular-nums text-[11.5px] text-[var(--text-muted)] px-1 ${
                isMenuOpen ? 'hidden' : 'lg:group-hover:hidden'
              }`}
            >
              {count}
            </span>

            <button
              type="button"
              aria-label={`${folder.name} klasör seçenekleri`}
              onClick={(e) => {
                e.stopPropagation();
                if (isMenuOpen) {
                  closeMenu();
                } else {
                  setOpenMenuFolderId(folder.id);
                  setColorPickerOpen(false);
                }
              }}
              className={`h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ${
                isMenuOpen
                  ? 'flex'
                  : 'flex lg:hidden lg:group-hover:flex lg:focus-visible:flex'
              }`}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </div>

          {isMenuOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={closeMenu} />
              <div
                role="menu"
                className="absolute right-2 top-9 z-40 w-56 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-popover)]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    closeMenu();
                    onCreateFolder(folder.id);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] whitespace-nowrap"
                >
                  <FolderPlus className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  <span>Alt Klasör Ekle</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    closeMenu();
                    onRenameFolder(folder);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] whitespace-nowrap"
                >
                  <Pencil className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  <span>Yeniden Adlandır</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  aria-expanded={colorPickerOpen}
                  onClick={() => setColorPickerOpen((prev) => !prev)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] whitespace-nowrap ${
                    colorPickerOpen ? 'bg-[var(--bg-subtle)]' : ''
                  }`}
                >
                  <Palette className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  <span>Klasör Rengini Değiştir</span>
                </button>
                {colorPickerOpen && (
                  <div className="my-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-2.5">
                    <FolderColorPicker
                      size="sm"
                      value={folder.color}
                      labelId={`sidebar-folder-color-${folder.id}`}
                      onChange={(nextColor) => {
                        onChangeFolderColor(folder.id, nextColor);
                        closeMenu();
                      }}
                    />
                  </div>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    closeMenu();
                    onToggleQuickAccess(folder.id);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] whitespace-nowrap"
                >
                  {isInQuickAccess ? (
                    <>
                      <PinOff className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                      <span>Hızlı Erişim&apos;den Çıkar</span>
                    </>
                  ) : (
                    <>
                      <Pin className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                      <span>Hızlı Erişim&apos;e Ekle</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    closeMenu();
                    onDeleteFolder(folder);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Klasörü Sil</span>
                </button>
              </div>
            </>
          )}

          {hasChildren && isExpanded && <div className="mt-0.5">{renderFolderTree(folder.id, depth + 1)}</div>}
        </div>
      );
    });
  };

  const sidebarContent = (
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

      {/* Scrollable Nav & Folders */}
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

        {/* Kütüphanem */}
        <div>
          <div className="mb-1.5 flex items-center justify-between px-3">
            <span className="text-[12px] font-semibold text-[var(--text-muted)]">
              Kütüphanem
            </span>
            <button
              type="button"
              onClick={() => onCreateFolder(null)}
              title="Yeni klasör oluştur"
              aria-label="Yeni klasör oluştur"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-0.5">
            {folders.length === 0 ? (
              <div className="px-3 py-3 text-xs text-[var(--text-muted)]">
                Henüz klasör yok.
              </div>
            ) : (
              renderFolderTree(null, 0)
            )}
          </div>

          <button
            type="button"
            onClick={() => onCreateFolder(null)}
            className="mt-2 flex w-full min-h-[36px] items-center gap-2 rounded-lg px-3 py-1.5 text-[13px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
          >
            <FolderPlus className="h-3.5 w-3.5 shrink-0" />
            <span>Yeni Klasör</span>
          </button>
        </div>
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
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[280px] max-w-[85vw] h-full shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
};
