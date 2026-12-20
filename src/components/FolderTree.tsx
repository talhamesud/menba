import React, { useMemo, useRef, useState } from 'react';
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

const ROOT_PARENT_KEY = '__root__';

const FourDotHandleIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className={className}>
    <circle cx="5.5" cy="5.5" r="1.45" />
    <circle cx="10.5" cy="5.5" r="1.45" />
    <circle cx="5.5" cy="10.5" r="1.45" />
    <circle cx="10.5" cy="10.5" r="1.45" />
  </svg>
);

interface FolderTreeProps {
  activeSection: NavSection;
  activeFolderId: string | null;
  folders: Folder[];
  notes: Note[];
  expandedFolderIds: string[];
  quickAccessFolderIds: string[];
  variant?: 'sidebar' | 'page';
  idPrefix?: string;
  reorderMode?: boolean;
  draftOrderMap?: Record<string, number>;
  onReorderSiblings?: (parentId: string | null, orderedIds: string[]) => void;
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
  reorderMode = false,
  draftOrderMap,
  onReorderSiblings,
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
  const [dragState, setDragState] = useState<{
    folderId: string;
    parentId: string | null;
    targetFolderId: string | null;
    placement: 'before' | 'after';
  } | null>(null);
  const treeRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    folderId: string;
    parentId: string | null;
    parentKey: string;
    targetFolderId: string | null;
    placement: 'before' | 'after';
  } | null>(null);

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
      list.sort((a, b) => {
        const orderA =
          draftOrderMap && Object.prototype.hasOwnProperty.call(draftOrderMap, a.id)
            ? draftOrderMap[a.id]
            : a.order;
        const orderB =
          draftOrderMap && Object.prototype.hasOwnProperty.call(draftOrderMap, b.id)
            ? draftOrderMap[b.id]
            : b.order;
        return orderA - orderB || a.name.localeCompare(b.name, 'tr');
      });
    }
    return map;
  }, [folders, draftOrderMap]);

  const commitSiblingMove = (
    parentId: string | null,
    draggedId: string,
    targetId: string | null,
    placement: 'before' | 'after',
  ) => {
    if (!onReorderSiblings || !targetId || targetId === draggedId) return;
    const siblings = childrenByParent.get(parentId) ?? [];
    const ids = siblings.map((f) => f.id);
    const fromIdx = ids.indexOf(draggedId);
    const targetIdx = ids.indexOf(targetId);
    if (fromIdx < 0 || targetIdx < 0) return;

    const nextIds = [...ids];
    const [moved] = nextIds.splice(fromIdx, 1);
    let insertIdx = nextIds.indexOf(targetId);
    if (insertIdx < 0) return;
    if (placement === 'after') {
      insertIdx += 1;
    }
    nextIds.splice(insertIdx, 0, moved);

    const unchanged = nextIds.every((id, idx) => id === ids[idx]);
    if (!unchanged) {
      onReorderSiblings(parentId, nextIds);
    }
  };

  const handleMoveByOffset = (folder: Folder, offset: -1 | 1) => {
    if (!onReorderSiblings) return;
    const parentId = folder.parentId ?? null;
    const siblings = childrenByParent.get(parentId) ?? [];
    const ids = siblings.map((f) => f.id);
    const idx = ids.indexOf(folder.id);
    const nextIdx = idx + offset;
    if (idx < 0 || nextIdx < 0 || nextIdx >= ids.length) return;
    const nextIds = [...ids];
    const [moved] = nextIds.splice(idx, 1);
    nextIds.splice(nextIdx, 0, moved);
    onReorderSiblings(parentId, nextIds);
  };

  const handleHandlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    folder: Folder,
  ) => {
    if (!reorderMode || !onReorderSiblings) return;
    const parentId = folder.parentId ?? null;
    const siblings = childrenByParent.get(parentId) ?? [];
    if (siblings.length <= 1) return;

    e.preventDefault();
    e.stopPropagation();
    closeMenu();

    const parentKey = parentId ?? ROOT_PARENT_KEY;
    dragRef.current = {
      pointerId: e.pointerId,
      folderId: folder.id,
      parentId,
      parentKey,
      targetFolderId: folder.id,
      placement: 'before',
    };
    setDragState({
      folderId: folder.id,
      parentId,
      targetFolderId: folder.id,
      placement: 'before',
    });

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore environments where pointer capture is unavailable
    }
  };

  const handleHandlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const active = dragRef.current;
    if (!active || active.pointerId !== e.pointerId || !treeRef.current) return;
    e.preventDefault();

    const rowEls = Array.from(
      treeRef.current.querySelectorAll<HTMLElement>(
        `[data-folder-parent-key="${active.parentKey}"]`,
      ),
    );
    if (rowEls.length === 0) return;

    let bestId = active.folderId;
    let bestPlacement: 'before' | 'after' = 'before';
    let bestDistance = Number.POSITIVE_INFINITY;

    for (const el of rowEls) {
      const rowId = el.dataset.folderRowId;
      if (!rowId) continue;
      const rect = el.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      const distance = Math.abs(e.clientY - midY);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestId = rowId;
        bestPlacement = e.clientY >= midY ? 'after' : 'before';
      }
    }

    if (bestId !== active.targetFolderId || bestPlacement !== active.placement) {
      active.targetFolderId = bestId;
      active.placement = bestPlacement;
      setDragState({
        folderId: active.folderId,
        parentId: active.parentId,
        targetFolderId: bestId,
        placement: bestPlacement,
      });
    }
  };

  const finishPointerDrag = (e: React.PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const active = dragRef.current;
    if (!active || active.pointerId !== e.pointerId) return;
    e.stopPropagation();

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (!cancelled) {
      commitSiblingMove(
        active.parentId,
        active.folderId,
        active.targetFolderId,
        active.placement,
      );
    }

    dragRef.current = null;
    setDragState(null);
  };

  const renderBranch = (parentId: string | null, depth = 0): React.ReactNode => {
    const list = childrenByParent.get(parentId) ?? [];
    if (list.length === 0) return null;
    const parentKey = parentId ?? ROOT_PARENT_KEY;

    return list.map((folder, index) => {
      const children = childrenByParent.get(folder.id) ?? [];
      const hasChildren = children.length > 0;
      const isExpanded = expandedSet.has(folder.id);
      const isActive = !reorderMode && activeSection === 'folder' && activeFolderId === folder.id;
      const count = folderNoteCounts.get(folder.id) ?? 0;
      const isMenuOpen = openMenuFolderId === folder.id;
      const isInQuickAccess = quickAccessSet.has(folder.id);
      const folderIconClass = getFolderIconClass(folder.color);
      const isDraggingThis = dragState?.folderId === folder.id;
      const showDropBefore =
        dragState !== null &&
        dragState.folderId !== folder.id &&
        dragState.parentId === parentId &&
        dragState.targetFolderId === folder.id &&
        dragState.placement === 'before';
      const showDropAfter =
        dragState !== null &&
        dragState.folderId !== folder.id &&
        dragState.parentId === parentId &&
        dragState.targetFolderId === folder.id &&
        dragState.placement === 'after';
      const canReorderSibling = list.length > 1;

      return (
        <div key={folder.id} className="relative">
          {showDropBefore && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-2 right-2 top-0 z-20 h-0.5 rounded-full bg-[var(--accent-primary)]"
              style={{ marginLeft: `${depth * (isPage ? 16 : 14)}px` }}
            />
          )}

          <div
            data-folder-row-id={folder.id}
            data-folder-parent-key={parentKey}
            className={`group flex items-center gap-1 rounded-lg transition-colors ${
              isPage ? 'pr-2 py-0.5' : 'pr-1.5'
            } ${
              isDraggingThis
                ? 'bg-[var(--accent-soft)]/75 ring-1 ring-[var(--accent-primary)] shadow-[var(--shadow-subtle)] opacity-95'
                : isActive
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
            style={{ paddingLeft: `${8 + depth * (isPage ? 16 : 14)}px` }}
          >
            {reorderMode && (
              <button
                type="button"
                aria-label={`${folder.name} klasörünü sürükleyerek sırala (${index + 1}/${list.length})`}
                title={
                  canReorderSibling
                    ? 'Sürükleyerek sırala (veya ↑ / ↓ tuşlarını kullan)'
                    : 'Bu seviyede tek klasör var'
                }
                disabled={!canReorderSibling}
                onPointerDown={(e) => handleHandlePointerDown(e, folder)}
                onPointerMove={handleHandlePointerMove}
                onPointerUp={(e) => finishPointerDrag(e, false)}
                onPointerCancel={(e) => finishPointerDrag(e, true)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    handleMoveByOffset(folder, -1);
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    handleMoveByOffset(folder, 1);
                  }
                }}
                className={`flex shrink-0 items-center justify-center rounded-md touch-none select-none transition-colors ${
                  isPage ? 'h-9 w-8' : 'h-7 w-6'
                } ${
                  canReorderSibling
                    ? 'cursor-grab active:cursor-grabbing text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                    : 'cursor-default text-[var(--text-muted)]/35'
                }`}
              >
                <FourDotHandleIcon className={isPage ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
              </button>
            )}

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
                if (reorderMode) {
                  if (hasChildren) onToggleFolderExpand(folder.id);
                  return;
                }
                onSelectFolder(folder.id, { toggleIfSelected: !isPage });
                if (!(isActive && hasChildren)) {
                  onAfterSelectFolder?.();
                }
              }}
              className={`flex flex-1 min-w-0 items-center text-left ${
                isPage ? 'min-h-[44px] gap-2.5 py-2 text-[14.5px]' : 'min-h-[36px] gap-2 py-1.5 text-[13.5px]'
              } ${reorderMode ? 'cursor-default select-none' : ''}`}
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
                isPage || reorderMode
                  ? 'text-[12px] shrink-0'
                  : `text-[11.5px] ${isMenuOpen ? 'hidden' : 'lg:group-hover:hidden'}`
              }`}
            >
              {count}
            </span>

            {!reorderMode && (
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
            )}
          </div>

          {showDropAfter && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-2 right-2 bottom-0 z-20 h-0.5 rounded-full bg-[var(--accent-primary)]"
              style={{ marginLeft: `${depth * (isPage ? 16 : 14)}px` }}
            />
          )}

          {!reorderMode && isMenuOpen && (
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

  return (
    <div ref={treeRef} className={isPage ? 'space-y-1' : 'space-y-0.5'}>
      {renderBranch(null, 0)}
    </div>
  );
};
