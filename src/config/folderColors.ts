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
    swatchClass: 'bg-[#86B39B] dark:bg-[#6BA185]',
    bgClass: 'bg-[#E6EFE9] dark:bg-[#23352D]',
    iconClass: 'text-[#2D624C] dark:text-[#82C3A3]',
    textClass: 'text-[#255240] dark:text-[#98D0B4]',
    borderClass: 'border-[#CBDCD1] dark:border-[#324B40]',
  },
  {
    id: 'lavender',
    label: 'Lavanta',
    swatchClass: 'bg-[#A692CC] dark:bg-[#937FB9]',
    bgClass: 'bg-[#EFEAF8] dark:bg-[#2B253A]',
    iconClass: 'text-[#5E4A8A] dark:text-[#B6A5DF]',
    textClass: 'text-[#4F3D75] dark:text-[#C5B7E8]',
    borderClass: 'border-[#DCD2EE] dark:border-[#3F3654]',
  },
  {
    id: 'peach',
    label: 'Şeftali',
    swatchClass: 'bg-[#DF9D7E] dark:bg-[#C68567]',
    bgClass: 'bg-[#FAECE3] dark:bg-[#392820]',
    iconClass: 'text-[#9B5132] dark:text-[#E2A68B]',
    textClass: 'text-[#844328] dark:text-[#EBB79F]',
    borderClass: 'border-[#EED4C4] dark:border-[#52392D]',
  },
  {
    id: 'sky',
    label: 'Gökyüzü',
    swatchClass: 'bg-[#83B0D8] dark:bg-[#6E9AC2]',
    bgClass: 'bg-[#E7F0F9] dark:bg-[#202E3C]',
    iconClass: 'text-[#2D608B] dark:text-[#8CBCE3]',
    textClass: 'text-[#244F74] dark:text-[#A2CAE9]',
    borderClass: 'border-[#CCE0F2] dark:border-[#2F4458]',
  },
  {
    id: 'rose',
    label: 'Gül',
    swatchClass: 'bg-[#D890A6] dark:bg-[#BF7A90]',
    bgClass: 'bg-[#F9E9EE] dark:bg-[#39232A]',
    iconClass: 'text-[#99415D] dark:text-[#E09DB1]',
    textClass: 'text-[#82354E] dark:text-[#E9B1C1]',
    borderClass: 'border-[#EED0D9] dark:border-[#52333D]',
  },
  {
    id: 'amber',
    label: 'Kehribar',
    swatchClass: 'bg-[#D3AE68] dark:bg-[#BA9752]',
    bgClass: 'bg-[#F8F0DC] dark:bg-[#352D1D]',
    iconClass: 'text-[#8B621B] dark:text-[#DFC17E]',
    textClass: 'text-[#755115] dark:text-[#E8CE94]',
    borderClass: 'border-[#EAE0BF] dark:border-[#4C4029]',
  },
  {
    id: 'mint',
    label: 'Nane',
    swatchClass: 'bg-[#78BDB4] dark:bg-[#62A89F]',
    bgClass: 'bg-[#E3F3F0] dark:bg-[#1E3330]',
    iconClass: 'text-[#226A62] dark:text-[#7BC7BE]',
    textClass: 'text-[#1B5751] dark:text-[#93D3CB]',
    borderClass: 'border-[#C4E4DE] dark:border-[#2D4B47]',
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
