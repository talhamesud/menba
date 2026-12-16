import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Menu,
  Moon,
  PanelLeftOpen,
  PanelRight,
  Plus,
  Search,
  Sun,
} from 'lucide-react';
import type { Folder, NavSection, ThemeMode } from '../types/models';

interface TopBarProps {
  activeSection: NavSection;
  pageTitle: string;
  breadcrumbFolders: Folder[];
  sidebarCollapsed: boolean;
  inspectorOpen: boolean;
  showInspectorToggle: boolean;
  theme: ThemeMode;
  onExpandSidebar: () => void;
  onOpenMobileMenu: () => void;
  onOpenSearch: () => void;
  onCreateNote: () => void;
  onToggleInspector: () => void;
  onToggleTheme: () => void;
  onSelectFolder: (folderId: string) => void;
  onNavigateDashboard: () => void;
  canGoBack?: boolean;
  canGoForward?: boolean;
  onNavigateBack?: () => void;
  onNavigateForward?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  pageTitle,
  breadcrumbFolders,
  sidebarCollapsed,
  inspectorOpen,
  showInspectorToggle,
  theme,
  onExpandSidebar,
  onOpenMobileMenu,
  onOpenSearch,
  onCreateNote,
  onToggleInspector,
  onToggleTheme,
  onSelectFolder,
  onNavigateDashboard,
  canGoBack = false,
  canGoForward = false,
  onNavigateBack,
  onNavigateForward,
}) => {
  return (
    <header className="sticky top-0 z-30 h-[54px] lg:h-14 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/92 backdrop-blur-md px-3 sm:px-6 flex items-center justify-between gap-3">
      {/* Left: Menu/Collapse + Title or Breadcrumb */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Menüyü aç"
          className="flex lg:hidden min-h-[44px] min-w-[44px] -ml-1.5 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          <Menu className="h-5 w-5" />
        </button>

        {sidebarCollapsed && (
          <button
            type="button"
            onClick={onExpandSidebar}
            title="Kenar çubuğunu aç"
            aria-label="Kenar çubuğunu aç"
            className="hidden lg:flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}

        {activeSection !== 'editor' && canGoForward && (onNavigateBack || onNavigateForward) && (
          <div className="flex items-center gap-0.5 shrink-0">
            {onNavigateBack && (
              <button
                type="button"
                onClick={onNavigateBack}
                disabled={!canGoBack}
                title="Geri git"
                aria-label="Geri git"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            {onNavigateForward && (
              <button
                type="button"
                onClick={onNavigateForward}
                disabled={!canGoForward}
                title="İleri git"
                aria-label="İleri git"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {(activeSection === 'editor' || activeSection === 'folder') && breadcrumbFolders.length > 0 ? (
          <nav aria-label="Konum" className="flex items-center gap-1 min-w-0 text-sm">
            <button
              type="button"
              onClick={onNavigateDashboard}
              className="hidden sm:inline text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0"
            >
              Kütüphanem
            </button>
            {breadcrumbFolders.map((folder, idx) => {
              const isLast = idx === breadcrumbFolders.length - 1 && activeSection === 'folder';
              return (
                <React.Fragment key={folder.id}>
                  <ChevronRight
                    className={`h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] ${
                      idx === 0 ? 'hidden sm:inline' : ''
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => onSelectFolder(folder.id)}
                    className={`truncate max-w-[140px] sm:max-w-[180px] transition-colors ${
                      isLast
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
                <span className="truncate font-medium text-[var(--text-primary)]">
                  {pageTitle || 'Başlıksız Sayfa'}
                </span>
              </>
            )}
          </nav>
        ) : (
          <h1 className="text-[15px] font-semibold text-[var(--text-primary)] truncate">
            {pageTitle}
          </h1>
        )}
      </div>

      {/* Right: Search + Quick Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenSearch}
          className="hidden sm:flex items-center justify-between gap-4 h-9 w-56 lg:w-64 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-secondary)] transition-colors"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span>Notlarda ve etiketlerde ara…</span>
          </span>
          <kbd className="font-mono-tabular text-[11px] text-[var(--text-muted)] shrink-0">
            Ctrl K
          </kbd>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'light' ? 'Koyu temaya geç' : 'Açık temaya geç'}
          className="flex lg:hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
        >
          {theme === 'light' ? <Moon className="h-[18px] w-[18px]" /> : <Sun className="h-[18px] w-[18px]" />}
        </button>

        {showInspectorToggle && (
          <button
            type="button"
            onClick={onToggleInspector}
            title={inspectorOpen ? 'Bilgi panelini gizle' : 'Bilgi panelini göster'}
            aria-label={inspectorOpen ? 'Bilgi panelini gizle' : 'Bilgi panelini göster'}
            className={`hidden xl:flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
              inspectorOpen
                ? 'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <PanelRight className="h-4 w-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onCreateNote}
          className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-[13px] font-medium bg-[var(--accent-primary)] text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span>Yeni Sayfa</span>
        </button>
      </div>
    </header>
  );
};
