import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type StockProvider = 'pixabay' | 'wikimedia';
type PixabayImageType = 'all' | 'photo' | 'illustration' | 'vector';
type PixabayOrientation = 'all' | 'horizontal' | 'vertical';
type PixabaySearchLang = 'tr' | 'en';

interface StockImageResult {
  id: string;
  provider: StockProvider;
  previewUrl: string;
  insertUrl: string;
  width: number;
  height: number;
  alt: string;
  photographerName: string;
  photographerUrl?: string;
  sourceUrl?: string;
  licenseName?: string;
  licenseUrl?: string;
  fileName?: string;
  description?: string;
}

interface SearchCacheEntry {
  expiresAt: number;
  items: StockImageResult[];
  hasMore: boolean;
  warnings: string[];
}

const PORT = Number(process.env.PORT) || 3000;

// Pixabay requires caching results for >= 24 hours and limits requests to 100 / 60s
const PIXABAY_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const WIKIMEDIA_CACHE_TTL_MS = 5 * 60 * 1000;
const PIXABAY_RATE_WINDOW_MS = 60 * 1000;
const PIXABAY_MAX_REQUESTS_PER_WINDOW = 100;
const MAX_CACHE_ENTRIES = 200;
const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 14_000;

const WIKIMEDIA_USER_AGENT =
  'MenbaNotes/1.0 (https://commons.wikimedia.org/wiki/Commons:API; menba-notes)';

const ALLOWED_IMAGE_HOSTS = new Set([
  'pixabay.com',
  'cdn.pixabay.com',
  'i.pixabay.com',
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
]);

const ALLOWED_SOURCE_PAGE_HOSTS = new Set([
  'pixabay.com',
  'www.pixabay.com',
  'commons.wikimedia.org',
]);

const ALLOWED_IMAGE_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const searchCache = new Map<string, SearchCacheEntry>();
const pixabayRequestTimestamps: number[] = [];
let pixabayBlockedUntilMs = 0;

function getPixabayApiKey(): string {
  return (process.env.PIXABAY_API_KEY || '').trim();
}

function getProviderStatus(): { pixabay: boolean; wikimedia: boolean } {
  return {
    pixabay: Boolean(getPixabayApiKey()),
    wikimedia: true,
  };
}

function validateAllowedHttpsUrl(raw: unknown, allowedHosts: Set<string>): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (!allowedHosts.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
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
        h === 'www.pixabay.com'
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

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function getCachedSearch(key: string): SearchCacheEntry | null {
  const entry = searchCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    searchCache.delete(key);
    return null;
  }
  return entry;
}

function setCachedSearch(key: string, entry: SearchCacheEntry): void {
  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
  searchCache.set(key, entry);
}

class UpstreamHttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function reservePixabayRateSlot(): { ok: true } | { ok: false; waitSec: number } {
  const now = Date.now();
  if (now < pixabayBlockedUntilMs) {
    return {
      ok: false,
      waitSec: Math.max(1, Math.ceil((pixabayBlockedUntilMs - now) / 1000)),
    };
  }
  while (
    pixabayRequestTimestamps.length > 0 &&
    now - pixabayRequestTimestamps[0] >= PIXABAY_RATE_WINDOW_MS
  ) {
    pixabayRequestTimestamps.shift();
  }
  if (pixabayRequestTimestamps.length >= PIXABAY_MAX_REQUESTS_PER_WINDOW) {
    const oldest = pixabayRequestTimestamps[0] ?? now;
    const waitMs = Math.max(1000, PIXABAY_RATE_WINDOW_MS - (now - oldest));
    return { ok: false, waitSec: Math.ceil(waitMs / 1000) };
  }
  pixabayRequestTimestamps.push(now);
  return { ok: true };
}

