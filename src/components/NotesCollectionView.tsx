import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar as CalendarIcon,
  Check,
  Filter,
  Folder as FolderIcon,
  FolderPlus,
  LayoutGrid,
  List as ListIcon,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { getFolderIconClass } from '../config/folderColors';
import type { Folder, MobileNoteViewMode, Note, SortOrder, ViewMode } from '../types/models';
import {
  formatLocalDateLong,
  getDescendantFolderIds,
} from '../utils/formatters';
import { filterAndSortNotes, toggleTagSelection } from '../utils/noteFilters';
import { MonthlyCalendar } from './MonthlyCalendar';
import {
  MobileNotesCollection,
  MobileViewModeSwitcher,
  NoteCard,
  NoteRow,
} from './NoteCard';

interface NotesCollectionViewProps {
  mode: 'all' | 'favorites' | 'folder';
  folder?: Folder | null;
  folders: Folder[];
  notes: Note[];
  viewMode: ViewMode;
  mobileViewMode?: MobileNoteViewMode;
  showNoteCardCovers?: boolean;
  onChangeViewMode: (mode: ViewMode) => void;
  onChangeMobileViewMode?: (mode: MobileNoteViewMode) => void;
  onOpenNote: (noteId: string) => void;
  onCreateNote: (folderId?: string | null) => void;
  onToggleFavorite: (noteId: string) => void;
  onRequestDeleteNote: (note: Note) => void;
  onRequestMoveNote: (note: Note) => void;
  onSelectFolder: (folderId: string) => void;
  onCreateSubfolder: (parentId: string) => void;
  onRenameFolder: (folder: Folder) => void;
  onDeleteFolder: (folder: Folder) => void;
}

