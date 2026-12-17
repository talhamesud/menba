/**
 * Menba — Pixabay Secure Proxy Worker (Cloudflare Workers Free Plan)
 *
 * - Keeps PIXABAY_API_KEY strictly in Cloudflare Worker Secrets (never in client code or GitHub).
 * - Enforces origin validation, per-IP rate limiting, Pixabay 100 req/60s budget protection,
 *   24-hour query caching, strict parameter validation, and SSRF-safe image downloads.
 */

const PIXABAY_API_URL = 'https://pixabay.com/api/';
const PIXABAY_CACHE_TTL_SECONDS = 24 * 60 * 60; // 24 hours per Pixabay API terms
const PIXABAY_CACHE_TTL_MS = PIXABAY_CACHE_TTL_SECONDS * 1000;
const PIXABAY_GLOBAL_WINDOW_MS = 60 * 1000;
const PIXABAY_GLOBAL_MAX_PER_MIN = 90; // Safe margin below Pixabay's 100 req / 60s cap
const IP_WINDOW_MS = 60 * 1000;
const IP_MAX_SEARCH_PER_MIN = 30;
const IP_MAX_IMPORT_PER_MIN = 20;
const MAX_MEMORY_CACHE_ENTRIES = 150;
const MAX_MEMORY_IP_ENTRIES = 1000;
const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
const UPSTREAM_TIMEOUT_MS = 12_000;

const PIXABAY_IMAGE_HOSTS = new Set([
  'pixabay.com',
  'cdn.pixabay.com',
  'i.pixabay.com',
]);

const PIXABAY_PAGE_HOSTS = new Set([
  'pixabay.com',
  'www.pixabay.com',
]);

const ALLOWED_IMAGE_TYPES = new Set(['all', 'photo', 'illustration', 'vector']);
const ALLOWED_ORIENTATIONS = new Set(['all', 'horizontal', 'vertical']);
const ALLOWED_LANGS = new Set(['tr', 'en']);
const ALLOWED_IMAGE_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const DEFAULT_ALLOWED_ORIGINS = ['https://talhamesud.github.io'];
const LOCALHOST_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/i;

// Warm-isolate fallback caches (zero cost, complements Cloudflare Cache API)
const memorySearchCache = new Map();
const ipRateBuckets = new Map();
const globalPixabayTimestamps = [];
let pixabayBlockedUntilMs = 0;

function parseAllowedOrigins(env) {
  const set = new Set(DEFAULT_ALLOWED_ORIGINS);
  if (typeof env?.ALLOWED_ORIGINS === 'string' && env.ALLOWED_ORIGINS.trim()) {
    for (const part of env.ALLOWED_ORIGINS.split(',')) {
      const cleaned = part.trim().replace(/\/+$/, '');
      if (cleaned) set.add(cleaned);
    }
  }
  return set;
}

function isOriginAllowed(origin, env) {
  if (!origin || typeof origin !== 'string') return false;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (LOCALHOST_ORIGIN_RE.test(normalized)) return true;
  const allowed = parseAllowedOrigins(env);
  return allowed.has(normalized);
}

function buildCorsHeaders(origin) {
  const headers = new Headers();
  if (origin) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type');
    headers.set('Access-Control-Max-Age', '86400');
    headers.set('Vary', 'Origin');
  }
  return headers;
}

function jsonResponse(payload, status, origin, extraHeaders = {}) {
  const headers = buildCorsHeaders(origin);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('X-Content-Type-Options', 'nosniff');
  for (const [key, val] of Object.entries(extraHeaders)) {
    headers.set(key, String(val));
  }
  return new Response(JSON.stringify(payload), { status, headers });
}

function getClientIp(request) {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp && cfIp.trim()) return cfIp.trim().slice(0, 80);
  const xff = request.headers.get('X-Forwarded-For');
  if (xff && xff.trim()) return xff.split(',')[0].trim().slice(0, 80);
  return 'unknown';
}