async function searchPixabay(params: {
  query: string;
  page: number;
  perPage: number;
  imageType: PixabayImageType;
  orientation: PixabayOrientation;
  lang: PixabaySearchLang;
  apiKey: string;
}): Promise<{ items: StockImageResult[]; hasMore: boolean }> {
  const slot = reservePixabayRateSlot();
  if (!slot.ok) {
    throw new UpstreamHttpError(
      `Pixabay API dakikada 100 istek sınırına ulaşıldı. Lütfen ${slot.waitSec} saniye sonra tekrar deneyin.`,
      429,
    );
  }

  const endpoint = new URL('https://pixabay.com/api/');
  endpoint.searchParams.set('key', params.apiKey);
  endpoint.searchParams.set('q', params.query.slice(0, 100));
  endpoint.searchParams.set('image_type', params.imageType);
  endpoint.searchParams.set('orientation', params.orientation);
  endpoint.searchParams.set('lang', params.lang);
  endpoint.searchParams.set('safesearch', 'true');
  endpoint.searchParams.set('page', String(params.page));
  endpoint.searchParams.set('per_page', String(params.perPage));

  const resp = await fetchWithTimeout(endpoint.toString(), {
    headers: { Accept: 'application/json' },
  });

  const remainingHeader = resp.headers.get('x-ratelimit-remaining');
  const resetHeader = Number.parseInt(resp.headers.get('x-ratelimit-reset') || '60', 10);
  if (remainingHeader === '0') {
    const resetSec = Number.isFinite(resetHeader) && resetHeader > 0 ? resetHeader : 60;
    pixabayBlockedUntilMs = Date.now() + resetSec * 1000;
  }

  if (resp.status === 429) {
    const resetSec = Number.isFinite(resetHeader) && resetHeader > 0 ? resetHeader : 60;
    pixabayBlockedUntilMs = Date.now() + resetSec * 1000;
    throw new UpstreamHttpError(
      `Pixabay istek sınırına ulaşıldı. Lütfen ${resetSec} saniye sonra tekrar deneyin.`,
      429,
    );
  }
  if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
    const errText = await resp.text().catch(() => '');
    if (/invalid.*key|unauthorized|forbidden/i.test(errText) || resp.status !== 400) {
      throw new UpstreamHttpError('Pixabay API anahtarı geçersiz veya yetkisiz görünüyor.', 502);
    }
    throw new UpstreamHttpError('Pixabay arama parametreleri geçersiz.', 400);
  }
  if (!resp.ok) {
    throw new UpstreamHttpError(`Pixabay araması başarısız oldu (HTTP ${resp.status}).`, 502);
  }

  const data = (await resp.json()) as {
    totalHits?: number;
    hits?: Array<{
      id?: number;
      pageURL?: string;
      type?: string;
      tags?: string;
      previewURL?: string;
      webformatURL?: string;
      largeImageURL?: string;
      webformatWidth?: number;
      webformatHeight?: number;
      imageWidth?: number;
      imageHeight?: number;
      user_id?: number;
      user?: string;
    }>;
  };

  const hits = Array.isArray(data.hits) ? data.hits : [];
  const items: StockImageResult[] = [];

  for (const hit of hits) {
    const previewUrl = validateAllowedHttpsUrl(
      hit.webformatURL || hit.previewURL,
      ALLOWED_IMAGE_HOSTS,
    );
    const insertUrl = validateAllowedHttpsUrl(
      hit.largeImageURL || hit.webformatURL,
      ALLOWED_IMAGE_HOSTS,
    );
    if (!previewUrl || !insertUrl) continue;

    const photographerName = (hit.user || 'Pixabay Kullanıcısı').trim().slice(0, 140);
    const photographerUrl =
      hit.user && typeof hit.user_id === 'number'
        ? `https://pixabay.com/users/${encodeURIComponent(hit.user)}-${hit.user_id}/`
        : undefined;
    const sourceUrl =
      validateAllowedHttpsUrl(hit.pageURL, ALLOWED_SOURCE_PAGE_HOSTS) || 'https://pixabay.com/';
    const cleanTags = typeof hit.tags === 'string' ? hit.tags.trim().slice(0, 180) : '';

    items.push({
      id: `pixabay_${String(hit.id ?? items.length)}`,
      provider: 'pixabay',
      previewUrl,
      insertUrl,
      width:
        typeof hit.imageWidth === 'number' && hit.imageWidth > 0
          ? hit.imageWidth
          : typeof hit.webformatWidth === 'number' && hit.webformatWidth > 0
            ? hit.webformatWidth
            : 1200,
      height:
        typeof hit.imageHeight === 'number' && hit.imageHeight > 0
          ? hit.imageHeight
          : typeof hit.webformatHeight === 'number' && hit.webformatHeight > 0
            ? hit.webformatHeight
            : 800,
      alt: cleanTags || params.query.slice(0, 140) || 'Pixabay görseli',
      photographerName,
      ...(photographerUrl ? { photographerUrl } : {}),
      sourceUrl,
      licenseName: 'Pixabay İçerik Lisansı',
      licenseUrl: 'https://pixabay.com/service/license-summary/',
      ...(cleanTags ? { description: cleanTags } : {}),
    });
  }

  const totalHits = typeof data.totalHits === 'number' ? data.totalHits : hits.length;
  const hasMore = params.page * params.perPage < totalHits && hits.length > 0;

  return { items, hasMore };
}

