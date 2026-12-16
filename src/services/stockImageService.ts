import type {
  ImageAttribution,
  PixabayImageType,
  PixabayOrientation,
  PixabaySearchLang,
  StockImageItem,
  StockProvider,
  StockProviderStatus,
  StockSearchResponse,
} from '../types/models';

export class StockSearchApiError extends Error {
  code?: string;
  configured?: StockProviderStatus;

  constructor(message: string, code?: string, configured?: StockProviderStatus) {
    super(message);
    this.name = 'StockSearchApiError';
    this.code = code;
    this.configured = configured;
  }
}

const WIKIMEDIA_IMAGE_HOSTS = new Set(['upload.wikimedia.org', 'thumb.wikimedia.org']);
const WIKIMEDIA_PAGE_HOSTS = new Set(['commons.wikimedia.org']);

function validateHttpsHost(raw: unknown, allowedHosts: Set<string>): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return undefined;
    if (parsed.username || parsed.password) return undefined;
    if (!allowedHosts.has(parsed.hostname.toLowerCase())) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

async function searchWikimediaDirectFallback(params: {
  query: string;
  page: number;
  perPage: number;
  signal?: AbortSignal;
}): Promise<StockSearchResponse> {
  const offset = (params.page - 1) * params.perPage;
  const searchUrl = new URL('https://commons.wikimedia.org/w/api.php');
  searchUrl.searchParams.set('action', 'query');
  searchUrl.searchParams.set('format', 'json');
  searchUrl.searchParams.set('formatversion', '2');
  searchUrl.searchParams.set('origin', '*');
  searchUrl.searchParams.set('list', 'search');
  searchUrl.searchParams.set('srsearch', params.query.trim());
  searchUrl.searchParams.set('srnamespace', '6');
  searchUrl.searchParams.set('srlimit', String(Math.min(20, params.perPage + 4)));
  searchUrl.searchParams.set('sroffset', String(offset));

  const searchResp = await fetch(searchUrl.toString(), { signal: params.signal });
  if (!searchResp.ok) {
    throw new StockSearchApiError('Wikimedia Commons aramasına şu anda ulaşılamıyor.');
  }
  const searchData = (await searchResp.json()) as {
    continue?: { sroffset?: number };
    query?: { search?: Array<{ pageid?: number; title?: string }> };
  };
  const candidates = (searchData.query?.search || []).filter(
    (r): r is { pageid: number; title: string } =>
      typeof r.pageid === 'number' && typeof r.title === 'string',
  );
  if (candidates.length === 0) {
    return {
      items: [],
      page: params.page,
      hasMore: false,
      warnings: [],
      configured: { pixabay: false, wikimedia: true },
    };
  }

  const infoUrl = new URL('https://commons.wikimedia.org/w/api.php');
  infoUrl.searchParams.set('action', 'query');
  infoUrl.searchParams.set('format', 'json');
  infoUrl.searchParams.set('formatversion', '2');
  infoUrl.searchParams.set('origin', '*');
  infoUrl.searchParams.set('pageids', candidates.map((c) => String(c.pageid)).join('|'));
  infoUrl.searchParams.set('prop', 'imageinfo');
  infoUrl.searchParams.set('iiprop', 'url|size|mime|extmetadata');
  infoUrl.searchParams.set('iiurlwidth', '960');
  infoUrl.searchParams.set(
    'iiextmetadatafilter',
    'LicenseShortName|LicenseUrl|UsageTerms|Artist|Credit|ImageDescription|ObjectName',
  );

  const infoResp = await fetch(infoUrl.toString(), { signal: params.signal });
  if (!infoResp.ok) {
    throw new StockSearchApiError('Wikimedia Commons dosya bilgileri alınamadı.');
  }
  const infoData = (await infoResp.json()) as {
    query?: {
      pages?: Array<{
        pageid?: number;
        title?: string;
        imageinfo?: Array<{
          width?: number;
          height?: number;
          mime?: string;
          url?: string;
          thumburl?: string;
          descriptionurl?: string;
          extmetadata?: Record<string, { value?: string }>;
        }>;
      }>;
    };
  };

  const pageMap = new Map(
    (infoData.query?.pages || [])
      .filter((p) => typeof p.pageid === 'number')
      .map((p) => [p.pageid!, p]),
  );

  const stripHtml = (val?: string) =>
    (val || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

  const items: StockImageItem[] = [];
  for (const c of candidates) {
    if (items.length >= params.perPage) break;
    const p = pageMap.get(c.pageid);
    const ii = p?.imageinfo?.[0];
    if (!p || !ii) continue;
    const thumbUrl = validateHttpsHost(ii.thumburl, WIKIMEDIA_IMAGE_HOSTS);
    const origUrl = validateHttpsHost(ii.url, WIKIMEDIA_IMAGE_HOSTS);
    const previewUrl = thumbUrl || origUrl;
    const insertUrl = thumbUrl || origUrl;
    if (!previewUrl || !insertUrl) continue;
    const ext = ii.extmetadata || {};
    const fileName = (p.title || c.title).replace(/^File:/i, '').trim();
    const description =
      stripHtml(ext.ImageDescription?.value) || stripHtml(ext.ObjectName?.value) || fileName;
    const sourceUrl = validateHttpsHost(ii.descriptionurl, WIKIMEDIA_PAGE_HOSTS);
    items.push({
      id: `wikimedia_${c.pageid}`,
      provider: 'wikimedia',
      previewUrl,
      insertUrl,
      width: ii.width || 1200,
      height: ii.height || 800,
      alt: description || fileName || 'Wikimedia Commons görseli',
      photographerName:
        stripHtml(ext.Artist?.value || ext.Credit?.value).slice(0, 120) ||
        'Wikimedia Commons Katkıcısı',
      ...(sourceUrl ? { sourceUrl } : {}),
      licenseName: stripHtml(ext.LicenseShortName?.value || ext.UsageTerms?.value) || undefined,
      fileName,
      description: description.slice(0, 220),
    });
  }

  return {
    items,
    page: params.page,
    hasMore: typeof searchData.continue?.sroffset === 'number',
    warnings: [],
    configured: { pixabay: false, wikimedia: true },
  };
}

export async function fetchStockProviderStatus(): Promise<StockProviderStatus> {
  try {
    const resp = await fetch('/api/stock-images/status');
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.ok || !ct.includes('application/json')) {
      return { pixabay: false, wikimedia: true };
    }
    const data = (await resp.json()) as Partial<StockProviderStatus>;
    return {
      pixabay: Boolean(data.pixabay),
      wikimedia: data.wikimedia !== false,
    };
  } catch {
    return { pixabay: false, wikimedia: true };
  }
}

