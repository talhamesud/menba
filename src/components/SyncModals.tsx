import React from 'react';
import {
  AlertTriangle,
  Cloud,
  CopyPlus,
  Download,
  Laptop,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import type {
  ConflictResolutionChoice,
  SyncBootstrapChoice,
  SyncConflict,
} from '../types/models';
import { formatTurkishDateTime } from '../utils/formatters';

interface SyncBootstrapModalProps {
  open: boolean;
  isBusy: boolean;
  localSummary: {
    notesCount: number;
    foldersCount: number;
    remindersCount: number;
  } | null;
  remoteSummary: {
    notesCount: number;
    foldersCount: number;
    remindersCount: number;
    updatedAt: string;
  } | null;
  onDownloadLocalBackupFirst: () => Promise<void> | void;
  onSelectChoice: (choice: SyncBootstrapChoice) => void;
  onCancel: () => void;
}

export const SyncBootstrapModal: React.FC<SyncBootstrapModalProps> = ({
  open,
  isBusy,
  localSummary,
  remoteSummary,
  onDownloadLocalBackupFirst,
  onSelectChoice,
  onCancel,
}) => {
  if (!open || !localSummary || !remoteSummary) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-bootstrap-title"
    >
      <div className="w-full max-w-xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-[var(--shadow-popover)] space-y-5 max-h-[90dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="sync-bootstrap-title"
                className="font-display text-lg font-semibold text-[var(--text-primary)]"
              >
                İlk Eşitleme Seçimi
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Hem bu cihazda düzenlenmiş notlar var hem de Google Drive’ınızda kayıtlı Menba
                verileri bulunuyor. Veri kaybını önlemek için nasıl devam etmek istediğinizi seçin.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            aria-label="Kapat"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-45"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <Laptop className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              <span>Bu Cihazdaki Veriler</span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] tabular-nums">
              {localSummary.notesCount} not · {localSummary.foldersCount} klasör ·{' '}
              {localSummary.remindersCount} hatırlatma
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <Cloud className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              <span>Google Drive’daki Veriler</span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] tabular-nums">
              {remoteSummary.notesCount} not · {remoteSummary.foldersCount} klasör ·{' '}
              {remoteSummary.remindersCount} hatırlatma
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Son güncelleme: {formatTurkishDateTime(remoteSummary.updatedAt)}
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onSelectChoice('merge_safe')}
            className="w-full rounded-xl border-2 border-[var(--accent-primary)] bg-[var(--accent-soft)]/50 p-3.5 text-left hover:bg-[var(--accent-soft)] transition-colors disabled:opacity-50"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                Güvenli Birleştirme (Önerilen)
              </span>
              <CopyPlus className="h-4 w-4 text-[var(--accent-text)] shrink-0" />
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              İki cihazdaki notları ve klasörleri birbirini silmeden birleştirir. Aynı not iki
              tarafta da değiştirildiyse çakışma ekranı açılır.
            </p>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onSelectChoice('use_cloud')}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-left hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] transition-colors disabled:opacity-50"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                Google Drive’daki Verileri Bu Cihaza İndir
              </span>
              <Download className="h-4 w-4 text-[var(--text-secondary)] shrink-0" />
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              Bu cihazdaki mevcut notların yerine buluttaki kütüphaneyi yükler. Önce aşağıdan yerel
              JSON yedeği indirmeniz önerilir.
            </p>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onSelectChoice('push_local')}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-left hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] transition-colors disabled:opacity-50"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                Bu Cihazdaki Verileri Buluta Yaz
              </span>
              <Upload className="h-4 w-4 text-[var(--text-secondary)] shrink-0" />
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              Önce Drive’daki eski dizinin anlık görüntüsü <code>Menba/backups</code> klasörüne
              yedeklenir, ardından bu cihazdaki notlar geçerli sayılır.
            </p>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void onDownloadLocalBackupFirst()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Önce Yerel JSON Yedeği İndir</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="inline-flex min-h-[38px] items-center rounded-lg px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            Vazgeç
          </button>
        </div>
      </div>
    </div>
  );
};

