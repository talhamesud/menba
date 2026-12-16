import type React from 'react';
import type { CoverAspectRatio } from '../types/models';

export interface CoverRatioOption {
  id: CoverAspectRatio;
  label: string;
  shortLabel: string;
  cssRatio: string;
  numericRatio: number;
}

export const COVER_RATIO_OPTIONS: CoverRatioOption[] = [
  {
    id: '32:9',
    label: '32:9 · Varsayılan',
    shortLabel: '32:9',
    cssRatio: '32 / 9',
    numericRatio: 32 / 9,
  },
  {
    id: '16:9',
    label: '16:9 · Geniş',
    shortLabel: '16:9',
    cssRatio: '16 / 9',
    numericRatio: 16 / 9,
  },
  {
    id: '4:1',
    label: '4:1 · İnce',
    shortLabel: '4:1',
    cssRatio: '4 / 1',
    numericRatio: 4,
  },
];

export function normalizeCoverAspectRatio(value?: CoverAspectRatio | null): CoverAspectRatio {
  if (value === '16:9' || value === '4:1' || value === '32:9') return value;
  return '32:9';
}

export function clampCoverPosition(value: number | undefined, fallback = 50): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10));
}

export function clampCoverScale(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(2.5, Math.round(value * 100) / 100));
}

export function getCoverCssAspectRatio(ratio?: CoverAspectRatio | null): string {
  const normalized = normalizeCoverAspectRatio(ratio);
  if (normalized === '16:9') return '16 / 9';
  if (normalized === '4:1') return '4 / 1';
  return '32 / 9';
}

export function getCoverEditorContainerClass(ratio?: CoverAspectRatio | null): string {
  const normalized = normalizeCoverAspectRatio(ratio);
  if (normalized === '16:9') {
    return 'aspect-[16/9] min-h-[156px] max-h-[340px] sm:max-h-[380px]';
  }
  if (normalized === '4:1') {
    return 'aspect-[4/1] min-h-[112px] sm:min-h-[140px]';
  }
  return 'aspect-[32/9] min-h-[126px] sm:min-h-[180px]';
}

export function getCoverImageStyle(params: {
  positionX?: number;
  positionY?: number;
  scale?: number;
}): React.CSSProperties {
  const x = clampCoverPosition(params.positionX, 50);
  const y = clampCoverPosition(params.positionY, 50);
  const scale = clampCoverScale(params.scale);

  return {
    objectFit: 'cover',
    objectPosition: `${x}% ${y}%`,
    ...(scale > 1
      ? {
          transform: `scale(${scale})`,
          transformOrigin: `${x}% ${y}%`,
        }
      : {}),
  };
}
