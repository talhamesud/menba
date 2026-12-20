import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  CopyPlus,
  Download,
  ExternalLink,
  Laptop,
  RefreshCw,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import {
  buildDriveAuthHandoffUrls,
  type HandoffSyncCompletion,
} from '../services/googleAuthService';
import type {
  ConflictResolutionChoice,
  SyncBootstrapChoice,
  SyncConflict,
  SyncStatusSummary,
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
  errorMessage?: string | null;
  onResolve: (conflictId: string, choice: ConflictResolutionChoice) => void;
  onClose: () => void;
}

export const SyncConflictModal: React.FC<SyncConflictModalProps> = ({
  open,
  conflicts,
  isBusy,
  errorMessage,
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

  const keepLocalLabel =
    conflict.kind === 'local_deleted_remote_edited'
      ? 'Bu Cihazdaki Silmeyi Koru'
      : 'Bu Cihazdakini Koru';
  const keepRemoteLabel =
    conflict.kind === 'local_edited_remote_deleted'
      ? 'Google Drive Silmesini Uygula'
      : 'Google Drive Sürümünü Koru';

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
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-45"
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

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-[var(--status-danger)]/30 bg-[var(--status-danger-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--status-danger)]"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="space-y-2">
          {conflict.kind === 'both_modified' && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onResolve(conflict.id, 'keep_both')}
              className="w-full flex items-center justify-between gap-2 rounded-xl border-2 border-[var(--accent-primary)] bg-[var(--accent-soft)]/50 px-4 py-3 text-left text-xs sm:text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)] transition-colors disabled:opacity-50"
            >
              <span>
                {isBusy
                  ? 'Çakışma çözümleniyor…'
                  : 'İkisini de Sakla (Çakışma Kopyası Oluştur — Önerilen)'}
              </span>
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
              {keepLocalLabel}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onResolve(conflict.id, 'keep_remote')}
              className="min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors disabled:opacity-50"
            >
              {keepRemoteLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface AndroidFirefoxHandoffModalProps {
  open: boolean;
  email?: string;
  pendingChangesCount: number;
  isChecking: boolean;
  onCheckSyncStatus: () => Promise<unknown> | void;
  onClose: () => void;
}

export const AndroidFirefoxHandoffModal: React.FC<AndroidFirefoxHandoffModalProps> = ({
  open,
  email,
  pendingChangesCount,
  isChecking,
  onCheckSyncStatus,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  const urls = useMemo(() => {
    if (!open) return { webUrl: '', firefoxIntentUrl: '', genericIntentUrl: '' };
    return buildDriveAuthHandoffUrls();
  }, [open]);

  useEffect(() => {
    if (!open) setCopied(false);
  }, [open]);

  if (!open) return null;

  const handleCopyUrl = async () => {
    if (!urls.webUrl) return;
    try {
      await navigator.clipboard.writeText(urls.webUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="android-firefox-handoff-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 shadow-[var(--shadow-popover)] space-y-4 max-h-[90dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <ExternalLink className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="android-firefox-handoff-title"
                className="font-display text-lg font-semibold text-[var(--text-primary)]"
              >
                Tarayıcıda Google Yetkilendirmesi
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Android Firefox uygulama (PWA) penceresi Google açılır oturum ekranını boş
                bıraktığı için yetkilendirme <strong>normal Firefox sekmesinde</strong> açılır.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-1.5 text-xs text-[var(--text-secondary)]">
          {email && (
            <p className="font-medium text-[var(--text-primary)] truncate">Hesap: {email}</p>
          )}
          <p>
            1. Aşağıdan <strong>Normal Firefox Sekmesinde Aç</strong> düğmesine dokunun.
          </p>
          <p>2. Açılan sekmede Google oturumunuzu onaylayın ve eşitlemenin bitmesini bekleyin.</p>
          <p>
            3. Bu Menba uygulamasına geri döndüğünüzde{' '}
            {pendingChangesCount > 0
              ? `${pendingChangesCount} bekleyen değişiklik dahil tüm verileriniz`
              : 'notlarınız'}{' '}
            otomatik yenilenir.
          </p>
        </div>

        <div className="space-y-2">
          <a
            href={urls.firefoxIntentUrl}
            rel="noopener noreferrer"
            className="w-full inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            <ExternalLink className="h-4 w-4 shrink-0" />
            <span>Normal Firefox Sekmesinde Aç</span>
          </a>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <a
              href={urls.genericIntentUrl}
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors text-center"
            >
              <span>Firefox Beta / Diğer ile Aç</span>
            </a>

            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  <span>Bağlantı Kopyalandı</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Bağlantıyı Kopyala</span>
                </>
              )}
            </button>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
          Güvenlik gereği hiçbir erişim anahtarı (token) URL’ye, localStorage’a veya IndexedDB’ye
          yazılmaz.
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            disabled={isChecking}
            onClick={() => void onCheckSyncStatus()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isChecking ? 'animate-spin' : ''}`} />
            <span>{isChecking ? 'Kontrol ediliyor…' : 'Eşitlemeyi Kontrol Et'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[36px] items-center rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            Vazgeç
          </button>
        </div>
      </div>
    </div>
  );
};

interface DriveAuthHandoffOverlayProps {
  syncStatus: SyncStatusSummary;
  isAuthenticating: boolean;
  completedInfo: HandoffSyncCompletion | null;
  onAuthenticateAndSync: () => Promise<void> | void;
  onReturnToPwa: () => boolean;
  onOpenAppInTab: () => void;
}

export const DriveAuthHandoffOverlay: React.FC<DriveAuthHandoffOverlayProps> = ({
  syncStatus,
  isAuthenticating,
  completedInfo,
  onAuthenticateAndSync,
  onReturnToPwa,
  onOpenAppInTab,
}) => {
  const [closeBlockedHint, setCloseBlockedHint] = useState(false);
  const isBusy = isAuthenticating || syncStatus.runStatus === 'syncing';
  const isFirstConnect = syncStatus.connectionState === 'disconnected';

  const handleReturnClick = () => {
    const closed = onReturnToPwa();
    if (!closed) {
      setCloseBlockedHint(true);
    }
  };

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-[var(--bg-canvas)] p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-popover)] space-y-5">
        {completedInfo ? (
          <>
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <h1 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  Google Drive Eşitlemesi Tamamlandı
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Değişiklikler Google Drive ile eşitlendi ve cihazınızdaki Menba uygulamasıyla
                  paylaşılan yerel depolamaya kaydedildi.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs text-[var(--text-secondary)] space-y-1">
              {syncStatus.email && (
                <p className="font-medium text-[var(--text-primary)] truncate">
                  Hesap: {syncStatus.email}
                </p>
              )}
              <p className="tabular-nums">
                Gönderilen: {completedInfo.uploadedNotesCount ?? 0} not · İndirilen:{' '}
                {completedInfo.downloadedNotesCount ?? 0} not
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleReturnClick}
                className="w-full inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Menba Uygulamasına (PWA) Dön</span>
              </button>

              <button
                type="button"
                onClick={onOpenAppInTab}
                className="w-full inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
              >
                Menba’yı Bu Sekmede Kullan
              </button>
            </div>

            {closeBlockedHint && (
              <p
                role="status"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]"
              >
                Tarayıcı güvenliği nedeniyle sekme otomatik kapatılamadı. Bu sekmeyi kapatıp ana
                ekrandaki <strong>Menba</strong> simgesine dokunduğunuzda eşitlenen notlarınız
                hazır olacaktır.
              </p>
            )}
          </>
        ) : (
          <>
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
                <Cloud className="h-6 w-6" />
              </div>
              <div>
                <h1 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  Menba · Google Drive Yetkilendirmesi
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Normal tarayıcı sekmesinde Google hesabınızı onaylayarak bulut eşitlemesini güvenle
                  tamamlayın.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-1 text-xs text-[var(--text-secondary)]">
              <p className="font-medium text-[var(--text-primary)] truncate">
                {syncStatus.email ? `Bağlı Hesap: ${syncStatus.email}` : 'İlk Google Drive Bağlantısı'}
              </p>
              {syncStatus.pendingChangesCount > 0 && (
                <p className="text-[var(--accent-text)] font-medium">
                  {syncStatus.pendingChangesCount} bekleyen yerel değişiklik eşitlenecek
                </p>
              )}
              {syncStatus.lastSyncAt && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Son eşitleme: {formatTurkishDateTime(syncStatus.lastSyncAt)}
                </p>
              )}
            </div>

            {!syncStatus.isOnline && (
              <div
                role="alert"
                className="rounded-xl bg-[var(--status-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]"
              >
                İnternet bağlantısı bulunamadı. Çevrimiçi olduğunuzda tekrar deneyin.
              </div>
            )}

            {syncStatus.lastError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-[var(--status-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{syncStatus.lastError}</span>
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={isBusy || !syncStatus.isOnline}
                onClick={() => void onAuthenticateAndSync()}
                className="w-full inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${isBusy ? 'animate-spin' : ''}`} />
                <span>
                  {isBusy
                    ? 'Yetkilendiriliyor ve Eşitleniyor…'
                    : isFirstConnect
                      ? 'Google ile Bağlan ve Eşitle'
                      : 'Google Oturumunu Yenile'}
                </span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={onOpenAppInTab}
                className="w-full inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-50"
              >
                Menba’yı Bu Sekmede Aç
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
