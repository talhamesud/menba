import React, { useEffect, useMemo, useState } from 'react';
import { Folder as FolderIcon, X } from 'lucide-react';
import { DEFAULT_FOLDER_ICON_CLASS, getFolderIconClass } from '../config/folderColors';
import type { Folder, Note } from '../types/models';
import { getFolderPath } from '../utils/formatters';

interface MoveNoteModalProps {
  note: Note | null;
  folders: Folder[];
  onClose: () => void;
  onMove: (noteId: string, targetFolderId: string | null) => void;
}

export const MoveNoteModal: React.FC<MoveNoteModalProps> = ({
  note,
  folders,
  onClose,
  onMove,
}) => {
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(note?.folderId ?? null);

  useEffect(() => {
    if (note) setSelectedFolderId(note.folderId);
  }, [note]);

  useEffect(() => {
    if (!note) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [note, onClose]);

  const folderOptions = useMemo(() => {
    return folders
      .map((f) => ({
        id: f.id,
        color: f.color,
        label: getFolderPath(f.id, folders)
          .map((p) => p.name)
          .join(' / '),
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'tr'));
  }, [folders]);

  if (!note) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="move-note-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-popover)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <h2 id="move-note-title" className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Notu Klasöre Taşı
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs text-[var(--text-secondary)] mb-4 truncate">
          Seçili not: <strong className="text-[var(--text-primary)]">{note.title || 'Başlıksız Sayfa'}</strong>
        </p>

        <div className="max-h-64 overflow-y-auto rounded-xl border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setSelectedFolderId(null)}
            className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-sm transition-colors ${
              selectedFolderId === null
                ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <FolderIcon className={`h-4 w-4 shrink-0 ${DEFAULT_FOLDER_ICON_CLASS}`} />
            <span>Klasörsüz (Genel)</span>
          </button>

          {folderOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSelectedFolderId(opt.id)}
              className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-sm transition-colors ${
                selectedFolderId === opt.id
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                  : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <FolderIcon className={`h-4 w-4 shrink-0 ${getFolderIconClass(opt.color)}`} />
              <span className="truncate">{opt.label}</span>
            </button>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-lg text-sm font-medium text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]"
          >
            Vazgeç
          </button>
          <button
            type="button"
            onClick={() => {
              onMove(note.id, selectedFolderId);
              onClose();
            }}
            className="min-h-[40px] px-4 py-2 rounded-lg text-sm font-medium bg-[var(--accent-primary)] text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)]"
          >
            Taşı
          </button>
        </div>
      </div>
    </div>
  );
};
