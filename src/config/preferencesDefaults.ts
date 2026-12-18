import type { MobileNavItemId, MobileNoteViewMode } from '../types/models';

export const DEFAULT_MOBILE_VIEW_MODE: MobileNoteViewMode = 'grid';
export const DEFAULT_DASHBOARD_RECENT_COUNT = 6;
export const MIN_DASHBOARD_RECENT_COUNT = 1;
export const MAX_DASHBOARD_RECENT_COUNT = 50;
export const DASHBOARD_RECENT_COUNT_PRESETS = [3, 6, 9, 12] as const;

export const MOBILE_NAV_SLOT_COUNT = 5;
export const DEFAULT_MOBILE_NAV_ICON_ONLY = false;

export const DEFAULT_MOBILE_NAV_ITEMS: MobileNavItemId[] = [
  'dashboard',
  'search',
  'new',
  'library',
  'settings',
];

export interface MobileNavOptionMeta {
  id: MobileNavItemId;
  label: string;
  shortLabel: string;
  description: string;
}

export const MOBILE_NAV_OPTIONS: MobileNavOptionMeta[] = [
  {
    id: 'dashboard',
    label: 'Ana Sayfa',
    shortLabel: 'Ana Sayfa',
    description: 'Başlangıç ekranına ve son notlara döner',
  },
  {
    id: 'search',
    label: 'Ara',
    shortLabel: 'Ara',
    description: 'Tüm notlarda ve etiketlerde arama penceresini açar',
  },
  {
    id: 'all-notes',
    label: 'Tüm Notlar',
    shortLabel: 'Notlar',
    description: 'Çalışma alanındaki tüm notları listeler',
  },
  {
    id: 'favorites',
    label: 'Favoriler',
    shortLabel: 'Favoriler',
    description: 'Yıldızlı favori notlarınızı gösterir',
  },
  {
    id: 'tags',
    label: 'Etiketler',
    shortLabel: 'Etiketler',
    description: 'Etiketlere göre filtrelenmiş not görünümünü açar',
  },
  {
    id: 'reminders',
    label: 'Hatırlatmalar',
    shortLabel: 'Hatırlatmalar',
    description: 'Planlanan hatırlatmalar ekranına gider',
  },
  {
    id: 'library',
    label: 'Kütüphane',
    shortLabel: 'Kütüphane',
    description: 'Klasör ağacını ve gezinti çekmecesini açar',
  },
  {
    id: 'new',
    label: 'Yeni',
    shortLabel: 'Yeni',
    description: 'Yeni Klasör veya Yeni Sayfa seçim penceresini açar',
  },
  {
    id: 'settings',
    label: 'Ayarlar',
    shortLabel: 'Ayarlar',
    description: 'Görünüm, yedekleme ve eşitleme ayarlarını açar',
  },
];

const VALID_MOBILE_NAV_ID_SET = new Set<MobileNavItemId>(
  MOBILE_NAV_OPTIONS.map((item) => item.id),
);

export function isValidMobileNavItemId(value: unknown): value is MobileNavItemId {
  return typeof value === 'string' && VALID_MOBILE_NAV_ID_SET.has(value as MobileNavItemId);
}

export function normalizeMobileViewMode(value: unknown): MobileNoteViewMode {
  if (value === 'grid' || value === 'card' || value === 'list') {
    return value;
  }
  return DEFAULT_MOBILE_VIEW_MODE;
}

export function normalizeDashboardRecentCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_DASHBOARD_RECENT_COUNT;
  }
  const rounded = Math.round(value);
  return Math.max(MIN_DASHBOARD_RECENT_COUNT, Math.min(MAX_DASHBOARD_RECENT_COUNT, rounded));
}

export function normalizeMobileNavIconOnly(value: unknown): boolean {
  return value === true;
}

export function normalizeMobileNavItems(value: unknown): MobileNavItemId[] {
  const result: MobileNavItemId[] = [];
  const seen = new Set<MobileNavItemId>();

  if (Array.isArray(value)) {
    for (const item of value) {
      if (isValidMobileNavItemId(item) && !seen.has(item)) {
        seen.add(item);
        result.push(item);
        if (result.length === MOBILE_NAV_SLOT_COUNT) {
          return result;
        }
      }
    }
  }

  for (const fallback of DEFAULT_MOBILE_NAV_ITEMS) {
    if (!seen.has(fallback)) {
      seen.add(fallback);
      result.push(fallback);
      if (result.length === MOBILE_NAV_SLOT_COUNT) {
        return result;
      }
    }
  }

  for (const opt of MOBILE_NAV_OPTIONS) {
    if (!seen.has(opt.id)) {
      seen.add(opt.id);
      result.push(opt.id);
      if (result.length === MOBILE_NAV_SLOT_COUNT) {
        return result;
      }
    }
  }

  return result;
}

/**
 * Replaces a slot item while guaranteeing uniqueness across all 5 slots.
 * If `nextId` already exists at another slot, swaps the two slots cleanly.
 */
export function replaceMobileNavSlotItem(
  current: MobileNavItemId[],
  slotIndex: number,
  nextId: MobileNavItemId,
): MobileNavItemId[] {
  const normalized = normalizeMobileNavItems(current);
  if (slotIndex < 0 || slotIndex >= MOBILE_NAV_SLOT_COUNT) return normalized;
  if (!isValidMobileNavItemId(nextId)) return normalized;

  const currentId = normalized[slotIndex];
  if (currentId === nextId) return normalized;

  const existingOtherIndex = normalized.findIndex(
    (item, idx) => idx !== slotIndex && item === nextId,
  );
  const next = [...normalized];
  next[slotIndex] = nextId;
  if (existingOtherIndex >= 0) {
    next[existingOtherIndex] = currentId;
  }
  return next;
}

export function moveMobileNavSlot(
  current: MobileNavItemId[],
  fromIndex: number,
  toIndex: number,
): MobileNavItemId[] {
  const normalized = normalizeMobileNavItems(current);
  if (
    fromIndex < 0 ||
    fromIndex >= MOBILE_NAV_SLOT_COUNT ||
    toIndex < 0 ||
    toIndex >= MOBILE_NAV_SLOT_COUNT ||
    fromIndex === toIndex
  ) {
    return normalized;
  }
  const next = [...normalized];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
