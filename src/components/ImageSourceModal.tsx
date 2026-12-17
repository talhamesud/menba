import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Clock,
  ExternalLink,
  FolderOpen,
  ImagePlus,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  type StoredImageLibraryEntry,
  listStoredImages,
} from '../services/imageStore';
import {
  StockSearchApiError,
  type StockSearchErrorKind,
  fetchStockProviderStatus,
  searchStockImages,
} from '../services/stockImageService';
import type {
  PixabayImageType,
  PixabayOrientation,
  PixabaySearchLang,
  StockImageItem,
  StockProvider,
  StockProviderStatus,
} from '../types/models';

interface ImageSourceModalProps {
  open: boolean;
  mode: 'insert' | 'replace';
  modalTitle?: string;
  allowAtlasLibrary?: boolean;
  workspaceImageIds?: Set<string>;
  isProcessing: boolean;
  onClose: () => void;
  onPickDeviceFile: () => void;
  onDropDeviceFile?: (file: File) => void;
  onSelectExistingImage?: (entry: StoredImageLibraryEntry) => Promise<void> | void;
  onSelectStockImage: (item: StockImageItem) => Promise<void>;
}

type SourceTab = 'device' | 'atlas' | 'stock';

interface SearchErrorState {
  message: string;
  kind?: StockSearchErrorKind;
  retryAfterSec?: number;
}

interface SearchRunOptions {
  targetQuery: string;
  targetProvider: StockProvider;
  targetPage: number;
  targetImageType: PixabayImageType;
  targetOrientation: PixabayOrientation;
  targetLang: PixabaySearchLang;
  append: boolean;
}

