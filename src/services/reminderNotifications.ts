import type { Reminder } from '../types/models';

export type NotificationPermissionState = 'unsupported' | 'default' | 'granted' | 'denied';

const NOTIFIED_STORAGE_KEY = 'menba_notified_reminders_v1';
const MAX_DUE_LOOKBACK_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_STORED_KEYS = 400;

export function getNotificationPermissionState(): NotificationPermissionState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  const perm = Notification.permission;
  if (perm === 'granted' || perm === 'denied' || perm === 'default') {
    return perm;
  }
  return 'default';
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  if (Notification.permission === 'denied') {
    return 'denied';
  }
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted' || result === 'denied' || result === 'default') {
      return result;
    }
    return 'default';
  } catch {
    return getNotificationPermissionState();
  }
}

export function buildReminderNotificationKey(
  reminder: Pick<Reminder, 'id' | 'dueDate' | 'dueTime'>,
): string {
  return `${reminder.id}|${reminder.dueDate}|${reminder.dueTime || '09:00'}`;
}

export function parseReminderDueMs(
  reminder: Pick<Reminder, 'dueDate' | 'dueTime'>,
): number | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((reminder.dueDate || '').trim());
  if (!dateMatch) return null;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const timeRaw = (reminder.dueTime || '09:00').trim();
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(timeRaw);
  const hour = timeMatch ? Number(timeMatch[1]) : 9;
  const minute = timeMatch ? Number(timeMatch[2]) : 0;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

  const dt = new Date(year, month - 1, day, hour, minute, 0, 0);
  const ms = dt.getTime();
  if (!Number.isFinite(ms)) return null;
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return ms;
}

export function readNotifiedReminderMap(): Record<string, string> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(NOTIFIED_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, string>;
  } catch {
    return {};
  }
}

export function writeNotifiedReminderMap(map: Record<string, string>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const entries = Object.entries(map);
    const trimmed =
      entries.length > MAX_STORED_KEYS
        ? Object.fromEntries(
            entries
              .sort((a, b) => a[1].localeCompare(b[1]))
              .slice(entries.length - MAX_STORED_KEYS),
          )
        : map;
    localStorage.setItem(NOTIFIED_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearReminderNotificationKeysForId(reminderId: string): void {
  const prefix = `${reminderId}|`;
  const map = readNotifiedReminderMap();
  let changed = false;
  for (const key of Object.keys(map)) {
    if (key.startsWith(prefix)) {
      delete map[key];
      changed = true;
    }
  }
  if (changed) {
    writeNotifiedReminderMap(map);
  }
}

export function getDueRemindersToNotify(
  reminders: Reminder[],
  notifiedMap: Record<string, string>,
  nowMs = Date.now(),
): Reminder[] {
  const due: Reminder[] = [];
  for (const reminder of reminders) {
    if (reminder.isCompleted) continue;
    const dueMs = parseReminderDueMs(reminder);
    if (dueMs === null) continue;
    if (dueMs > nowMs) continue;
    if (nowMs - dueMs > MAX_DUE_LOOKBACK_MS) continue;
    const key = buildReminderNotificationKey(reminder);
    if (notifiedMap[key]) continue;
    due.push(reminder);
  }
  return due;
}

function buildNotificationBody(reminder: Reminder): string {
  const desc = (reminder.description || '').trim();
  if (!desc) {
    return reminder.dueTime
      ? `Planlanan saat: ${reminder.dueTime}`
      : 'Hatırlatma zamanı geldi.';
  }
  return desc.length > 140 ? `${desc.slice(0, 137).trimEnd()}…` : desc;
}

function buildTargetUrl(reminder: Reminder): string {
  const base = import.meta.env?.BASE_URL || '/';
  const url = new URL(base, window.location.origin);
  url.searchParams.set('reminder', reminder.id);
  if (reminder.noteId) {
    url.searchParams.set('note', reminder.noteId);
  }
  return url.href;
}

export interface NotificationClickTarget {
  reminderId: string | null;
  noteId: string | null;
}

export async function dispatchReminderNotification(
  reminder: Reminder,
  onFallbackClick?: (target: NotificationClickTarget) => void,
): Promise<boolean> {
  if (getNotificationPermissionState() !== 'granted') return false;

  const base = import.meta.env?.BASE_URL || '/';
  const title = reminder.title.trim() || 'Menba Hatırlatması';
  const body = buildNotificationBody(reminder);
  const tag = `menba-reminder-${reminder.id}`;
  const icon = `${base}menba-icon-192-v2.png`;
  const badge = `${base}menba-favicon-48.png`;
  const targetData = {
    reminderId: reminder.id,
    noteId: reminder.noteId ?? null,
    url: buildTargetUrl(reminder),
  };

  // Prefer Service Worker registration (required for Android Chrome & best PWA integration)
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon,
          badge,
          tag,
          renotify: false,
          requireInteraction: false,
          data: targetData,
        } as NotificationOptions);
        return true;
      }
    } catch {
      // Fall through to standard Notification API
    }
  }

  // Fallback to window Notification API (desktop browsers without active SW)
  try {
    const notification = new Notification(title, {
      body,
      icon,
      badge,
      tag,
      data: targetData,
    });
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      notification.close();
      onFallbackClick?.({
        reminderId: reminder.id,
        noteId: reminder.noteId ?? null,
      });
    };
    return true;
  } catch {
    return false;
  }
}

export async function checkAndDispatchDueReminders(
  reminders: Reminder[],
  onFallbackClick?: (target: NotificationClickTarget) => void,
  nowMs = Date.now(),
): Promise<number> {
  if (getNotificationPermissionState() !== 'granted') return 0;
  const notifiedMap = readNotifiedReminderMap();
  const dueReminders = getDueRemindersToNotify(reminders, notifiedMap, nowMs);
  if (dueReminders.length === 0) return 0;

  let dispatchedCount = 0;
  let mapDirty = false;
  const nowIso = new Date(nowMs).toISOString();

  for (const reminder of dueReminders) {
    const key = buildReminderNotificationKey(reminder);
    const ok = await dispatchReminderNotification(reminder, onFallbackClick);
    if (ok) {
      notifiedMap[key] = nowIso;
      mapDirty = true;
      dispatchedCount++;
    }
  }

  if (mapDirty) {
    writeNotifiedReminderMap(notifiedMap);
  }
  return dispatchedCount;
}