export async function searchStockImages(params: {
  query: string;
  provider: StockProvider;
  page?: number;
  perPage?: number;
  imageType?: PixabayImageType;
  orientation?: PixabayOrientation;
  lang?: PixabaySearchLang;
  signal?: AbortSignal;
}): Promise<StockSearchResponse> {
  const url = new URL('/api/stock-images/search', window.location.origin);
  url.searchParams.set('query', params.query.trim());
  url.searchParams.set('provider', params.provider);
  url.searchParams.set('page', String(params.page ?? 1));
  url.searchParams.set('perPage', String(params.perPage ?? 12));
  if (params.provider === 'pixabay') {
    if (params.imageType) url.searchParams.set('imageType', params.imageType);
    if (params.orientation) url.searchParams.set('orientation', params.orientation);
    if (params.lang) url.searchParams.set('lang', params.lang);
  }

  try {
    const resp = await fetch(url.toString(), { signal: params.signal });
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (resp.status === 404 || !ct.includes('application/json')) {
      if (params.provider === 'wikimedia') {
        return searchWikimediaDirectFallback({
          query: params.query,
          page: params.page ?? 1,
          perPage: params.perPage ?? 12,
          signal: params.signal,
        });
      }
      throw new StockSearchApiError(
        'Pixabay araması yalnızca sunuculu kurulumda (PIXABAY_API_KEY) çalışır; statik barındırmada Wikimedia Commons kullanabilirsiniz.',
        'PIXABAY_KEY_NOT_CONFIGURED',
        { pixabay: false, wikimedia: true },
      );
    }

    const payload = (await resp.json().catch(() => ({}))) as Partial<StockSearchResponse> & {
      error?: string;
      code?: string;
    };

    if (!resp.ok) {
      throw new StockSearchApiError(
        payload.error || 'Ücretsiz görsel araması şu anda gerçekleştirilemedi.',
        payload.code,
        payload.configured,
      );
    }

    return {
      items: Array.isArray(payload.items) ? payload.items : [],
      page: typeof payload.page === 'number' ? payload.page : params.page ?? 1,
      hasMore: Boolean(payload.hasMore),
      warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
      configured: payload.configured ?? { pixabay: false, wikimedia: true },
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    if (err instanceof StockSearchApiError) throw err;
    if (params.provider === 'wikimedia') {
      return searchWikimediaDirectFallback({
        query: params.query,
        page: params.page ?? 1,
        perPage: params.perPage ?? 12,
        signal: params.signal,
      });
    }
    throw new StockSearchApiError('Ücretsiz görsel araması şu anda gerçekleştirilemedi.');
  }
}

export async function downloadStockImageAsFile(
  item: StockImageItem,
): Promise<{ file: File; attribution: ImageAttribution }> {
  let blob: Blob | null = null;
  try {
    const resp = await fetch('/api/stock-images/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: item.provider,
        imageUrl: item.insertUrl,
      }),
    });

    if (resp.ok) {
      blob = await resp.blob();
    } else if (resp.status !== 404) {
      const errPayload = (await resp.json().catch(() => ({}))) as { error?: string };
      throw new Error(errPayload.error || 'Seçilen görsel indirilemedi.');
    }
  } catch (err) {
    if (item.provider !== 'wikimedia') {
      throw err instanceof Error ? err : new Error('Seçilen görsel indirilemedi.');
    }
  }

  if (!blob && item.provider === 'wikimedia') {
    const safeUrl = validateHttpsHost(item.insertUrl, WIKIMEDIA_IMAGE_HOSTS);
    if (!safeUrl) {
      throw new Error('Seçilen Wikimedia Commons görsel adresi doğrulanamadı.');
    }
    const directResp = await fetch(safeUrl);
    if (!directResp.ok) {
      throw new Error('Seçilen Wikimedia Commons görseli indirilemedi.');
    }
    blob = await directResp.blob();
  }

  if (!blob) {
    throw new Error('Seçilen görsel indirilemedi.');
  }

  const mime = blob.type || 'image/jpeg';
  const ext = mime.includes('webp') ? 'webp' : mime.includes('png') ? 'png' : 'jpg';
  const baseName = item.fileName || item.alt || item.id;
  const safeBase =
    baseName
      .toLowerCase()
      .replace(/\.[a-z0-9]{2,5}$/i, '')
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || item.id;

  const file = new File([blob], `${safeBase}.${ext}`, { type: mime });
  const attribution: ImageAttribution = {
    provider: item.provider,
    photographerName: item.photographerName,
    ...(item.photographerUrl ? { photographerUrl: item.photographerUrl } : {}),
    ...(item.sourceUrl ? { sourceUrl: item.sourceUrl } : {}),
    ...(item.licenseName ? { licenseName: item.licenseName } : {}),
    ...(item.licenseUrl ? { licenseUrl: item.licenseUrl } : {}),
    ...(item.fileName ? { fileName: item.fileName } : {}),
    ...(item.description ? { description: item.description } : {}),
  };

  return { file, attribution };
}
