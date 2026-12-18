import React from 'react';
import { FolderOpen, FolderPlus } from 'lucide-react';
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
}) => {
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

        <button
          type="button"
          onClick={() => onCreateFolder(null)}
          className="inline-flex items-center gap-1.5 min-h-[40px] rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-[13px] font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
        >
          <FolderPlus className="h-4 w-4 shrink-0" />
          <span>Yeni Klasör</span>
        </button>
      </div>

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
            onSelectFolder={onSelectFolder}
            onToggleFolderExpand={onToggleFolderExpand}
            onToggleQuickAccess={onToggleQuickAccess}
            onChangeFolderColor={onChangeFolderColor}
            onCreateFolder={onCreateFolder}
            onRenameFolder={onRenameFolder}
            onDeleteFolder={onDeleteFolder}
          />

          <div className="mt-2 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => onCreateFolder(null)}
              className="flex w-full min-h-[42px] items-center gap-2 rounded-lg px-3 py-2 text-[13.5px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
            >
              <FolderPlus className="h-4 w-4 shrink-0" />
              <span>Yeni Klasör Oluştur</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
