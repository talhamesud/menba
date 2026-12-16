import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Crop, Move, RotateCcw, X, ZoomIn } from 'lucide-react';
import type { CoverAspectRatio, ImageAttribution } from '../types/models';
import {
  COVER_RATIO_OPTIONS,
  clampCoverPosition,
  clampCoverScale,
  getCoverCssAspectRatio,
  getCoverImageStyle,
  normalizeCoverAspectRatio,
} from '../utils/coverUtils';

export interface CoverCropPositionValue {
  aspectRatio: CoverAspectRatio;
  positionX: number;
  positionY: number;
  scale: number;
}

interface CoverEditorModalProps {
  open: boolean;
  imageSource: Blob | string | null;
  imageAlt?: string;
  initialAspectRatio?: CoverAspectRatio;
  initialPositionX?: number;
  initialPositionY?: number;
  initialScale?: number;
  attribution?: ImageAttribution;
  noteTitlePreview?: string;
  isSaving?: boolean;
  onCancel: () => void;
  onApply: (value: CoverCropPositionValue) => Promise<void> | void;
}

export const CoverEditorModal: React.FC<CoverEditorModalProps> = ({
  open,
  imageSource,
  imageAlt = 'Sayfa kapağı',
  initialAspectRatio = '32:9',
  initialPositionX = 50,
  initialPositionY = 50,
  initialScale = 1,
  attribution,
  noteTitlePreview,
  isSaving = false,
  onCancel,
  onApply,
}) => {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    width: number;
    height: number;
  } | null>(null);

  const [displaySrc, setDisplaySrc] = useState<string | null>(null);
  const [aspectRatio, setAspectRatio] = useState<CoverAspectRatio>(
    normalizeCoverAspectRatio(initialAspectRatio),
  );
  const [positionX, setPositionX] = useState<number>(clampCoverPosition(initialPositionX, 50));
  const [positionY, setPositionY] = useState<number>(clampCoverPosition(initialPositionY, 50));
  const [scale, setScale] = useState<number>(clampCoverScale(initialScale));
  const [isDragging, setIsDragging] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !imageSource) {
      setDisplaySrc(null);
      return;
    }

    setLoadError(null);
    setAspectRatio(normalizeCoverAspectRatio(initialAspectRatio));
    setPositionX(clampCoverPosition(initialPositionX, 50));
    setPositionY(clampCoverPosition(initialPositionY, 50));
    setScale(clampCoverScale(initialScale));

    if (imageSource instanceof Blob) {
      const url = URL.createObjectURL(imageSource);
      setDisplaySrc(url);
      return () => URL.revokeObjectURL(url);
    }

    setDisplaySrc(imageSource);
    return undefined;
  }, [open, imageSource, initialAspectRatio, initialPositionX, initialPositionY, initialScale]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isSaving, onCancel]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      // Moving the image right/down pulls earlier (left/top) pixels into frame
      const deltaPctX = -(dx / Math.max(80, drag.width)) * 100;
      const deltaPctY = -(dy / Math.max(60, drag.height)) * 100;
      setPositionX(clampCoverPosition(drag.origX + deltaPctX));
      setPositionY(clampCoverPosition(drag.origY + deltaPctY));
    };

    const onPointerUp = () => {
      if (dragRef.current) {
        dragRef.current = null;
        setIsDragging(false);
      }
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

  const handleStartDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isSaving || !frameRef.current) return;
      e.preventDefault();
      const rect = frameRef.current.getBoundingClientRect();
      dragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origX: positionX,
        origY: positionY,
        width: rect.width,
        height: rect.height,
      };
      setIsDragging(true);
    },
    [isSaving, positionX, positionY],
  );

  const handleReset = () => {
    setAspectRatio('32:9');
    setPositionX(50);
    setPositionY(50);
    setScale(1);
  };

  const handleConfirm = async () => {
    if (isSaving) return;
    await onApply({
      aspectRatio,
      positionX: clampCoverPosition(positionX, 50),
      positionY: clampCoverPosition(positionY, 50),
      scale: clampCoverScale(scale),
    });
  };

  if (!open) return null;

  const coverImgStyle = getCoverImageStyle({ positionX, positionY, scale });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-2.5 sm:p-4"
      onClick={() => {
        if (!isSaving) onCancel();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="atlas-cover-editor-title"
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-3xl max-h-[calc(100dvh-1.25rem)] sm:max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-popover)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <Crop className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="atlas-cover-editor-title"
                className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate"
              >
                Kapak Oranı ve Konumu
              </h2>
              <p className="hidden sm:block text-xs text-[var(--text-muted)] truncate">
                Kapağı sürükleyerek yatay ve dikey odak noktasını belirleyin.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              disabled={isSaving}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-45"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Sıfırla</span>
            </button>
            <button
              type="button"
              onClick={onCancel}
              disabled={isSaving}
              aria-label="Kapak düzenleme penceresini kapat"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-45"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-5">
          {/* Ratio Selector */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              Kapak Oranı
            </span>
            <div
              role="group"
              aria-label="Kapak en-boy oranı"
              className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1"
            >
              {COVER_RATIO_OPTIONS.map((opt) => {
                const active = aspectRatio === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isSaving}
                    onClick={() => setAspectRatio(opt.id)}
                    aria-pressed={active}
                    className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-on-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Live Cover Preview */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                <Move className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span>Canlı Önizleme · Konumlandırmak için görseli sürükleyin</span>
              </span>
              <span className="tabular-nums">
                %{Math.round(positionX)} · %{Math.round(positionY)}
              </span>
            </div>

            <div
              ref={frameRef}
              onPointerDown={handleStartDrag}
              style={{ aspectRatio: getCoverCssAspectRatio(aspectRatio) }}
              className={`relative w-full min-h-[115px] max-h-[340px] overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] select-none touch-none ${
                isDragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
            >
              {displaySrc ? (
                <img
                  src={displaySrc}
                  alt={imageAlt}
                  draggable={false}
                  onError={() => setLoadError('Kapak önizlemesi yüklenemedi.')}
                  style={coverImgStyle}
                  className="h-full w-full pointer-events-none select-none"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs text-[var(--text-muted)]">
                  Önizleme hazırlanıyor…
                </div>
              )}

              {/* Subtle rule-of-thirds guide while dragging */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 transition-opacity duration-150 ${
                  isDragging ? 'opacity-100' : 'opacity-0'
                }`}
              >
                <span className="absolute inset-y-0 left-1/3 w-px bg-white/35" />
                <span className="absolute inset-y-0 left-2/3 w-px bg-white/35" />
                <span className="absolute inset-x-0 top-1/2 h-px bg-white/35" />
                <span className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-black/40" />
              </div>
            </div>

            {/* Simulated Page Title Under Cover */}
            <div className="px-1 pt-0.5 flex items-center justify-between gap-2">
              <p className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate">
                {noteTitlePreview?.trim() || 'Başlıksız Sayfa'}
              </p>
              {attribution && (
                <span className="text-[11px] text-[var(--text-muted)] truncate shrink-0">
                  {attribution.provider === 'pixabay' ? 'Pixabay' : 'Wikimedia'} · {attribution.photographerName}
                </span>
              )}
            </div>
          </div>

          {/* Fine Controls: Horizontal, Vertical & Crop Zoom */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--text-secondary)]">Yatay Konum</span>
                <span className="tabular-nums text-[var(--text-muted)]">%{Math.round(positionX)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={positionX}
                onChange={(e) => setPositionX(Number(e.target.value))}
                aria-label="Kapak yatay konumu"
                className="w-full h-1.5 cursor-pointer accent-[var(--accent-primary)]"
              />
            </label>

            <label className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--text-secondary)]">Dikey Konum</span>
                <span className="tabular-nums text-[var(--text-muted)]">%{Math.round(positionY)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={positionY}
                onChange={(e) => setPositionY(Number(e.target.value))}
                aria-label="Kapak dikey konumu"
                className="w-full h-1.5 cursor-pointer accent-[var(--accent-primary)]"
              />
            </label>

            <label className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)]">
                  <ZoomIn className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span>Yakınlaştır</span>
                </span>
                <span className="tabular-nums text-[var(--text-muted)]">{scale.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={1}
                max={2.4}
                step={0.05}
                value={scale}
                onChange={(e) => setScale(Number(e.target.value))}
                aria-label="Kapak yakınlaştırma ve kırpma düzeyi"
                className="w-full h-1.5 cursor-pointer accent-[var(--accent-primary)]"
              />
            </label>
          </div>

          {loadError && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--status-danger-soft)] px-3.5 py-2 text-xs text-[var(--status-danger)]">
              {loadError}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border-subtle)] px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-45"
          >
            İptal
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={isSaving || !displaySrc}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-5 text-sm font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors disabled:opacity-45"
          >
            <Check className="h-4 w-4" />
            <span>{isSaving ? 'Kaydediliyor…' : 'Uygula'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
