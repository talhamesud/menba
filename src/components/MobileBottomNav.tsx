import React from 'react';
import { FolderOpen, Home, PlusCircle, Search, Settings } from 'lucide-react';
import type { NavSection } from '../types/models';

interface MobileBottomNavProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  onOpenSearch: () => void;
  onCreateNote: () => void;
  onOpenLibrary: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeSection,
  onNavigate,
  onOpenSearch,
  onCreateNote,
  onOpenLibrary,
}) => {
  const items = [
    {
      id: 'home',
      label: 'Ana Sayfa',
      icon: Home,
      active: activeSection === 'dashboard',
      onClick: () => onNavigate('dashboard'),
    },
    {
      id: 'search',
      label: 'Ara',
      icon: Search,
      active: false,
      onClick: onOpenSearch,
    },
    {
      id: 'new',
      label: 'Yeni',
      icon: PlusCircle,
      active: false,
      accent: true,
      onClick: onCreateNote,
    },
    {
      id: 'library',
      label: 'Kütüphane',
      icon: FolderOpen,
      active: activeSection === 'folder' || activeSection === 'all-notes',
      onClick: onOpenLibrary,
    },
    {
      id: 'settings',
      label: 'Ayarlar',
      icon: Settings,
      active: activeSection === 'settings',
      onClick: () => onNavigate('settings'),
    },
  ];

  return (
    <nav
      aria-label="Mobil alt gezinme"
      className="fixed bottom-0 left-0 right-0 z-40 lg:hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-[56px]">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`flex flex-col items-center justify-center min-h-[44px] gap-0.5 transition-colors ${
                item.accent
                  ? 'text-[var(--accent-primary)] font-semibold'
                  : item.active
                    ? 'text-[var(--accent-text)] font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-[20px] w-[20px]" />
              <span className="text-[10.5px] leading-none whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
