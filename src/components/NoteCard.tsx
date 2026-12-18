import React, { useEffect, useState } from 'react';
import {
  Folder as FolderIcon,
  FolderInput,
  LayoutGrid,
  List as ListIcon,
  Rows3,
  Star,
  Trash2,
} from 'lucide-react';
import { getFolderColorOption, getFolderIconClass } from '../config/folderColors';
import { normalizeMobileViewMode } from '../config/preferencesDefaults';
import { getImageObjectUrl, subscribeImageStoreUpdates } from '../services/imageStore';
import type { Folder, MobileNoteViewMode, Note } from '../types/models';
import { getCoverImageStyle } from '../utils/coverUtils';
import {
  extractSafeNoteSummary,
  formatRelativeTurkish,
  getFolderPath,
} from '../utils/formatters';

interface NoteItemProps {
  note: Note;
  folders: Folder[];
  showCover?: boolean;
  onOpen: (noteId: string) => void;
  onToggleFavorite: (noteId: string) => void;
  onRequestDelete?: (note: Note) => void;
  onRequestMove?: (note: Note) => void;
}

const CARD_MAX_VISIBLE_TAGS = 3;
const ROW_MAX_VISIBLE_TAGS = 4;

export const NoteCard: React.FC<NoteItemProps> = ({
  note,
  folders,
  showCover = true,
  onOpen,
  onToggleFavorite,
  onRequestDelete,
  onRequestMove,
}) => {
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [coverMissing, setCoverMissing] = useState(false);

  useEffect(() => {
    if (!showCover || !note.coverImageId) {
      setCoverUrl(null);
      setCoverMissing(false);
      return;
    }

    const coverId = note.coverImageId;
    let cancelled = false;
    const resolveCover = () => {
      setCoverMissing(false);
      void getImageObjectUrl(coverId).then((url) => {
        if (cancelled) return;
        if (url) {
          setCoverUrl(url);
          setCoverMissing(false);
        } else {
          setCoverUrl(null);
          setCoverMissing(true);
        }
      });
    };

    resolveCover();
    const unsubscribe = subscribeImageStoreUpdates((updatedId) => {
      if (updatedId === coverId) {
        resolveCover();
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [showCover, note.coverImageId]);

  const folderTrail = getFolderPath(note.folderId, folders);
  const currentFolder = folderTrail.length > 0 ? folderTrail[folderTrail.length - 1] : null;
  const folderLabel = currentFolder ? currentFolder.name : 'Genel';
  const folderColorOption = getFolderColorOption(currentFolder?.color);
  const folderIconClass = getFolderIconClass(currentFolder?.color);
  const folderTextClass = folderColorOption?.textClass ?? 'text-[var(--text-secondary)]';

  const summary = extractSafeNoteSummary(note, 130);
  const hasEmbeddedImage = /<img\b|atlas-image-block/i.test(note.contentHtml || '');
  const visibleTags = note.tags.slice(0, CARD_MAX_VISIBLE_TAGS);
  const extraTagCount = note.tags.length - visibleTags.length;
  const hasActions = Boolean(onRequestMove || onRequestDelete);
  const hasVisibleCover = Boolean(showCover && note.coverImageId);

  return (
    <article
      onClick={() => onOpen(note.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(note.id);
        }
      }}
      className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-colors hover:border-[var(--border-strong)] cursor-pointer text-left ${
        hasVisibleCover ? 'p-0' : 'px-5 pt-4.5 pb-3.5'
      }`}
    >
      {hasVisibleCover && (
        <div className="relative h-36 sm:h-40 w-full overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] shrink-0">
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={`${note.title || 'Sayfa'} kapağı`}
              draggable={false}
              style={getCoverImageStyle({
                positionX: note.coverPositionX,
                positionY: note.coverPositionY,
                scale: note.coverScale,
              })}
              className="h-full w-full select-none transition-transform duration-200"
            />
          ) : coverMissing ? (
            <div className="flex h-full w-full items-center justify-center px-4 text-center text-xs text-[var(--text-muted)]">
              Kapak görseli bulunamadı
            </div>
          ) : (
            <div className="h-full w-full animate-pulse bg-[var(--bg-subtle)]" />
          )}
        </div>
      )}

      <div className={`flex flex-1 flex-col justify-between min-w-0 ${hasVisibleCover ? 'px-5 pt-4 pb-3.5' : ''}`}>
        <div className="min-w-0">
          {/* İlk satır: Not başlığı */}
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-sans text-[1.02rem] font-semibold tracking-[0.005em] leading-snug text-[var(--text-primary)] line-clamp-2 break-words group-hover:text-[var(--accent-text)] transition-colors">
              {note.title || 'Başlıksız Sayfa'}
            </h3>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(note.id);
              }}
              aria-label={note.isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
              className={`flex h-8 w-8 shrink-0 -mt-1 -mr-1 items-center justify-center rounded-lg transition-colors ${
                note.isFavorite
                  ? 'text-[var(--status-warning)]'
                  : 'text-[var(--text-muted)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <Star className={`h-4 w-4 ${note.isFavorite ? 'fill-current' : ''}`} />
            </button>
          </div>

          {/* İkinci satır: Yalnızca Mod B (Kapaklar gizli) seçiliyken özet göster */}
          {!showCover &&
            (summary ? (
              <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--text-secondary)] line-clamp-2">
                {summary}
              </p>
            ) : (
              <p className="mt-2 text-[13px] italic leading-relaxed text-[var(--text-muted)]">
                {hasEmbeddedImage ? 'Görsel içerik.' : 'Henüz içerik bulunmuyor.'}
              </p>
            ))}

          {/* Klasör bilgisi */}
          <div className={`${showCover ? 'mt-3' : 'mt-4'} min-w-0`}>
            <span
              title={folderLabel}
              className={`inline-flex items-center gap-1.5 min-w-0 max-w-full text-[12px] font-medium ${folderTextClass}`}
            >
              <FolderIcon className={`h-3.5 w-3.5 shrink-0 ${folderIconClass}`} />
              <span className="truncate">{folderLabel}</span>
            </span>
          </div>

          {/* Etiketler (her zaman klasör bilgisinin altında, ayrı bir satırda) */}
          {visibleTags.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 min-w-0">
              {visibleTags.map((tag) => (
                <span
                  key={tag}
                  title={`#${tag}`}
                  className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/80 px-2 py-0.5 text-[11px] font-medium leading-tight text-[var(--text-secondary)] max-w-[116px] min-w-0"
                >
                  <span className="truncate">#{tag}</span>
                </span>
              ))}
              {extraTagCount > 0 && (
                <span className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 px-1.5 py-0.5 text-[11px] font-medium leading-tight tabular-nums text-[var(--text-muted)] shrink-0">
                  +{extraTagCount}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Alt bilgi ve sabit işlem alanı */}
        <div className="mt-3.5 pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 min-h-[38px]">
          <span className="tabular-nums text-[11.5px] leading-none text-[var(--text-muted)] whitespace-nowrap">
            {formatRelativeTurkish(note.updatedAt)}
          </span>

          {hasActions && (
            <div className="flex items-center gap-0.5 shrink-0 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-within:opacity-100 transition-opacity">
              {onRequestMove && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRequestMove(note);
                  }}
                  title="Klasöre taşı"
                  aria-label="Klasöre taşı"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <FolderInput className="h-3.5 w-3.5" />
                </button>
              )}
              {onRequestDelete && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRequestDelete(note);
                  }}
                  title="Notu sil"
                  aria-label="Notu sil"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
};

export const NoteRow: React.FC<NoteItemProps> = ({
  note,
  folders,
  onOpen,
  onToggleFavorite,
  onRequestDelete,
  onRequestMove,
}) => {
  const folderTrail = getFolderPath(note.folderId, folders);
  const currentFolder = folderTrail.length > 0 ? folderTrail[folderTrail.length - 1] : null;
  const folderPathText =
    folderTrail.length > 0 ? folderTrail.map((f) => f.name).join(' / ') : 'Genel';
  const folderColorOption = getFolderColorOption(currentFolder?.color);
  const folderIconClass = getFolderIconClass(currentFolder?.color);
  const folderTextClass = folderColorOption?.textClass ?? 'text-[var(--text-secondary)]';

  const summary = extractSafeNoteSummary(note, 160);
  const hasEmbeddedImage = /<img\b|atlas-image-block/i.test(note.contentHtml || '');
  const visibleTags = note.tags.slice(0, ROW_MAX_VISIBLE_TAGS);
  const extraTagCount = note.tags.length - visibleTags.length;

  return (
    <div
      onClick={() => onOpen(note.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(note.id);
        }
      }}
      className="group flex items-start sm:items-center justify-between gap-2.5 sm:gap-4 px-4 py-3.5 border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-subtle)]/55 transition-colors cursor-pointer"
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        {/* İlk satır: Not başlığı */}
        <h3 className="font-sans text-[15px] font-semibold tracking-[0.005em] leading-snug text-[var(--text-primary)] truncate group-hover:text-[var(--accent-text)] transition-colors">
          {note.title || 'Başlıksız Sayfa'}
        </h3>

        {/* İkinci satır: Kısa metin özeti veya boş içerik görünümü */}
        {summary ? (
          <p className="text-[13px] leading-snug text-[var(--text-secondary)] truncate">
            {summary}
          </p>
        ) : (
          <p className="text-[12.5px] italic leading-snug text-[var(--text-muted)] truncate">
            {hasEmbeddedImage ? 'Görsel içerik.' : 'Henüz içerik bulunmuyor.'}
          </p>
        )}

        {/* Üçüncü satır: Klasör bilgisi */}
        <div className="pt-0.5 min-w-0">
          <span
            title={folderPathText}
            className={`inline-flex items-center gap-1.5 min-w-0 max-w-full text-[12px] font-medium ${folderTextClass}`}
          >
            <FolderIcon className={`h-3.5 w-3.5 shrink-0 ${folderIconClass}`} />
            <span className="truncate">{folderPathText}</span>
          </span>
        </div>

        {/* Dördüncü satır: Etiketler (her zaman klasör bilgisinin altında) */}
        {visibleTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {visibleTags.map((tag) => (
              <span
                key={tag}
                title={`#${tag}`}
                className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/80 px-2 py-0.5 text-[11px] font-medium leading-tight text-[var(--text-secondary)] max-w-[130px] min-w-0"
              >
                <span className="truncate">#{tag}</span>
              </span>
            ))}
            {extraTagCount > 0 && (
              <span className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 px-1.5 py-0.5 text-[11px] font-medium leading-tight tabular-nums text-[var(--text-muted)] shrink-0">
                +{extraTagCount}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0 pt-0.5 sm:pt-0">
        <span className="tabular-nums text-xs text-[var(--text-muted)] whitespace-nowrap hidden sm:inline mr-0.5">
          {formatRelativeTurkish(note.updatedAt)}
        </span>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(note.id);
          }}
          aria-label={note.isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
          className={`flex h-7 w-7 sm:h-9 sm:w-9 items-center justify-center rounded-md sm:rounded-lg transition-colors ${
            note.isFavorite
              ? 'text-[var(--status-warning)]'
              : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          <Star className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${note.isFavorite ? 'fill-current' : ''}`} />
        </button>

        {onRequestMove && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRequestMove(note);
            }}
            title="Klasöre taşı"
            aria-label="Klasöre taşı"
            className="flex h-7 w-7 sm:h-9 sm:w-9 items-center justify-center rounded-md sm:rounded-lg text-[var(--text-muted)] opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-visible:opacity-100 hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-opacity"
          >
            <FolderInput className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </button>
        )}

        {onRequestDelete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRequestDelete(note);
            }}
            title="Notu sil"
            aria-label="Notu sil"
            className="flex h-7 w-7 sm:h-9 sm:w-9 items-center justify-center rounded-md sm:rounded-lg text-[var(--text-muted)] opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-visible:opacity-100 hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger)] transition-opacity"
          >
            <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </button>
        )}
      </div>
    </div>
  );
};

