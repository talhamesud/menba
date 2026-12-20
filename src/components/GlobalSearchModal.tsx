import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, FileText, Folder as FolderIcon, FolderPlus, Plus, Search, X } from 'lucide-react';
import { getFolderIconClass, type FolderColorId } from '../config/folderColors';
import type { Folder, Note, Reminder } from '../types/models';
import { formatRelativeTurkish, getFolderPath } from '../utils/formatters';
import { matchesTurkishQuery } from '../utils/searchHighlight';

interface GlobalSearchModalProps {
  open: boolean;
  initialQuery?: string;
  notes: Note[];
  folders: Folder[];
  reminders: Reminder[];
  onClose: () => void;
  onOpenNote: (noteId: string, searchQuery?: string) => void;
  onSelectFolder: (folderId: string) => void;
  onOpenReminders: () => void;
  onCreateNote: () => void;
  onCreateFolder: () => void;
}

type SearchResultItem =
  | { type: 'note'; id: string; title: string; subtitle: string; meta: string; noteId: string }
  | {
      type: 'folder';
      id: string;
      title: string;
      subtitle: string;
      folderId: string;
      folderColor?: FolderColorId;
    }
  | { type: 'reminder'; id: string; title: string; subtitle: string };

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  open,
  initialQuery = '',
  notes,
  folders,
  reminders,
  onClose,
  onOpenNote,
  onSelectFolder,
  onOpenReminders,
  onCreateNote,
  onCreateFolder,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery(initialQuery);
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open, initialQuery]);

  const results = useMemo<SearchResultItem[]>(() => {
    const q = query.trim();
    const items: SearchResultItem[] = [];

    const matchingNotes = notes
      .filter((note) => {
        if (!q) return true;
        return (
          matchesTurkishQuery(note.title, q) ||
          matchesTurkishQuery(note.plainText, q) ||
          note.tags.some((t) => matchesTurkishQuery(t, q))
        );
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, q ? 8 : 5);

    for (const note of matchingNotes) {
      const trail = getFolderPath(note.folderId, folders)
        .map((f) => f.name)
        .join(' / ');
      const tagText = note.tags.length > 0 ? ` · ${note.tags.map((t) => `#${t}`).join(' ')}` : '';
      items.push({
        type: 'note',
        id: `note-${note.id}`,
        title: note.title || 'Başlıksız Sayfa',
        subtitle: `${trail || 'Genel'}${tagText}`,
        meta: formatRelativeTurkish(note.updatedAt),
        noteId: note.id,
      });
    }

    if (q) {
      const matchingFolders = folders
        .filter((f) => matchesTurkishQuery(f.name, q))
        .slice(0, 4);

      for (const folder of matchingFolders) {
        const trail = getFolderPath(folder.id, folders)
          .map((f) => f.name)
          .join(' / ');
        items.push({
          type: 'folder',
          id: `folder-${folder.id}`,
          title: folder.name,
          subtitle: trail,
          folderId: folder.id,
          folderColor: folder.color,
        });
      }

      const matchingReminders = reminders
        .filter(
          (r) =>
            matchesTurkishQuery(r.title, q) || matchesTurkishQuery(r.description, q),
        )
        .slice(0, 3);

      for (const rem of matchingReminders) {
        items.push({
          type: 'reminder',
          id: `rem-${rem.id}`,
          title: rem.title,
          subtitle: `Hatırlatma · ${rem.dueDate} ${rem.dueTime}`,
        });
      }
    }

    return items;
  }, [query, notes, folders, reminders]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const executeResult = (item: SearchResultItem) => {
    if (item.type === 'note') {
      const trimmed = query.trim();
      onOpenNote(item.noteId, trimmed || undefined);
    } else if (item.type === 'folder') {
      onSelectFolder(item.folderId);
    } else {
      onOpenReminders();
    }
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (results.length > 0 ? (prev + 1) % results.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          results.length > 0 ? (prev - 1 + results.length) % results.length : 0,
        );
      } else if (e.key === 'Enter' && results[selectedIndex]) {
        e.preventDefault();
        executeResult(results[selectedIndex]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, results, selectedIndex, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-black/45 px-4 pt-[10vh] sm:pt-[14vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Hızlı arama"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-popover)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3.5">
          <Search className="h-4.5 w-4.5 text-[var(--text-muted)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Not başlığı, içerik, klasör veya etiket ara…"
            aria-label="Genel arama"
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Temizle"
              className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <kbd className="hidden sm:inline font-mono-tabular text-[11px] text-[var(--text-muted)] px-1.5 py-0.5 rounded border border-[var(--border-subtle)]">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div className="max-h-[55vh] overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-sm text-[var(--text-secondary)]">
                “{query}” için eşleşen sonuç bulunamadı.
              </p>
            </div>
          ) : (
            <ul role="listbox" className="space-y-0.5">
              {results.map((item, idx) => {
                const isSelected = idx === selectedIndex;
                return (
                  <li key={item.id} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => executeResult(item)}
                      className={`w-full flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors ${
                        isSelected
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {item.type === 'note' && (
                          <FileText className="h-4 w-4 shrink-0 opacity-75" />
                        )}
                        {item.type === 'folder' && (
                          <FolderIcon
                            className={`h-4 w-4 shrink-0 ${getFolderIconClass(item.folderColor)}`}
                          />
                        )}
                        {item.type === 'reminder' && (
                          <Bell className="h-4 w-4 shrink-0 opacity-75" />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{item.title}</p>
                          <p className="text-xs text-[var(--text-muted)] truncate">
                            {item.subtitle}
                          </p>
                        </div>
                      </div>
                      {item.type === 'note' && (
                        <span className="tabular-nums text-[11.5px] text-[var(--text-muted)] shrink-0">
                          {item.meta}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Quick Actions Footer */}
        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onCreateNote();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Yeni Sayfa</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onCreateFolder();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>Yeni Klasör</span>
            </button>
          </div>
          <span className="hidden sm:inline text-[var(--text-muted)]">
            ↑↓ gezin · Enter aç
          </span>
        </div>
      </div>
    </div>
  );
};
