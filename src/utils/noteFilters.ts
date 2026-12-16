import type { Note, SortOrder } from '../types/models';
import { toLocalDateKey } from './formatters';

export interface NoteCollectionFilterOptions {
  selectedDateKey?: string | null;
  selectedTags?: string[];
  filterText?: string;
  sortOrder?: SortOrder;
}

export function filterAndSortNotes(
  notes: Note[],
  options: NoteCollectionFilterOptions,
): Note[] {
  const {
    selectedDateKey = null,
    selectedTags = [],
    filterText = '',
    sortOrder = 'updatedDesc',
  } = options;

  const q = filterText.trim().toLowerCase();

  const list = notes.filter((note) => {
    if (selectedDateKey && toLocalDateKey(note.createdAt) !== selectedDateKey) {
      return false;
    }
    if (
      selectedTags.length > 0 &&
      !selectedTags.every((tag) => note.tags.includes(tag))
    ) {
      return false;
    }
    if (!q) return true;
    return (
      note.title.toLowerCase().includes(q) ||
      note.plainText.toLowerCase().includes(q) ||
      note.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  return [...list].sort((a, b) => {
    if (sortOrder === 'titleAsc') {
      return (a.title || 'Başlıksız').localeCompare(b.title || 'Başlıksız', 'tr');
    }
    if (sortOrder === 'createdDesc') {
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
}

export function toggleTagSelection(current: string[], tag: string): string[] {
  return current.includes(tag)
    ? current.filter((item) => item !== tag)
    : [...current, tag];
}