interface WikimediaSearchCandidate {
  pageid: number;
  title: string;
}

async function fetchWikimediaCandidatePageIds(
  query: string,
  offset: number,
  limit: number,
): Promise<{ candidates: WikimediaSearchCandidate[]; hasMore: boolean }> {
  const actionUrl = new URL('https://commons.wikimedia.org/w/api.php');
  actionUrl.searchParams.set('action', 'query');
  actionUrl.searchParams.set('format', 'json');
  actionUrl.searchParams.set('formatversion', '2');
  actionUrl.searchParams.set('list', 'search');
  actionUrl.searchParams.set('srsearch', query);
  actionUrl.searchParams.set('srnamespace', '6');
  actionUrl.searchParams.set('srlimit', String(limit));
  actionUrl.searchParams.set('sroffset', String(offset));

  for (let attempt = 0; attempt < 2; attempt++) {
    const resp = await fetchWithTimeout(actionUrl.toString(), {
      headers: {
        'User-Agent': WIKIMEDIA_USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (!resp.ok) {
      if (resp.status === 429) {
        throw new UpstreamHttpError(
          'Wikimedia Commons istek sınırına ulaşıldı. Lütfen biraz sonra tekrar deneyin.',
          429,
        );
      }
      break;
    }

    const data = (await resp.json()) as {
      error?: { code?: string; info?: string };
      continue?: { sroffset?: number };
      query?: {
        search?: Array<{ pageid?: number; title?: string; ns?: number }>;
      };
    };

    if (data.error?.code === 'cirrussearch-too-busy-error') {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 250));
        continue;
      }
      break;
    }

    if (data.error) {
      throw new UpstreamHttpError(
        data.error.info || 'Wikimedia Commons araması başarısız oldu.',
        502,
      );
    }

    const searchRows = Array.isArray(data.query?.search) ? data.query!.search! : [];
    const candidates = searchRows
      .filter((row) => typeof row.pageid === 'number' && typeof row.title === 'string')
      .map((row) => ({ pageid: row.pageid!, title: row.title! }));
    return {
      candidates,
      hasMore: typeof data.continue?.sroffset === 'number',
    };
  }

  // Fallback to Wikimedia REST search endpoint when CirrusSearch Action API reports transient busy state
  const restLimit = Math.min(80, Math.max(25, offset + limit + 10));
  const restUrl = new URL('https://commons.wikimedia.org/w/rest.php/v1/search/page');
  restUrl.searchParams.set('q', `${query} File:`);
  restUrl.searchParams.set('limit', String(restLimit));

  const restResp = await fetchWithTimeout(restUrl.toString(), {
    headers: {
      'User-Agent': WIKIMEDIA_USER_AGENT,
      Accept: 'application/json',
    },
  });

  if (!restResp.ok) {
    throw new UpstreamHttpError(
      `Wikimedia Commons araması şu anda yanıt vermiyor (HTTP ${restResp.status}).`,
      restResp.status === 429 ? 429 : 502,
    );
  }

  const restData = (await restResp.json()) as {
    pages?: Array<{ id?: number; title?: string }>;
  };
  const filePages = (Array.isArray(restData.pages) ? restData.pages : []).filter(
    (p) => typeof p.id === 'number' && typeof p.title === 'string' && p.title.startsWith('File:'),
  );
  const sliced = filePages.slice(offset, offset + limit).map((p) => ({
    pageid: p.id!,
    title: p.title!,
  }));
  return {
    candidates: sliced,
    hasMore: filePages.length > offset + limit,
  };
}