export const NoteGridCard: React.FC<NoteItemProps> = ({
  note,
  folders,
  showCover = true,
  onOpen,
  onToggleFavorite,
  onRequestDelete,
  onRequestMove,
}) => {
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [coverMissing, setCoverMissing] = useState(false);

  useEffect(() => {
    if (!showCover || !note.coverImageId) {
      setCoverUrl(null);
      setCoverMissing(false);
      return;
    }

    const coverId = note.coverImageId;
    let cancelled = false;
    const resolveCover = () => {
      setCoverMissing(false);
      void getImageObjectUrl(coverId).then((url) => {
        if (cancelled) return;
        if (url) {
          setCoverUrl(url);
          setCoverMissing(false);
        } else {
          setCoverUrl(null);
          setCoverMissing(true);
        }
      });
    };

    resolveCover();
    const unsubscribe = subscribeImageStoreUpdates((updatedId) => {
      if (updatedId === coverId) {
        resolveCover();
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [showCover, note.coverImageId]);

  const folderTrail = getFolderPath(note.folderId, folders);
  const currentFolder = folderTrail.length > 0 ? folderTrail[folderTrail.length - 1] : null;
  const folderLabel = currentFolder ? currentFolder.name : 'Genel';
  const folderColorOption = getFolderColorOption(currentFolder?.color);
  const folderIconClass = getFolderIconClass(currentFolder?.color);
  const folderTextClass = folderColorOption?.textClass ?? 'text-[var(--text-secondary)]';

  const summary = extractSafeNoteSummary(note, 90);
  const hasVisibleCover = Boolean(showCover && note.coverImageId);
  const firstTag = note.tags[0];
  const extraTagCount = note.tags.length > 1 ? note.tags.length - 1 : 0;

  return (
    <article
      onClick={() => onOpen(note.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(note.id);
        }
      }}
      className="group relative flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-left transition-colors active:bg-[var(--bg-subtle)]/40 hover:border-[var(--border-strong)] cursor-pointer"
    >
      {hasVisibleCover && (
        <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] shrink-0">
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={`${note.title || 'Sayfa'} kapağı`}
              draggable={false}
              style={getCoverImageStyle({
                positionX: note.coverPositionX,
                positionY: note.coverPositionY,
                scale: note.coverScale,
              })}
              className="h-full w-full select-none"
            />
          ) : coverMissing ? (
            <div className="flex h-full w-full items-center justify-center px-2 text-center text-[11px] text-[var(--text-muted)]">
              Görsel yok
            </div>
          ) : (
            <div className="h-full w-full animate-pulse bg-[var(--bg-subtle)]" />
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(note.id);
            }}
            aria-label={note.isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
            className={`absolute top-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-full backdrop-blur-sm transition-colors ${
              note.isFavorite
                ? 'bg-[var(--bg-surface)]/85 text-[var(--status-warning)]'
                : 'bg-[var(--bg-surface)]/75 text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Star className={`h-3.5 w-3.5 ${note.isFavorite ? 'fill-current' : ''}`} />
          </button>
        </div>
      )}

      <div className={`flex flex-1 flex-col justify-between min-w-0 p-3 ${hasVisibleCover ? 'pt-2.5' : 'pt-3'}`}>
        <div className="min-w-0 space-y-1.5">
          <div className="flex items-start justify-between gap-1.5">
            <h3 className="font-sans text-[13.5px] font-semibold leading-snug text-[var(--text-primary)] line-clamp-2 break-words min-w-0">
              {note.title || 'Başlıksız Sayfa'}
            </h3>

            {!hasVisibleCover && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(note.id);
                }}
                aria-label={note.isFavorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                className={`flex h-7 w-7 shrink-0 -mt-1 -mr-1 items-center justify-center rounded-lg transition-colors ${
                  note.isFavorite
                    ? 'text-[var(--status-warning)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Star className={`h-3.5 w-3.5 ${note.isFavorite ? 'fill-current' : ''}`} />
              </button>
            )}
          </div>

          {!hasVisibleCover && (
            <p
              className={`text-[11.5px] leading-relaxed line-clamp-2 ${
                summary ? 'text-[var(--text-secondary)]' : 'italic text-[var(--text-muted)]'
              }`}
            >
              {summary || 'Henüz içerik yok.'}
            </p>
          )}

          <div className="flex items-center gap-1 min-w-0 pt-0.5">
            <FolderIcon className={`h-3 w-3 shrink-0 ${folderIconClass}`} />
            <span className={`truncate text-[11px] font-medium ${folderTextClass}`}>
              {folderLabel}
            </span>
          </div>

          {firstTag && (
            <div className="flex items-center gap-1 min-w-0">
              <span
                title={`#${firstTag}`}
                className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/75 px-1.5 py-0.5 text-[10px] font-medium leading-none text-[var(--text-secondary)] max-w-[92px] min-w-0"
              >
                <span className="truncate">#{firstTag}</span>
              </span>
              {extraTagCount > 0 && (
                <span className="text-[10px] tabular-nums text-[var(--text-muted)] shrink-0">
                  +{extraTagCount}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="mt-2.5 pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-1 min-w-0">
          <span className="tabular-nums text-[10.5px] text-[var(--text-muted)] truncate">
            {formatRelativeTurkish(note.updatedAt)}
          </span>

          {(onRequestMove || onRequestDelete) && (
            <div className="flex items-center gap-0.5 shrink-0">
              {onRequestMove && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRequestMove(note);
                  }}
                  title="Klasöre taşı"
                  aria-label="Klasöre taşı"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                >
                  <FolderInput className="h-3 w-3" />
                </button>
              )}
              {onRequestDelete && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRequestDelete(note);
                  }}
                  title="Notu sil"
                  aria-label="Notu sil"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger)]"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
};

interface MobileNotesCollectionProps {
  notes: Note[];
  folders: Folder[];
  mobileViewMode?: MobileNoteViewMode;
  showCover?: boolean;
  onOpenNote: (noteId: string) => void;
  onToggleFavorite: (noteId: string) => void;
  onRequestDeleteNote?: (note: Note) => void;
  onRequestMoveNote?: (note: Note) => void;
}

export const MobileNotesCollection: React.FC<MobileNotesCollectionProps> = ({
  notes,
  folders,
  mobileViewMode,
  showCover = true,
  onOpenNote,
  onToggleFavorite,
  onRequestDeleteNote,
  onRequestMoveNote,
}) => {
  const mode = normalizeMobileViewMode(mobileViewMode);

  if (mode === 'list') {
    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        {notes.map((note) => (
          <NoteRow
            key={note.id}
            note={note}
            folders={folders}
            showCover={false}
            onOpen={onOpenNote}
            onToggleFavorite={onToggleFavorite}
            onRequestDelete={onRequestDeleteNote}
            onRequestMove={onRequestMoveNote}
          />
        ))}
      </div>
    );
  }

  if (mode === 'card') {
    return (
      <div className="grid grid-cols-1 gap-3.5">
        {notes.map((note) => (
          <NoteCard
            key={note.id}
            note={note}
            folders={folders}
            showCover={showCover}
            onOpen={onOpenNote}
            onToggleFavorite={onToggleFavorite}
            onRequestDelete={onRequestDeleteNote}
            onRequestMove={onRequestMoveNote}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3">
      {notes.map((note) => (
        <NoteGridCard
          key={note.id}
          note={note}
          folders={folders}
          showCover={showCover}
          onOpen={onOpenNote}
          onToggleFavorite={onToggleFavorite}
          onRequestDelete={onRequestDeleteNote}
          onRequestMove={onRequestMoveNote}
        />
      ))}
    </div>
  );
};

interface MobileViewModeSwitcherProps {
  value?: MobileNoteViewMode;
  onChange: (mode: MobileNoteViewMode) => void;
}

export const MobileViewModeSwitcher: React.FC<MobileViewModeSwitcherProps> = ({
  value,
  onChange,
}) => {
  const mode = normalizeMobileViewMode(value);
  return (
    <div
      role="group"
      aria-label="Mobil görünüm biçimi"
      className="flex lg:hidden items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
    >
      <button
        type="button"
        onClick={() => onChange('grid')}
        aria-pressed={mode === 'grid'}
        title="Izgara görünümü"
        aria-label="Izgara görünümü"
        className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
          mode === 'grid'
            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
        }`}
      >
        <LayoutGrid className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onChange('card')}
        aria-pressed={mode === 'card'}
        title="Kart akışı görünümü"
        aria-label="Kart akışı görünümü"
        className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
          mode === 'card'
            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
        }`}
      >
        <Rows3 className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onChange('list')}
        aria-pressed={mode === 'list'}
        title="Kompakt liste görünümü"
        aria-label="Kompakt liste görünümü"
        className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
          mode === 'list'
            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
        }`}
      >
        <ListIcon className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
