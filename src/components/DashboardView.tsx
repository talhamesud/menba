import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronRight,
  Folder as FolderIcon,
  Pencil,
  Plus,
  Search,
  Star,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { getFolderColorOption, getFolderIconClass } from '../config/folderColors';
import { normalizeDashboardRecentCount } from '../config/preferencesDefaults';
import type { Folder, MobileNoteViewMode, NavSection, Note, Reminder } from '../types/models';
import {
  extractSafeNoteSummary,
  formatTodayHeading,
  getDescendantFolderIds,
} from '../utils/formatters';
import { DashboardCalendarWidget } from './DashboardCalendarWidget';
import { MobileNotesCollection, NoteCard } from './NoteCard';

interface DashboardViewProps {
  notes: Note[];
  folders: Folder[];
  reminders: Reminder[];
  dashboardHeading?: string;
  quickAccessFolderIds?: string[];
  showNoteCardCovers?: boolean;
  mobileViewMode?: MobileNoteViewMode;
  dashboardRecentCount?: number;
  onChangeDashboardHeading: (heading: string) => void;
  onOpenNote: (noteId: string) => void;
  onCreateNote: (folderId?: string | null) => void;
  onCreateFolder: (parentId: string | null) => void;
  onSelectFolder: (folderId: string) => void;
  onToggleFavorite: (noteId: string) => void;
  onOpenSearch: (initialQuery?: string) => void;
  onNavigate: (section: NavSection) => void;
  onRequestDeleteNote: (note: Note) => void;
  onRequestMoveNote: (note: Note) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  notes,
  folders,
  reminders,
  dashboardHeading,
  quickAccessFolderIds,
  showNoteCardCovers = true,
  mobileViewMode,
  dashboardRecentCount,
  onChangeDashboardHeading,
  onOpenNote,
  onCreateNote,
  onCreateFolder,
  onSelectFolder,
  onToggleFavorite,
  onOpenSearch,
  onNavigate,
  onRequestDeleteNote,
  onRequestMoveNote,
}) => {
  const [quickQuery, setQuickQuery] = useState('');

  const displayedHeading = dashboardHeading?.trim() || APP_CONFIG.heroHeadline;
  const [isEditingHeading, setIsEditingHeading] = useState(false);
  const [headingDraft, setHeadingDraft] = useState(displayedHeading);
  const headingTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const cancelHeadingEditRef = useRef(false);

  useEffect(() => {
    if (!isEditingHeading) {
      setHeadingDraft(displayedHeading);
    }
  }, [displayedHeading, isEditingHeading]);

  const resizeHeadingTextarea = useCallback(() => {
    const el = headingTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  useLayoutEffect(() => {
    if (isEditingHeading) {
      resizeHeadingTextarea();
    }
  }, [isEditingHeading, headingDraft, resizeHeadingTextarea]);

  useEffect(() => {
    if (!isEditingHeading) return;
    const el = headingTextareaRef.current;
    if (el) {
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }
    window.addEventListener('resize', resizeHeadingTextarea);
    return () => window.removeEventListener('resize', resizeHeadingTextarea);
  }, [isEditingHeading, resizeHeadingTextarea]);

  const startEditingHeading = () => {
    cancelHeadingEditRef.current = false;
    setHeadingDraft(displayedHeading);
    setIsEditingHeading(true);
  };

  const commitHeadingEdit = () => {
    const cleaned = headingDraft.replace(/\r?\n/g, ' ').trim();
    setIsEditingHeading(false);
    onChangeDashboardHeading(cleaned);
  };

  const cancelHeadingEdit = () => {
    cancelHeadingEditRef.current = true;
    setHeadingDraft(displayedHeading);
    setIsEditingHeading(false);
  };

  const recentLimit = normalizeDashboardRecentCount(dashboardRecentCount);

  const recentNotes = useMemo(() => {
    return [...notes]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, recentLimit);
  }, [notes, recentLimit]);

  const favoriteNotes = useMemo(() => {
    return notes
      .filter((n) => n.isFavorite)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 4);
  }, [notes]);

  const rootCollections = useMemo(() => {
    return folders
      .filter((f) => f.parentId === null)
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'tr'))
      .map((folder) => {
        const descendants = new Set(getDescendantFolderIds(folder.id, folders));
        const subFolders = folders.filter((f) => f.parentId === folder.id);
        const noteCount = notes.filter((n) => n.folderId && descendants.has(n.folderId)).length;
        return { folder, subFolders, noteCount };
      });
  }, [folders, notes]);

  const quickAccessFolders = useMemo(() => {
    const folderMap = new Map(folders.map((f) => [f.id, f]));

    const buildItem = (folder: Folder) => {
      const directCount = notes.filter((n) => n.folderId === folder.id).length;
      const descendants = new Set(getDescendantFolderIds(folder.id, folders));
      const totalCount = notes.filter((n) => n.folderId && descendants.has(n.folderId)).length;
      return { folder, directCount, totalCount };
    };

    if (quickAccessFolderIds !== undefined) {
      return quickAccessFolderIds
        .map((id) => folderMap.get(id))
        .filter((f): f is Folder => Boolean(f))
        .map(buildItem);
    }

    return folders
      .map(buildItem)
      .filter((item) => item.totalCount > 0)
      .sort((a, b) => b.directCount - a.directCount || b.totalCount - a.totalCount)
      .slice(0, 5);
  }, [folders, notes, quickAccessFolderIds]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onOpenSearch(quickQuery.trim());
    setQuickQuery('');
  };

  return (
    <div className="mx-auto w-full max-w-[1160px] px-4 sm:px-8 py-7 sm:py-10 space-y-10">
      {/* Welcoming Hero Workspace Header */}
      <section className="space-y-6">
        <div className="max-w-2xl min-w-0">
          <p className="text-[13px] font-medium text-[var(--text-muted)] capitalize">
            {formatTodayHeading()}
          </p>

          {isEditingHeading ? (
            <div className="mt-1.5">
              <textarea
                ref={headingTextareaRef}
                rows={1}
                value={headingDraft}
                onChange={(e) => setHeadingDraft(e.target.value.replace(/\r?\n/g, ' '))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitHeadingEdit();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    cancelHeadingEdit();
                  }
                }}
                onBlur={() => {
                  if (cancelHeadingEditRef.current) {
                    cancelHeadingEditRef.current = false;
                    return;
                  }
                  commitHeadingEdit();
                }}
                placeholder={APP_CONFIG.heroHeadline}
                aria-label="Ana sayfa karşılama başlığı"
                className="w-full min-w-0 resize-none overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 font-display text-[1.85rem] sm:text-[2.25rem] font-semibold tracking-tight leading-[1.2] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] break-words focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <p className="mt-1.5 text-[11.5px] text-[var(--text-muted)]">
                Enter ile kaydet · Esc ile vazgeç · Boş bırakılırsa varsayılan başlık kullanılır
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={startEditingHeading}
              aria-label="Karşılama başlığını düzenle"
              title="Başlığı düzenle"
              className="group mt-1.5 block max-w-full text-left rounded-lg focus-visible:outline-2"
            >
              <h2
                className="font-display text-[1.85rem] sm:text-[2.25rem] font-semibold tracking-tight leading-[1.2] text-[var(--text-primary)] break-words"
                style={{ textWrap: 'balance' }}
              >
                <span>{displayedHeading}</span>
                <Pencil
                  aria-hidden="true"
                  className="ml-2.5 inline-block h-4 w-4 align-baseline text-[var(--text-muted)] opacity-55 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-visible:opacity-100 transition-opacity"
                />
              </h2>
            </button>
          )}
        </div>

        {/* Inline Search Field */}
        <form onSubmit={handleSearchSubmit} className="relative max-w-2xl">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            placeholder="Not başlığı, içerik veya etiket ara…"
            aria-label="Çalışma alanında ara"
            className="w-full min-h-[46px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-11 pr-24 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] hover:border-[var(--border-strong)] transition-colors"
          />
          <button
            type="submit"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
          >
            Ara
          </button>
        </form>

        {/* Quick Access Folders */}
        {quickAccessFolders.length > 0 && (
          <div className="pt-1">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-muted)]">
                Hızlı Erişim
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {quickAccessFolders.map(({ folder, totalCount }) => {
                const folderIconClass = getFolderIconClass(folder.color);
                return (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => onSelectFolder(folder.id)}
                    className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-[13px] font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]/60 transition-colors whitespace-nowrap"
                  >
                    <FolderIcon className={`h-3.5 w-3.5 shrink-0 ${folderIconClass}`} />
                    <span>{folder.name}</span>
                    <span className="tabular-nums text-[12px] text-[var(--text-muted)]">
                      {totalCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Main Content Grid: Recent & Favorites on Left, Calendar & Collections Sidebar on Right */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-8 xl:gap-9 items-start">
        <div className="space-y-10 min-w-0">
          {/* Son Düzenlenenler */}
          <section aria-labelledby="recent-heading">
            <div className="mb-4 flex items-center justify-between">
              <h3 id="recent-heading" className="font-display text-xl font-semibold text-[var(--text-primary)]">
                Son Düzenlenenler
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('all-notes')}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--accent-text)] hover:underline whitespace-nowrap"
              >
                <span>Tümünü gör</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {recentNotes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center">
                <p className="text-sm text-[var(--text-secondary)]">
                  Henüz bir not oluşturmadınız. İlk sayfanızı açarak kütüphanenizi başlatabilirsiniz.
                </p>
                <button
                  type="button"
                  onClick={() => onCreateNote(null)}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors"
                >
                  <Plus className="h-4 w-4" />
                  <span>İlk Sayfayı Oluştur</span>
                </button>
              </div>
            ) : (
              <>
                <div className="lg:hidden">
                  <MobileNotesCollection
                    notes={recentNotes}
                    folders={folders}
                    mobileViewMode={mobileViewMode}
                    showCover={showNoteCardCovers}
                    onOpenNote={onOpenNote}
                    onToggleFavorite={onToggleFavorite}
                    onRequestDeleteNote={onRequestDeleteNote}
                    onRequestMoveNote={onRequestMoveNote}
                  />
                </div>
                <div className="hidden lg:grid lg:grid-cols-2 gap-4">
                  {recentNotes.map((note) => (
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
              </>
            )}
          </section>

          {/* Favoriler */}
          <section aria-labelledby="favorites-heading">
            <div className="mb-4 flex items-center justify-between">
              <h3 id="favorites-heading" className="font-display text-xl font-semibold text-[var(--text-primary)]">
                Favoriler
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('favorites')}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--accent-text)] hover:underline whitespace-nowrap"
              >
                <span>Tümü</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {favoriteNotes.length === 0 ? (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-6 flex items-center gap-3 text-sm text-[var(--text-secondary)]">
                <Star className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
                <span>Sık başvurduğunuz notları yıldızlayarak burada sabitleyebilirsiniz.</span>
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
                {favoriteNotes.map((note) => {
                  const summary = extractSafeNoteSummary(note, 120);
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => onOpenNote(note.id)}
                      className="w-full flex items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-[var(--bg-subtle)]/55 transition-colors first:rounded-t-xl last:rounded-b-xl"
                    >
                      <div className="min-w-0">
                        <p className="text-[14.5px] font-semibold tracking-[0.005em] text-[var(--text-primary)] truncate">
                          {note.title || 'Başlıksız Sayfa'}
                        </p>
                        <p
                          className={`mt-0.5 text-[12.5px] truncate ${
                            summary
                              ? 'text-[var(--text-secondary)]'
                              : 'italic text-[var(--text-muted)]'
                          }`}
                        >
                          {summary || 'Henüz içerik bulunmuyor.'}
                        </p>
                      </div>
                      <Star className="h-4 w-4 shrink-0 text-[var(--status-warning)] fill-current" />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Compact Monthly Calendar, Collections & Workspace Summary */}
        <aside className="space-y-5 min-w-0">
          <DashboardCalendarWidget notes={notes} />

          {/* Koleksiyonlar (Moved to Right Panel) */}
          <section
            aria-labelledby="collections-heading"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-[var(--border-subtle)]">
              <h3
                id="collections-heading"
                className="font-display text-[15px] font-semibold text-[var(--text-primary)]"
              >
                Koleksiyonlar
              </h3>
              <button
                type="button"
                onClick={() => onCreateFolder(null)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-text)] hover:underline whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Klasör Ekle</span>
              </button>
            </div>

            {rootCollections.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs leading-relaxed text-[var(--text-secondary)]">
                Henüz koleksiyon yok. Notlarınızı düzenlemek için yeni bir klasör oluşturun.
              </div>
            ) : (
              <div className="max-h-[300px] overflow-y-auto divide-y divide-[var(--border-subtle)]">
                {rootCollections.map(({ folder, subFolders, noteCount }) => {
                  const folderColorOption = getFolderColorOption(folder.color);
                  const folderIconClass = getFolderIconClass(folder.color);
                  const iconBoxBgClass = folderColorOption
                    ? folderColorOption.bgClass
                    : 'bg-[var(--bg-subtle)]/75';
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => onSelectFolder(folder.id)}
                      className="group w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/55 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${iconBoxBgClass}`}
                        >
                          <FolderIcon className={`h-3.5 w-3.5 ${folderIconClass}`} />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-semibold text-[var(--text-primary)] truncate group-hover:text-[var(--accent-text)] transition-colors">
                            {folder.name}
                          </p>
                          <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)] truncate">
                            {subFolders.length > 0
                              ? subFolders.map((sf) => sf.name).join(' · ')
                              : 'Doğrudan not koleksiyonu'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <span className="tabular-nums text-[11.5px] font-medium text-[var(--text-muted)]">
                          {noteCount} not
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Quiet Workspace Summary */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-4">
            <p className="text-xs font-semibold text-[var(--text-muted)]">Kütüphane Özeti</p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <div>
                <p className="tabular-nums text-lg font-semibold text-[var(--text-primary)]">
                  {notes.length}
                </p>
                <p className="text-[11.5px] text-[var(--text-muted)]">Not</p>
              </div>
              <div>
                <p className="tabular-nums text-lg font-semibold text-[var(--text-primary)]">
                  {folders.length}
                </p>
                <p className="text-[11.5px] text-[var(--text-muted)]">Klasör</p>
              </div>
              <div>
                <p className="tabular-nums text-lg font-semibold text-[var(--text-primary)]">
                  {reminders.filter((r) => !r.isCompleted).length}
                </p>
                <p className="text-[11.5px] text-[var(--text-muted)]">Hatırlatma</p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