async function searchWikimediaCommons(params: {
  query: string;
  page: number;
  perPage: number;
}): Promise<{ items: StockImageResult[]; hasMore: boolean }> {
  const fetchLimit = Math.min(24, params.perPage + 6);
  const offset = (params.page - 1) * params.perPage;

  const { candidates, hasMore } = await fetchWikimediaCandidatePageIds(
    params.query,
    offset,
    fetchLimit,
  );
  if (candidates.length === 0) {
    return { items: [], hasMore: false };
  }

  const infoUrl = new URL('https://commons.wikimedia.org/w/api.php');
  infoUrl.searchParams.set('action', 'query');
  infoUrl.searchParams.set('format', 'json');
  infoUrl.searchParams.set('formatversion', '2');
  infoUrl.searchParams.set('pageids', candidates.map((c) => String(c.pageid)).join('|'));
  infoUrl.searchParams.set('prop', 'imageinfo');
  infoUrl.searchParams.set('iiprop', 'url|size|mime|extmetadata');
  infoUrl.searchParams.set('iiurlwidth', '960');
  infoUrl.searchParams.set(
    'iiextmetadatafilter',
    'LicenseShortName|LicenseUrl|UsageTerms|Artist|Credit|ImageDescription|ObjectName',
  );

  const infoResp = await fetchWithTimeout(infoUrl.toString(), {
    headers: {
      'User-Agent': WIKIMEDIA_USER_AGENT,
      Accept: 'application/json',
    },
  });

  if (!infoResp.ok) {
    throw new UpstreamHttpError(
      `Wikimedia Commons dosya bilgileri alınamadı (HTTP ${infoResp.status}).`,
      502,
    );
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

  type WikimediaPage = NonNullable<NonNullable<typeof infoData.query>['pages']>[number];
  const pageById = new Map<number, WikimediaPage>();
  for (const p of infoData.query?.pages || []) {
    if (typeof p.pageid === 'number') {
      pageById.set(p.pageid, p);
    }
  }

  const items: StockImageResult[] = [];
  for (const candidate of candidates) {
    if (items.length >= params.perPage) break;
    const page = pageById.get(candidate.pageid);
    const ii = page?.imageinfo?.[0];
    if (!page || !ii) continue;

    const mime = (ii.mime || '').toLowerCase();
    const isDirectRaster =
      mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/png' || mime === 'image/webp';
    const isConvertibleImage =
      isDirectRaster || mime === 'image/svg+xml' || mime === 'image/tiff' || mime === 'image/gif';
    if (!isConvertibleImage) continue;

    const thumbUrl = validateAllowedHttpsUrl(ii.thumburl, ALLOWED_IMAGE_HOSTS);
    const originalUrl = validateAllowedHttpsUrl(ii.url, ALLOWED_IMAGE_HOSTS);
    const previewUrl = thumbUrl || (isDirectRaster ? originalUrl : null);

    // Use original raster file when <= 12 MB, otherwise use the 960px raster thumbnail so large/SVG Commons files stay fast and valid
    const useOriginal =
      isDirectRaster &&
      Boolean(originalUrl) &&
      typeof ii.size === 'number' &&
      ii.size > 0 &&
      ii.size <= 12 * 1024 * 1024;
    const insertUrl = (useOriginal ? originalUrl : thumbUrl) || originalUrl || thumbUrl;
    if (!previewUrl || !insertUrl) continue;

    const ext = ii.extmetadata || {};
    const shortName = stripHtmlToPlainText(ext.LicenseShortName?.value, 120);
    const usageTerms = stripHtmlToPlainText(ext.UsageTerms?.value, 120);
    const combinedLic = `${shortName} ${usageTerms}`.toLowerCase();
    if (
      /\b(fair use|all rights reserved|non-?commercial|no-?derivatives)\b/i.test(combinedLic) ||
      /\bcc[-_\s]?by[-_\s]?(?:sa[-_\s]?)?(?:nc|nd)\b/i.test(combinedLic) ||
      /^copyrighted$/i.test(shortName.trim())
    ) {
      continue;
    }

    const fileName = (page.title || candidate.title).replace(/^File:/i, '').trim().slice(0, 180);
    const artistRaw = ext.Artist?.value || ext.Credit?.value;
    const photographerName =
      stripHtmlToPlainText(artistRaw, 140) || 'Eser sahibi belirtilmemiş';
    const photographerUrl = extractFirstHrefFromHtml(ext.Artist?.value);
    const licenseName = shortName || usageTerms || 'Lisans bilgisi eksik';
    const licenseUrl = sanitizeSafeExternalHttpsUrl(ext.LicenseUrl?.value);
    const sourceUrl =
      validateAllowedHttpsUrl(ii.descriptionurl, ALLOWED_SOURCE_PAGE_HOSTS) ||
      `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title || candidate.title)}`;
    const description =
      stripHtmlToPlainText(ext.ImageDescription?.value, 240) ||
      stripHtmlToPlainText(ext.ObjectName?.value, 180) ||
      fileName;

    items.push({
      id: `wikimedia_${String(candidate.pageid)}`,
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
      licenseName,
      ...(licenseUrl ? { licenseUrl } : {}),
      ...(fileName ? { fileName } : {}),
      ...(description ? { description } : {}),
    });
  }

  return { items, hasMore };
}

async function createServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/stock-images/status', (_req: Request, res: Response) => {
    res.json(getProviderStatus());
  });

  app.get('/api/stock-images/search', async (req: Request, res: Response) => {
    const status = getProviderStatus();
    const rawProvider = typeof req.query.provider === 'string' ? req.query.provider.toLowerCase() : 'wikimedia';
    if (rawProvider !== 'pixabay' && rawProvider !== 'wikimedia') {
      res.status(400).json({
        error: 'Geçersiz görsel kaynağı. Yalnızca Pixabay veya Wikimedia Commons desteklenir.',
        configured: status,
      });
      return;
    }
    const provider: StockProvider = rawProvider;
    const query = typeof req.query.query === 'string' ? req.query.query.trim().slice(0, 120) : '';
    const pageRaw = Number.parseInt(String(req.query.page ?? '1'), 10);
    const perPageRaw = Number.parseInt(String(req.query.perPage ?? '12'), 10);
    const page = Number.isFinite(pageRaw) ? Math.max(1, Math.min(100, pageRaw)) : 1;
    const perPage = Number.isFinite(perPageRaw) ? Math.max(1, Math.min(24, perPageRaw)) : 12;

    const rawImageType = typeof req.query.imageType === 'string' ? req.query.imageType.toLowerCase() : 'all';
    const imageType: PixabayImageType =
      rawImageType === 'photo' || rawImageType === 'illustration' || rawImageType === 'vector'
        ? rawImageType
        : 'all';

    const rawOrientation =
      typeof req.query.orientation === 'string' ? req.query.orientation.toLowerCase() : 'all';
    const orientation: PixabayOrientation =
      rawOrientation === 'horizontal' || rawOrientation === 'vertical' ? rawOrientation : 'all';

    const rawLang = typeof req.query.lang === 'string' ? req.query.lang.toLowerCase() : 'tr';
    const lang: PixabaySearchLang = rawLang === 'en' ? 'en' : 'tr';

    if (!query) {
      res.status(400).json({
        error: 'Lütfen aramak için bir anahtar kelime girin.',
        configured: status,
      });
      return;
    }

    if (provider === 'pixabay' && !status.pixabay) {
      res.status(503).json({
        error:
          'Pixabay araması için sunucu ortamında PIXABAY_API_KEY tanımlı değil. Wikimedia Commons’ı anahtarsız kullanabilir veya PIXABAY_API_KEY ekleyebilirsiniz.',
        code: 'PIXABAY_KEY_NOT_CONFIGURED',
        configured: status,
      });
      return;
    }

    const cacheKey =
      provider === 'pixabay'
        ? `pixabay:${query.toLowerCase()}:${imageType}:${orientation}:${lang}:${page}:${perPage}`
        : `wikimedia:${query.toLowerCase()}:${page}:${perPage}`;

    const cached = getCachedSearch(cacheKey);
    if (cached) {
      res.json({
        items: cached.items,
        page,
        hasMore: cached.hasMore,
        warnings: cached.warnings,
        configured: status,
      });
      return;
    }

    try {
      const result =
        provider === 'pixabay'
          ? await searchPixabay({
              query,
              page,
              perPage,
              imageType,
              orientation,
              lang,
              apiKey: getPixabayApiKey(),
            })
          : await searchWikimediaCommons({
              query,
              page,
              perPage,
            });

      setCachedSearch(cacheKey, {
        expiresAt:
          Date.now() + (provider === 'pixabay' ? PIXABAY_CACHE_TTL_MS : WIKIMEDIA_CACHE_TTL_MS),
        items: result.items,
        hasMore: result.hasMore,
        warnings: [],
      });

      res.json({
        items: result.items,
        page,
        hasMore: result.hasMore,
        warnings: [],
        configured: status,
      });
    } catch (err) {
      const httpStatus = err instanceof UpstreamHttpError ? err.status : 502;
      res.status(httpStatus).json({
        error:
          err instanceof Error
            ? err.message
            : 'Ücretsiz görsel servisine şu anda ulaşılamıyor.',
        configured: status,
      });
    }
  });

  app.post('/api/stock-images/import', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      provider?: unknown;
      imageUrl?: unknown;
    };

    const provider =
      body.provider === 'pixabay' || body.provider === 'wikimedia' ? body.provider : null;
    if (!provider) {
      res.status(400).json({ error: 'Geçersiz görsel kaynağı.' });
      return;
    }

    const safeImageUrl = validateAllowedHttpsUrl(body.imageUrl, ALLOWED_IMAGE_HOSTS);
    if (!safeImageUrl) {
      res.status(400).json({ error: 'Görsel adresi güvenlik doğrulamasından geçemedi.' });
      return;
    }

    try {
      let currentUrl = safeImageUrl;
      let imgResp: globalThis.Response | null = null;
      for (let hop = 0; hop < 4; hop++) {
        const checkedUrl = validateAllowedHttpsUrl(currentUrl, ALLOWED_IMAGE_HOSTS);
        if (!checkedUrl) {
          res.status(400).json({ error: 'Görsel yönlendirme adresi güvenlik doğrulamasından geçemedi.' });
          return;
        }
        const candidateResp = await fetchWithTimeout(checkedUrl, {
          redirect: 'manual',
          headers: {
            'User-Agent': WIKIMEDIA_USER_AGENT,
            Accept: 'image/jpeg,image/png,image/webp,image/*',
          },
        });
        if (candidateResp.status >= 300 && candidateResp.status < 400) {
          const location = candidateResp.headers.get('location');
          if (!location) {
            res.status(502).json({ error: 'Görsel yönlendirme adresi eksik.' });
            return;
          }
          currentUrl = new URL(location, checkedUrl).toString();
          continue;
        }
        imgResp = candidateResp;
        break;
      }

      if (!imgResp || !imgResp.ok) {
        res.status(502).json({ error: 'Seçilen görsel indirilemedi.' });
        return;
      }

      const rawContentType = (imgResp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const normalizedContentType = rawContentType === 'image/jpg' ? 'image/jpeg' : rawContentType;
      if (!ALLOWED_IMAGE_CONTENT_TYPES.has(normalizedContentType)) {
        res.status(415).json({ error: 'Desteklenmeyen görsel içerik türü.' });
        return;
      }

      const contentLength = Number.parseInt(imgResp.headers.get('content-length') || '0', 10);
      if (Number.isFinite(contentLength) && contentLength > MAX_DOWNLOAD_BYTES) {
        res.status(413).json({ error: 'Görsel boyutu 15 MB sınırını aşıyor.' });
        return;
      }

      const buf = Buffer.from(await imgResp.arrayBuffer());
      if (buf.byteLength === 0 || buf.byteLength > MAX_DOWNLOAD_BYTES) {
        res.status(413).json({ error: 'Görsel verisi geçersiz veya 15 MB sınırını aşıyor.' });
        return;
      }

      res.setHeader('Content-Type', normalizedContentType);
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(buf);
    } catch {
      res.status(502).json({ error: 'Görsel indirilirken bağlantı hatası oluştu.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build artifacts not found. Run npm run build first.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Menba server listening on http://0.0.0.0:${PORT}`);
  });
}

void createServer();
