import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'settings';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'sidebar' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <p className="text-sm text-[var(--status-success)] font-medium">
          {APP_CONFIG.appName} bu cihazda uygulama olarak yüklü ve çevrimdışı kullanıma hazır.
        </p>
      );
    }
    return null;
  }

  if (isInstallable) {
    if (variant === 'sidebar') {
      return (
        <button
          type="button"
          onClick={() => void install()}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium rounded-lg text-[var(--accent-text)] bg-[var(--accent-soft)] hover:opacity-90 transition-opacity whitespace-nowrap"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Uygulamayı Yükle</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium bg-[var(--accent-primary)] text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{APP_CONFIG.appName} Uygulamasını Yükle</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'sidebar'
              ? 'w-full flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors whitespace-nowrap'
              : 'inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium border border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors whitespace-nowrap'
          }
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>Ana Ekrana Ekle (iOS)</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 shadow-[var(--shadow-popover)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-3">
                <h3 id="ios-install-title" className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  iPhone ve iPad’e Yükle
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Kapat"
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2.5 text-sm text-[var(--text-secondary)] list-decimal pl-5">
                <li>
                  Safari araç çubuğundaki <strong className="text-[var(--text-primary)]">Paylaş</strong> simgesine dokunun.
                </li>
                <li>
                  Menüyü aşağı kaydırıp <strong className="text-[var(--text-primary)]">Ana Ekrana Ekle</strong> seçeneğini seçin.
                </li>
                <li>
                  Sağ üstten <strong className="text-[var(--text-primary)]">Ekle</strong> butonuna dokunun.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full py-2.5 rounded-lg text-sm font-medium bg-[var(--accent-primary)] text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                Anladım
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (variant === 'settings') {
    return (
      <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
        Tarayıcınızın adres çubuğundaki yükleme simgesinden veya tarayıcı menüsündeki{' '}
        <span className="font-medium text-[var(--text-primary)]">“Uygulamayı yükle / Ana ekrana ekle”</span>{' '}
        seçeneğinden {APP_CONFIG.appName}’ı Android, Windows veya macOS cihazınıza kurabilirsiniz.
      </p>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC<{ hasEditorToolbar?: boolean }> = ({
  hasEditorToolbar = false,
}) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed left-4 z-50 max-w-[calc(100vw-2rem)] flex items-center gap-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] shadow-[var(--shadow-popover)] lg:bottom-5 ${
        hasEditorToolbar
          ? 'bottom-[calc(116px+env(safe-area-inset-bottom))]'
          : 'bottom-[calc(112px+env(safe-area-inset-bottom))]'
      }`}
    >
      <WifiOff className="w-3.5 h-3.5 text-[var(--status-warning)] shrink-0" />
      <span>Çevrimdışı mod — Tüm değişiklikler bu tarayıcıya kaydediliyor.</span>
    </div>
  );
};
