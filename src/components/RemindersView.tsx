import React, { useEffect, useMemo, useState } from 'react';
import { Bell, BellOff, BellRing, Check, Clock, FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  getNotificationPermissionState,
  requestNotificationPermission,
  type NotificationPermissionState,
} from '../services/reminderNotifications';
import type { Note, Reminder } from '../types/models';
import { formatReminderDateTime, isReminderOverdue } from '../utils/formatters';

interface RemindersViewProps {
  reminders: Reminder[];
  notes: Note[];
  onOpenCreate: () => void;
  onEditReminder: (reminder: Reminder) => void;
  onToggleComplete: (reminderId: string) => void;
  onRequestDelete: (reminder: Reminder) => void;
  onOpenNote: (noteId: string) => void;
}

type ReminderTab = 'upcoming' | 'completed' | 'all';

export const RemindersView: React.FC<RemindersViewProps> = ({
  reminders,
  notes,
  onOpenCreate,
  onEditReminder,
  onToggleComplete,
  onRequestDelete,
  onOpenNote,
}) => {
  const [tab, setTab] = useState<ReminderTab>('upcoming');
  const [notifPermission, setNotifPermission] = useState<NotificationPermissionState>(() =>
    getNotificationPermissionState(),
  );
  const [requestingNotif, setRequestingNotif] = useState(false);

  useEffect(() => {
    const syncPermission = () => setNotifPermission(getNotificationPermissionState());
    window.addEventListener('focus', syncPermission);
    document.addEventListener('visibilitychange', syncPermission);
    return () => {
      window.removeEventListener('focus', syncPermission);
      document.removeEventListener('visibilitychange', syncPermission);
    };
  }, []);

  const handleEnableNotifications = async () => {
    setRequestingNotif(true);
    try {
      const next = await requestNotificationPermission();
      setNotifPermission(next);
    } finally {
      setRequestingNotif(false);
    }
  };

  const noteMap = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);

  const counts = useMemo(() => {
    const upcoming = reminders.filter((r) => !r.isCompleted).length;
    const completed = reminders.filter((r) => r.isCompleted).length;
    return { upcoming, completed, all: reminders.length };
  }, [reminders]);

  const visibleReminders = useMemo(() => {
    const filtered = reminders.filter((r) => {
      if (tab === 'upcoming') return !r.isCompleted;
      if (tab === 'completed') return r.isCompleted;
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
      return `${a.dueDate}T${a.dueTime}`.localeCompare(`${b.dueDate}T${b.dueTime}`);
    });
  }, [reminders, tab]);

  const tabs: Array<{ id: ReminderTab; label: string; count: number }> = [
    { id: 'upcoming', label: 'Yaklaşan', count: counts.upcoming },
    { id: 'completed', label: 'Tamamlanan', count: counts.completed },
    { id: 'all', label: 'Tümü', count: counts.all },
  ];

  return (
    <div className="mx-auto w-full max-w-[920px] px-4 sm:px-8 py-7 sm:py-9 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-[1.85rem] font-semibold tracking-tight text-[var(--text-primary)]">
            Hatırlatmalar
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Tarih ve saat bazlı kişisel hatırlatmalarınızı yönetin, ilgili notlara bağlayın.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreate}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" />
          <span>Yeni Hatırlatma</span>
        </button>
      </div>

      {/* Notification Permission Banner */}
      {notifPermission === 'default' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <BellRing className="h-4 w-4 shrink-0 mt-0.5 text-[var(--accent-text)]" />
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Hatırlatma vakti geldiğinde sistem bildirimi almak için bildirimlere izin verin.
              Uygulama açıkken veya tarayıcı arka planda aktifken çalışır.
            </p>
          </div>
          <button
            type="button"
            disabled={requestingNotif}
            onClick={() => void handleEnableNotifications()}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 self-start sm:self-center disabled:opacity-50"
          >
            <BellRing className="h-3.5 w-3.5" />
            <span>{requestingNotif ? 'İsteniyor…' : 'Bildirimleri Aç'}</span>
          </button>
        </div>
      )}

      {notifPermission === 'denied' && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--status-danger-soft)] px-4 py-3 text-xs leading-relaxed text-[var(--status-danger)]">
          <BellOff className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Sistem bildirimleri engellenmiş. Hatırlatma zamanlarında uyarı alabilmek için tarayıcı
            site ayarlarından veya cihaz ayarlarından bildirim iznini etkinleştirin.
          </span>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-subtle)] w-fit">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {item.label}{' '}
            <span className="tabular-nums opacity-70 ml-1">{item.count}</span>
          </button>
        ))}
      </div>

      {/* Reminders List */}
      {visibleReminders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-12 text-center">
          <Bell className="h-6 w-6 mx-auto text-[var(--text-muted)] mb-2.5" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            {tab === 'completed'
              ? 'Tamamlanmış hatırlatma bulunmuyor'
              : 'Bu listede hatırlatma yok'}
          </p>
          {tab !== 'completed' && (
            <button
              type="button"
              onClick={onOpenCreate}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>İlk Hatırlatmayı Ekle</span>
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]">
          {visibleReminders.map((reminder) => {
            const overdue = isReminderOverdue(
              reminder.dueDate,
              reminder.dueTime,
              reminder.isCompleted,
            );
            const linkedNote = reminder.noteId ? noteMap.get(reminder.noteId) : undefined;
            return (
              <div
                key={reminder.id}
                className="group flex items-start justify-between gap-4 px-5 py-4 hover:bg-[var(--bg-subtle)]/40 transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onToggleComplete(reminder.id)}
                    aria-label={
                      reminder.isCompleted
                        ? `${reminder.title} tamamlanmadı olarak işaretle`
                        : `${reminder.title} tamamlandı olarak işaretle`
                    }
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                      reminder.isCompleted
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-on-primary)]'
                        : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-transparent hover:border-[var(--accent-primary)]'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>

                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-[14.5px] font-medium leading-snug ${
                        reminder.isCompleted
                          ? 'line-through text-[var(--text-muted)]'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {reminder.title}
                    </p>

                    {reminder.description && (
                      <p className="mt-1 text-[13px] text-[var(--text-secondary)] leading-relaxed">
                        {reminder.description}
                      </p>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span
                        className={`inline-flex items-center gap-1 tabular-nums ${
                          overdue
                            ? 'text-[var(--status-danger)] font-medium'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {formatReminderDateTime(reminder.dueDate, reminder.dueTime)}
                          {overdue ? ' · Süresi geçti' : ''}
                        </span>
                      </span>

                      {linkedNote && (
                        <button
                          type="button"
                          onClick={() => onOpenNote(linkedNote.id)}
                          className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline truncate max-w-[260px]"
                        >
                          <FileText className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{linkedNote.title || 'Başlıksız Sayfa'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onEditReminder(reminder)}
                    aria-label="Hatırlatmayı düzenle"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDelete(reminder)}
                    aria-label="Hatırlatmayı sil"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