export const NotesCollectionView: React.FC<NotesCollectionViewProps> = ({
  mode,
  folder = null,
  folders,
  notes,
  viewMode,
  mobileViewMode,
  showNoteCardCovers = true,
  onChangeViewMode,
  onChangeMobileViewMode,
  onOpenNote,
  onCreateNote,
  onToggleFavorite,
  onRequestDeleteNote,
  onRequestMoveNote,
  onSelectFolder,
  onCreateSubfolder,
  onRenameFolder,
  onDeleteFolder,
}) => {
  const [filterText, setFilterText] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<SortOrder>('updatedDesc');
  const [tagPanelOpen, setTagPanelOpen] = useState(false);
  const [datePanelOpen, setDatePanelOpen] = useState(false);
  const [tagPanelSearch, setTagPanelSearch] = useState('');
  const tagStripRef = useRef<HTMLDivElement | null>(null);
  const tagSearchInputRef = useRef<HTMLInputElement | null>(null);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) => toggleTagSelection(prev, tag));
  };

  const clearTagFilter = () => {
    setSelectedTags([]);
  };

  useEffect(() => {
    setTagPanelOpen(false);
    setTagPanelSearch('');
    setSelectedTags([]);
    setDatePanelOpen(false);
    setSelectedDateKey(null);
  }, [mode, folder?.id]);

  useEffect(() => {
    if (!datePanelOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setDatePanelOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [datePanelOpen]);

  useEffect(() => {
    if (!tagPanelOpen) {
      setTagPanelSearch('');
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setTagPanelOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const focusTimer = window.setTimeout(() => {
      tagSearchInputRef.current?.focus();
    }, 30);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [tagPanelOpen]);

  useEffect(() => {
    const latestTag = selectedTags[selectedTags.length - 1];
    if (!latestTag || !tagStripRef.current) return;
    const targetBtn = Array.from(
      tagStripRef.current.querySelectorAll<HTMLButtonElement>('button[data-tag]'),
    ).find((btn) => btn.dataset.tag === latestTag);
    targetBtn?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
  }, [selectedTags]);

  const childFolders = useMemo(() => {
    if (mode !== 'folder' || !folder) return [];
    return folders
      .filter((f) => f.parentId === folder.id)
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'tr'))
      .map((sf) => {
        const desc = new Set(getDescendantFolderIds(sf.id, folders));
        const count = notes.filter((n) => n.folderId && desc.has(n.folderId)).length;
        return { folder: sf, count };
      });
  }, [mode, folder, folders, notes]);

  const scopedNotes = useMemo(() => {
    if (mode === 'favorites') {
      return notes.filter((n) => n.isFavorite);
    }
    if (mode === 'folder' && folder) {
      const descendants = new Set(getDescendantFolderIds(folder.id, folders));
      return notes.filter((n) => n.folderId && descendants.has(n.folderId));
    }
    return notes;
  }, [mode, folder, folders, notes]);

  const availableTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const note of scopedNotes) {
      for (const tag of note.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'tr'));
  }, [scopedNotes]);

  const filteredPanelTags = useMemo(() => {
    const q = tagPanelSearch.trim().toLowerCase();
    if (!q) return availableTags;
    return availableTags.filter(([tag]) => tag.toLowerCase().includes(q));
  }, [availableTags, tagPanelSearch]);

  const showDateFilter = mode === 'all' || mode === 'folder';

  const filteredNotes = useMemo(() => {
    return filterAndSortNotes(scopedNotes, {
      selectedDateKey: showDateFilter ? selectedDateKey : null,
      selectedTags,
      filterText,
      sortOrder,
    });
  }, [scopedNotes, showDateFilter, selectedDateKey, selectedTags, filterText, sortOrder]);

  const heading =
    mode === 'favorites'
      ? 'Favoriler'
      : mode === 'folder' && folder
        ? folder.name
        : 'Tüm Notlar';

  const subtitle =
    mode === 'favorites'
      ? 'Sık kullandığınız ve öne çıkardığınız notlar.'
      : mode === 'folder' && folder
        ? 'Bu klasör ve alt klasörlerindeki tüm notlar.'
        : 'Kütüphanenizdeki tüm notlar kronolojik düzende.';

  const activeFolderIconClass =
    mode === 'folder' && folder ? getFolderIconClass(folder.color) : undefined;

  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 sm:px-8 py-7 sm:py-9 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            {mode === 'folder' && folder && (
              <FolderIcon className={`h-5 w-5 shrink-0 ${activeFolderIconClass}`} />
            )}
            <h2 className="font-display text-2xl sm:text-[1.85rem] font-semibold tracking-tight text-[var(--text-primary)]">
              {heading}
            </h2>
            <span className="tabular-nums text-sm font-medium text-[var(--text-muted)]">
              {filteredNotes.length}
            </span>
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === 'folder' && folder && (
            <>
              <button
                type="button"
                onClick={() => onCreateSubfolder(folder.id)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap"
              >
                <FolderPlus className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Alt Klasör</span>
              </button>
              <button
                type="button"
                onClick={() => onRenameFolder(folder)}
                aria-label="Klasörü yeniden adlandır"
                title="Yeniden adlandır"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteFolder(folder)}
                aria-label="Klasörü sil"
                title="Klasörü sil"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onCreateNote(mode === 'folder' && folder ? folder.id : null)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Yeni Sayfa</span>
          </button>
        </div>
      </div>

      {/* Subfolders Grid (Folder View) */}
      {childFolders.length > 0 && (
        <section aria-label="Alt klasörler" className="space-y-2.5">
          <p className="text-xs font-semibold text-[var(--text-muted)]">Alt Klasörler</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {childFolders.map(({ folder: sf, count }) => {
              const subIconClass = getFolderIconClass(sf.color);
              return (
                <button
                  key={sf.id}
                  type="button"
                  onClick={() => onSelectFolder(sf.id)}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left hover:border-[var(--border-strong)] transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <FolderIcon className={`h-4 w-4 shrink-0 ${subIconClass}`} />
                    <span className="text-sm font-medium text-[var(--text-primary)] truncate">
                      {sf.name}
                    </span>
                  </span>
                  <span className="tabular-nums text-xs text-[var(--text-muted)] shrink-0">
                    {count} not
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Filter, Sort & View Mode Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-1">
        <div className="relative w-full md:flex-1 md:max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Bu görünümde filtrele…"
            aria-label="Notları filtrele"
            className="w-full h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-10 pr-8 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
          {filterText && (
            <button
              type="button"
              onClick={() => setFilterText('')}
              aria-label="Aramayı temizle"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="w-full md:w-auto flex flex-wrap items-center justify-between md:justify-end gap-1.5 sm:gap-2">
          {(showDateFilter || availableTags.length > 0 || selectedTags.length > 0) && (
            <div className="relative shrink-0">
              <div
                role="group"
                aria-label="Filtreler"
                className="inline-flex items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
              >
                {showDateFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setTagPanelOpen(false);
                      setDatePanelOpen((prev) => !prev);
                    }}
                    aria-expanded={datePanelOpen}
                    aria-haspopup="dialog"
                    aria-label="Tarihe göre filtrele"
                    title={
                      selectedDateKey
                        ? `Tarih filtresi: ${formatLocalDateLong(selectedDateKey)}`
                        : 'Tarihe göre filtrele'
                    }
                    className={`relative flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                      datePanelOpen || selectedDateKey !== null
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/70 hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <CalendarIcon className="h-3.5 w-3.5" />
                    {selectedDateKey !== null && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]"
                      />
                    )}
                  </button>
                )}

                {(availableTags.length > 0 || selectedTags.length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDatePanelOpen(false);
                      setTagPanelOpen((prev) => !prev);
                    }}
                    aria-expanded={tagPanelOpen}
                    aria-haspopup="dialog"
                    aria-label="Etiketlere göre filtrele"
                    title={
                      selectedTags.length > 0
                        ? `Etiket filtresi (${selectedTags.length}): ${selectedTags.map((t) => `#${t}`).join(', ')}`
                        : 'Etiketlere göre filtrele'
                    }
                    className={`relative flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                      tagPanelOpen || selectedTags.length > 0
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]/70 hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Filter className="h-3.5 w-3.5" />
                    {selectedTags.length > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1 -right-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[var(--accent-primary)] px-0.5 text-[9px] font-semibold leading-none tabular-nums text-[var(--accent-on-primary)]"
                      >
                        {selectedTags.length}
                      </span>
                    )}
                  </button>
                )}
              </div>

              {showDateFilter && datePanelOpen && (
                <>
                  <div
                    className="fixed inset-0 z-50 bg-black/35 md:bg-transparent"
                    onClick={() => setDatePanelOpen(false)}
                    aria-hidden="true"
                  />
                  <div
                    role="dialog"
                    aria-label="Oluşturulma tarihine göre filtrele"
                    className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto md:inset-auto md:right-0 md:top-11 md:w-[320px] md:max-w-[calc(100vw-2rem)] rounded-t-2xl md:rounded-xl border-t md:border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:p-3.5 shadow-[var(--shadow-popover)]"
                  >
                    <MonthlyCalendar
                      notes={scopedNotes}
                      selectedDateKey={selectedDateKey}
                      onSelectDate={(dateKey) => {
                        setSelectedDateKey(dateKey);
                        setDatePanelOpen(false);
                      }}
                      onClearDate={() => {
                        setSelectedDateKey(null);
                        setDatePanelOpen(false);
                      }}
                      onClose={() => setDatePanelOpen(false)}
                      headingId={
                        mode === 'folder' ? 'folder-calendar-heading' : 'all-notes-calendar-heading'
                      }
                    />
                  </div>
                </>
              )}

              {(availableTags.length > 0 || selectedTags.length > 0) && tagPanelOpen && (
                <>
                  <div
                    className="fixed inset-0 z-50 bg-black/35 sm:bg-transparent"
                    onClick={() => setTagPanelOpen(false)}
                    aria-hidden="true"
                  />
                  <div
                    role="dialog"
                    aria-label="Etiket filtreleri"
                    className="fixed inset-x-0 bottom-0 z-50 sm:inset-auto sm:right-0 sm:top-11 sm:w-72 rounded-t-2xl sm:rounded-xl border-t sm:border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-2.5 shadow-[var(--shadow-popover)]"
                  >
                    <div className="mb-2.5 flex items-center justify-between gap-2 px-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          Etiketler
                        </span>
                        <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
                          {selectedTags.length > 0
                            ? `${selectedTags.length} seçili`
                            : availableTags.length}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {selectedTags.length > 0 && (
                          <button
                            type="button"
                            onClick={clearTagFilter}
                            className="rounded-md px-2 py-1 text-[11.5px] font-medium text-[var(--accent-text)] hover:bg-[var(--accent-soft)] transition-colors whitespace-nowrap"
                          >
                            Filtreyi Temizle
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setTagPanelOpen(false)}
                          aria-label="Etiket panelini kapat"
                          title="Kapat"
                          className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="relative mb-2">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                      <input
                        ref={tagSearchInputRef}
                        type="search"
                        value={tagPanelSearch}
                        onChange={(e) => setTagPanelSearch(e.target.value)}
                        placeholder="Etiket ara…"
                        aria-label="Etiket listesinde ara"
                        className="w-full h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-8 pr-7 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                      />
                      {tagPanelSearch && (
                        <button
                          type="button"
                          onClick={() => setTagPanelSearch('')}
                          aria-label="Etiket aramasını temizle"
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>

                    <div className="max-h-[45vh] sm:max-h-[260px] overflow-y-auto space-y-0.5 pr-0.5">
                      {(!tagPanelSearch.trim() ||
                        'tümü'.includes(tagPanelSearch.trim().toLowerCase())) && (
                        <button
                          type="button"
                          onClick={clearTagFilter}
                          aria-pressed={selectedTags.length === 0}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                            selectedTags.length === 0
                              ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] font-medium'
                          }`}
                        >
                          <span className="truncate">Tümü</span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            {selectedTags.length === 0 && <Check className="h-3.5 w-3.5" />}
                            <span className="tabular-nums text-[11.5px] opacity-75">
                              {scopedNotes.length}
                            </span>
                          </span>
                        </button>
                      )}

                      {filteredPanelTags.length === 0 ? (
                        <p className="px-2.5 py-4 text-center text-xs text-[var(--text-muted)]">
                          Eşleşen etiket bulunamadı.
                        </p>
                      ) : (
                        filteredPanelTags.map(([tag, count]) => {
                          const isActive = selectedTags.includes(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              role="checkbox"
                              aria-checked={isActive}
                              onClick={() => toggleTag(tag)}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                                isActive
                                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] font-medium'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span
                                  aria-hidden="true"
                                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
                                    isActive
                                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-on-primary)]'
                                      : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                                  }`}
                                >
                                  {isActive && <Check className="h-3 w-3 stroke-[2.5]" />}
                                </span>
                                <span className="truncate min-w-0">#{tag}</span>
                              </span>
                              <span className="tabular-nums text-[11.5px] opacity-75 shrink-0">
                                {count}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="mt-2 pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 px-0.5">
                      {selectedTags.length > 0 ? (
                        <button
                          type="button"
                          onClick={clearTagFilter}
                          className="rounded-md px-2 py-1 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--accent-soft)] transition-colors"
                        >
                          Filtreyi Temizle
                        </button>
                      ) : (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          Birden fazla etiket seçilebilir
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setTagPanelOpen(false)}
                        className="rounded-md bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        Tamam
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          <select
            aria-label="Sıralama düzeni"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as SortOrder)}
            className="h-[38px] min-w-[96px] flex-1 md:flex-none md:w-auto max-w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 sm:px-3 text-xs font-medium text-[var(--text-primary)] truncate"
          >
            <option value="updatedDesc">Son düzenlenen</option>
            <option value="createdDesc">Oluşturulma tarihi</option>
            <option value="titleAsc">Alfabetik (A–Z)</option>
          </select>

          {onChangeMobileViewMode && (
            <div className="shrink-0">
              <MobileViewModeSwitcher value={mobileViewMode} onChange={onChangeMobileViewMode} />
            </div>
          )}

          <div
            role="group"
            aria-label="Görünüm biçimi"
            className={`${onChangeMobileViewMode ? 'hidden lg:flex' : 'flex'} shrink-0 items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5`}
          >
            <button
              type="button"
              onClick={() => onChangeViewMode('cards')}
              aria-pressed={viewMode === 'cards'}
              title="Kart görünümü"
              className={`flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'cards'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Kart</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('list')}
              aria-pressed={viewMode === 'list'}
              title="Liste görünümü"
              className={`flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ListIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Liste</span>
            </button>
          </div>
        </div>
      </div>

      {/* Mobile-only Horizontal Multi-Tag Filter Strip (removed on desktop where Filter popover is used) */}
      {(availableTags.length > 0 || selectedTags.length > 0) && (
        <div
          ref={tagStripRef}
          aria-label="Etiket filtreleri"
          className="flex md:hidden w-full min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto atlas-no-scrollbar py-0.5"
        >
          <button
            type="button"
            onClick={clearTagFilter}
            aria-pressed={selectedTags.length === 0}
            className={`h-8 shrink-0 rounded-full px-3 text-xs font-medium transition-colors whitespace-nowrap ${
              selectedTags.length === 0
                ? 'bg-[var(--accent-primary)] text-[var(--accent-on-primary)]'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Tümü
          </button>
          {selectedTags.length > 0 && (
            <button
              type="button"
              onClick={clearTagFilter}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] px-3 text-xs font-medium text-[var(--accent-text)] transition-colors whitespace-nowrap"
            >
              <X className="h-3 w-3" />
              <span>Filtreyi Temizle</span>
            </button>
          )}
          {availableTags.map(([tag, count]) => {
            const isSelected = selectedTags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                data-tag={tag}
                aria-pressed={isSelected}
                onClick={() => toggleTag(tag)}
                className={`h-8 shrink-0 rounded-full px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  isSelected
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-on-primary)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                #{tag} <span className="tabular-nums opacity-70 ml-0.5">{count}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Active Date Filter Indicator */}
      {showDateFilter && selectedDateKey && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-[13px] text-[var(--text-secondary)] min-w-0">
            <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
            <span className="font-medium text-[var(--text-primary)] truncate">
              {formatLocalDateLong(selectedDateKey)}
            </span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
            <span className="tabular-nums text-[12px] text-[var(--text-muted)] shrink-0">
              {filteredNotes.length} not
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSelectedDateKey(null)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--accent-soft)] transition-colors whitespace-nowrap"
          >
            <X className="h-3.5 w-3.5" />
            <span>Filtreyi temizle</span>
          </button>
        </div>
      )}

      {/* Active Tag Filter Indicator (Independent from Date & Search filters) */}
      {selectedTags.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[13px] text-[var(--text-secondary)] min-w-0">
            <Filter className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)] mr-0.5" />
            {selectedTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => toggleTag(tag)}
                title={`#${tag} etiketini kaldır`}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--accent-text)] hover:opacity-85 transition-opacity"
              >
                <span>#{tag}</span>
                <X className="h-3 w-3" />
              </button>
            ))}
            <span aria-hidden="true" className="text-[var(--text-muted)] mx-0.5">·</span>
            <span className="tabular-nums text-[12px] text-[var(--text-muted)] shrink-0">
              {filteredNotes.length} not
            </span>
          </div>

          <button
            type="button"
            onClick={clearTagFilter}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--accent-soft)] transition-colors whitespace-nowrap"
          >
            <X className="h-3.5 w-3.5" />
            <span>Filtreyi Temizle</span>
          </button>
        </div>
      )}

      {/* Notes Grid or List */}
      {filteredNotes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-12 text-center">
          {mode === 'favorites' && !filterText && selectedTags.length === 0 ? (
            <>
              <Star className="h-6 w-6 mx-auto text-[var(--text-muted)] mb-2.5" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Henüz favori notunuz yok
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Önemli notların üzerindeki yıldız simgesine tıklayarak onları burada toplayabilirsiniz.
              </p>
            </>
          ) : showDateFilter && selectedDateKey && !filterText && selectedTags.length === 0 ? (
            <>
              <CalendarIcon className="h-6 w-6 mx-auto text-[var(--text-muted)] mb-2.5" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Bu tarihte oluşturulmuş not bulunmuyor.
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {formatLocalDateLong(selectedDateKey)} tarihinde oluşturulmuş sayfa yok.
              </p>
              <button
                type="button"
                onClick={() => setSelectedDateKey(null)}
                className="mt-3 text-xs font-medium text-[var(--accent-text)] hover:underline"
              >
                Filtreyi temizle
              </button>
            </>
          ) : (showDateFilter && selectedDateKey) || filterText || selectedTags.length > 0 ? (
            <>
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Filtreye uyan not bulunamadı
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
                {selectedTags.length > 0 && (
                  <button
                    type="button"
                    onClick={clearTagFilter}
                    className="text-xs font-medium text-[var(--accent-text)] hover:underline"
                  >
                    {selectedDateKey || filterText ? 'Etiket filtresini temizle' : 'Filtreyi Temizle'}
                  </button>
                )}
                {showDateFilter && selectedDateKey && (
                  <button
                    type="button"
                    onClick={() => setSelectedDateKey(null)}
                    className="text-xs font-medium text-[var(--accent-text)] hover:underline"
                  >
                    Tarih filtresini temizle
                  </button>
                )}
                {filterText && (
                  <button
                    type="button"
                    onClick={() => setFilterText('')}
                    className="text-xs font-medium text-[var(--accent-text)] hover:underline"
                  >
                    Aramayı temizle
                  </button>
                )}
                {[
                  Boolean(showDateFilter && selectedDateKey),
                  selectedTags.length > 0,
                  Boolean(filterText),
                ].filter(Boolean).length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterText('');
                      setSelectedTags([]);
                      setSelectedDateKey(null);
                    }}
                    className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
                  >
                    Tüm filtreleri temizle
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Bu alanda henüz not bulunmuyor
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Yeni bir sayfa oluşturarak yazmaya başlayabilirsiniz.
              </p>
              <button
                type="button"
                onClick={() => onCreateNote(mode === 'folder' && folder ? folder.id : null)}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                <Plus className="h-4 w-4" />
                <span>Yeni Sayfa Oluştur</span>
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="lg:hidden">
            <MobileNotesCollection
              notes={filteredNotes}
              folders={folders}
              mobileViewMode={mobileViewMode}
              showCover={showNoteCardCovers}
              onOpenNote={onOpenNote}
              onToggleFavorite={onToggleFavorite}
              onRequestDeleteNote={onRequestDeleteNote}
              onRequestMoveNote={onRequestMoveNote}
            />
          </div>

          <div className="hidden lg:block">
            {viewMode === 'cards' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredNotes.map((note) => (
                  <NoteCard
                    key={note.id}
                    note={note}
                    folders={folders}
                    showCover={showNoteCardCovers}
                    onOpen={onOpenNote}
                    onToggleFavorite={onToggleFavorite}
                    onRequestDelete={onRequestDeleteNote}
                    onRequestMove={onRequestMoveNote}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
                {filteredNotes.map((note) => (
                  <NoteRow
                    key={note.id}
                    note={note}
                    folders={folders}
                    onOpen={onOpenNote}
                    onToggleFavorite={onToggleFavorite}
                    onRequestDelete={onRequestDeleteNote}
                    onRequestMove={onRequestMoveNote}
                  />
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