export const ImageSourceModal: React.FC<ImageSourceModalProps> = ({
  open,
  mode,
  modalTitle,
  allowAtlasLibrary = false,
  workspaceImageIds,
  isProcessing,
  onClose,
  onPickDeviceFile,
  onDropDeviceFile,
  onSelectExistingImage,
  onSelectStockImage,
}) => {
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const hasAutoSelectedProviderRef = useRef(false);
  const lastSearchOptsRef = useRef<SearchRunOptions | null>(null);

  const [activeTab, setActiveTab] = useState<SourceTab>('device');
  const [provider, setProvider] = useState<StockProvider>('wikimedia');
  const [query, setQuery] = useState('');
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');

  // Pixabay-specific filters
  const [imageType, setImageType] = useState<PixabayImageType>('all');
  const [orientation, setOrientation] = useState<PixabayOrientation>('all');
  const [searchLang, setSearchLang] = useState<PixabaySearchLang>('tr');

  const [providerStatus, setProviderStatus] = useState<StockProviderStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  const [atlasImages, setAtlasImages] = useState<StoredImageLibraryEntry[]>([]);
  const [atlasLoading, setAtlasLoading] = useState(false);

  const [results, setResults] = useState<StockImageItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState<SearchErrorState | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [isDragOverDropzone, setIsDragOverDropzone] = useState(false);

  const refreshProviderStatus = useCallback(async (allowAutoSelect: boolean) => {
    setStatusLoading(true);
    try {
      const status = await fetchStockProviderStatus();
      setProviderStatus(status);
      if (allowAutoSelect && !hasAutoSelectedProviderRef.current) {
        hasAutoSelectedProviderRef.current = true;
        setProvider(status.pixabay ? 'pixabay' : 'wikimedia');
      }
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      setDownloadingId(null);
      setIsDragOverDropzone(false);
      setSearchError(null);
      return;
    }

    let cancelled = false;
    setStatusLoading(true);
    void fetchStockProviderStatus()
      .then((status) => {
        if (cancelled) return;
        setProviderStatus(status);
        if (!hasAutoSelectedProviderRef.current) {
          hasAutoSelectedProviderRef.current = true;
          setProvider(status.pixabay ? 'pixabay' : 'wikimedia');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setStatusLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing && !downloadingId) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isProcessing, downloadingId, onClose]);

  useEffect(() => {
    if (!open && activeTab === 'atlas') {
      setActiveTab('device');
    }
    if (!allowAtlasLibrary && activeTab === 'atlas') {
      setActiveTab('device');
    }
  }, [open, allowAtlasLibrary, activeTab]);

  useEffect(() => {
    if (!open || !allowAtlasLibrary) {
      setAtlasImages([]);
      setAtlasLoading(false);
      return;
    }

    let cancelled = false;
    setAtlasLoading(true);
    void listStoredImages(workspaceImageIds)
      .then((entries) => {
        if (!cancelled) {
          setAtlasImages(entries);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setAtlasLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, allowAtlasLibrary, workspaceImageIds]);

  useEffect(() => {
    if (open && activeTab === 'stock') {
      const timer = window.setTimeout(() => searchInputRef.current?.focus(), 40);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [open, activeTab]);

  const runSearch = useCallback(async (opts: SearchRunOptions) => {
    const clean = opts.targetQuery.trim();
    if (!clean) {
      setSearchError({
        message: 'Arama yapmak için bir kelime yazın (ör. doğa, mimari, forest).',
        kind: 'validation',
      });
      return;
    }

    lastSearchOptsRef.current = opts;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (opts.append) {
      setIsLoadingMore(true);
    } else {
      setIsSearching(true);
    }
    setSearchError(null);

    try {
      const res = await searchStockImages({
        query: clean,
        provider: opts.targetProvider,
        page: opts.targetPage,
        perPage: 12,
        imageType: opts.targetImageType,
        orientation: opts.targetOrientation,
        lang: opts.targetLang,
        signal: controller.signal,
      });

      setProviderStatus(res.configured);
      setPage(res.page);
      setHasMore(res.hasMore);
      setLastSearchedQuery(clean);
      setResults((prev) => {
        if (!opts.append) return res.items;
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...res.items.filter((item) => !seen.has(item.id))];
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof StockSearchApiError) {
        if (err.configured) {
          setProviderStatus(err.configured);
        }
        setSearchError({
          message: err.message,
          kind: err.kind,
          retryAfterSec: err.retryAfterSec,
        });
      } else {
        setSearchError({
          message: err instanceof Error ? err.message : 'Görseller aranırken bir sorun oluştu.',
          kind: 'network',
        });
      }
      if (!opts.append) {
        setResults([]);
        setHasMore(false);
      }
    } finally {
      setIsSearching(false);
      setIsLoadingMore(false);
    }
  }, []);

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      provider === 'pixabay' &&
      providerStatus &&
      !providerStatus.pixabay &&
      providerStatus.pixabayReason !== 'worker_unreachable'
    ) {
      return;
    }
    void runSearch({
      targetQuery: query,
      targetProvider: provider,
      targetPage: 1,
      targetImageType: imageType,
      targetOrientation: orientation,
      targetLang: searchLang,
      append: false,
    });
  };

  const handleRetrySearch = () => {
    if (lastSearchOptsRef.current && lastSearchOptsRef.current.targetProvider === provider) {
      void runSearch(lastSearchOptsRef.current);
      return;
    }
    const activeQ = query.trim() || lastSearchedQuery.trim();
    if (activeQ) {
      void runSearch({
        targetQuery: activeQ,
        targetProvider: provider,
        targetPage: 1,
        targetImageType: imageType,
        targetOrientation: orientation,
        targetLang: searchLang,
        append: false,
      });
    }
  };

  const handleProviderChange = (nextProvider: StockProvider) => {
    setProvider(nextProvider);
    setSearchError(null);
    setResults([]);
    setHasMore(false);
    lastSearchOptsRef.current = null;
    const activeQ = query.trim() || lastSearchedQuery.trim();
    if (activeQ) {
      if (nextProvider === 'pixabay' && providerStatus && !providerStatus.pixabay) {
        return;
      }
      void runSearch({
        targetQuery: activeQ,
        targetProvider: nextProvider,
        targetPage: 1,
        targetImageType: imageType,
        targetOrientation: orientation,
        targetLang: searchLang,
        append: false,
      });
    }
  };

  const triggerPixabayFilterSearch = (patch: {
    imageType?: PixabayImageType;
    orientation?: PixabayOrientation;
    lang?: PixabaySearchLang;
  }) => {
    const nextType = patch.imageType ?? imageType;
    const nextOrient = patch.orientation ?? orientation;
    const nextLang = patch.lang ?? searchLang;
    if (patch.imageType !== undefined) setImageType(patch.imageType);
    if (patch.orientation !== undefined) setOrientation(patch.orientation);
    if (patch.lang !== undefined) setSearchLang(patch.lang);

    const activeQ = query.trim() || lastSearchedQuery.trim();
    if (activeQ && provider === 'pixabay' && (!providerStatus || providerStatus.pixabay)) {
      void runSearch({
        targetQuery: activeQ,
        targetProvider: 'pixabay',
        targetPage: 1,
        targetImageType: nextType,
        targetOrientation: nextOrient,
        targetLang: nextLang,
        append: false,
      });
    }
  };

  const handlePickStockItem = async (item: StockImageItem) => {
    if (downloadingId || isProcessing) return;
    setDownloadingId(item.id);
    setSearchError(null);
    try {
      await onSelectStockImage(item);
    } catch (err) {
      if (err instanceof StockSearchApiError) {
        setSearchError({
          message: err.message,
          kind: err.kind,
          retryAfterSec: err.retryAfterSec,
        });
      } else {
        setSearchError({
          message: err instanceof Error ? err.message : 'Seçilen görsel nota eklenemedi.',
          kind: 'network',
        });
      }
      setDownloadingId(null);
    }
  };

  if (!open) return null;

  const pixabayUnavailable =
    provider === 'pixabay' && providerStatus !== null && !providerStatus.pixabay;
  const pixabayReason = providerStatus?.pixabayReason;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-2.5 sm:p-4"
      onClick={() => {
        if (!isProcessing && !downloadingId) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="atlas-image-source-title"
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-3xl max-h-[calc(100dvh-1.25rem)] sm:max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-popover)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <ImagePlus className="h-4 w-4" />
            </span>
            <h2
              id="atlas-image-source-title"
              className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate"
            >
              {modalTitle || (mode === 'replace' ? 'Görseli Değiştir' : 'Görsel Ekle')}
            </h2>
          </div>

          <button
            type="button"
            disabled={isProcessing || Boolean(downloadingId)}
            onClick={onClose}
            aria-label="Görsel penceresini kapat"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-45"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Source Tabs */}
        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 px-4 py-2.5 sm:px-5">
          <div
            role="tablist"
            aria-label="Görsel kaynağı"
            className={`grid gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 ${
              allowAtlasLibrary ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'device'}
              onClick={() => setActiveTab('device')}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'device'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-on-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Upload className="h-4 w-4 shrink-0" />
              <span className="truncate">Cihazımdan Yükle</span>
            </button>
            {allowAtlasLibrary && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'atlas'}
                onClick={() => setActiveTab('atlas')}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                  activeTab === 'atlas'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-on-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                <FolderOpen className="h-4 w-4 shrink-0" />
                <span className="truncate">Menba Görsellerim</span>
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'stock'}
              onClick={() => setActiveTab('stock')}
              className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2.5 sm:px-3 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === 'stock'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-on-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Search className="h-4 w-4 shrink-0" />
              <span className="truncate">Ücretsiz Görsel Ara</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">
          {activeTab === 'device' ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOverDropzone(true);
              }}
              onDragLeave={() => setIsDragOverDropzone(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOverDropzone(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped && onDropDeviceFile) {
                  onDropDeviceFile(dropped);
                }
              }}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-10 sm:py-14 text-center transition-colors ${
                isDragOverDropzone
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/50'
                  : 'border-[var(--border-strong)] bg-[var(--bg-canvas)]/55'
              }`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--accent-text)] shadow-xs">
                <Upload className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-display text-sm sm:text-base font-semibold text-[var(--text-primary)]">
                Cihazınızdan görsel seçin veya buraya bırakın
              </h3>
              <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                JPG, JPEG, PNG ve WebP · En fazla 25 MB · Yerel olarak sıkıştırılıp saklanır
              </p>
              <button
                type="button"
                disabled={isProcessing}
                onClick={onPickDeviceFile}
                className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 text-sm font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors disabled:opacity-45"
              >
                <Upload className="h-4 w-4" />
                <span>{isProcessing ? 'Görsel hazırlanıyor…' : 'Dosya Seç'}</span>
              </button>
            </div>
          ) : activeTab === 'atlas' && allowAtlasLibrary ? (
            <div className="space-y-4">
              {atlasLoading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Menba görselleri yükleniyor…</span>
                </div>
              ) : atlasImages.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 px-5 py-10 text-center space-y-3">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                    <FolderOpen className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Henüz kayıtlı Menba görseli yok
                    </p>
                    <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                      Notlarınıza eklediğiniz veya kapak olarak kullandığınız görseller burada görünür; aynı görseli çoğaltmadan tekrar seçebilirsiniz.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveTab('device')}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 text-xs font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Cihazdan Yükle</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('stock')}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <Search className="h-3.5 w-3.5" />
                      <span>Ücretsiz Görsel Ara</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="text-xs text-[var(--text-muted)]">
                    Mevcut notlarınızda yer alan görsellerden birini seçin. Seçilen görsel çoğaltılmadan yeniden kullanılır ve diğer notlardaki görünümünü etkilemez.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {atlasImages.map((entry) => {
                      const attr = entry.record.attribution;
                      const sourceLabel = attr
                        ? attr.provider === 'pixabay'
                          ? 'Pixabay'
                          : 'Wikimedia'
                        : 'Yerel Görsel';
                      return (
                        <button
                          key={entry.record.id}
                          type="button"
                          disabled={isProcessing || Boolean(downloadingId)}
                          onClick={() => void onSelectExistingImage?.(entry)}
                          className="group flex flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-left hover:border-[var(--accent-primary)] transition-colors disabled:opacity-60"
                        >
                          <div className="relative w-full aspect-[4/3] overflow-hidden bg-[var(--bg-subtle)]">
                            <img
                              src={entry.objectUrl}
                              alt={attr?.description || attr?.fileName || 'Menba görseli'}
                              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[11px] text-[var(--text-secondary)]">
                            <span className="truncate font-medium">
                              {attr?.photographerName || sourceLabel}
                            </span>
                            {entry.record.width > 0 && entry.record.height > 0 && (
                              <span className="shrink-0 tabular-nums text-[var(--text-muted)]">
                                {entry.record.width}×{entry.record.height}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Source Switcher + Search Box */}
              <form onSubmit={handleSubmitSearch} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    role="tablist"
                    aria-label="Ücretsiz görsel kaynakları"
                    className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
                  >
                    {(
                      [
                        { id: 'pixabay', label: 'Pixabay' },
                        { id: 'wikimedia', label: 'Wikimedia Commons' },
                      ] as const
                    ).map((opt) => {
                      const active = provider === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => handleProviderChange(opt.id)}
                          className={`min-h-[34px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <p className="text-xs text-[var(--text-muted)]">
                    {provider === 'wikimedia'
                      ? 'Anahtarsız açık lisans araması'
                      : statusLoading
                        ? 'Bağlantı kontrol ediliyor…'
                        : providerStatus?.pixabay
                          ? 'Pixabay etkin'
                          : pixabayReason === 'worker_unconfigured'
                            ? 'Worker bağlantısı yapılandırılmadı'
                            : pixabayReason === 'missing_secret'
                              ? 'Worker anahtarı eksik'
                              : pixabayReason === 'worker_unreachable'
                                ? 'Worker’a ulaşılamıyor'
                                : 'Pixabay hazır değil'}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      ref={searchInputRef}
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={
                        provider === 'pixabay'
                          ? 'Örn. dağ, orman, mimari veya mountain, botanical…'
                          : 'Örn. botanical illustration, Cappadocia, mountain…'
                      }
                      aria-label="Ücretsiz görsel ara"
                      className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSearching || isProcessing || Boolean(downloadingId)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 text-sm font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors disabled:opacity-45 shrink-0"
                  >
                    {isSearching ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Search className="h-4 w-4" />
                    )}
                    <span>Ara</span>
                  </button>
                </div>

                {/* Pixabay Filters: Image Type, Orientation & Search Language */}
                {provider === 'pixabay' && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <div
                      role="group"
                      aria-label="Görsel türü"
                      className="inline-flex flex-wrap items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
                    >
                      {(
                        [
                          { id: 'all', label: 'Tümü' },
                          { id: 'photo', label: 'Fotoğraf' },
                          { id: 'illustration', label: 'İllüstrasyon' },
                          { id: 'vector', label: 'Vektör' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => triggerPixabayFilterSearch({ imageType: opt.id })}
                          className={`min-h-[30px] rounded-md px-2.5 text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                            imageType === opt.id
                              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div
                      role="group"
                      aria-label="Görsel yönü"
                      className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
                    >
                      {(
                        [
                          { id: 'all', label: 'Her Yön' },
                          { id: 'horizontal', label: 'Yatay' },
                          { id: 'vertical', label: 'Dikey' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => triggerPixabayFilterSearch({ orientation: opt.id })}
                          className={`min-h-[30px] rounded-md px-2.5 text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                            orientation === opt.id
                              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div
                      role="group"
                      aria-label="Arama dili"
                      className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
                    >
                      {(
                        [
                          { id: 'tr', label: 'TR' },
                          { id: 'en', label: 'EN' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.id === 'tr' ? 'Türkçe arama' : 'İngilizce arama'}
                          onClick={() => triggerPixabayFilterSearch({ lang: opt.id })}
                          className={`min-h-[30px] rounded-md px-2.5 text-[11.5px] font-medium transition-colors whitespace-nowrap ${
                            searchLang === opt.id
                              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </form>

              {/* Pixabay Worker / Secret / Connection Notice */}
              {!statusLoading && pixabayUnavailable && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]" />
                    <div className="space-y-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                      <p className="font-semibold text-[var(--text-primary)]">
                        {pixabayReason === 'missing_secret'
                          ? 'Cloudflare Worker üzerinde Pixabay anahtarı eksik'
                          : pixabayReason === 'worker_unreachable'
                            ? 'Pixabay aracı servisine ulaşılamıyor'
                            : 'Pixabay için Cloudflare Worker bağlantısı henüz tanımlanmadı'}
                      </p>
                      <p>
                        {pixabayReason === 'missing_secret'
                          ? 'Worker bağlantısı aktif ancak Cloudflare Dashboard üzerinde PIXABAY_API_KEY Secret tanımlı değil. Secret eklendikten sonra Pixabay araması otomatik olarak çalışır.'
                          : pixabayReason === 'worker_unreachable'
                            ? 'Worker bağlantısı şu anda yanıt vermiyor. İnternet bağlantınızı veya Worker adresini kontrol edip tekrar deneyebilirsiniz.'
                            : 'Güvenlik nedeniyle Pixabay API anahtarı istemci koduna veya GitHub deposuna eklenmez. Pixabay aramasını etkinleştirmek için Cloudflare Worker kurulumunu tamamlayıp Worker adresini GitHub deposu değişkenlerine (VITE_PIXABAY_WORKER_URL) ekleyin.'}
                      </p>
                      <div className="pt-1 flex flex-wrap items-center gap-2">
                        {(pixabayReason === 'missing_secret' ||
                          pixabayReason === 'worker_unreachable') && (
                          <button
                            type="button"
                            disabled={statusLoading}
                            onClick={() => void refreshProviderStatus(false)}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors disabled:opacity-50"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>
                              {pixabayReason === 'worker_unreachable'
                                ? 'Tekrar Dene'
                                : 'Durumu Yeniden Kontrol Et'}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleProviderChange('wikimedia')}
                          className="inline-flex min-h-[34px] items-center rounded-lg bg-[var(--accent-primary)] px-3 text-xs font-medium text-[var(--accent-on-primary)] hover:bg-[var(--accent-hover)] transition-colors"
                        >
                          Wikimedia Commons ile Ara (Anahtarsız)
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {searchError &&
                !(
                  pixabayUnavailable &&
                  (searchError.kind === 'worker_unconfigured' ||
                    searchError.kind === 'missing_secret')
                ) && (
                  <div
                    role="alert"
                    className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] px-3.5 py-3 text-xs ${
                      searchError.kind === 'rate_limit'
                        ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                        : 'bg-[var(--status-danger-soft)] text-[var(--status-danger)]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      {searchError.kind === 'rate_limit' ? (
                        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      )}
                      <div className="space-y-0.5 min-w-0">
                        <p className="font-semibold">
                          {searchError.kind === 'rate_limit'
                            ? 'İstek sınırına ulaşıldı'
                            : searchError.kind === 'network'
                              ? 'Bağlantı hatası'
                              : searchError.kind === 'validation'
                                ? 'Geçersiz arama'
                                : 'Görsel işlemi tamamlanamadı'}
                        </p>
                        <p className="leading-relaxed opacity-90">{searchError.message}</p>
                      </div>
                    </div>

                    {searchError.kind !== 'validation' &&
                      (lastSearchOptsRef.current || query.trim()) && (
                        <button
                          type="button"
                          disabled={isSearching || Boolean(downloadingId)}
                          onClick={handleRetrySearch}
                          className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors disabled:opacity-50"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Tekrar Dene</span>
                        </button>
                      )}
                  </div>
                )}

              {/* Loading Skeleton State */}
              {isSearching && results.length === 0 ? (
                <div className="space-y-3" aria-live="polite" aria-busy="true">
                  <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>
                      {provider === 'pixabay' ? 'Pixabay' : 'Wikimedia Commons'} üzerinde görseller
                      aranıyor…
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] animate-pulse"
                      >
                        <div className="aspect-[4/3] w-full bg-[var(--bg-subtle)]" />
                        <div className="space-y-2 p-2.5">
                          <div className="h-3.5 w-3/4 rounded bg-[var(--bg-subtle)]" />
                          <div className="h-3 w-1/2 rounded bg-[var(--bg-subtle)]" />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : results.length > 0 ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {results.map((item) => {
                      const isThisLoading = downloadingId === item.id;
                      const providerLabel =
                        item.provider === 'pixabay' ? 'Pixabay' : 'Wikimedia Commons';
                      const displayTitle =
                        item.provider === 'wikimedia'
                          ? item.fileName || item.alt
                          : item.description || item.alt;

                      return (
                        <div
                          key={item.id}
                          className="group flex flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                        >
                          <button
                            type="button"
                            disabled={Boolean(downloadingId) || isProcessing}
                            onClick={() => void handlePickStockItem(item)}
                            className="relative block w-full aspect-[4/3] overflow-hidden bg-[var(--bg-subtle)] text-left focus-visible:outline-none disabled:opacity-75"
                          >
                            <img
                              src={item.previewUrl}
                              alt={item.alt}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                            />

                            {isThisLoading && (
                              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/55 text-white text-xs font-medium">
                                <Loader2 className="h-5 w-5 animate-spin" />
                                <span>Nota aktarılıyor…</span>
                              </div>
                            )}
                          </button>

                          <div className="flex flex-1 flex-col justify-between gap-2 p-2.5 text-[11.5px]">
                            <div className="space-y-1 min-w-0">
                              <p
                                className="font-medium text-[var(--text-primary)] truncate"
                                title={item.description || displayTitle}
                              >
                                {displayTitle}
                              </p>
                              {item.photographerUrl ? (
                                <a
                                  href={item.photographerUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="block text-[var(--text-secondary)] hover:text-[var(--accent-text)] hover:underline truncate"
                                >
                                  {item.photographerName}
                                </a>
                              ) : (
                                <p className="text-[var(--text-secondary)] truncate">
                                  {item.photographerName}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pt-1.5 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {item.sourceUrl ? (
                                  <a
                                    href={item.sourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] hover:text-[var(--accent-text)] hover:underline truncate"
                                  >
                                    <span>{providerLabel}</span>
                                    <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                                  </a>
                                ) : (
                                  <span className="truncate">{providerLabel}</span>
                                )}
                              </div>

                              {item.licenseStatus === 'missing' ? (
                                <span
                                  title="Bu dosyanın açık lisans bilgisi doğrulanamadı. Kullanmadan önce dosya sayfasından lisansı kontrol edin."
                                  className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--status-warning)]"
                                >
                                  <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                                  <span>Lisans bilgisi eksik</span>
                                </span>
                              ) : (
                                item.licenseName && (
                                  <div className="min-w-0">
                                    {item.licenseUrl ? (
                                      <a
                                        href={item.licenseUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={item.licenseName}
                                        className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline truncate max-w-[140px]"
                                      >
                                        <span className="truncate">{item.licenseName}</span>
                                      </a>
                                    ) : (
                                      <span
                                        title={item.licenseName}
                                        className="truncate block max-w-[140px]"
                                      >
                                        {item.licenseName}
                                      </span>
                                    )}
                                  </div>
                                )
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p className="text-[11.5px] text-[var(--text-muted)] tabular-nums">
                      {results.length} görsel listeleniyor · Seçilen görsel yerel depoya aktarılır
                    </p>

                    {hasMore && (
                      <button
                        type="button"
                        disabled={isLoadingMore || Boolean(downloadingId)}
                        onClick={() =>
                          void runSearch({
                            targetQuery: lastSearchedQuery,
                            targetProvider: provider,
                            targetPage: page + 1,
                            targetImageType: imageType,
                            targetOrientation: orientation,
                            targetLang: searchLang,
                            append: true,
                          })
                        }
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors disabled:opacity-45"
                      >
                        {isLoadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span>{isLoadingMore ? 'Yükleniyor…' : 'Daha fazla yükle'}</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                !isSearching &&
                !pixabayUnavailable &&
                !searchError && (
                  <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 px-4 py-8 text-center space-y-2.5">
                    <p className="text-xs text-[var(--text-muted)]">
                      {lastSearchedQuery
                        ? `“${lastSearchedQuery}” için uygun görsel bulunamadı. Farklı bir anahtar kelime veya diğer sağlayıcıyı deneyebilirsiniz.`
                        : provider === 'pixabay'
                          ? 'Pixabay üzerinde ücretsiz fotoğraf, illüstrasyon veya vektör aramak için yukarıya bir kelime yazın.'
                          : 'Wikimedia Commons üzerinde açık lisanslı görsel aramak için yukarıya bir kelime yazın.'}
                    </p>
                    {lastSearchedQuery && (
                      <button
                        type="button"
                        onClick={() =>
                          handleProviderChange(provider === 'pixabay' ? 'wikimedia' : 'pixabay')
                        }
                        className="inline-flex min-h-[34px] items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                      >
                        {provider === 'pixabay'
                          ? 'Wikimedia Commons ile Ara'
                          : 'Pixabay ile Ara'}
                      </button>
                    )}
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
