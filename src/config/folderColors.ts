export const FOLDER_COLOR_IDS = [
  'sage',
  'lavender',
  'peach',
  'sky',
  'rose',
  'amber',
  'mint',
] as const;

export type FolderColorId = (typeof FOLDER_COLOR_IDS)[number];

export interface FolderColorOption {
  id: FolderColorId;
  label: string;
  /** Preview dot/swatch class for color pickers */
  swatchClass: string;
  /** Soft pastel surface background (light & dark theme) */
  bgClass: string;
  /** Readable icon tone (light & dark theme) */
  iconClass: string;
  /** Subtle matching text tone (light & dark theme) */
  textClass: string;
  /** Gentle matching border tone (light & dark theme) */
  borderClass: string;
}

export const FOLDER_COLORS: readonly FolderColorOption[] = [
  {
    id: 'sage',
    label: 'Adaçayı',
    swatchClass: 'bg-[#4F9E77] dark:bg-[#6BA185]',
    bgClass: 'bg-[#DCF2E6] dark:bg-[#23352D]',
    iconClass: 'text-[#1C6B49] dark:text-[#82C3A3]',
    textClass: 'text-[#17573B] dark:text-[#98D0B4]',
    borderClass: 'border-[#A7D9BE] dark:border-[#324B40]',
  },
  {
    id: 'lavender',
    label: 'Lavanta',
    swatchClass: 'bg-[#8668D9] dark:bg-[#937FB9]',
    bgClass: 'bg-[#ECE5FD] dark:bg-[#2B253A]',
    iconClass: 'text-[#5B3CC4] dark:text-[#B6A5DF]',
    textClass: 'text-[#492FA3] dark:text-[#C5B7E8]',
    borderClass: 'border-[#C8B8F5] dark:border-[#3F3654]',
  },
  {
    id: 'peach',
    label: 'Şeftali',
    swatchClass: 'bg-[#E87A48] dark:bg-[#C68567]',
    bgClass: 'bg-[#FFE9DD] dark:bg-[#392820]',
    iconClass: 'text-[#C24D1D] dark:text-[#E2A68B]',
    textClass: 'text-[#9E3D15] dark:text-[#EBB79F]',
    borderClass: 'border-[#F7C2A6] dark:border-[#52392D]',
  },
  {
    id: 'sky',
    label: 'Gökyüzü',
    swatchClass: 'bg-[#3B91E6] dark:bg-[#6E9AC2]',
    bgClass: 'bg-[#E0F0FF] dark:bg-[#202E3C]',
    iconClass: 'text-[#1B65B8] dark:text-[#8CBCE3]',
    textClass: 'text-[#155299] dark:text-[#A2CAE9]',
    borderClass: 'border-[#A9D1FA] dark:border-[#2F4458]',
  },
  {
    id: 'rose',
    label: 'Gül',
    swatchClass: 'bg-[#E05A84] dark:bg-[#BF7A90]',
    bgClass: 'bg-[#FCE4EC] dark:bg-[#39232A]',
    iconClass: 'text-[#B8325E] dark:text-[#E09DB1]',
    textClass: 'text-[#96264B] dark:text-[#E9B1C1]',
    borderClass: 'border-[#F5B4C9] dark:border-[#52333D]',
  },
  {
    id: 'amber',
    label: 'Kehribar',
    swatchClass: 'bg-[#DF9B24] dark:bg-[#BA9752]',
    bgClass: 'bg-[#FDF1D2] dark:bg-[#352D1D]',
    iconClass: 'text-[#AD6707] dark:text-[#DFC17E]',
    textClass: 'text-[#8C5204] dark:text-[#E8CE94]',
    borderClass: 'border-[#F3D58D] dark:border-[#4C4029]',
  },
  {
    id: 'mint',
    label: 'Nane',
    swatchClass: 'bg-[#27A698] dark:bg-[#62A89F]',
    bgClass: 'bg-[#D8F5F0] dark:bg-[#1E3330]',
    iconClass: 'text-[#0F766B] dark:text-[#7BC7BE]',
    textClass: 'text-[#0C5E55] dark:text-[#93D3CB]',
    borderClass: 'border-[#98DFD5] dark:border-[#2D4B47]',
  },
] as const;

export const FOLDER_COLOR_MAP: Readonly<Record<FolderColorId, FolderColorOption>> =
  FOLDER_COLORS.reduce(
    (acc, option) => {
      acc[option.id] = option;
      return acc;
    },
    {} as Record<FolderColorId, FolderColorOption>,
  );

const FOLDER_COLOR_ID_SET: ReadonlySet<string> = new Set(FOLDER_COLOR_IDS);

export function isValidFolderColor(value: unknown): value is FolderColorId {
  return typeof value === 'string' && FOLDER_COLOR_ID_SET.has(value);
}

export function normalizeFolderColor(value: unknown): FolderColorId | undefined {
  return isValidFolderColor(value) ? value : undefined;
}

export const DEFAULT_FOLDER_ICON_CLASS = 'text-[var(--text-muted)]';

export function getFolderColorOption(color?: FolderColorId): FolderColorOption | undefined {
  if (!color || !isValidFolderColor(color)) {
    return undefined;
  }
  return FOLDER_COLOR_MAP[color];
}

export function getFolderIconClass(color?: FolderColorId): string {
  return getFolderColorOption(color)?.iconClass ?? DEFAULT_FOLDER_ICON_CLASS;
}
