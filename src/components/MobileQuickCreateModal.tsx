import React, { useEffect } from 'react';
import { FilePlus2, FolderPlus, X } from 'lucide-react';

interface MobileQuickCreateModalProps {
  open: boolean;
  onClose: () => void;
  onCreateFolder: () => void;
  onCreateNote: () => void;
}

export const MobileQuickCreateModal: React.FC<MobileQuickCreateModalProps> = ({
  open,
  onClose,
  onCreateFolder,
  onCreateNote,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-create-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl border-t sm:border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 pt-4 pb-[max(1.5rem,calc(1rem+env(safe-area-inset-bottom)))] sm:p-5 shadow-[var(--shadow-popover)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--border-strong)] sm:hidden" />

        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h2
              id="quick-create-title"
              className="font-display text-lg font-semibold text-[var(--text-primary)]"
            >
              Yeni Oluştur
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Çalışma alanınıza klasör veya sayfa ekleyin.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onCreateFolder();
            }}
            className="w-full flex items-center gap-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-4 py-3.5 text-left hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]/70 active:scale-[0.99] transition-all"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <FolderPlus className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--text-primary)]">Yeni Klasör</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Notlarınızı düzenlemek için yeni bir koleksiyon açın
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onCreateNote();
            }}
            className="w-full flex items-center gap-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-4 py-3.5 text-left hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]/70 active:scale-[0.99] transition-all"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-[var(--accent-on-primary)]">
              <FilePlus2 className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--text-primary)]">Yeni Sayfa</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Hemen yeni bir not sayfası oluşturup yazmaya başlayın
              </p>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
