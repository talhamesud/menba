import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Check, FileText, FolderOpen, FolderPlus, X } from 'lucide-react';
import type { FolderColorId } from '../config/folderColors';
import type { Folder, NavSection, Note } from '../types/models';
import { FolderTree } from './FolderTree';

interface LibraryViewProps {
  activeSection: NavSection;
  activeFolderId: string | null;
  folders: Folder[];
  notes: Note[];
  expandedFolderIds: string[];
  quickAccessFolderIds: string[];
  onSelectFolder: (folderId: string, options?: { toggleIfSelected?: boolean }) => void;
  onToggleFolderExpand: (folderId: string) => void;
  onToggleQuickAccess: (folderId: string) => void;
  onChangeFolderColor: (folderId: string, color?: FolderColorId) => void;
  onCreateFolder: (parentId: string | null) => void;
  onRenameFolder: (folder: Folder) => void;
  onDeleteFolder: (folder: Folder) => void;
  onReorderFolders: (updates: Array<{ id: string; order: number }>) => void;
}

function buildInitialDraftOrderMap(folders: Folder[]): Record<string, number> {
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
  return map;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  activeSection,
  activeFolderId,
  folders,
  notes,
  expandedFolderIds,
  quickAccessFolderIds,
  onSelectFolder,
  onToggleFolderExpand,
  onToggleQuickAccess,
  onChangeFolderColor,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onReorderFolders,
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
    setDraftOrderMap(buildInitialDraftOrderMap(folders));
    setReorderMode(true);
  };

  const cancelReorderMode = () => {
    setReorderMode(false);
    setDraftOrderMap({});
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

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl sm:text-[1.75rem] font-semibold tracking-tight text-[var(--text-primary)]">
            Kütüphanem
          </h2>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Klasör hiyerarşini yönet, alt klasörler oluştur ve notlarına hızla ulaş.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {reorderMode ? (
            <>
              <button
                type="button"
                onClick={cancelReorderMode}
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap"
              >
                <X className="h-4 w-4 shrink-0" />
                <span>İptal</span>
              </button>
              <button
                type="button"
                onClick={saveReorderMode}
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-[13px] font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
              >
                <Check className="h-4 w-4 shrink-0" />
                <span>Kaydet</span>
              </button>
            </>
          ) : (
            <>
              {canReorder && (
                <button
                  type="button"
                  onClick={enterReorderMode}
                  className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap"
                >
                  <ArrowUpDown className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                  <span>Sıralamayı Değiştir</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onCreateFolder(null)}
                className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-[13px] font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
              >
                <FolderPlus className="h-4 w-4 shrink-0" />
                <span>Yeni Klasör</span>
              </button>
            </>
          )}
        </div>
      </div>

      {reorderMode && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--accent-soft)]/50 px-3.5 py-2.5 text-xs leading-relaxed text-[var(--accent-text)]">
          Aynı seviyedeki klasörleri solundaki dört noktalı tutamaçtan sürükleyerek sıralayın.
          Alt klasörler yalnızca kendi klasörleri içinde sıralanır.
        </div>
      )}

      {folders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-muted)]">
            <FolderOpen className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-base font-semibold text-[var(--text-primary)]">
            Henüz klasör oluşturulmadı
          </h3>
          <p className="mt-1 text-sm text-[var(--text-muted)] max-w-sm mx-auto">
            Notlarını konulara ayırmak ve düzenli bir arşiv kurmak için ilk klasörünü oluştur.
          </p>
          <button
            type="button"
            onClick={() => onCreateFolder(null)}
            className="mt-5 inline-flex items-center gap-1.5 min-h-[40px] rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-[13px] font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            <FolderPlus className="h-4 w-4" />
            <span>İlk Klasörü Oluştur</span>
          </button>
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 sm:p-3 shadow-[var(--shadow-subtle)]">
            <FolderTree
              activeSection={activeSection}
              activeFolderId={activeFolderId}
              folders={folders}
              notes={notes}
              expandedFolderIds={expandedFolderIds}
              quickAccessFolderIds={quickAccessFolderIds}
              variant="page"
              idPrefix="library"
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
            />

            {!reorderMode && (
              <div className="hidden lg:block mt-2 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => onCreateFolder(null)}
                  className="flex w-full min-h-[42px] items-center gap-2 rounded-lg px-3 py-2 text-[13.5px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                >
                  <FolderPlus className="h-4 w-4 shrink-0" />
                  <span>Yeni Klasör Oluştur</span>
                </button>
              </div>
            )}
          </div>

          {/* Mobile-only compact dynamic workspace stats (replaces redundant bottom New Folder button) */}
          <div
            aria-label="Kütüphane istatistikleri"
            className="lg:hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5 shadow-[var(--shadow-subtle)]"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)]">
                  <FileText className="h-4 w-4" />
                </span>
                <span className="text-[13.5px] font-medium text-[var(--text-secondary)]">
                  Toplam Sayfa Sayısı
                </span>
              </div>
              <span className="text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
                {notes.length}
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
