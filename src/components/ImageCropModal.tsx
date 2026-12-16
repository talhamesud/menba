import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Crop, RotateCcw, X } from 'lucide-react';
import {
  type CroppedImageResult,
  type NormalizedCropRect,
  clampNormalizedCropRect,
  computeCropTargetDimensions,
  cropImageSource,
} from '../utils/imageUtils';

interface ImageCropModalProps {
  open: boolean;
  imageSource: Blob | string | null;
  imageAlt?: string;
  mimeType?: string;
  onCancel: () => void;
  onApply: (result: CroppedImageResult) => Promise<void> | void;
}

type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'w' | 'e';

interface AspectPreset {
  id: string;
  label: string;
  ratio: number | null;
}

const ASPECT_PRESETS: AspectPreset[] = [
  { id: 'free', label: 'Serbest', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
];

const INITIAL_CROP_RECT: NormalizedCropRect = {
  x: 0.06,
  y: 0.06,
  width: 0.88,
  height: 0.88,
};

const MIN_CROP_SIZE = 0.08;

function buildCenteredRectForRatio(
  pixelRatio: number,
  naturalWidth: number,
  naturalHeight: number,
): NormalizedCropRect {
  const normRatio = pixelRatio * (naturalHeight / Math.max(1, naturalWidth));
  let width = 0.86;
  let height = width / normRatio;
  if (height > 0.86) {
    height = 0.86;
    width = height * normRatio;
  }
  width = Math.max(MIN_CROP_SIZE, Math.min(1, width));
  height = Math.max(MIN_CROP_SIZE, Math.min(1, height));
  return clampNormalizedCropRect({
    x: (1 - width) / 2,
    y: (1 - height) / 2,
    width,
    height,
  });
}

export const ImageCropModal: React.FC<ImageCropModalProps> = ({
  open,
  imageSource,
  imageAlt = 'Not görseli',
  mimeType,
  onCancel,
  onApply,
}) => {
  const stageOuterRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);

  const [displaySrc, setDisplaySrc] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 320,
    height: 260,
  });
  const [cropRect, setCropRect] = useState<NormalizedCropRect>(INITIAL_CROP_RECT);
  const [aspectId, setAspectId] = useState<string>('free');
  const [isApplying, setIsApplying] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const dragStateRef = useRef<{
    handle: DragHandle;
    startX: number;
    startY: number;
    startRect: NormalizedCropRect;
    boxWidth: number;
    boxHeight: number;
    normRatio: number | null;
  } | null>(null);

  const activePreset = useMemo(
    () => ASPECT_PRESETS.find((p) => p.id === aspectId) ?? ASPECT_PRESETS[0],
    [aspectId],
  );

  // Create safe preview URL for Blob or reuse string source
  useEffect(() => {
    if (!open || !imageSource) {
      setDisplaySrc(null);
      setNaturalSize(null);
      loadedImageRef.current = null;
      return;
    }

    setLoadError(null);
    setCropRect(INITIAL_CROP_RECT);
    setAspectId('free');
    setIsApplying(false);

    if (imageSource instanceof Blob) {
      const url = URL.createObjectURL(imageSource);
      setDisplaySrc(url);
      return () => URL.revokeObjectURL(url);
    }

    setDisplaySrc(imageSource);
    return undefined;
  }, [open, imageSource]);

  // Measure outer stage container cleanly on resize
  useEffect(() => {
    if (!open) return;
    const el = stageOuterRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 20 && rect.height > 20) {
        setStageSize({
          width: Math.floor(rect.width),
          height: Math.floor(rect.height),
        });
      }
    };

    updateSize();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    observer?.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [open]);

  // Escape closes modal unless applying
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isApplying) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isApplying, onCancel]);

  const imageBox = useMemo(() => {
    if (!naturalSize) {
      return { width: 280, height: 210 };
    }
    const maxW = Math.max(160, stageSize.width - 16);
    const maxH = Math.max(150, stageSize.height - 16);
    const scale = Math.min(maxW / naturalSize.width, maxH / naturalSize.height);
    return {
      width: Math.max(120, Math.round(naturalSize.width * scale)),
      height: Math.max(100, Math.round(naturalSize.height * scale)),
    };
  }, [naturalSize, stageSize]);

  const targetDimensions = useMemo(() => {
    if (!naturalSize) return null;
    return computeCropTargetDimensions(naturalSize.width, naturalSize.height, cropRect);
  }, [naturalSize, cropRect]);

  // Render live cropped preview onto canvas
  useEffect(() => {
    if (!open || !naturalSize || !targetDimensions) return;
    const canvas = previewCanvasRef.current;
    const img = loadedImageRef.current;
    if (!canvas || !img) return;

    const rafId = window.requestAnimationFrame(() => {
      const previewMaxSide = window.innerWidth >= 1024 ? 220 : 96;
      const scale = Math.min(
        previewMaxSide / Math.max(1, targetDimensions.sw),
        previewMaxSide / Math.max(1, targetDimensions.sh),
        1,
      );
      const pw = Math.max(1, Math.round(targetDimensions.sw * scale));
      const ph = Math.max(1, Math.round(targetDimensions.sh * scale));

      if (canvas.width !== pw) canvas.width = pw;
      if (canvas.height !== ph) canvas.height = ph;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, pw, ph);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(
        img,
        targetDimensions.sx,
        targetDimensions.sy,
        targetDimensions.sw,
        targetDimensions.sh,
        0,
        0,
        pw,
        ph,
      );
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [open, naturalSize, targetDimensions]);

  const handleSelectAspect = (preset: AspectPreset) => {
    setAspectId(preset.id);
    if (!naturalSize) return;
    if (preset.ratio === null) return;
    setCropRect(buildCenteredRectForRatio(preset.ratio, naturalSize.width, naturalSize.height));
  };

  const handleResetCrop = () => {
    setAspectId('free');
    setCropRect({ x: 0, y: 0, width: 1, height: 1 });
  };

  const startDrag = (handle: DragHandle, e: React.PointerEvent) => {
    if (isApplying || !naturalSize) return;
    e.preventDefault();
    e.stopPropagation();

    const normRatio =
      activePreset.ratio !== null
        ? activePreset.ratio * (naturalSize.height / Math.max(1, naturalSize.width))
        : null;

    dragStateRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startRect: { ...cropRect },
      boxWidth: Math.max(1, imageBox.width),
      boxHeight: Math.max(1, imageBox.height),
      normRatio,
    };
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;

      const dx = (e.clientX - drag.startX) / drag.boxWidth;
      const dy = (e.clientY - drag.startY) / drag.boxHeight;
      const s = drag.startRect;

      if (drag.handle === 'move') {
        setCropRect(
          clampNormalizedCropRect({
            x: Math.max(0, Math.min(1 - s.width, s.x + dx)),
            y: Math.max(0, Math.min(1 - s.height, s.y + dy)),
            width: s.width,
            height: s.height,
          }),
        );
        return;
      }

      // Freeform resize
      if (drag.normRatio === null) {
        let left = s.x;
        let top = s.y;
        let right = s.x + s.width;
        let bottom = s.y + s.height;

        if (drag.handle.includes('w')) {
          left = Math.max(0, Math.min(right - MIN_CROP_SIZE, s.x + dx));
        }
        if (drag.handle.includes('e')) {
          right = Math.min(1, Math.max(left + MIN_CROP_SIZE, s.x + s.width + dx));
        }
        if (drag.handle.includes('n')) {
          top = Math.max(0, Math.min(bottom - MIN_CROP_SIZE, s.y + dy));
        }
        if (drag.handle.includes('s')) {
          bottom = Math.min(1, Math.max(top + MIN_CROP_SIZE, s.y + s.height + dy));
        }

        setCropRect(
          clampNormalizedCropRect({
            x: left,
            y: top,
            width: right - left,
            height: bottom - top,
          }),
        );
        return;
      }

      // Aspect-locked resize
      const r = drag.normRatio;
      const minW = Math.max(MIN_CROP_SIZE, MIN_CROP_SIZE * r);
      const minH = Math.max(MIN_CROP_SIZE, MIN_CROP_SIZE / r);

      if (
        drag.handle === 'nw' ||
        drag.handle === 'ne' ||
        drag.handle === 'sw' ||
        drag.handle === 'se'
      ) {
        const anchorX = drag.handle.includes('w') ? s.x + s.width : s.x;
        const anchorY = drag.handle.includes('n') ? s.y + s.height : s.y;
        const maxAvailW = drag.handle.includes('w') ? anchorX : 1 - anchorX;
        const maxAvailH = drag.handle.includes('n') ? anchorY : 1 - anchorY;

        const maxW = Math.min(maxAvailW, maxAvailH * r);
        const rawTargetW = drag.handle.includes('w') ? s.width - dx : s.width + dx;
        const rawTargetH = drag.handle.includes('n') ? s.height - dy : s.height + dy;

        const useWidthDriver = Math.abs(dx) >= Math.abs(dy);
        let nextW = useWidthDriver ? rawTargetW : rawTargetH * r;
        nextW = Math.max(minW, Math.min(maxW, nextW));
        let nextH = nextW / r;
        if (nextH < minH) {
          nextH = minH;
          nextW = nextH * r;
        }
        if (nextW > maxAvailW || nextH > maxAvailH) {
          nextW = maxW;
          nextH = nextW / r;
        }

        const nextX = drag.handle.includes('w') ? anchorX - nextW : anchorX;
        const nextY = drag.handle.includes('n') ? anchorY - nextH : anchorY;
        setCropRect(
          clampNormalizedCropRect({ x: nextX, y: nextY, width: nextW, height: nextH }),
        );
        return;
      }

      // Edge handles with aspect ratio lock
      if (drag.handle === 'w' || drag.handle === 'e') {
        const anchorX = drag.handle === 'w' ? s.x + s.width : s.x;
        const centerY = s.y + s.height / 2;
        const maxAvailW = drag.handle === 'w' ? anchorX : 1 - anchorX;
        const maxAvailH = 2 * Math.min(centerY, 1 - centerY);
        const maxW = Math.min(maxAvailW, maxAvailH * r);
        const rawW = drag.handle === 'w' ? s.width - dx : s.width + dx;
        const nextW = Math.max(minW, Math.min(maxW, rawW));
        const nextH = nextW / r;
        const nextX = drag.handle === 'w' ? anchorX - nextW : anchorX;
        const nextY = Math.max(0, Math.min(1 - nextH, centerY - nextH / 2));
        setCropRect(
          clampNormalizedCropRect({ x: nextX, y: nextY, width: nextW, height: nextH }),
        );
      } else {
        const anchorY = drag.handle === 'n' ? s.y + s.height : s.y;
        const centerX = s.x + s.width / 2;
        const maxAvailH = drag.handle === 'n' ? anchorY : 1 - anchorY;
        const maxAvailW = 2 * Math.min(centerX, 1 - centerX);
        const maxH = Math.min(maxAvailH, maxAvailW / r);
        const rawH = drag.handle === 'n' ? s.height - dy : s.height + dy;
        const nextH = Math.max(minH, Math.min(maxH, rawH));
        const nextW = nextH * r;
        const nextY = drag.handle === 'n' ? anchorY - nextH : anchorY;
        const nextX = Math.max(0, Math.min(1 - nextW, centerX - nextW / 2));
        setCropRect(
          clampNormalizedCropRect({ x: nextX, y: nextY, width: nextW, height: nextH }),
        );
      }
    };

    const onPointerUp = () => {
      dragStateRef.current = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const handleConfirmApply = useCallback(async () => {
    if (!imageSource || isApplying) return;
    setIsApplying(true);
    setLoadError(null);
    try {
      const result = await cropImageSource(imageSource, cropRect, mimeType);
      await onApply(result);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Görsel kırpılırken bir hata oluştu.');
      setIsApplying(false);
    }
  }, [imageSource, isApplying, cropRect, mimeType, onApply]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-2 sm:p-4"
      onClick={() => {
        if (!isApplying) onCancel();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="atlas-crop-dialog-title"
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-4xl max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-popover)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <Crop className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="atlas-crop-dialog-title"
                className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate"
              >
                Görseli Kırp
              </h2>
              <p className="hidden sm:block text-xs text-[var(--text-muted)] truncate">
                Çerçeveyi sürükleyerek veya köşelerden çekerek kırpma alanını belirleyin.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleResetCrop}
              disabled={isApplying}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-45"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Sıfırla</span>
            </button>
            <button
              type="button"
              onClick={onCancel}
              disabled={isApplying}
              aria-label="Kırpma penceresini kapat"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-45"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mobile Aspect Ratio Presets */}
        <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3 py-2 atlas-no-scrollbar">
          {ASPECT_PRESETS.map((preset) => {
            const active = aspectId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectAspect(preset)}
                className={`min-h-[34px] shrink-0 rounded-lg px-3 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-on-primary)]'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Body: Interactive Stage + Preview Sidebar */}
        <div className="flex flex-1 min-h-0 flex-col lg:flex-row">
          {/* Interactive Crop Stage */}
          <div
            ref={stageOuterRef}
            className="relative flex flex-1 min-h-[220px] sm:min-h-[320px] lg:min-h-[400px] items-center justify-center overflow-hidden bg-[#111413] p-2 sm:p-4 select-none touch-none"
          >
            {displaySrc && (
              <div
                style={{
                  width: `${imageBox.width}px`,
                  height: `${imageBox.height}px`,
                }}
                className="relative overflow-hidden rounded-sm shadow-lg"
              >
                <img
                  src={displaySrc}
                  alt={imageAlt}
                  draggable={false}
                  onLoad={(e) => {
                    const imgEl = e.currentTarget;
                    loadedImageRef.current = imgEl;
                    setNaturalSize({
                      width: imgEl.naturalWidth || imgEl.width,
                      height: imgEl.naturalHeight || imgEl.height,
                    });
                  }}
                  onError={() => setLoadError('Görsel kırpma önizlemesi yüklenemedi.')}
                  className="block h-full w-full select-none pointer-events-none"
                />

                {naturalSize && (
                  <div
                    role="region"
                    aria-label="Kırpma alanı"
                    onPointerDown={(e) => startDrag('move', e)}
                    style={{
                      left: `${cropRect.x * 100}%`,
                      top: `${cropRect.y * 100}%`,
                      width: `${cropRect.width * 100}%`,
                      height: `${cropRect.height * 100}%`,
                      boxShadow: '0 0 0 9999px rgba(10, 12, 11, 0.65)',
                    }}
                    className="absolute cursor-move border-2 border-white touch-none"
                  >
                    {/* Rule-of-thirds overlay lines */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/30"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/30"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/30"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/30"
                    />

                    {/* 4 Corner Handles (44px touch hit target) */}
                    {(
                      [
                        { id: 'nw', cls: 'left-0 top-0 cursor-nwse-resize', label: 'Sol üst kırpma tutamacı' },
                        { id: 'ne', cls: 'left-full top-0 cursor-nesw-resize', label: 'Sağ üst kırpma tutamacı' },
                        { id: 'sw', cls: 'left-0 top-full cursor-nesw-resize', label: 'Sol alt kırpma tutamacı' },
                        { id: 'se', cls: 'left-full top-full cursor-nwse-resize', label: 'Sağ alt kırpma tutamacı' },
                      ] as const
                    ).map((corner) => (
                      <button
                        key={corner.id}
                        type="button"
                        aria-label={corner.label}
                        onPointerDown={(e) => startDrag(corner.id, e)}
                        className={`absolute ${corner.cls} -translate-x-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center touch-none focus:outline-none`}
                      >
                        <span className="h-3.5 w-3.5 rounded-full border-2 border-[var(--accent-primary)] bg-white shadow-md" />
                      </button>
                    ))}

                    {/* 4 Edge Handles */}
                    {(
                      [
                        { id: 'n', cls: 'left-1/2 top-0 cursor-ns-resize', bar: 'h-1.5 w-7', label: 'Üst kenar tutamacı' },
                        { id: 's', cls: 'left-1/2 top-full cursor-ns-resize', bar: 'h-1.5 w-7', label: 'Alt kenar tutamacı' },
                        { id: 'w', cls: 'left-0 top-1/2 cursor-ew-resize', bar: 'h-7 w-1.5', label: 'Sol kenar tutamacı' },
                        { id: 'e', cls: 'left-full top-1/2 cursor-ew-resize', bar: 'h-7 w-1.5', label: 'Sağ kenar tutamacı' },
                      ] as const
                    ).map((edge) => (
                      <button
                        key={edge.id}
                        type="button"
                        aria-label={edge.label}
                        onPointerDown={(e) => startDrag(edge.id, e)}
                        className={`absolute ${edge.cls} -translate-x-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center touch-none focus:outline-none`}
                      >
                        <span className={`${edge.bar} rounded-full bg-white shadow-sm`} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Live Preview & Desktop Ratio Presets */}
          <div className="flex flex-row lg:flex-col items-center lg:items-stretch justify-between lg:justify-start gap-3 border-t lg:border-t-0 lg:border-l border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3.5 py-2.5 lg:p-4 lg:w-64 shrink-0">
            <div className="hidden lg:block space-y-2">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">En-Boy Oranı</p>
              <div className="grid grid-cols-3 gap-1.5">
                {ASPECT_PRESETS.map((preset) => {
                  const active = aspectId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectAspect(preset)}
                      className={`h-8 rounded-lg text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[var(--accent-primary)] text-[var(--accent-on-primary)]'
                          : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center lg:flex-col lg:items-stretch gap-3 flex-1 min-w-0">
              <p className="hidden lg:block text-xs font-semibold text-[var(--text-secondary)] pt-2 border-t border-[var(--border-subtle)]">
                Canlı Önizleme
              </p>

              <div className="flex h-14 w-16 lg:h-40 lg:w-full shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
                <canvas
                  ref={previewCanvasRef}
                  aria-label="Kırpılmış görsel önizlemesi"
                  className="max-h-full max-w-full rounded object-contain"
                />
              </div>

              <div className="min-w-0 flex-1 lg:flex-none space-y-0.5">
                <p className="text-[11px] font-medium text-[var(--text-muted)] lg:hidden">
                  Önizleme
                </p>
                {targetDimensions ? (
                  <p className="text-xs font-medium tabular-nums text-[var(--text-primary)]">
                    {targetDimensions.targetWidth} × {targetDimensions.targetHeight} px
                  </p>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">Hazırlanıyor…</p>
                )}
              </div>
            </div>
          </div>
        </div>

        {loadError && (
          <div className="border-t border-[var(--border-subtle)] bg-[var(--status-danger-soft)] px-4 py-2 text-xs text-[var(--status-danger)]">
            {loadError}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border-subtle)] px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={onCancel}
            disabled={isApplying}
            className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-45"
          >
            İptal
          </button>
          <button
            type="button"
            onClick={handleConfirmApply}
            disabled={isApplying || !naturalSize}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-5 text-sm font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors disabled:opacity-45"
          >
            <Check className="h-4 w-4" />
            <span>{isApplying ? 'Kırpılıyor…' : 'Uygula'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
