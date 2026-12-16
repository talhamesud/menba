export const ACCEPTED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const ACCEPTED_IMAGE_EXT_RE = /\.(jpe?g|png|webp)$/i;
const MAX_RAW_IMAGE_BYTES = 25 * 1024 * 1024; // 25 MB safety limit
const MAX_IMAGE_DIMENSION = 1440;
const IMAGE_EXPORT_QUALITY = 0.82;

export interface OptimizedImageResult {
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  alt: string;
}

export function validateImageFile(file: File): { ok: true } | { ok: false; error: string } {
  const mime = (file.type || '').toLowerCase();
  const hasAllowedMime = ACCEPTED_IMAGE_MIME_TYPES.has(mime);
  const hasAllowedExt = ACCEPTED_IMAGE_EXT_RE.test(file.name || '');

  if (!hasAllowedMime && !(mime === '' && hasAllowedExt)) {
    return {
      ok: false,
      error: 'Yalnızca JPG, JPEG, PNG ve WebP formatındaki görseller desteklenir.',
    };
  }

  if (file.size <= 0) {
    return {
      ok: false,
      error: 'Seçilen görsel dosyası boş görünüyor.',
    };
  }

  if (file.size > MAX_RAW_IMAGE_BYTES) {
    return {
      ok: false,
      error: 'Görsel dosyası çok büyük (en fazla 25 MB).',
    };
  }

  return { ok: true };
}

function loadImageElementFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const tempUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(tempUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(tempUrl);
      reject(new Error('Görsel dosyası okunamadı.'));
    };
    img.src = tempUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function supportsCanvasWebp(): boolean {
  try {
    const probe = document.createElement('canvas');
    probe.width = 2;
    probe.height = 2;
    return probe.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    return false;
  }
}

export function deriveImageAltFromFilename(filename: string): string {
  const clean = filename
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.slice(0, 140) || 'Not görseli';
}

export async function optimizeImageFile(file: File): Promise<OptimizedImageResult> {
  const validation = validateImageFile(file);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const img = await loadImageElementFromFile(file);
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  if (!naturalWidth || !naturalHeight) {
    throw new Error('Görsel boyutları okunamadı.');
  }

  const longestSide = Math.max(naturalWidth, naturalHeight);
  const scale = longestSide > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / longestSide : 1;
  const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      blob: file,
      mimeType: file.type || 'image/jpeg',
      width: naturalWidth,
      height: naturalHeight,
      alt: deriveImageAltFromFilename(file.name),
    };
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const webpOk = supportsCanvasWebp();
  const preferredMime = webpOk
    ? 'image/webp'
    : file.type === 'image/png'
      ? 'image/png'
      : 'image/jpeg';

  const encoded = await canvasToBlob(canvas, preferredMime, IMAGE_EXPORT_QUALITY);

  let finalBlob: Blob = encoded || file;
  let finalMime = encoded ? encoded.type || preferredMime : file.type || 'image/jpeg';

  // Keep original if it wasn't resized and original file is already smaller
  if (
    scale === 1 &&
    encoded &&
    encoded.size > file.size &&
    ACCEPTED_IMAGE_MIME_TYPES.has((file.type || '').toLowerCase())
  ) {
    finalBlob = file;
    finalMime = file.type;
  }

  return {
    blob: finalBlob,
    mimeType: finalMime,
    width: targetWidth,
    height: targetHeight,
    alt: deriveImageAltFromFilename(file.name),
  };
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Görsel verisi dönüştürülemedi.'));
      }
    };
    reader.onerror = () => reject(new Error('Görsel okuma hatası.'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(
    dataUrl.trim(),
  );
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64 = match[2];
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType });
  } catch {
    return null;
  }
}

export interface NormalizedCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CroppedImageResult {
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
}

export function clampNormalizedCropRect(
  rect: NormalizedCropRect,
  minSize = 0.08,
): NormalizedCropRect {
  const safeMin = Math.max(0.02, Math.min(0.5, minSize));
  const rawW = Number.isFinite(rect.width) ? rect.width : 1;
  const rawH = Number.isFinite(rect.height) ? rect.height : 1;
  const width = Math.max(safeMin, Math.min(1, rawW));
  const height = Math.max(safeMin, Math.min(1, rawH));

  const rawX = Number.isFinite(rect.x) ? rect.x : 0;
  const rawY = Number.isFinite(rect.y) ? rect.y : 0;
  const x = Math.max(0, Math.min(1 - width, rawX));
  const y = Math.max(0, Math.min(1 - height, rawY));

  return { x, y, width, height };
}

export function computeCropTargetDimensions(
  naturalWidth: number,
  naturalHeight: number,
  rect: NormalizedCropRect,
  maxDimension = MAX_IMAGE_DIMENSION,
): {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  targetWidth: number;
  targetHeight: number;
} {
  const safeNaturalW = Math.max(1, Math.round(naturalWidth));
  const safeNaturalH = Math.max(1, Math.round(naturalHeight));
  const clamped = clampNormalizedCropRect(rect, 0.02);

  const sx = Math.max(0, Math.min(safeNaturalW - 1, Math.round(clamped.x * safeNaturalW)));
  const sy = Math.max(0, Math.min(safeNaturalH - 1, Math.round(clamped.y * safeNaturalH)));
  const sw = Math.max(1, Math.min(safeNaturalW - sx, Math.round(clamped.width * safeNaturalW)));
  const sh = Math.max(1, Math.min(safeNaturalH - sy, Math.round(clamped.height * safeNaturalH)));

  const longestSide = Math.max(sw, sh);
  const scale = longestSide > maxDimension ? maxDimension / longestSide : 1;
  const targetWidth = Math.max(1, Math.round(sw * scale));
  const targetHeight = Math.max(1, Math.round(sh * scale));

  return { sx, sy, sw, sh, targetWidth, targetHeight };
}

export function loadImageFromSource(source: Blob | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const isBlob = source instanceof Blob;
    const url = isBlob ? URL.createObjectURL(source) : source;
    const img = new Image();
    img.onload = () => {
      if (isBlob) URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      if (isBlob) URL.revokeObjectURL(url);
      reject(new Error('Görsel kırpma için yüklenemedi.'));
    };
    img.src = url;
  });
}

export async function cropImageSource(
  source: Blob | string,
  crop: NormalizedCropRect,
  preferredOriginalMime?: string,
): Promise<CroppedImageResult> {
  const img = await loadImageFromSource(source);
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;
  if (!naturalWidth || !naturalHeight) {
    throw new Error('Görsel boyutları okunamadı.');
  }

  const { sx, sy, sw, sh, targetWidth, targetHeight } = computeCropTargetDimensions(
    naturalWidth,
    naturalHeight,
    crop,
  );

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Görsel kırpma alanı başlatılamadı.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);

  const webpOk = supportsCanvasWebp();
  const preferredMime = webpOk
    ? 'image/webp'
    : preferredOriginalMime === 'image/png'
      ? 'image/png'
      : 'image/jpeg';

  const encoded = await canvasToBlob(canvas, preferredMime, 0.86);
  if (!encoded) {
    throw new Error('Kırpılan görsel kaydedilemedi.');
  }

  return {
    blob: encoded,
    mimeType: encoded.type || preferredMime,
    width: targetWidth,
    height: targetHeight,
  };
}

