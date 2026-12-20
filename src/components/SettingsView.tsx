import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  HardDrive,
  Home,
  KeyRound,
  LayoutGrid,
  List as ListIcon,
  LogOut,
  Minus,
  Moon,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Rows3,
  Search,
  Settings as SettingsIcon,
  ShieldCheck,
  Star,
  Sun,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import {
  DASHBOARD_RECENT_COUNT_PRESETS,
  DEFAULT_MOBILE_NAV_ITEMS,
  MAX_DASHBOARD_RECENT_COUNT,
  MIN_DASHBOARD_RECENT_COUNT,
  MOBILE_NAV_OPTIONS,
  moveMobileNavSlot,
  normalizeDashboardRecentCount,
  normalizeMobileNavItems,
  normalizeMobileViewMode,
  replaceMobileNavSlotItem,
} from '../config/preferencesDefaults';
import { MAX_AUTO_BACKUPS } from '../services/driveBackupService';
import {
  isAndroidFirefoxStandalonePwa,
  isValidGoogleWebClientId,
} from '../services/googleAuthService';
import {
  getNotificationPermissionState,
  requestNotificationPermission,
  type NotificationPermissionState,
} from '../services/reminderNotifications';
import type {
  AutoBackupMetadata,
  MobileNavItemId,
  MobileNoteViewMode,
  SyncStatusSummary,
  ThemeMode,
  ViewMode,
} from '../types/models';
import { formatTurkishDateTime } from '../utils/formatters';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  theme: ThemeMode;
  viewMode: ViewMode;
  dashboardMobileViewMode: MobileNoteViewMode;
  dashboardRecentCount: number;
  mobileNavItems: MobileNavItemId[];
  mobileNavIconOnly: boolean;
  showNoteCardCovers: boolean;
  notesCount: number;
  foldersCount: number;
  remindersCount: number;
  syncStatus: SyncStatusSummary;
  autoBackupMeta: AutoBackupMetadata;
  customGoogleClientId: string;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeViewMode: (viewMode: ViewMode) => void;
  onChangeDashboardMobileViewMode: (mode: MobileNoteViewMode) => void;
  onChangeDashboardRecentCount: (count: number) => void;
  onChangeMobileNavItems: (items: MobileNavItemId[]) => void;
  onChangeMobileNavIconOnly: (iconOnly: boolean) => void;
  onChangeShowNoteCardCovers: (show: boolean) => void;
  onConnectGoogleDrive: (customClientId?: string) => Promise<void> | void;
  onReconnectGoogleDrive: () => Promise<void> | void;
  onSyncNow: () => Promise<void> | void;
  onToggleAutoSync: (enabled: boolean) => void;
  onToggleAutoBackup: (enabled: boolean) => void;
  onSaveCustomGoogleClientId: (clientId: string) => Promise<void> | void;
  onOpenConflictsModal: () => void;
  onRequestDisconnectGoogleDrive: () => void;
  onExportJson: () => Promise<{ ok: boolean; message: string } | void> | void;
  onImportJsonFile: (
    rawText: string,
  ) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
  onRequestResetSeed: () => void;
  onRequestClearAll: () => void;
}

const GoogleGMark: React.FC = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