function consumeIpRateLimit(bucketKey, maxPerMin) {
  const now = Date.now();
  if (ipRateBuckets.size >= MAX_MEMORY_IP_ENTRIES && !ipRateBuckets.has(bucketKey)) {
    const oldestKey = ipRateBuckets.keys().next().value;
    if (oldestKey) ipRateBuckets.delete(oldestKey);
  }
  const existing = ipRateBuckets.get(bucketKey) || [];
  const active = existing.filter((ts) => now - ts < IP_WINDOW_MS);
  if (active.length >= maxPerMin) {
    const oldest = active[0] ?? now;
    const waitSec = Math.max(1, Math.ceil((IP_WINDOW_MS - (now - oldest)) / 1000));
    ipRateBuckets.set(bucketKey, active);
    return { ok: false, waitSec };
  }
  active.push(now);
  ipRateBuckets.set(bucketKey, active);
  return { ok: true };
}

function reserveGlobalPixabaySlot() {
  const now = Date.now();
  if (now < pixabayBlockedUntilMs) {
    return {
      ok: false,
      waitSec: Math.max(1, Math.ceil((pixabayBlockedUntilMs - now) / 1000)),
    };
  }
  while (
    globalPixabayTimestamps.length > 0 &&
    now - globalPixabayTimestamps[0] >= PIXABAY_GLOBAL_WINDOW_MS
  ) {
    globalPixabayTimestamps.shift();
  }
  if (globalPixabayTimestamps.length >= PIXABAY_GLOBAL_MAX_PER_MIN) {
    const oldest = globalPixabayTimestamps[0] ?? now;
    const waitSec = Math.max(1, Math.ceil((PIXABAY_GLOBAL_WINDOW_MS - (now - oldest)) / 1000));
    return { ok: false, waitSec };
  }
  globalPixabayTimestamps.push(now);
  return { ok: true };
}

function validateStrictHttpsUrl(raw, allowedHosts) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.port) return null;
    if (!allowedHosts.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

async function fetchWithTimeout(url, init = {}, timeoutMs = UPSTREAM_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function parseSearchParams(searchParams) {
  const providerRaw = (searchParams.get('provider') || 'pixabay').trim().toLowerCase();
  if (providerRaw !== 'pixabay') {
    return { ok: false, error: 'Bu aracı servis yalnızca Pixabay aramalarını destekler.' };
  }

  const rawQuery = searchParams.get('query') || '';
  const query = rawQuery
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!query) {
    return { ok: false, error: 'Lütfen aramak için bir anahtar kelime girin.' };
  }
  if (query.length > 100) {
    return { ok: false, error: 'Arama metni en fazla 100 karakter olabilir.' };
  }

  const rawPage = searchParams.get('page') || '1';
  if (!/^\d{1,3}$/.test(rawPage)) {
    return { ok: false, error: 'Geçersiz sayfa numarası.' };
  }
  const page = Number.parseInt(rawPage, 10);
  if (!Number.isFinite(page) || page < 1 || page > 50) {
    return { ok: false, error: 'Sayfa numarası 1 ile 50 arasında olmalıdır.' };
  }

  const rawPerPage = searchParams.get('perPage') || '12';
  if (!/^\d{1,2}$/.test(rawPerPage)) {
    return { ok: false, error: 'Geçersiz sonuç sayısı parametresi.' };
  }
  const perPage = Number.parseInt(rawPerPage, 10);
  if (!Number.isFinite(perPage) || perPage < 3 || perPage > 24) {
    return { ok: false, error: 'Sonuç sayısı 3 ile 24 arasında olmalıdır.' };
  }

  const imageType = (searchParams.get('imageType') || 'all').trim().toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(imageType)) {
    return { ok: false, error: 'Geçersiz görsel türü filtresi.' };
  }

  const orientation = (searchParams.get('orientation') || 'all').trim().toLowerCase();
  if (!ALLOWED_ORIENTATIONS.has(orientation)) {
    return { ok: false, error: 'Geçersiz görsel yönü filtresi.' };
  }

  const lang = (searchParams.get('lang') || 'tr').trim().toLowerCase();
  if (!ALLOWED_LANGS.has(lang)) {
    return { ok: false, error: 'Geçersiz arama dili seçimi.' };
  }

  return {
    ok: true,
    params: { query, page, perPage, imageType, orientation, lang },
  };
}

