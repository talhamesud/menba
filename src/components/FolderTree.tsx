import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  MoreHorizontal,
  Palette,
  Pencil,
  Pin,
  PinOff,
  Trash2,
} from 'lucide-react';
import { getFolderIconClass, type FolderColorId } from '../config/folderColors';
import type { Folder, NavSection, Note } from '../types/models';
import { getDescendantFolderIds } from '../utils/formatters';
import { FolderColorPicker } from './FolderColorPicker';

interface FolderTreeProps {
  activeSection: NavSection;
  activeFolderId: string | null;
  folders: Folder[];
  notes: Note[];
  expandedFolderIds: string[];
  quickAccessFolderIds: string[];
  variant?: 'sidebar' | 'page';
  idPrefix?: string;
  onSelectFolder: (folderId: string, options?: { toggleIfSelected?: boolean }) => void;
  onToggleFolderExpand: (folderId: string) => void;
  onToggleQuickAccess: (folderId: string) => void;
  onChangeFolderColor: (folderId: string, color?: FolderColorId) => void;
  onCreateFolder: (parentId: string | null) => void;
  onRenameFolder: (folder: Folder) => void;
  onDeleteFolder: (folder: Folder) => void;
  onAfterSelectFolder?: () => void;
}

export const FolderTree: React.FC<FolderTreeProps> = ({
  activeSection,
  activeFolderId,
  folders,
  notes,
  expandedFolderIds,
  quickAccessFolderIds,
  variant = 'sidebar',
  idPrefix = 'folder-tree',
  onSelectFolder,
  onToggleFolderExpand,
  onToggleQuickAccess,
  onChangeFolderColor,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onAfterSelectFolder,
}) => {
  const [openMenuFolderId, setOpenMenuFolderId] = useState<string | null>(null);
  const [colorPickerOpen, setColorPickerOpen] = useState(false);

  const isPage = variant === 'page';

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

  const renderBranch = (parentId: string | null, depth = 0): React.ReactNode => {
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
            className={`group flex items-center gap-1 rounded-lg transition-colors ${
              isPage ? 'pr-2 py-0.5' : 'pr-1.5'
            } ${
              isActive
                ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
            style={{ paddingLeft: `${8 + depth * (isPage ? 16 : 14)}px` }}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (hasChildren) onToggleFolderExpand(folder.id);
              }}
              aria-label={isExpanded ? 'Klasörü daralt' : 'Klasörü genişlet'}
              className={`flex shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] ${
                isPage ? 'h-9 w-7' : 'h-7 w-6'
              } ${hasChildren ? 'visible' : 'invisible'}`}
            >
              {isExpanded ? (
                <ChevronDown className={isPage ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
              ) : (
                <ChevronRight className={isPage ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectFolder(folder.id, { toggleIfSelected: !isPage });
                if (!(isActive && hasChildren)) {
                  onAfterSelectFolder?.();
                }
              }}
              className={`flex flex-1 min-w-0 items-center text-left ${
                isPage ? 'min-h-[44px] gap-2.5 py-2 text-[14.5px]' : 'min-h-[36px] gap-2 py-1.5 text-[13.5px]'
              }`}
            >
              {isActive || isExpanded ? (
                <FolderOpen className={`${isPage ? 'h-[18px] w-[18px]' : 'h-4 w-4'} shrink-0 ${folderIconClass}`} />
              ) : (
                <FolderIcon className={`${isPage ? 'h-[18px] w-[18px]' : 'h-4 w-4'} shrink-0 ${folderIconClass}`} />
              )}
              <span className="truncate font-medium">{folder.name}</span>
            </button>

            <span
              className={`tabular-nums text-[var(--text-muted)] px-1.5 ${
                isPage
                  ? 'text-[12px] shrink-0'
                  : `text-[11.5px] ${isMenuOpen ? 'hidden' : 'lg:group-hover:hidden'}`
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
              className={`shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ${
                isPage ? 'h-9 w-9 flex' : 'h-7 w-7'
              } ${
                isPage
                  ? ''
                  : isMenuOpen
                    ? 'flex'
                    : 'flex lg:hidden lg:group-hover:flex lg:focus-visible:flex'
              }`}
            >
              <MoreHorizontal className={isPage ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
            </button>
          </div>

          {isMenuOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={closeMenu} />
              <div
                role="menu"
                className={`absolute right-2 z-40 w-56 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-popover)] ${
                  isPage ? 'top-11' : 'top-9'
                }`}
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
                      labelId={`${idPrefix}-folder-color-${folder.id}`}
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

          {hasChildren && isExpanded && (
            <div className="mt-0.5">{renderBranch(folder.id, depth + 1)}</div>
          )}
        </div>
      );
    });
  };

  return <div className={isPage ? 'space-y-1' : 'space-y-0.5'}>{renderBranch(null, 0)}</div>;
};
