import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { FolderColorId } from '../config/folderColors';
import type { Folder } from '../types/models';
import { getDescendantFolderIds, getFolderPath } from '../utils/formatters';
import { FolderColorPicker } from './FolderColorPicker';

interface FolderModalProps {
  open: boolean;
  mode: 'create' | 'rename';
  folders: Folder[];
  initialParentId?: string | null;
  targetFolder?: Folder | null;
  onClose: () => void;
  onSubmit: (name: string, parentId: string | null, color?: FolderColorId) => void;
}

export const FolderModal: React.FC<FolderModalProps> = ({
  open,
  mode,
  folders,
  initialParentId = null,
  targetFolder = null,
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState<string | null>(initialParentId);
  const [color, setColor] = useState<FolderColorId | undefined>(undefined);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (mode === 'rename' && targetFolder) {
      setName(targetFolder.name);
      setParentId(targetFolder.parentId);
      setColor(targetFolder.color);
    } else {
      setName('');
      setParentId(initialParentId);
      setColor(undefined);
    }
    setError('');
  }, [open, mode, targetFolder, initialParentId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const forbiddenParentIds = useMemo(() => {
    if (mode !== 'rename' || !targetFolder) return new Set<string>();
    return new Set(getDescendantFolderIds(targetFolder.id, folders));
  }, [mode, targetFolder, folders]);

  const availableParents = useMemo(() => {
    return folders
      .filter((f) => !forbiddenParentIds.has(f.id))
      .map((f) => ({
        folder: f,
        label: getFolderPath(f.id, folders)
          .map((p) => p.name)
          .join(' / '),
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'tr'));
  }, [folders, forbiddenParentIds]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Lütfen bir klasör adı girin.');
      return;
    }
    onSubmit(trimmed, parentId, color);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="folder-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 shadow-[var(--shadow-popover)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 id="folder-modal-title" className="font-display text-lg font-semibold text-[var(--text-primary)]">
            {mode === 'create' ? 'Yeni Klasör' : 'Klasörü Düzenle'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="folder-name-input"
              className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5"
            >
              Klasör Adı
            </label>
            <input
              id="folder-name-input"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder="Örn. Araştırma Notları"
              className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            {error && <p className="mt-1.5 text-xs text-[var(--status-danger)]">{error}</p>}
          </div>

          <div>
            <label
              htmlFor="folder-parent-select"
              className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5"
            >
              Üst Klasör
            </label>
            <select
              id="folder-parent-select"
              value={parentId ?? ''}
              onChange={(e) => setParentId(e.target.value || null)}
              className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
            >
              <option value="">Ana Dizin (Kütüphanem)</option>
              {availableParents.map(({ folder, label }) => (
                <option key={folder.id} value={folder.id}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <FolderColorPicker value={color} onChange={setColor} />

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-lg text-sm font-medium text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-4 py-2 rounded-lg text-sm font-medium bg-[var(--accent-primary)] text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors"
            >
              {mode === 'create' ? 'Oluştur' : 'Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