function buildCanonicalCacheRequest(params) {
  const cacheUrl = new URL('https://cache.menba.internal/pixabay/search');
  cacheUrl.searchParams.set('q', params.query.toLowerCase());
  cacheUrl.searchParams.set('image_type', params.imageType);
  cacheUrl.searchParams.set('orientation', params.orientation);
  cacheUrl.searchParams.set('lang', params.lang);
  cacheUrl.searchParams.set('page', String(params.page));
  cacheUrl.searchParams.set('per_page', String(params.perPage));
  return new Request(cacheUrl.toString(), { method: 'GET' });
}

function readMemoryCache(key) {
  const entry = memorySearchCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memorySearchCache.delete(key);
    return null;
  }
  return entry.payload;
}

function writeMemoryCache(key, payload) {
  if (memorySearchCache.size >= MAX_MEMORY_CACHE_ENTRIES && !memorySearchCache.has(key)) {
    const oldestKey = memorySearchCache.keys().next().value;
    if (oldestKey) memorySearchCache.delete(oldestKey);
  }
  memorySearchCache.set(key, {
    expiresAt: Date.now() + PIXABAY_CACHE_TTL_MS,
    payload,
  });
}

function sanitizePixabayHits(data, params) {
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  const items = [];

  for (const hit of hits) {
    const previewUrl = validateStrictHttpsUrl(
      hit?.webformatURL || hit?.previewURL,
      PIXABAY_IMAGE_HOSTS,
    );
    const insertUrl = validateStrictHttpsUrl(
      hit?.largeImageURL || hit?.webformatURL,
      PIXABAY_IMAGE_HOSTS,
    );
    if (!previewUrl || !insertUrl) continue;

    const photographerName =
      typeof hit?.user === 'string' && hit.user.trim()
        ? hit.user.trim().slice(0, 140)
        : 'Pixabay Kullanıcısı';
    const photographerUrl =
      typeof hit?.user === 'string' && hit.user.trim() && typeof hit?.user_id === 'number'
        ? `https://pixabay.com/users/${encodeURIComponent(hit.user.trim())}-${hit.user_id}/`
        : undefined;
    const sourceUrl =
      validateStrictHttpsUrl(hit?.pageURL, PIXABAY_PAGE_HOSTS) || 'https://pixabay.com/';
    const cleanTags = typeof hit?.tags === 'string' ? hit.tags.trim().slice(0, 180) : '';

    items.push({
      id: `pixabay_${String(hit?.id ?? items.length)}`,
      provider: 'pixabay',
      previewUrl,
      insertUrl,
      width:
        typeof hit?.imageWidth === 'number' && hit.imageWidth > 0
          ? hit.imageWidth
          : typeof hit?.webformatWidth === 'number' && hit.webformatWidth > 0
            ? hit.webformatWidth
            : 1200,
      height:
        typeof hit?.imageHeight === 'number' && hit.imageHeight > 0
          ? hit.imageHeight
          : typeof hit?.webformatHeight === 'number' && hit.webformatHeight > 0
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

  const totalHits = typeof data?.totalHits === 'number' ? data.totalHits : hits.length;
  const maxCappedTotal = Math.min(totalHits, 500);
  const hasMore = params.page * params.perPage < maxCappedTotal && hits.length > 0;

  return {
    items,
    page: params.page,
    hasMore,
    warnings: [],
    configured: { pixabay: true, wikimedia: true },
  };
}

async function handleStatus(env, origin) {
  const hasKey = typeof env?.PIXABAY_API_KEY === 'string' && env.PIXABAY_API_KEY.trim().length > 0;
  return jsonResponse(
    {
      ok: true,
      service: 'menba-pixabay-proxy',
      pixabay: hasKey,
      wikimedia: true,
      cacheTtlSeconds: PIXABAY_CACHE_TTL_SECONDS,
    },
    200,
    origin,
    { 'Cache-Control': 'no-store' },
  );
}

async function handleSearch(request, env, ctx, origin) {
  const apiKey = typeof env?.PIXABAY_API_KEY === 'string' ? env.PIXABAY_API_KEY.trim() : '';
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          'Cloudflare Worker üzerinde PIXABAY_API_KEY Secret değeri henüz tanımlanmamış.',
        code: 'PIXABAY_KEY_NOT_CONFIGURED',
        configured: { pixabay: false, wikimedia: true },
      },
      503,
      origin,
      { 'Cache-Control': 'no-store' },
    );
  }

  const url = new URL(request.url);
  const parsed = parseSearchParams(url.searchParams);
  if (!parsed.ok) {
    return jsonResponse(
      {
        error: parsed.error,
        code: 'VALIDATION_ERROR',
        configured: { pixabay: true, wikimedia: true },
      },
      400,
      origin,
      { 'Cache-Control': 'no-store' },
    );
  }

  const { params } = parsed;
  if (params.page * params.perPage > 500) {
    return jsonResponse(
      {
        items: [],
        page: params.page,
        hasMore: false,
        warnings: [],
        configured: { pixabay: true, wikimedia: true },
      },
      200,
      origin,
      { 'Cache-Control': `public, max-age=${PIXABAY_CACHE_TTL_SECONDS}` },
    );
  }

  const cacheReq = buildCanonicalCacheRequest(params);
  const cacheKey = cacheReq.url;

  // 1. Check warm isolate memory cache first
  const memHit = readMemoryCache(cacheKey);
  if (memHit) {
    return jsonResponse(memHit, 200, origin, {
      'Cache-Control': `public, max-age=${PIXABAY_CACHE_TTL_SECONDS}`,
      'X-Menba-Cache': 'HIT-MEM',
    });
  }

  // 2. Check Cloudflare edge cache (when supported on custom domain / edge)
  try {
    if (typeof caches !== 'undefined' && caches.default) {
      const edgeHit = await caches.default.match(cacheReq);
      if (edgeHit) {
        const payload = await edgeHit.json();
        writeMemoryCache(cacheKey, payload);
        return jsonResponse(payload, 200, origin, {
          'Cache-Control': `public, max-age=${PIXABAY_CACHE_TTL_SECONDS}`,
          'X-Menba-Cache': 'HIT-EDGE',
        });
      }
    }
  } catch {
    // Ignore Cache API errors on local dev or workers.dev if unavailable
  }

  // 3. Enforce per-IP and global 100/60s quota only on cache misses
  const ip = getClientIp(request);
  const ipLimit = consumeIpRateLimit(`search:${ip}`, IP_MAX_SEARCH_PER_MIN);
  if (!ipLimit.ok) {
    return jsonResponse(
      {
        error: `Çok hızlı arama yapıyorsunuz. Lütfen ${ipLimit.waitSec} saniye sonra tekrar deneyin.`,
        code: 'RATE_LIMITED',
        retryAfterSec: ipLimit.waitSec,
        configured: { pixabay: true, wikimedia: true },
      },
      429,
      origin,
      { 'Retry-After': String(ipLimit.waitSec), 'Cache-Control': 'no-store' },
    );
  }

  const globalSlot = reserveGlobalPixabaySlot();
  if (!globalSlot.ok) {
    return jsonResponse(
      {
        error: `Pixabay API istek sınırına yaklaşıldı. Lütfen ${globalSlot.waitSec} saniye sonra tekrar deneyin.`,
        code: 'RATE_LIMITED',
        retryAfterSec: globalSlot.waitSec,
        configured: { pixabay: true, wikimedia: true },
      },
      429,
      origin,
      { 'Retry-After': String(globalSlot.waitSec), 'Cache-Control': 'no-store' },
    );
  }

  const upstreamUrl = new URL(PIXABAY_API_URL);
  upstreamUrl.searchParams.set('key', apiKey);
  upstreamUrl.searchParams.set('q', params.query);
  upstreamUrl.searchParams.set('image_type', params.imageType);
  upstreamUrl.searchParams.set('orientation', params.orientation);
  upstreamUrl.searchParams.set('lang', params.lang);
  upstreamUrl.searchParams.set('safesearch', 'true');
  upstreamUrl.searchParams.set('page', String(params.page));
  upstreamUrl.searchParams.set('per_page', String(params.perPage));

  let upstreamResp;
  try {
    upstreamResp = await fetchWithTimeout(upstreamUrl.toString(), {
      headers: { Accept: 'application/json' },
    });
  } catch {
    return jsonResponse(
      {
        error: 'Pixabay sunucusuna şu anda bağlanılamıyor. Lütfen biraz sonra tekrar deneyin.',
        code: 'UPSTREAM_UNREACHABLE',
        configured: { pixabay: true, wikimedia: true },
      },
      502,
      origin,
      { 'Cache-Control': 'no-store' },
    );
  }

  const remainingHeader = upstreamResp.headers.get('x-ratelimit-remaining');
  const resetHeader = Number.parseInt(upstreamResp.headers.get('x-ratelimit-reset') || '60', 10);
  const resetSec = Number.isFinite(resetHeader) && resetHeader > 0 ? Math.min(resetHeader, 120) : 60;
  if (remainingHeader === '0') {
    pixabayBlockedUntilMs = Date.now() + resetSec * 1000;
  }

  if (upstreamResp.status === 429) {
    pixabayBlockedUntilMs = Date.now() + resetSec * 1000;
    return jsonResponse(
      {
        error: `Pixabay API istek sınırına ulaşıldı. Lütfen ${resetSec} saniye sonra tekrar deneyin.`,
        code: 'RATE_LIMITED',
        retryAfterSec: resetSec,
        configured: { pixabay: true, wikimedia: true },
      },
      429,
      origin,
      { 'Retry-After': String(resetSec), 'Cache-Control': 'no-store' },
    );
  }

  if (upstreamResp.status === 400 || upstreamResp.status === 401 || upstreamResp.status === 403) {
    const bodyText = await upstreamResp.text().catch(() => '');
    const isAuthIssue =
      upstreamResp.status === 401 ||
      upstreamResp.status === 403 ||
      /invalid.*key|unauthorized|forbidden/i.test(bodyText);
    return jsonResponse(
      {
        error: isAuthIssue
          ? 'Pixabay API anahtarı geçersiz veya yetkisiz görünüyor. Cloudflare Secret ayarını kontrol edin.'
          : 'Pixabay arama parametreleri geçersiz.',
        code: isAuthIssue ? 'PIXABAY_KEY_INVALID' : 'VALIDATION_ERROR',
        configured: { pixabay: !isAuthIssue, wikimedia: true },
      },
      isAuthIssue ? 502 : 400,
      origin,
      { 'Cache-Control': 'no-store' },
    );
  }

  if (!upstreamResp.ok) {
    return jsonResponse(
      {
        error: `Pixabay araması şu anda yanıt vermiyor (HTTP ${upstreamResp.status}).`,
        code: 'UPSTREAM_ERROR',
        configured: { pixabay: true, wikimedia: true },
      },
      502,
      origin,
      { 'Cache-Control': 'no-store' },
    );
  }

  const rawData = await upstreamResp.json().catch(() => null);
  if (!rawData || typeof rawData !== 'object') {
    return jsonResponse(
      {
        error: 'Pixabay yanıtı okunamadı.',
        code: 'UPSTREAM_ERROR',
        configured: { pixabay: true, wikimedia: true },
      },
      502,
      origin,
      { 'Cache-Control': 'no-store' },
    );
  }

  const payload = sanitizePixabayHits(rawData, params);
  writeMemoryCache(cacheKey, payload);

  try {
    if (typeof caches !== 'undefined' && caches.default) {
      const cacheEntry = new Response(JSON.stringify(payload), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': `public, max-age=${PIXABAY_CACHE_TTL_SECONDS}`,
        },
      });
      ctx.waitUntil(caches.default.put(cacheReq, cacheEntry));
    }
  } catch {
    // Ignore Cache API put failures gracefully
  }

  return jsonResponse(payload, 200, origin, {
    'Cache-Control': `public, max-age=${PIXABAY_CACHE_TTL_SECONDS}`,
    'X-Menba-Cache': 'MISS',
  });
}

