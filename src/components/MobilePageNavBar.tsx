import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronRight } from 'lucide-react';
import type { Folder, NavSection } from '../types/models';

interface MobilePageNavBarProps {
  activeSection: NavSection;
  pageTitle: string;
  breadcrumbFolders: Folder[];
  canGoBack: boolean;
  canGoForward: boolean;
  onNavigateBack: () => void;
  onNavigateForward: () => void;
  onSelectFolder: (folderId: string) => void;
  onNavigateDashboard: () => void;
}

const CAPSULE_SURFACE_CLASS =
  'pointer-events-auto h-[42px] rounded-full bg-white/82 dark:bg-[#141816]/82 backdrop-blur-md border border-black/[0.08] dark:border-white/[0.11] shadow-[0_6px_20px_-4px_rgba(26,29,27,0.12),0_2px_6px_-1px_rgba(26,29,27,0.06)] dark:shadow-[0_10px_26px_-4px_rgba(0,0,0,0.62),0_2px_8px_-1px_rgba(0,0,0,0.42)]';

export const MobilePageNavBar: React.FC<MobilePageNavBarProps> = ({
  activeSection,
  pageTitle,
  breadcrumbFolders,
  canGoBack,
  canGoForward,
  onNavigateBack,
  onNavigateForward,
  onSelectFolder,
  onNavigateDashboard,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [fadeState, setFadeState] = useState({ left: false, right: false });

  const updateScrollFades = () => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setFadeState({
      left: el.scrollLeft > 4,
      right: maxScroll > 4 && el.scrollLeft < maxScroll - 4,
    });
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // Scroll breadcrumb trail to show the active leaf (folder/page) while allowing swipe left
    const raf = window.requestAnimationFrame(() => {
      el.scrollLeft = el.scrollWidth;
      updateScrollFades();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeSection, pageTitle, breadcrumbFolders]);

  useEffect(() => {
    window.addEventListener('resize', updateScrollFades);
    return () => window.removeEventListener('resize', updateScrollFades);
  }, []);

  const maskImageStyle = useMemo<React.CSSProperties | undefined>(() => {
    if (fadeState.left && fadeState.right) {
      const mask =
        'linear-gradient(to right, transparent 0%, black 18px, black calc(100% - 20px), transparent 100%)';
      return { maskImage: mask, WebkitMaskImage: mask };
    }
    if (fadeState.left) {
      const mask = 'linear-gradient(to right, transparent 0%, black 18px, black 100%)';
      return { maskImage: mask, WebkitMaskImage: mask };
    }
    if (fadeState.right) {
      const mask = 'linear-gradient(to right, black 0%, black calc(100% - 20px), transparent 100%)';
      return { maskImage: mask, WebkitMaskImage: mask };
    }
    return undefined;
  }, [fadeState.left, fadeState.right]);

  const showBreadcrumbs = activeSection === 'editor' || activeSection === 'folder';

  return (
    <div
      aria-label="Mobil sayfa gezinme panelleri"
      className="pointer-events-none fixed left-3 right-3 bottom-[calc(64px+env(safe-area-inset-bottom))] z-30 lg:hidden flex items-center gap-2.5"
    >
      {/* Panel 1: Floating Oval Back / Forward Navigation Capsule */}
      <div className={`${CAPSULE_SURFACE_CLASS} flex items-center gap-0.5 shrink-0 px-1`}>
        <button
          type="button"
          onClick={onNavigateBack}
          disabled={!canGoBack}
          title="Geri git"
          aria-label="Geri git"
          className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/80 active:bg-[var(--bg-subtle)] disabled:text-[var(--text-muted)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
        >
          <ArrowLeft className="h-[17px] w-[17px]" />
        </button>
        <button
          type="button"
          onClick={onNavigateForward}
          disabled={!canGoForward}
          title="İleri git"
          aria-label="İleri git"
          className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/80 active:bg-[var(--bg-subtle)] disabled:text-[var(--text-muted)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
        >
          <ArrowRight className="h-[17px] w-[17px]" />
        </button>
      </div>

      {/* Panel 2: Independent Floating Oval Breadcrumb Capsule */}
      <div className={`${CAPSULE_SURFACE_CLASS} relative flex-1 min-w-0 overflow-hidden`}>
        <div
          ref={scrollRef}
          onScroll={updateScrollFades}
          style={maskImageStyle}
          className="flex items-center gap-1 h-full px-4 overflow-x-auto atlas-no-scrollbar whitespace-nowrap text-[13px]"
        >
          {showBreadcrumbs ? (
            <>
              <button
                type="button"
                onClick={onNavigateDashboard}
                className="shrink-0 py-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
              >
                Kütüphanem
              </button>

              {breadcrumbFolders.length === 0 && activeSection === 'editor' && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  <span className="shrink-0 text-[var(--text-muted)]">Genel</span>
                </>
              )}

              {breadcrumbFolders.map((folder, idx) => {
                const isActiveLeaf =
                  activeSection === 'folder' && idx === breadcrumbFolders.length - 1;
                return (
                  <React.Fragment key={folder.id}>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                    <button
                      type="button"
                      onClick={() => onSelectFolder(folder.id)}
                      className={`shrink-0 py-1.5 transition-colors ${
                        isActiveLeaf
                          ? 'font-semibold text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {folder.name}
                    </button>
                  </React.Fragment>
                );
              })}

              {activeSection === 'editor' && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  <span className="shrink-0 font-semibold text-[var(--text-primary)]">
                    {pageTitle || 'Başlıksız Sayfa'}
                  </span>
                </>
              )}
            </>
          ) : (
            <span className="shrink-0 font-semibold text-[var(--text-primary)]">{pageTitle}</span>
          )}
        </div>
      </div>
    </div>
  );
};
