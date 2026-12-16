import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Note, Reminder } from '../types/models';

interface ReminderModalProps {
  open: boolean;
  notes: Note[];
  initialNoteId?: string | null;
  editingReminder?: Reminder | null;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    title: string;
    description: string;
    dueDate: string;
    dueTime: string;
    noteId: string | null;
  }) => void;
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const ReminderModal: React.FC<ReminderModalProps> = ({
  open,
  notes,
  initialNoteId = null,
  editingReminder = null,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState(getTodayDateString());
  const [dueTime, setDueTime] = useState('10:00');
  const [noteId, setNoteId] = useState<string | null>(initialNoteId);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingReminder) {
      setTitle(editingReminder.title);
      setDescription(editingReminder.description);
      setDueDate(editingReminder.dueDate);
      setDueTime(editingReminder.dueTime);
      setNoteId(editingReminder.noteId);
    } else {
      setTitle('');
      setDescription('');
      setDueDate(getTodayDateString());
      setDueTime('10:00');
      setNoteId(initialNoteId);
    }
    setError('');
  }, [open, editingReminder, initialNoteId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Lütfen bir hatırlatma başlığı girin.');
      return;
    }
    if (!dueDate) {
      setError('Lütfen bir tarih seçin.');
      return;
    }
    onSave({
      id: editingReminder?.id,
      title: title.trim(),
      description: description.trim(),
      dueDate,
      dueTime: dueTime || '09:00',
      noteId,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reminder-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-popover)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 id="reminder-modal-title" className="font-display text-lg font-semibold text-[var(--text-primary)]">
            {editingReminder ? 'Hatırlatmayı Düzenle' : 'Yeni Hatırlatma'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="rem-title" className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">
              Başlık
            </label>
            <input
              id="rem-title"
              type="text"
              autoFocus
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError('');
              }}
              placeholder="Örn. Haftalık not gözden geçirmesi"
              className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="rem-date" className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">
                Tarih
              </label>
              <input
                id="rem-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm tabular-nums text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label htmlFor="rem-time" className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">
                Saat
              </label>
              <input
                id="rem-time"
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm tabular-nums text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="rem-note" className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">
              İlgili Not (İsteğe bağlı)
            </label>
            <select
              id="rem-note"
              value={noteId ?? ''}
              onChange={(e) => setNoteId(e.target.value || null)}
              className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
            >
              <option value="">Bağlı not yok</option>
              {notes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title || 'Başlıksız Sayfa'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="rem-desc" className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">
              Kısa Not (İsteğe bağlı)
            </label>
            <textarea
              id="rem-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Hatırlatma detayı…"
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          {error && <p className="text-xs text-[var(--status-danger)]">{error}</p>}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-lg text-sm font-medium text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-4 py-2 rounded-lg text-sm font-medium bg-[var(--accent-primary)] text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)]"
            >
              {editingReminder ? 'Güncelle' : 'Kaydet'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