async function fetchPixabayImageSafely(initialUrl) {
  let currentUrl = initialUrl;
  for (let hop = 0; hop < 4; hop++) {
    const safeUrl = validateStrictHttpsUrl(currentUrl, PIXABAY_IMAGE_HOSTS);
    if (!safeUrl) {
      return { ok: false, status: 400, error: 'Görsel adresi izin verilen Pixabay alan adları dışında.' };
    }

    const resp = await fetchWithTimeout(safeUrl, {
      redirect: 'manual',
      headers: {
        Accept: 'image/jpeg,image/png,image/webp,image/*',
      },
    });

    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get('location');
      if (!location) {
        return { ok: false, status: 502, error: 'Görsel yönlendirme adresi eksik.' };
      }
      currentUrl = new URL(location, safeUrl).toString();
      continue;
    }

    return { ok: true, response: resp };
  }

  return { ok: false, status: 502, error: 'Çok fazla yönlendirme nedeniyle görsel alınamadı.' };
}

async function handleImport(request, origin) {
  const ip = getClientIp(request);
  const ipLimit = consumeIpRateLimit(`import:${ip}`, IP_MAX_IMPORT_PER_MIN);
  if (!ipLimit.ok) {
    return jsonResponse(
      {
        error: `Çok fazla görsel indirme isteği gönderildi. Lütfen ${ipLimit.waitSec} saniye bekleyin.`,
        code: 'RATE_LIMITED',
        retryAfterSec: ipLimit.waitSec,
      },
      429,
      origin,
      { 'Retry-After': String(ipLimit.waitSec), 'Cache-Control': 'no-store' },
    );
  }

  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return jsonResponse(
      { error: 'İstek Content-Type değeri application/json olmalıdır.' },
      415,
      origin,
      { 'Cache-Control': 'no-store' },
    );
  }

  const rawBody = await request.text().catch(() => '');
  if (!rawBody || rawBody.length > 4096) {
    return jsonResponse({ error: 'Geçersiz veya aşırı büyük istek gövdesi.' }, 400, origin, {
      'Cache-Control': 'no-store',
    });
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: 'JSON gövdesi ayrıştırılamadı.' }, 400, origin, {
      'Cache-Control': 'no-store',
    });
  }

  if (!body || typeof body !== 'object' || body.provider !== 'pixabay') {
    return jsonResponse(
      { error: 'Bu uç nokta yalnızca Pixabay görsellerinin indirilmesini destekler.' },
      400,
      origin,
      { 'Cache-Control': 'no-store' },
    );
  }

  const safeImageUrl = validateStrictHttpsUrl(body.imageUrl, PIXABAY_IMAGE_HOSTS);
  if (!safeImageUrl) {
    return jsonResponse(
      { error: 'Görsel adresi güvenlik doğrulamasından geçemedi.' },
      400,
      origin,
      { 'Cache-Control': 'no-store' },
    );
  }

  let fetchResult;
  try {
    fetchResult = await fetchPixabayImageSafely(safeImageUrl);
  } catch {
    return jsonResponse(
      { error: 'Görsel indirilirken bağlantı hatası oluştu.' },
      502,
      origin,
      { 'Cache-Control': 'no-store' },
    );
  }

  if (!fetchResult.ok) {
    return jsonResponse({ error: fetchResult.error }, fetchResult.status, origin, {
      'Cache-Control': 'no-store',
    });
  }

  const imgResp = fetchResult.response;
  if (!imgResp.ok) {
    return jsonResponse({ error: 'Seçilen Pixabay görseli indirilemedi.' }, 502, origin, {
      'Cache-Control': 'no-store',
    });
  }

  const rawMime = (imgResp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  if (!ALLOWED_IMAGE_CONTENT_TYPES.has(normalizedMime)) {
    return jsonResponse({ error: 'Desteklenmeyen görsel içerik türü.' }, 415, origin, {
      'Cache-Control': 'no-store',
    });
  }

  const declaredLen = Number.parseInt(imgResp.headers.get('content-length') || '0', 10);
  if (Number.isFinite(declaredLen) && declaredLen > MAX_DOWNLOAD_BYTES) {
    return jsonResponse({ error: 'Görsel boyutu 15 MB sınırını aşıyor.' }, 413, origin, {
      'Cache-Control': 'no-store',
    });
  }

  const buf = await imgResp.arrayBuffer();
  if (buf.byteLength === 0 || buf.byteLength > MAX_DOWNLOAD_BYTES) {
    return jsonResponse(
      { error: 'Görsel verisi boş veya 15 MB sınırını aşıyor.' },
      413,
      origin,
      { 'Cache-Control': 'no-store' },
    );
  }

  const headers = buildCorsHeaders(origin);
  headers.set('Content-Type', normalizedMime);
  headers.set('Cache-Control', 'private, no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(buf, { status: 200, headers });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    const originHeader = request.headers.get('Origin');
    const originAllowed = originHeader ? isOriginAllowed(originHeader, env) : false;

    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      if (!originAllowed) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, {
        status: 204,
        headers: buildCorsHeaders(originHeader),
      });
    }

    // Reject disallowed Origin explicitly on all routes
    if (originHeader && !originAllowed) {
      return jsonResponse({ error: 'Bu origin adresine izin verilmiyor.' }, 403, '');
    }

    // Status / health endpoint (allows browser direct check without Origin; exposes NO secrets)
    if (pathname === '/' || pathname === '/api/stock-images/status' || pathname === '/status') {
      if (request.method !== 'GET') {
        return jsonResponse({ error: 'Yalnızca GET desteklenir.' }, 405, originAllowed ? originHeader : '');
      }
      return handleStatus(env, originAllowed ? originHeader : '');
    }

    // Protected Pixabay routes require an allowed browser Origin (blocks casual script/hotlink abuse)
    if (!originAllowed) {
      return jsonResponse(
        { error: 'Bu uç noktaya yalnızca yetkili Menba istemcisinden erişilebilir.' },
        403,
        '',
      );
    }

    if (pathname === '/api/stock-images/search' || pathname === '/search') {
      if (request.method !== 'GET') {
        return jsonResponse({ error: 'Yalnızca GET desteklenir.' }, 405, originHeader);
      }
      return handleSearch(request, env, ctx, originHeader);
    }

    if (pathname === '/api/stock-images/import' || pathname === '/import') {
      if (request.method !== 'POST') {
        return jsonResponse({ error: 'Yalnızca POST desteklenir.' }, 405, originHeader);
      }
      return handleImport(request, originHeader);
    }

    return jsonResponse({ error: 'İstenen uç nokta bulunamadı.' }, 404, originHeader);
  },
};
