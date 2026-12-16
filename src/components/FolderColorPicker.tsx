import React from 'react';
import { Check } from 'lucide-react';
import { FOLDER_COLORS, getFolderColorOption, type FolderColorId } from '../config/folderColors';

interface FolderColorPickerProps {
  value?: FolderColorId;
  onChange: (color: FolderColorId | undefined) => void;
  size?: 'md' | 'sm';
  showHeader?: boolean;
  labelId?: string;
}

export const FolderColorPicker: React.FC<FolderColorPickerProps> = ({
  value,
  onChange,
  size = 'md',
  showHeader = true,
  labelId = 'folder-color-label',
}) => {
  const selectedLabel = getFolderColorOption(value)?.label ?? 'Varsayılan';
  const isSmall = size === 'sm';
  const swatchSizeClass = isSmall ? 'h-6 w-6' : 'h-8 w-8';
  const checkSizeClass = isSmall ? 'h-3 w-3' : 'h-3.5 w-3.5';

  return (
    <div>
      {showHeader && (
        <div className={`${isSmall ? 'mb-2' : 'mb-2'} flex items-center justify-between gap-2`}>
          <span
            id={labelId}
            className={
              isSmall
                ? 'text-[11px] font-medium text-[var(--text-muted)]'
                : 'text-sm font-medium text-[var(--text-secondary)]'
            }
          >
            Klasör Rengi
          </span>
          <span
            className={
              isSmall
                ? 'text-[11px] font-medium text-[var(--text-secondary)]'
                : 'text-xs font-medium text-[var(--text-muted)]'
            }
          >
            {selectedLabel}
          </span>
        </div>
      )}

      <div
        role="radiogroup"
        aria-labelledby={showHeader ? labelId : undefined}
        aria-label={showHeader ? undefined : 'Klasör rengi'}
        className={isSmall ? 'grid grid-cols-4 gap-2 justify-items-center' : 'flex flex-wrap items-center gap-2.5'}
      >
        <button
          type="button"
          role="radio"
          aria-checked={value === undefined}
          aria-label="Varsayılan"
          title="Varsayılan"
          onClick={() => onChange(undefined)}
          className={`relative flex ${swatchSizeClass} items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-transform hover:scale-105 ${
            value === undefined
              ? 'ring-2 ring-[var(--accent-primary)] ring-offset-2 ring-offset-[var(--bg-surface)]'
              : ''
          }`}
        >
          {value === undefined && <Check className={checkSizeClass} />}
        </button>

        {FOLDER_COLORS.map((option) => {
          const isSelected = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={option.label}
              title={option.label}
              onClick={() => onChange(option.id)}
              className={`relative flex ${swatchSizeClass} items-center justify-center rounded-full border border-black/10 dark:border-white/15 transition-transform hover:scale-105 ${
                option.swatchClass
              } ${
                isSelected
                  ? 'ring-2 ring-[var(--accent-primary)] ring-offset-2 ring-offset-[var(--bg-surface)]'
                  : ''
              }`}
            >
              {isSelected && (
                <Check
                  className={`${checkSizeClass} text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)]`}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