function getMobileNavIcon(id: MobileNavItemId) {
  switch (id) {
    case 'dashboard':
      return Home;
    case 'search':
      return Search;
    case 'all-notes':
      return FileText;
    case 'favorites':
      return Star;
    case 'tags':
      return Tag;
    case 'reminders':
      return Bell;
    case 'library':
      return FolderOpen;
    case 'new':
      return PlusCircle;
    case 'settings':
      return SettingsIcon;
  }
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  theme,
  viewMode,
  dashboardMobileViewMode,
  dashboardRecentCount,
  mobileNavItems,
  mobileNavIconOnly,
  showNoteCardCovers,
  notesCount,
  foldersCount,
  remindersCount,
  syncStatus,
  autoBackupMeta,
  customGoogleClientId,
  onChangeTheme,
  onChangeViewMode,
  onChangeDashboardMobileViewMode,
  onChangeDashboardRecentCount,
  onChangeMobileNavItems,
  onChangeMobileNavIconOnly,
  onChangeShowNoteCardCovers,
  onConnectGoogleDrive,
  onReconnectGoogleDrive,
  onSyncNow,
  onToggleAutoSync,
  onToggleAutoBackup,
  onSaveCustomGoogleClientId,
  onOpenConflictsModal,
  onRequestDisconnectGoogleDrive,
  onExportJson,
  onImportJsonFile,
  onRequestResetSeed,
  onRequestClearAll,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [clientIdDraft, setClientIdDraft] = useState(customGoogleClientId);
  const [showAdvancedClientId, setShowAdvancedClientId] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const normalizedRecentCount = normalizeDashboardRecentCount(dashboardRecentCount);
  const isPresetCount = (DASHBOARD_RECENT_COUNT_PRESETS as readonly number[]).includes(
    normalizedRecentCount,
  );
  const [customCountMode, setCustomCountMode] = useState(!isPresetCount);
  const [customCountDraft, setCustomCountDraft] = useState(String(normalizedRecentCount));

  useEffect(() => {
    setClientIdDraft(customGoogleClientId);
  }, [customGoogleClientId]);

  useEffect(() => {
    setCustomCountDraft(String(normalizedRecentCount));
    if (!(DASHBOARD_RECENT_COUNT_PRESETS as readonly number[]).includes(normalizedRecentCount)) {
      setCustomCountMode(true);
    }
  }, [normalizedRecentCount]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const result = await onImportJsonFile(content);
      setFeedback({
        type: result.ok ? 'success' : 'error',
        message: result.message,
      });
    };
    reader.onerror = () => {
      setFeedback({ type: 'error', message: 'Dosya okunurken bir sorun oluştu.' });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const commitCustomCount = (rawValue: string) => {
    const parsed = Number.parseInt(rawValue.trim(), 10);
    if (Number.isNaN(parsed)) {
      setCustomCountDraft(String(normalizedRecentCount));
      return;
    }
    const clamped = normalizeDashboardRecentCount(parsed);
    setCustomCountDraft(String(clamped));
    onChangeDashboardRecentCount(clamped);
  };

  const activeDashboardMobileViewMode = normalizeMobileViewMode(dashboardMobileViewMode);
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

  const handleRequestNotifications = async () => {
    setRequestingNotif(true);
    try {
      const next = await requestNotificationPermission();
      setNotifPermission(next);
    } finally {
      setRequestingNotif(false);
    }
  };

  const stepCustomCount = (delta: number) => {
    const base = Number.parseInt(customCountDraft, 10);
    const current = Number.isNaN(base) ? normalizedRecentCount : base;
    const next = normalizeDashboardRecentCount(current + delta);
    setCustomCountDraft(String(next));
    onChangeDashboardRecentCount(next);
  };

  const activeMobileNavItems = normalizeMobileNavItems(mobileNavItems);
  const isDefaultMobileNav = activeMobileNavItems.every(
    (item, idx) => item === DEFAULT_MOBILE_NAV_ITEMS[idx],
  );

  const isFirefoxAndroidPwa = isAndroidFirefoxStandalonePwa();
  const isSyncBusy = syncStatus.runStatus === 'syncing';
  const trimmedClientId = clientIdDraft.trim();
  const isCustomClientIdValid = !trimmedClientId || isValidGoogleWebClientId(trimmedClientId);
  const hasAnyAuthMode =
    syncStatus.authModeAvailable.firebase ||
    syncStatus.authModeAvailable.gis ||
    (Boolean(trimmedClientId) && isCustomClientIdValid);

  const driveFolderUrl = syncStatus.driveFolderId
    ? `https://drive.google.com/drive/folders/${encodeURIComponent(syncStatus.driveFolderId)}`
    : null;

  return (
    <div className="mx-auto w-full max-w-[820px] px-4 sm:px-8 py-7 sm:py-9 space-y-8">
      <div>
        <h2 className="font-display text-2xl sm:text-[1.85rem] font-semibold tracking-tight text-[var(--text-primary)]">
          Ayarlar
        </h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Google Drive bulut senkronizasyonu, otomatik yedekleme, görünüm tercihleri ve mobil
          gezinme seçenekleri.
        </p>
      </div>

      {/* Google Drive Cloud Sync */}
      <section className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              {syncStatus.isOnline ? (
                <Cloud className="h-5 w-5" />
              ) : (
                <CloudOff className="h-5 w-5" />
              )}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Google Drive Bulut Senkronizasyonu
                </h3>
                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                  ·{' '}
                  {syncStatus.connectionState === 'disconnected'
                    ? 'Bağlı değil'
                    : !syncStatus.isOnline
                      ? 'Çevrimdışı'
                      : syncStatus.connectionState === 'reauth_needed'
                        ? 'Oturum yenileme gerekiyor'
                        : isSyncBusy
                          ? 'Eşitleniyor…'
                          : syncStatus.conflictsCount > 0
                            ? `${syncStatus.conflictsCount} çakışma var`
                            : 'Bağlı'}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Notlarınızı, klasörlerinizi, etiketlerinizi, hatırlatmalarınızı, görsellerinizi ve
                sayfa kapaklarınızı kendi Google Drive hesabınızdaki görünür{' '}
                <strong className="font-medium text-[var(--text-primary)]">Menba</strong> klasörü
                üzerinden bilgisayarınız ve telefonunuz arasında eşitleyin. Yalnızca Menba’nın
                oluşturduğu dosyalara erişilir.
              </p>
            </div>
          </div>
        </div>

        {syncStatus.connectionState === 'disconnected' ? (
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isSyncBusy || !hasAnyAuthMode}
                onClick={() =>
                  void onConnectGoogleDrive(
                    trimmedClientId && isCustomClientIdValid ? trimmedClientId : undefined,
                  )
                }
                className="inline-flex min-h-[42px] items-center gap-2.5 rounded-lg border border-[var(--border-strong)] bg-white px-4 py-2 text-sm font-medium text-[#1f1f1f] shadow-xs hover:bg-[#f8f9fa] transition-colors disabled:opacity-50"
              >
                <GoogleGMark />
                <span>Google ile Bağlan</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAdvancedClientId((prev) => !prev)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Özel İstemci Kimliği (GitHub Pages)</span>
              </button>
            </div>

            {!hasAnyAuthMode && (
              <p className="text-xs text-[var(--status-warning)]">
                Bu statik kurulumda henüz Google OAuth İstemci Kimliği (Client ID) tanımlı değil.
                Aşağıdaki “Özel İstemci Kimliği” alanından kendi ücretsiz Google Cloud Client ID’nizi
                ekleyebilirsiniz.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-4 pt-1">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  {syncStatus.displayName
                    ? `${syncStatus.displayName} (${syncStatus.email || 'Google Hesabı'})`
                    : syncStatus.email || 'Bağlı Google Hesabı'}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)]">
                  <span>
                    Son eşitleme:{' '}
                    {syncStatus.lastSyncAt
                      ? formatTurkishDateTime(syncStatus.lastSyncAt)
                      : 'Henüz yapılmadı'}
                  </span>
                  {syncStatus.pendingChangesCount > 0 && (
                    <span className="text-[var(--accent-text)] font-medium">
                      {syncStatus.pendingChangesCount} bekleyen değişiklik
                    </span>
                  )}
                  {syncStatus.missingMediaCount > 0 && (
                    <span className="text-[var(--status-warning)] font-medium">
                      {syncStatus.missingMediaCount} görsel bekliyor
                    </span>
                  )}
                  {driveFolderUrl && (
                    <a
                      href={driveFolderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline"
                    >
                      <span>Drive / Menba</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {syncStatus.connectionState === 'reauth_needed' ? (
                  <button
                    type="button"
                    disabled={isSyncBusy || !syncStatus.isOnline}
                    onClick={() => void onReconnectGoogleDrive()}
                    className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1f1f1f] hover:bg-[#f8f9fa] transition-colors disabled:opacity-50"
                  >
                    <GoogleGMark />
                    <span>Google Oturumunu Yenile</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isSyncBusy || !syncStatus.isOnline}
                    onClick={() => void onSyncNow()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isSyncBusy ? 'animate-spin' : ''}`} />
                    <span>{isSyncBusy ? 'Eşitleniyor…' : 'Şimdi Senkronize Et'}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isSyncBusy}
                  onClick={onRequestDisconnectGoogleDrive}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Bağlantıyı Kes</span>
                </button>
              </div>
            </div>

            {syncStatus.connectionState === 'reauth_needed' && (
              <div className="space-y-2">
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  Güvenlik gereği erişim anahtarları tarayıcı belleğinde yalnızca geçici olarak
                  tutulur ve uygulama açıldığında otomatik izin penceresi açılmaz. Bulut
                  eşitlemesini sürdürmek için{' '}
                  <strong className="font-medium text-[var(--text-primary)]">
                    Google Oturumunu Yenile
                  </strong>{' '}
                  düğmesine dokunun. Yerel verileriniz bu sürede cihazınızda güvende kalır ve
                  çevrimdışı kullanılmaya devam eder.
                </p>
                {isFirefoxAndroidPwa && (
                  <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    Android Firefox uygulama (PWA) modunda boş pencere hatasını önlemek için
                    yetkilendirme normal Firefox tarayıcı sekmesinde açılır; eşitleme tamamlanınca
                    verileriniz uygulamaya otomatik aktarılır.
                  </p>
                )}
              </div>
            )}

            {syncStatus.conflictsCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--status-danger-soft)] px-3.5 py-2.5">
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--status-danger)]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    İki cihazda aynı anda düzenlenen {syncStatus.conflictsCount} kayıt için
                    kararınız bekleniyor.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenConflictsModal}
                  className="inline-flex min-h-[34px] items-center rounded-lg bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                >
                  Çakışmaları Çöz
                </button>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  Otomatik Senkronizasyon
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Oturum etkinken değişikliklerden kısa süre sonra, çevrimiçi olunca ve uygulama
                  açıkken belirli aralıklarla otomatik eşitler.
                </p>
              </div>
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[var(--bg-subtle)] w-fit shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleAutoSync(true)}
                  className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors ${
                    syncStatus.autoSyncEnabled
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Açık
                </button>
                <button
                  type="button"
                  onClick={() => onToggleAutoSync(false)}
                  className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors ${
                    !syncStatus.autoSyncEnabled
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Kapalı
                </button>
              </div>
            </div>
          </div>
        )}

        {syncStatus.lastError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg bg-[var(--status-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{syncStatus.lastError}</span>
          </div>
        )}

        {showAdvancedClientId && (
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5">
            <label
              htmlFor="menba-google-client-id"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Google OAuth Web İstemci Kimliği (Herkese Açık Client ID)
            </label>
            <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
              GitHub Pages veya kendi alan adınızda yayınlarken oluşturduğunuz Web OAuth Client
              ID’sini buraya girebilirsiniz (<code>client_secret</code> asla girilmez).
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="menba-google-client-id"
                type="text"
                value={clientIdDraft}
                onChange={(e) => setClientIdDraft(e.target.value)}
                placeholder="1234567890-abcdefg.apps.googleusercontent.com"
                className="flex-1 h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] font-mono-tabular"
              />
              <button
                type="button"
                disabled={!isCustomClientIdValid}
                onClick={() => void onSaveCustomGoogleClientId(trimmedClientId)}
                className="inline-flex h-9 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
              >
                Kaydet
              </button>
            </div>
            {!isCustomClientIdValid && (
              <p className="text-[11px] text-[var(--status-danger)]">
                Yalnızca <code>.apps.googleusercontent.com</code> ile biten herkese açık Web İstemci
                Kimliği girilebilir; <code>client_secret</code> veya <code>GOCSPX-</code> değeri
                buraya girilmez.
              </p>
            )}
          </div>
        )}
      </section>

      {/* Yedekleme Durumu (Automatic 24h Google Drive Backups) */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Yedekleme Durumu
              </h3>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                Senkronizasyon temiz tamamlandığında, son yedekten bu yana en az 24 saat geçtiyse
                ve verileriniz değiştiyse Google Drive’daki{' '}
                <strong className="font-medium text-[var(--text-primary)]">Menba/backups</strong>{' '}
                klasörüne tam JSON yedeği kaydedilir (en fazla {MAX_AUTO_BACKUPS} yedek tutulur).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[var(--bg-subtle)] w-fit shrink-0 self-start sm:self-center">
            <button
              type="button"
              onClick={() => onToggleAutoBackup(true)}
              aria-pressed={autoBackupMeta.enabled}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors ${
                autoBackupMeta.enabled
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Etkin
            </button>
            <button
              type="button"
              onClick={() => onToggleAutoBackup(false)}
              aria-pressed={!autoBackupMeta.enabled}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors ${
                !autoBackupMeta.enabled
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Devre Dışı
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">Otomatik Yedekleme</p>
            <p className="mt-1 text-xs font-semibold text-[var(--text-primary)]">
              {!autoBackupMeta.enabled
                ? 'Devre dışı'
                : syncStatus.connectionState === 'disconnected'
                  ? 'Etkin · Drive bağlantısı bekleniyor'
                  : 'Etkin · 24 saatte bir'}
            </p>
          </div>

          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              Son Başarılı Yedekleme
            </p>
            <p className="mt-1 text-xs font-semibold text-[var(--text-primary)] truncate">
              {autoBackupMeta.lastBackupAt
                ? formatTurkishDateTime(autoBackupMeta.lastBackupAt)
                : 'Henüz yapılmadı'}
            </p>
          </div>

          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[var(--text-muted)]">
              Drive’daki Otomatik Yedek
            </p>
            <p className="mt-1 text-xs font-semibold tabular-nums text-[var(--text-primary)]">
              {typeof autoBackupMeta.driveBackupCount === 'number'
                ? `${autoBackupMeta.driveBackupCount} / ${MAX_AUTO_BACKUPS}`
                : `0 / ${MAX_AUTO_BACKUPS}`}
            </p>
          </div>
        </div>

        {autoBackupMeta.lastError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg bg-[var(--status-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--status-danger)]"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>Son yedekleme hatası: {autoBackupMeta.lastError}</span>
          </div>
        )}
      </section>

      {/* Görünüm Tercihleri */}
      <section
        aria-labelledby="appearance-prefs-heading"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)]"
      >
        <div className="px-5 py-4">
          <h3
            id="appearance-prefs-heading"
            className="text-sm font-semibold text-[var(--text-primary)]"
          >
            Görünüm Tercihleri
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Tema, mobil not listesi düzeni ve ana sayfa görünüm yoğunluğunu belirleyin.
          </p>
        </div>

        {/* Tema */}
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">Tema</h4>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Gündüz ve gece çalışma ortamınız için renk temasını seçin.
            </p>
          </div>
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[var(--bg-subtle)] w-fit">
            <button
              type="button"
              onClick={() => onChangeTheme('light')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                theme === 'light'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              <span>Açık Tema</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme('dark')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                theme === 'dark'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              <span>Koyu Tema</span>
            </button>
          </div>
        </div>

        {/* Mobil Anasayfa Notları Görünüm Modu */}
        <div className="p-5 space-y-3">
          <div>
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">
              Mobil Anasayfa Notları Görünümü
            </h4>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Yalnızca mobil ekranlardaki Ana Sayfa “Son Düzenlenenler” bölümünü etkiler. Tüm
              Notlar, Favoriler, klasörler ve etiketler kendi görünüm seçicisini bağımsız olarak
              korur.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              aria-pressed={activeDashboardMobileViewMode === 'grid'}
              onClick={() => onChangeDashboardMobileViewMode('grid')}
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                activeDashboardMobileViewMode === 'grid'
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/55 text-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <LayoutGrid
                className={`h-4 w-4 mt-0.5 shrink-0 ${
                  activeDashboardMobileViewMode === 'grid'
                    ? 'text-[var(--accent-text)]'
                    : 'text-[var(--text-muted)]'
                }`}
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Izgara (Varsayılan)
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                  2 sütunlu dengeli galeri kartları
                </p>
              </div>
            </button>

            <button
              type="button"
              aria-pressed={activeDashboardMobileViewMode === 'card'}
              onClick={() => onChangeDashboardMobileViewMode('card')}
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                activeDashboardMobileViewMode === 'card'
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/55 text-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <Rows3
                className={`h-4 w-4 mt-0.5 shrink-0 ${
                  activeDashboardMobileViewMode === 'card'
                    ? 'text-[var(--accent-text)]'
                    : 'text-[var(--text-muted)]'
                }`}
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)]">Kart Akışı</p>
                <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                  Tek sütunlu büyük okunaklı kartlar
                </p>
              </div>
            </button>

            <button
              type="button"
              aria-pressed={activeDashboardMobileViewMode === 'list'}
              onClick={() => onChangeDashboardMobileViewMode('list')}
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                activeDashboardMobileViewMode === 'list'
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/55 text-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <ListIcon
                className={`h-4 w-4 mt-0.5 shrink-0 ${
                  activeDashboardMobileViewMode === 'list'
                    ? 'text-[var(--accent-text)]'
                    : 'text-[var(--text-muted)]'
                }`}
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)]">Kompakt Liste</p>
                <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                  Görselsiz, yüksek yoğunluklu satırlar
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Ana Sayfada Gösterilecek Son Düzenlenen Not Sayısı */}
        <div className="p-5 space-y-3">
          <div>
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">
              Ana Sayfada Gösterilecek Son Düzenlenen Not Sayısı
            </h4>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Yalnızca Ana Sayfa’daki “Son Düzenlenenler” listesini etkiler (varsayılan: 6).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[var(--bg-subtle)] w-fit">
              {DASHBOARD_RECENT_COUNT_PRESETS.map((preset) => {
                const isSelected = !customCountMode && normalizedRecentCount === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setCustomCountMode(false);
                      onChangeDashboardRecentCount(preset);
                    }}
                    className={`min-h-[34px] min-w-[40px] rounded-lg px-3 text-xs font-medium tabular-nums transition-colors ${
                      isSelected
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
              <button
                type="button"
                aria-pressed={customCountMode}
                onClick={() => setCustomCountMode(true)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  customCountMode
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Özel Sayı
              </button>
            </div>

            {customCountMode && (
              <div className="flex items-center gap-2.5">
                <div className="inline-flex h-10 items-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-0.5 shadow-[var(--shadow-subtle)]">
                  <button
                    type="button"
                    aria-label="Not sayısını azalt"
                    disabled={normalizedRecentCount <= MIN_DASHBOARD_RECENT_COUNT}
                    onClick={() => stepCustomCount(-1)}
                    className="flex h-8.5 w-8.5 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={MIN_DASHBOARD_RECENT_COUNT}
                    max={MAX_DASHBOARD_RECENT_COUNT}
                    value={customCountDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomCountDraft(val);
                      const parsed = Number.parseInt(val, 10);
                      if (
                        !Number.isNaN(parsed) &&
                        parsed >= MIN_DASHBOARD_RECENT_COUNT &&
                        parsed <= MAX_DASHBOARD_RECENT_COUNT
                      ) {
                        onChangeDashboardRecentCount(parsed);
                      }
                    }}
                    onBlur={() => commitCustomCount(customCountDraft)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        commitCustomCount(customCountDraft);
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        stepCustomCount(1);
                      } else if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        stepCustomCount(-1);
                      }
                    }}
                    aria-label="Özel son düzenlenen not sayısı"
                    className="menba-number-input h-8.5 w-12 bg-transparent text-center text-sm font-semibold tabular-nums text-[var(--text-primary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label="Not sayısını artır"
                    disabled={normalizedRecentCount >= MAX_DASHBOARD_RECENT_COUNT}
                    onClick={() => stepCustomCount(1)}
                    className="flex h-8.5 w-8.5 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                  ({MIN_DASHBOARD_RECENT_COUNT}–{MAX_DASHBOARD_RECENT_COUNT})
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Masaüstü Varsayılan Not Görünümü */}
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">
              Masaüstü Varsayılan Not Görünümü
            </h4>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Geniş ekranlarda not listelerinin kart veya satır düzeninde açılmasını belirleyin.
            </p>
          </div>
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[var(--bg-subtle)] w-fit">
            <button
              type="button"
              onClick={() => onChangeViewMode('cards')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'cards'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Kartlar</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('list')}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ListIcon className="h-3.5 w-3.5" />
              <span>Liste</span>
            </button>
          </div>
        </div>

        {/* Kapak Görselleri */}
        <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">
              Not Kartlarında Kapak Görsellerini Göster
            </h4>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Açıkken kapaklı kartlarda ve mobil ızgarada kapak görseli ön plana çıkar.
            </p>
          </div>
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[var(--bg-subtle)] w-fit shrink-0">
            <button
              type="button"
              aria-pressed={showNoteCardCovers}
              onClick={() => onChangeShowNoteCardCovers(true)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                showNoteCardCovers
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Göster</span>
            </button>
            <button
              type="button"
              aria-pressed={!showNoteCardCovers}
              onClick={() => onChangeShowNoteCardCovers(false)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                !showNoteCardCovers
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-subtle)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <EyeOff className="h-3.5 w-3.5" />
              <span>Gizle</span>
            </button>
          </div>
        </div>
      </section>

      {/* Navigasyonu Kişiselleştir */}
      <section
        aria-labelledby="mobile-nav-custom-heading"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3
              id="mobile-nav-custom-heading"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Navigasyonu Kişiselleştir
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Mobil alt gezinme çubuğundaki 5 kısayol konumunu seçin ve sıralayın. Aynı kısayol
              birden fazla yuvaya atandığında yuvalar otomatik yer değiştirir.
            </p>
          </div>

          <button
            type="button"
            disabled={isDefaultMobileNav}
            onClick={() => onChangeMobileNavItems([...DEFAULT_MOBILE_NAV_ITEMS])}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 w-fit"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Varsayılana Dön</span>
          </button>
        </div>

        <div className="space-y-2">
          {activeMobileNavItems.map((slotId, index) => {
            const SlotIcon = getMobileNavIcon(slotId);
            return (
              <div
                key={`slot-${index}`}
                className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3 py-2"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[11px] font-semibold tabular-nums text-[var(--text-muted)]">
                  {index + 1}
                </span>

                <SlotIcon className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />

                <select
                  aria-label={`Alt menü ${index + 1}. kısayol`}
                  value={slotId}
                  onChange={(e) => {
                    const nextId = e.target.value as MobileNavItemId;
                    onChangeMobileNavItems(
                      replaceMobileNavSlotItem(activeMobileNavItems, index, nextId),
                    );
                  }}
                  className="h-9 flex-1 min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)]"
                >
                  {MOBILE_NAV_OPTIONS.map((opt) => {
                    const usedElsewhere = activeMobileNavItems.some(
                      (id, idx) => idx !== index && id === opt.id,
                    );
                    return (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                        {usedElsewhere ? ' (yer değiştirir)' : ''}
                      </option>
                    );
                  })}
                </select>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() =>
                      onChangeMobileNavItems(
                        moveMobileNavSlot(activeMobileNavItems, index, index - 1),
                      )
                    }
                    title="Yukarı / sola taşı"
                    aria-label={`${index + 1}. kısayolu sola taşı`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:pointer-events-none"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={index === activeMobileNavItems.length - 1}
                    onClick={() =>
                      onChangeMobileNavItems(
                        moveMobileNavSlot(activeMobileNavItems, index, index + 1),
                      )
                    }
                    title="Aşağı / sağa taşı"
                    aria-label={`${index + 1}. kısayolu sağa taşı`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:pointer-events-none"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <label
          htmlFor="menba-mobile-nav-icon-only"
          className="flex min-h-[44px] items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3.5 py-3 cursor-pointer hover:border-[var(--border-strong)] transition-colors"
        >
          <input
            id="menba-mobile-nav-icon-only"
            type="checkbox"
            checked={mobileNavIconOnly}
            onChange={(e) => onChangeMobileNavIconOnly(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-[var(--border-strong)] accent-[var(--accent-primary)] cursor-pointer"
          />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-[var(--text-primary)]">
              Sadece Simge Göster
            </span>
            <span className="mt-0.5 block text-[11px] leading-snug text-[var(--text-secondary)]">
              İşaretlendiğinde mobil alt gezinme çubuğundaki metin etiketleri gizlenir ve yalnızca
              simgeler ortalanarak gösterilir.
            </span>
          </span>
        </label>
      </section>

      {/* Hatırlatma Bildirimleri */}
      <section
        aria-labelledby="reminder-notifications-heading"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              {notifPermission === 'granted' ? (
                <BellRing className="h-5 w-5" />
              ) : notifPermission === 'denied' ? (
                <BellOff className="h-5 w-5" />
              ) : (
                <Bell className="h-5 w-5" />
              )}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  id="reminder-notifications-heading"
                  className="text-sm font-semibold text-[var(--text-primary)]"
                >
                  Hatırlatma Bildirimleri
                </h3>
                <span
                  className={`text-[11px] font-medium ${
                    notifPermission === 'granted'
                      ? 'text-[var(--status-success)]'
                      : notifPermission === 'denied'
                        ? 'text-[var(--status-danger)]'
                        : 'text-[var(--text-muted)]'
                  }`}
                >
                  ·{' '}
                  {notifPermission === 'granted'
                    ? 'İzin verildi'
                    : notifPermission === 'denied'
                      ? 'Engellendi'
                      : notifPermission === 'unsupported'
                        ? 'Desteklenmiyor'
                        : 'İzin bekleniyor'}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                Hatırlatma vakti geldiğinde masaüstü ve mobil cihazlarda işletim sistemi bildirimi
                gösterilir. Bildirime dokunduğunuzda ilgili nota veya Hatırlatmalar ekranına
                yönlendirilirsiniz.
              </p>
            </div>
          </div>

          {notifPermission === 'default' && (
            <button
              type="button"
              disabled={requestingNotif}
              onClick={() => void handleRequestNotifications()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0 self-start disabled:opacity-50"
            >
              <BellRing className="h-3.5 w-3.5" />
              <span>{requestingNotif ? 'İsteniyor…' : 'Bildirimlere İzin Ver'}</span>
            </button>
          )}
        </div>

        {notifPermission === 'denied' && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg bg-[var(--status-danger-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--status-danger)]"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Bildirim izni bu tarayıcı veya cihaz ayarlarından engellenmiş. Bildirim alabilmek
              için tarayıcı adres çubuğundaki site ayarlarından veya cihazınızın bildirim
              ayarlarından Menba için bildirimlere izin verin ve sayfayı yenileyin.
            </span>
          </div>
        )}

        {notifPermission === 'unsupported' && (
          <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
            Bu tarayıcı ortamı sistem bildirimlerini desteklemiyor.
          </p>
        )}

        <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
          <strong className="font-medium text-[var(--text-secondary)]">Teknik sınır notu:</strong>{' '}
          Menba statik bir PWA (sunucusuz) olarak çalıştığı için hatırlatma bildirimleri uygulama
          açıkken veya tarayıcı arka planda çalışmaya izin verdiğinde Service Worker aracılığıyla
          gönderilir. Uygulama ve tarayıcı tamamen kapatıldığında anlık arka plan bildirimi (Web
          Push) alabilmek için ayrı bir sunucu altyapısı (VAPID anahtarları, abonelik veritabanı ve
          zamanlayıcı) gerekir.
        </p>
      </section>

      {/* Local-First Storage Info */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
            <HardDrive className="h-5 w-5" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Çevrimdışı Öncelikli Yerel Depolama
            </h3>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              {APP_CONFIG.appName} internet bağlantısı olmadan da çalışabilmeniz için notlarınızı
              ve görsellerinizi önce bu cihazdaki tarayıcı hafızasında (
              <span className="font-mono-tabular text-xs">localStorage</span> ve{' '}
              <span className="font-mono-tabular text-xs">IndexedDB</span>) saklar. Google Drive
              bağlandığında değişiklikleriniz bulut ile eşitlenir; ek olarak aşağıdan her zaman
              çevrimdışı JSON yedeği alabilirsiniz.
            </p>
            <p className="pt-1 text-xs tabular-nums text-[var(--text-muted)]">
              Kayıtlı veri: {notesCount} not · {foldersCount} klasör · {remindersCount} hatırlatma
            </p>
          </div>
        </div>
      </section>

      {/* PWA Install Section */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Cihaza Yükle (PWA)
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {APP_CONFIG.appName}’ı Android, Windows veya macOS üzerinde bağımsız bir masaüstü/mobil
            uygulama gibi kullanın.
          </p>
        </div>
        <div>
          <PWAInstallButton variant="settings" />
        </div>
      </section>

      {/* Backup & JSON Export / Import */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Yedekleme ve Veri Aktarımı (JSON)
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Tüm kütüphanenizi tek bir JSON dosyası olarak dışa aktarın veya daha önce aldığınız bir
            yedeği geri yükleyin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={async () => {
              const result = await onExportJson();
              if (result && typeof result === 'object' && 'ok' in result) {
                setFeedback({
                  type: result.ok ? 'success' : 'error',
                  message: result.message,
                });
              } else {
                setFeedback({
                  type: 'success',
                  message: 'Yedek dosyası (.json) indirildi.',
                });
              }
            }}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>JSON Olarak Dışa Aktar</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            <span>JSON Yedeği İçe Aktar</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {feedback && (
          <div
            role="status"
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-xs font-medium ${
              feedback.type === 'success'
                ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'bg-[var(--status-danger-soft)] text-[var(--status-danger)]'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{feedback.message}</span>
          </div>
        )}
      </section>

      {/* Reset / Danger Zone */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Çalışma Alanını Yönet
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Örnek kütüphane verilerini geri yükleyebilir veya tüm kayıtları sıfırlayabilirsiniz.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onRequestResetSeed}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Örnek Verileri Geri Yükle</span>
          </button>

          <button
            type="button"
            onClick={onRequestClearAll}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] transition-colors whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Tüm Verileri Temizle</span>
          </button>
        </div>
      </section>
    </div>
  );
};