interface SyncConflictModalProps {
  open: boolean;
  conflicts: SyncConflict[];
  isBusy: boolean;
  onResolve: (conflictId: string, choice: ConflictResolutionChoice) => void;
  onClose: () => void;
}

export const SyncConflictModal: React.FC<SyncConflictModalProps> = ({
  open,
  conflicts,
  isBusy,
  onResolve,
  onClose,
}) => {
  if (!open || conflicts.length === 0) return null;

  const conflict = conflicts[0];
  const entityLabel =
    conflict.entityType === 'note'
      ? 'Not'
      : conflict.entityType === 'folder'
        ? 'Klasör'
        : 'Hatırlatma';

  const kindDescription =
    conflict.kind === 'both_modified'
      ? 'Bu kayıt hem bu cihazda hem başka bir cihazda farklı biçimde düzenlenmiş.'
      : conflict.kind === 'local_edited_remote_deleted'
        ? 'Bu kayıt bu cihazda düzenlenirken başka bir cihazda silinmiş.'
        : 'Bu kayıt bu cihazda silinirken başka bir cihazda düzenlenmiş.';

  const localPreview =
    conflict.localNote?.excerpt ||
    conflict.localNote?.title ||
    conflict.localFolder?.name ||
    conflict.localReminder?.title ||
    'Bu cihazda silindi';

  const remotePreview =
    conflict.remoteNote?.excerpt ||
    conflict.remoteNote?.title ||
    conflict.remoteFolder?.name ||
    conflict.remoteReminder?.title ||
    'Diğer cihazda silindi';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-conflict-title"
    >
      <div className="w-full max-w-xl rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-[var(--shadow-popover)] space-y-5 max-h-[90dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--status-danger-soft)] text-[var(--status-danger)]">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Çakışma ({conflicts.length} kaldı) · {entityLabel}
              </p>
              <h3
                id="sync-conflict-title"
                className="font-display text-lg font-semibold text-[var(--text-primary)] break-words"
              >
                {conflict.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                {kindDescription} Hiçbir veri kaybolmaması için nasıl korunacağını seçin:
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Kapat"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <Smartphone className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              <span>Bu Cihazdaki Sürüm</span>
            </div>
            {conflict.localUpdatedAt && (
              <p className="text-[11px] text-[var(--text-muted)]">
                {formatTurkishDateTime(conflict.localUpdatedAt)}
              </p>
            )}
            <p className="text-xs text-[var(--text-secondary)] line-clamp-4 break-words">
              {localPreview}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <Cloud className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              <span>Google Drive Sürümü</span>
            </div>
            {conflict.remoteUpdatedAt && (
              <p className="text-[11px] text-[var(--text-muted)]">
                {formatTurkishDateTime(conflict.remoteUpdatedAt)}
              </p>
            )}
            <p className="text-xs text-[var(--text-secondary)] line-clamp-4 break-words">
              {remotePreview}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {conflict.kind === 'both_modified' && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onResolve(conflict.id, 'keep_both')}
              className="w-full flex items-center justify-between gap-2 rounded-xl border-2 border-[var(--accent-primary)] bg-[var(--accent-soft)]/50 px-4 py-3 text-left text-xs sm:text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)] transition-colors disabled:opacity-50"
            >
              <span>İkisini de Sakla (Çakışma Kopyası Oluştur — Önerilen)</span>
              <CopyPlus className="h-4 w-4 text-[var(--accent-text)] shrink-0" />
            </button>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onResolve(conflict.id, 'keep_local')}
              className="min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors disabled:opacity-50"
            >
              Bu Cihazdakini Koru
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onResolve(conflict.id, 'keep_remote')}
              className="min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors disabled:opacity-50"
            >
              Google Drive Sürümünü Koru
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
