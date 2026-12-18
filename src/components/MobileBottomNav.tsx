import React from 'react';
import {
  Bell,
  FileText,
  FolderOpen,
  Home,
  PlusCircle,
  Search,
  Settings,
  Star,
  Tag,
} from 'lucide-react';
import { normalizeMobileNavItems } from '../config/preferencesDefaults';
import type { MobileNavItemId, NavSection } from '../types/models';

interface MobileBottomNavProps {
  activeSection: NavSection;
  navItems?: MobileNavItemId[];
  iconOnly?: boolean;
  isLibraryOpen?: boolean;
  isSearchOpen?: boolean;
  isQuickCreateOpen?: boolean;
  onNavigate: (section: NavSection) => void;
  onOpenSearch: () => void;
  onOpenQuickCreate: () => void;
  onOpenLibrary: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeSection,
  navItems,
  iconOnly = false,
  isLibraryOpen = false,
  isSearchOpen = false,
  isQuickCreateOpen = false,
  onNavigate,
  onOpenSearch,
  onOpenQuickCreate,
  onOpenLibrary,
}) => {
  const slots = normalizeMobileNavItems(navItems);

  const getSlotConfig = (id: MobileNavItemId) => {
    switch (id) {
      case 'dashboard':
        return {
          label: 'Ana Sayfa',
          icon: Home,
          active: activeSection === 'dashboard' && !isLibraryOpen && !isSearchOpen,
          accent: false,
          onClick: () => onNavigate('dashboard'),
        };
      case 'search':
        return {
          label: 'Ara',
          icon: Search,
          active: isSearchOpen,
          accent: false,
          onClick: onOpenSearch,
        };
      case 'all-notes':
        return {
          label: 'Tüm Notlar',
          icon: FileText,
          active: activeSection === 'all-notes' && !isLibraryOpen,
          accent: false,
          onClick: () => onNavigate('all-notes'),
        };
      case 'favorites':
        return {
          label: 'Favoriler',
          icon: Star,
          active: activeSection === 'favorites' && !isLibraryOpen,
          accent: false,
          onClick: () => onNavigate('favorites'),
        };
      case 'tags':
        return {
          label: 'Etiketler',
          icon: Tag,
          active: activeSection === 'tags' && !isLibraryOpen,
          accent: false,
          onClick: () => onNavigate('tags'),
        };
      case 'reminders':
        return {
          label: 'Hatırlatma',
          icon: Bell,
          active: activeSection === 'reminders' && !isLibraryOpen,
          accent: false,
          onClick: () => onNavigate('reminders'),
        };
      case 'library':
        return {
          label: 'Kütüphane',
          icon: FolderOpen,
          active: isLibraryOpen || activeSection === 'library' || activeSection === 'folder',
          accent: false,
          onClick: onOpenLibrary,
        };
      case 'new':
        return {
          label: 'Yeni',
          icon: PlusCircle,
          active: isQuickCreateOpen,
          accent: false,
          onClick: onOpenQuickCreate,
        };
      case 'settings':
        return {
          label: 'Ayarlar',
          icon: Settings,
          active: activeSection === 'settings' && !isLibraryOpen,
          accent: false,
          onClick: () => onNavigate('settings'),
        };
    }
  };

  return (
    <nav
      aria-label="Mobil alt gezinme"
      className="fixed bottom-0 left-0 right-0 z-40 lg:hidden bg-transparent pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-[56px]">
        {slots.map((slotId) => {
          const item = getSlotConfig(slotId);
          const Icon = item.icon;
          return (
            <button
              key={slotId}
              type="button"
              onClick={item.onClick}
              aria-label={item.label}
              title={item.label}
              aria-current={item.active ? 'page' : undefined}
              className={`flex flex-col items-center justify-center min-h-[44px] min-w-0 px-1 ${
                iconOnly ? '' : 'gap-0.5'
              } transition-colors ${
                item.accent
                  ? 'text-[var(--accent-primary)] font-semibold'
                  : item.active
                    ? 'text-[var(--accent-text)] font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className={`${iconOnly ? 'h-[21px] w-[21px]' : 'h-[20px] w-[20px]'} shrink-0`} />
              {!iconOnly && (
                <span className="max-w-full truncate text-[10.5px] leading-none">
                  {item.label}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
