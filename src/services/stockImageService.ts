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

export type StockSearchErrorKind =
  | 'worker_unconfigured'
  | 'missing_secret'
  | 'rate_limit'
  | 'network'
  | 'upstream'
  | 'validation';

export class StockSearchApiError extends Error {
  code?: string;
  kind?: StockSearchErrorKind;
  retryAfterSec?: number;
  configured?: StockProviderStatus;

  constructor(
    message: string,
    opts?: {
      code?: string;
      kind?: StockSearchErrorKind;
      retryAfterSec?: number;
      configured?: StockProviderStatus;
    },
  ) {
    super(message);
    this.name = 'StockSearchApiError';
    this.code = opts?.code;
    this.kind = opts?.kind;
    this.retryAfterSec = opts?.retryAfterSec;
    this.configured = opts?.configured;
  }
}

const PIXABAY_IMAGE_HOSTS = new Set(['pixabay.com', 'cdn.pixabay.com', 'i.pixabay.com']);
const WIKIMEDIA_IMAGE_HOSTS = new Set(['upload.wikimedia.org', 'thumb.wikimedia.org']);
const WIKIMEDIA_PAGE_HOSTS = new Set(['commons.wikimedia.org']);

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export function getConfiguredPixabayWorkerUrl(): string | null {
  const raw = (import.meta.env.VITE_PIXABAY_WORKER_URL || '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    const isLocalhost = host === 'localhost' || host === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocalhost)) {
      return null;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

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

function sanitizeSafeExternalHttpsUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  let candidate = raw.trim();
  if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`;
  } else if (candidate.startsWith('http://')) {
    try {
      const u = new URL(candidate);
      const h = u.hostname.toLowerCase();
      if (
        h === 'creativecommons.org' ||
        h.endsWith('.creativecommons.org') ||
        h.endsWith('.wikimedia.org') ||
        h.endsWith('.wikipedia.org') ||
        h === 'pixabay.com' ||
        h === 'www.pixabay.com' ||
        h === 'www.gnu.org' ||
        h === 'gnu.org' ||
        h === 'opensource.org'
      ) {
        u.protocol = 'https:';
        candidate = u.toString();
      }
    } catch {
      return undefined;
    }
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return undefined;
    if (parsed.username || parsed.password) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    });
}

function stripHtmlToPlainText(raw: unknown, maxLen = 240): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  const withoutTags = raw.replace(/<[^>]*>/g, ' ');
  return decodeHtmlEntities(withoutTags).replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function extractFirstHrefFromHtml(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw) return undefined;
  const match = /href\s*=\s*["']([^"']+)["']/i.exec(raw);
  if (!match) return undefined;
  return sanitizeSafeExternalHttpsUrl(match[1]);
}

function classifyWikimediaLicense(ext: Record<string, { value?: string }>): {
  allowed: boolean;
  licenseName: string;
  licenseUrl?: string;
  licenseStatus: 'verified' | 'missing';
  licenseCategory: 'cc-by' | 'cc-by-sa' | 'public-domain' | 'other' | 'missing';
} {
  const shortName = stripHtmlToPlainText(ext.LicenseShortName?.value, 120);
  const usageTerms = stripHtmlToPlainText(ext.UsageTerms?.value, 120);
  const licenseKey = stripHtmlToPlainText(ext.License?.value, 80).toLowerCase();
  const copyrightedRaw = stripHtmlToPlainText(ext.Copyrighted?.value, 20).toLowerCase();
  const licenseUrl = sanitizeSafeExternalHttpsUrl(ext.LicenseUrl?.value);

  const combined = `${shortName} ${usageTerms} ${licenseKey}`.toLowerCase().trim();

  // Exclude clearly non-free / restricted files so they are never presented as open/free
  if (
    /\b(fair use|all rights reserved|non-?commercial|no-?derivatives)\b/i.test(combined) ||
    /\bcc[-_\s]?by[-_\s]?(?:sa[-_\s]?)?(?:nc|nd)\b/i.test(combined)
  ) {
    return {
      allowed: false,
      licenseName: shortName || usageTerms || 'Kısıtlı lisans',
      licenseUrl,
      licenseStatus: 'missing',
      licenseCategory: 'other',
    };
  }

  if (!shortName && !usageTerms && !licenseKey) {
    return {
      allowed: copyrightedRaw !== 'true',
      licenseName: 'Lisans bilgisi eksik',
      licenseStatus: 'missing',
      licenseCategory: 'missing',
    };
  }

  if (/\bcc[-_\s]?by[-_\s]?sa\b/i.test(combined) || licenseKey.includes('cc-by-sa')) {
    return {
      allowed: true,
      licenseName: shortName || usageTerms || 'CC BY-SA',
      licenseUrl,
      licenseStatus: 'verified',
      licenseCategory: 'cc-by-sa',
    };
  }

  if (/\bcc[-_\s]?by\b/i.test(combined) || licenseKey.startsWith('cc-by')) {
    return {
      allowed: true,
      licenseName: shortName || usageTerms || 'CC BY',
      licenseUrl,
      licenseStatus: 'verified',
      licenseCategory: 'cc-by',
    };
  }

  if (
    /\b(public domain|cc0|cc-zero|pd-)\b/i.test(combined) ||
    licenseKey === 'pd' ||
    licenseKey.startsWith('pd-') ||
    licenseKey === 'cc0'
  ) {
    return {
      allowed: true,
      licenseName: shortName || usageTerms || 'Public Domain',
      licenseUrl,
      licenseStatus: 'verified',
      licenseCategory: 'public-domain',
    };
  }

  if (/^copyrighted$/i.test(shortName.trim())) {
    return {
      allowed: false,
      licenseName: shortName,
      licenseUrl,
      licenseStatus: 'missing',
      licenseCategory: 'other',
    };
  }

  return {
    allowed: true,
    licenseName: shortName || usageTerms || 'Açık lisans (dosya sayfasında doğrulayın)',
    licenseUrl,
    licenseStatus: 'verified',
    licenseCategory: 'other',
  };
}

async function searchWikimediaDirect(params: {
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
  searchUrl.searchParams.set('srlimit', String(Math.min(24, params.perPage + 6)));
  searchUrl.searchParams.set('sroffset', String(offset));

  type WikimediaSearchPayload = {
    error?: { code?: string; info?: string };
    continue?: { sroffset?: number };
    query?: { search?: Array<{ pageid?: number; title?: string }> };
  };

  let searchData: WikimediaSearchPayload = {};

  for (let attempt = 0; attempt < 2; attempt++) {
    let searchResp: Response;
    try {
      searchResp = await fetch(searchUrl.toString(), { signal: params.signal });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      throw new StockSearchApiError(
        'Wikimedia Commons aramasına bağlanılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.',
        { kind: 'network' },
      );
    }

    if (searchResp.status === 429) {
      throw new StockSearchApiError(
        'Wikimedia Commons istek sınırına ulaşıldı. Lütfen kısa bir süre sonra tekrar deneyin.',
        { code: 'RATE_LIMITED', kind: 'rate_limit' },
      );
    }

    if (!searchResp.ok) {
      throw new StockSearchApiError(
        `Wikimedia Commons araması şu anda yanıt vermiyor (HTTP ${searchResp.status}).`,
        { kind: 'upstream' },
      );
    }

    const parsed = (await searchResp.json()) as WikimediaSearchPayload;
    if (parsed.error?.code === 'cirrussearch-too-busy-error' && attempt === 0) {
      await new Promise((r) => setTimeout(r, 260));
      continue;
    }
    if (parsed.error) {
      throw new StockSearchApiError(
        parsed.error.info || 'Wikimedia Commons araması gerçekleştirilemedi.',
        { kind: 'upstream' },
      );
    }
    searchData = parsed;
    break;
  }

  const candidates = (searchData.query?.search || []).filter(
    (r): r is { pageid: number; title: string } =>
      typeof r.pageid === 'number' && typeof r.title === 'string',
  );

  const currentStatus = await fetchStockProviderStatus();
  if (candidates.length === 0) {
    return {
      items: [],
      page: params.page,
      hasMore: false,
      warnings: [],
      configured: currentStatus,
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
    'LicenseShortName|LicenseUrl|UsageTerms|License|AttributionRequired|Attribution|Artist|Credit|ImageDescription|ObjectName|Copyrighted',
  );

  let infoResp: Response;
  try {
    infoResp = await fetch(infoUrl.toString(), { signal: params.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new StockSearchApiError(
      'Wikimedia Commons dosya bilgileri alınırken bağlantı kesildi.',
      { kind: 'network' },
    );
  }

  if (infoResp.status === 429) {
    throw new StockSearchApiError(
      'Wikimedia Commons istek sınırına ulaşıldı. Lütfen biraz sonra tekrar deneyin.',
      { code: 'RATE_LIMITED', kind: 'rate_limit' },
    );
  }

  if (!infoResp.ok) {
    throw new StockSearchApiError('Wikimedia Commons dosya bilgileri alınamadı.', {
      kind: 'upstream',
    });
  }

  const infoData = (await infoResp.json()) as {
    query?: {
      pages?: Array<{
        pageid?: number;
        title?: string;
        imageinfo?: Array<{
          size?: number;
          width?: number;
          height?: number;
          mime?: string;
          url?: string;
          thumburl?: string;
          thumbwidth?: number;
          thumbheight?: number;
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

  const items: StockImageItem[] = [];
  for (const c of candidates) {
    if (items.length >= params.perPage) break;
    const p = pageMap.get(c.pageid);
    const ii = p?.imageinfo?.[0];
    if (!p || !ii) continue;

    const mime = (ii.mime || '').toLowerCase();
    const isDirectRaster =
      mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/png' || mime === 'image/webp';
    const isConvertibleImage =
      isDirectRaster || mime === 'image/svg+xml' || mime === 'image/tiff' || mime === 'image/gif';
    if (!isConvertibleImage) continue;

    const thumbUrl = validateHttpsHost(ii.thumburl, WIKIMEDIA_IMAGE_HOSTS);
    const origUrl = validateHttpsHost(ii.url, WIKIMEDIA_IMAGE_HOSTS);
    const previewUrl = thumbUrl || (isDirectRaster ? origUrl : undefined);
    const useOriginal =
      isDirectRaster &&
      Boolean(origUrl) &&
      typeof ii.size === 'number' &&
      ii.size > 0 &&
      ii.size <= 10 * 1024 * 1024;
    const insertUrl = (useOriginal ? origUrl : thumbUrl) || origUrl || thumbUrl;
    if (!previewUrl || !insertUrl) continue;

    const ext = ii.extmetadata || {};
    const licenseInfo = classifyWikimediaLicense(ext);
    if (!licenseInfo.allowed) continue;

    const fileName = (p.title || c.title).replace(/^File:/i, '').trim().slice(0, 180);
    const artistRaw = ext.Artist?.value || ext.Attribution?.value || ext.Credit?.value;
    const photographerName =
      stripHtmlToPlainText(artistRaw, 140) || 'Eser sahibi belirtilmemiş';
    const photographerUrl =
      extractFirstHrefFromHtml(ext.Artist?.value) ||
      extractFirstHrefFromHtml(ext.Credit?.value);
    const attributionText = stripHtmlToPlainText(ext.Attribution?.value, 220) || undefined;
    const description =
      stripHtmlToPlainText(ext.ImageDescription?.value, 240) ||
      stripHtmlToPlainText(ext.ObjectName?.value, 180) ||
      fileName;
    const sourceUrl =
      validateHttpsHost(ii.descriptionurl, WIKIMEDIA_PAGE_HOSTS) ||
      `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title || c.title)}`;

    items.push({
      id: `wikimedia_${c.pageid}`,
      provider: 'wikimedia',
      previewUrl,
      insertUrl,
      width:
        typeof ii.width === 'number' && ii.width > 0
          ? ii.width
          : typeof ii.thumbwidth === 'number' && ii.thumbwidth > 0
            ? ii.thumbwidth
            : 1200,
      height:
        typeof ii.height === 'number' && ii.height > 0
          ? ii.height
          : typeof ii.thumbheight === 'number' && ii.thumbheight > 0
            ? ii.thumbheight
            : 800,
      alt: description || fileName || 'Wikimedia Commons görseli',
      photographerName,
      ...(photographerUrl ? { photographerUrl } : {}),
      sourceUrl,
      licenseName: licenseInfo.licenseName,
      ...(licenseInfo.licenseUrl ? { licenseUrl: licenseInfo.licenseUrl } : {}),
      licenseStatus: licenseInfo.licenseStatus,
      licenseCategory: licenseInfo.licenseCategory,
      ...(attributionText ? { attributionText } : {}),
      ...(fileName ? { fileName } : {}),
      ...(description ? { description: description.slice(0, 240) } : {}),
    });
  }

  return {
    items,
    page: params.page,
    hasMore: typeof searchData?.continue?.sroffset === 'number',
    warnings: [],
    configured: currentStatus,
  };
}

export async function fetchStockProviderStatus(): Promise<StockProviderStatus> {
  const workerBase = getConfiguredPixabayWorkerUrl();
  const statusUrl = workerBase
    ? `${workerBase}/api/stock-images/status`
    : '/api/stock-images/status';

  try {
    const resp = await fetch(statusUrl);
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.ok || !ct.includes('application/json')) {
      return {
        pixabay: false,
        wikimedia: true,
        pixabayWorkerConfigured: Boolean(workerBase),
        pixabayReason: workerBase ? 'worker_unreachable' : 'worker_unconfigured',
      };
    }
    const data = (await resp.json()) as Partial<StockProviderStatus>;
    const pixabayActive = Boolean(data.pixabay);
    return {
      pixabay: pixabayActive,
      wikimedia: data.wikimedia !== false,
      pixabayWorkerConfigured: true,
      pixabayReason: pixabayActive ? 'ok' : 'missing_secret',
    };
  } catch {
    return {
      pixabay: false,
      wikimedia: true,
      pixabayWorkerConfigured: Boolean(workerBase),
      pixabayReason: workerBase ? 'worker_unreachable' : 'worker_unconfigured',
    };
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
  if (params.provider === 'wikimedia') {
    return searchWikimediaDirect({
      query: params.query,
      page: params.page ?? 1,
      perPage: params.perPage ?? 12,
      signal: params.signal,
    });
  }

  const workerBase = getConfiguredPixabayWorkerUrl();
  const url = workerBase
    ? new URL(`${workerBase}/api/stock-images/search`)
    : new URL('/api/stock-images/search', window.location.origin);

  url.searchParams.set('query', params.query.trim());
  url.searchParams.set('provider', 'pixabay');
  url.searchParams.set('page', String(params.page ?? 1));
  url.searchParams.set('perPage', String(params.perPage ?? 12));
  if (params.imageType) url.searchParams.set('imageType', params.imageType);
  if (params.orientation) url.searchParams.set('orientation', params.orientation);
  if (params.lang) url.searchParams.set('lang', params.lang);

  let resp: Response;
  try {
    resp = await fetch(url.toString(), { signal: params.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new StockSearchApiError(
      workerBase
        ? 'Pixabay Worker servisine bağlanılamadı. Worker adresini, CORS ayarını veya internet bağlantınızı kontrol edin.'
        : 'Pixabay servisine şu anda bağlanılamıyor. İnternet bağlantınızı kontrol edip tekrar deneyin.',
      {
        kind: 'network',
        configured: {
          pixabay: false,
          wikimedia: true,
          pixabayWorkerConfigured: Boolean(workerBase),
          pixabayReason: workerBase ? 'worker_unreachable' : 'worker_unconfigured',
        },
      },
    );
  }

  const ct = (resp.headers.get('content-type') || '').toLowerCase();
  if ((resp.status === 404 || !ct.includes('application/json')) && !workerBase) {
    throw new StockSearchApiError(
      'Pixabay araması için Cloudflare Worker bağlantısı henüz yapılandırılmamış. Wikimedia Commons sekmesini anahtarsız kullanabilirsiniz.',
      {
        code: 'PIXABAY_WORKER_NOT_CONFIGURED',
        kind: 'worker_unconfigured',
        configured: {
          pixabay: false,
          wikimedia: true,
          pixabayWorkerConfigured: false,
          pixabayReason: 'worker_unconfigured',
        },
      },
    );
  }

  const payload = (await resp.json().catch(() => ({}))) as Partial<StockSearchResponse> & {
    error?: string;
    code?: string;
    retryAfterSec?: number;
  };

  if (!resp.ok) {
    const isMissingSecret = payload.code === 'PIXABAY_KEY_NOT_CONFIGURED';
    const isInvalidKey = payload.code === 'PIXABAY_KEY_INVALID';
    const isRateLimited = resp.status === 429 || payload.code === 'RATE_LIMITED';
    const isValidation = resp.status === 400 || payload.code === 'VALIDATION_ERROR';

    const statusObj: StockProviderStatus = isMissingSecret || isInvalidKey
      ? {
          pixabay: false,
          wikimedia: true,
          pixabayWorkerConfigured: true,
          pixabayReason: 'missing_secret',
        }
      : payload.configured ?? {
          pixabay: Boolean(workerBase),
          wikimedia: true,
          pixabayWorkerConfigured: Boolean(workerBase),
          pixabayReason: workerBase ? 'ok' : 'worker_unconfigured',
        };

    throw new StockSearchApiError(
      payload.error || 'Pixabay görsel araması şu anda gerçekleştirilemedi.',
      {
        code: payload.code,
        kind: isMissingSecret || isInvalidKey
          ? 'missing_secret'
          : isRateLimited
            ? 'rate_limit'
            : isValidation
              ? 'validation'
              : 'upstream',
        retryAfterSec: typeof payload.retryAfterSec === 'number' ? payload.retryAfterSec : undefined,
        configured: statusObj,
      },
    );
  }

  return {
    items: Array.isArray(payload.items) ? payload.items : [],
    page: typeof payload.page === 'number' ? payload.page : params.page ?? 1,
    hasMore: Boolean(payload.hasMore),
    warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
    configured: {
      pixabay: true,
      wikimedia: true,
      pixabayWorkerConfigured: true,
      pixabayReason: 'ok',
    },
  };
}

export async function downloadStockImageAsFile(
  item: StockImageItem,
): Promise<{ file: File; attribution: ImageAttribution }> {
  let blob: Blob | null = null;

  if (item.provider === 'wikimedia') {
    const safeUrl = validateHttpsHost(item.insertUrl, WIKIMEDIA_IMAGE_HOSTS);
    if (!safeUrl) {
      throw new Error('Seçilen Wikimedia Commons görsel adresi doğrulanamadı.');
    }
    const directResp = await fetch(safeUrl);
    if (!directResp.ok) {
      throw new Error('Seçilen Wikimedia Commons görseli indirilemedi.');
    }
    blob = await directResp.blob();
  } else {
    const safePixabayUrl = validateHttpsHost(item.insertUrl, PIXABAY_IMAGE_HOSTS);
    if (!safePixabayUrl) {
      throw new Error('Seçilen Pixabay görsel adresi doğrulanamadı.');
    }
    const workerBase = getConfiguredPixabayWorkerUrl();
    const importUrl = workerBase
      ? `${workerBase}/api/stock-images/import`
      : '/api/stock-images/import';

    const resp = await fetch(importUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'pixabay',
        imageUrl: safePixabayUrl,
      }),
    });

    if (!resp.ok) {
      const errPayload = (await resp.json().catch(() => ({}))) as { error?: string };
      throw new Error(
        errPayload.error ||
          'Pixabay görseli kalıcı depolamaya indirilemedi. Geçici bağlantı nota eklenmedi.',
      );
    }

    const ct = (resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const normalizedCt = ct === 'image/jpg' ? 'image/jpeg' : ct;
    if (!ALLOWED_IMAGE_MIME_TYPES.has(normalizedCt)) {
      throw new Error('İndirilen görsel geçerli bir resim biçiminde değil.');
    }
    blob = await resp.blob();
  }

  if (!blob || blob.size === 0) {
    throw new Error('Seçilen görsel indirilemedi.');
  }

  const rawMime = (blob.type || 'image/jpeg').split(';')[0].trim().toLowerCase();
  const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  if (!mime.startsWith('image/')) {
    throw new Error('İndirilen dosya geçerli bir görsel değil.');
  }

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
