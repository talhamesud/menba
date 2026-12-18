import React, { useMemo, useState } from 'react';
import { LayoutGrid, List as ListIcon, Search, Tag, Trash2 } from 'lucide-react';
import type { Folder, MobileNoteViewMode, Note, ViewMode } from '../types/models';
import {
  MobileNotesCollection,
  MobileViewModeSwitcher,
  NoteCard,
  NoteRow,
} from './NoteCard';

interface TagsViewProps {
  notes: Note[];
  folders: Folder[];
  viewMode: ViewMode;
  mobileViewMode?: MobileNoteViewMode;
  showNoteCardCovers?: boolean;
  onChangeViewMode: (mode: ViewMode) => void;
  onChangeMobileViewMode?: (mode: MobileNoteViewMode) => void;
  onOpenNote: (noteId: string) => void;
  onToggleFavorite: (noteId: string) => void;
  onRequestDeleteNote: (note: Note) => void;
  onRequestMoveNote: (note: Note) => void;
  onRequestDeleteTagGlobally: (tag: string) => void;
}

export const TagsView: React.FC<TagsViewProps> = ({
  notes,
  folders,
  viewMode,
  mobileViewMode,
  showNoteCardCovers = true,
  onChangeViewMode,
  onChangeMobileViewMode,
  onOpenNote,
  onToggleFavorite,
  onRequestDeleteNote,
  onRequestMoveNote,
  onRequestDeleteTagGlobally,
}) => {
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [tagQuery, setTagQuery] = useState('');

  const tagStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const note of notes) {
      for (const tag of note.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'tr'));
  }, [notes]);

  const visibleTags = useMemo(() => {
    const q = tagQuery.trim().toLowerCase();
    if (!q) return tagStats;
    return tagStats.filter((t) => t.name.includes(q));
  }, [tagStats, tagQuery]);

  const activeTag =
    selectedTag && tagStats.some((t) => t.name === selectedTag)
      ? selectedTag
      : visibleTags[0]?.name ?? null;

  const matchingNotes = useMemo(() => {
    if (!activeTag) return [];
    return notes
      .filter((n) => n.tags.includes(activeTag))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [notes, activeTag]);

  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 sm:px-8 py-7 sm:py-9 space-y-6">
      <div>
        <h2 className="font-display text-2xl sm:text-[1.85rem] font-semibold tracking-tight text-[var(--text-primary)]">
          Etiketler
        </h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Farklı klasörlerdeki ilgili notları ortak temalar üzerinden keşfedin.
        </p>
      </div>

      {tagStats.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-12 text-center">
          <Tag className="h-6 w-6 mx-auto text-[var(--text-muted)] mb-2.5" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            Henüz etiket oluşturulmamış
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Herhangi bir notu açıp üst bilgi alanından etiket ekleyebilirsiniz.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-7 items-start">
          {/* Tag Index Sidebar */}
          <div className="min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                value={tagQuery}
                onChange={(e) => setTagQuery(e.target.value)}
                placeholder="Etiket ara…"
                aria-label="Etiket ara"
                className="w-full h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-8.5 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>

            <div className="space-y-0.5 max-h-[420px] overflow-y-auto overflow-x-hidden pr-2 atlas-scroll-gutter">
              {visibleTags.map((tag) => {
                const isActive = activeTag === tag.name;
                return (
                  <button
                    key={tag.name}
                    type="button"
                    onClick={() => setSelectedTag(tag.name)}
                    className={`flex w-full min-h-[38px] items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[13px] transition-colors ${
                      isActive
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] font-medium'
                    }`}
                  >
                    <span className="truncate min-w-0">#{tag.name}</span>
                    <span className="tabular-nums text-xs text-[var(--text-muted)] shrink-0">
                      {tag.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Matching Notes */}
          <div className="space-y-4 min-w-0">
            {activeTag && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                    #{activeTag}
                  </h3>
                  <span className="tabular-nums text-xs text-[var(--text-muted)]">
                    {matchingNotes.length} not
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onRequestDeleteTagGlobally(activeTag)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Etiketi Kaldır</span>
                  </button>

                  {onChangeMobileViewMode && (
                    <MobileViewModeSwitcher
                      value={mobileViewMode}
                      onChange={onChangeMobileViewMode}
                    />
                  )}

                  <div
                    className={`${onChangeMobileViewMode ? 'hidden lg:flex' : 'flex'} items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5`}
                  >
                    <button
                      type="button"
                      onClick={() => onChangeViewMode('cards')}
                      aria-pressed={viewMode === 'cards'}
                      className={`flex h-7 items-center rounded-md px-2 text-xs ${
                        viewMode === 'cards'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeViewMode('list')}
                      aria-pressed={viewMode === 'list'}
                      className={`flex h-7 items-center rounded-md px-2 text-xs ${
                        viewMode === 'list'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      <ListIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="lg:hidden">
              <MobileNotesCollection
                notes={matchingNotes}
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
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {matchingNotes.map((note) => (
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
                  {matchingNotes.map((note) => (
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
          </div>
        </div>
      )}
    </div>
  );
};
