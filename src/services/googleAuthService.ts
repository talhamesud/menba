import { type FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  type Auth,
  GoogleAuthProvider,
  type User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import type { SyncAuthProviderKind } from '../types/models';

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const HANDOFF_QUERY_PARAM = 'drive_auth_handoff';
export const HANDOFF_DONE_STORAGE_KEY = 'menba_drive_handoff_done';
const HANDOFF_CHANNEL_NAME = 'menba_drive_handoff_channel';

export interface HandoffSyncCompletion {
  completedAt: string;
  status: 'synced' | 'conflict';
  uploadedNotesCount?: number;
  downloadedNotesCount?: number;
}

interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  storageBucket?: string;
  messagingSenderId?: string;
  oAuthClientId?: string;
}

// Optional load so static GitHub Pages builds succeed even without firebase-applet-config.json
const configModules = import.meta.glob('/firebase-applet-config.json', { eager: true }) as Record<
  string,
  { default?: FirebaseAppletConfig } | FirebaseAppletConfig
>;

function getFirebaseConfig(): FirebaseAppletConfig | null {
  const entry = Object.values(configModules)[0];
  if (!entry) return null;
  const cfg = 'default' in entry && entry.default ? entry.default : (entry as FirebaseAppletConfig);
  if (!cfg || !cfg.apiKey || !cfg.authDomain || !cfg.projectId) return null;
  return cfg;
}

function getEnvGisClientId(): string {
  const raw = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  return typeof raw === 'string' ? raw.trim() : '';
}

export interface InMemoryGoogleToken {
  accessToken: string;
  expiresAtMs: number;
  providerKind: SyncAuthProviderKind;
}

export interface AuthSessionResult {
  accessToken: string;
  expiresAtMs: number;
  providerKind: SyncAuthProviderKind;
  email?: string;
  displayName?: string;
}

// Strictly held in JavaScript memory ONLY (never localStorage or sessionStorage)
let memoryToken: InMemoryGoogleToken | null = null;
let firebaseAppInstance: FirebaseApp | null = null;
let firebaseAuthInstance: Auth | null = null;
let gisScriptLoadPromise: Promise<void> | null = null;

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            prompt?: string;
            callback: (response: GisTokenResponse) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => GisTokenClient;
          revoke?: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

const GOOGLE_WEB_CLIENT_ID_RE = /^[0-9]+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i;

export function isValidGoogleWebClientId(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (/^GOCSPX-/i.test(trimmed)) return false;
  return GOOGLE_WEB_CLIENT_ID_RE.test(trimmed);
}

export function getAuthAvailability(customClientId?: string): {
  firebase: boolean;
  gis: boolean;
  resolvedGisClientId: string;
} {
  const fbCfg = getFirebaseConfig();
  const cleanCustom = customClientId && isValidGoogleWebClientId(customClientId) ? customClientId.trim() : '';
  const cleanEnv = isValidGoogleWebClientId(getEnvGisClientId()) ? getEnvGisClientId() : '';
  const cleanFbClient =
    fbCfg?.oAuthClientId && isValidGoogleWebClientId(fbCfg.oAuthClientId)
      ? fbCfg.oAuthClientId.trim()
      : '';
  const resolvedGisClientId = cleanCustom || cleanEnv || cleanFbClient || '';
  return {
    firebase: Boolean(fbCfg),
    gis: Boolean(resolvedGisClientId),
    resolvedGisClientId,
  };
}

export function isAndroidFirefoxStandalonePwa(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isAndroid = /Android/i.test(ua);
  const isFirefox = /Firefox|FxiOS/i.test(ua) && !/Seamonkey/i.test(ua);
  if (!isAndroid || !isFirefox) return false;

  const isStandaloneDisplay =
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    window.matchMedia?.('(display-mode: fullscreen)').matches === true ||
    window.matchMedia?.('(display-mode: minimal-ui)').matches === true ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);

  return isStandaloneDisplay;
}

export function isDriveAuthHandoffTab(): boolean {
  if (typeof window === 'undefined') return false;
  if (isAndroidFirefoxStandalonePwa()) return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get(HANDOFF_QUERY_PARAM) === '1';
  } catch {
    return false;
  }
}

export function buildDriveAuthHandoffUrls(): {
  webUrl: string;
  firefoxIntentUrl: string;
  genericIntentUrl: string;
} {
  if (typeof window === 'undefined') {
    return { webUrl: '', firefoxIntentUrl: '', genericIntentUrl: '' };
  }
  const url = new URL(window.location.href);
  url.search = `?${HANDOFF_QUERY_PARAM}=1`;
  url.hash = '';

  const webUrl = url.toString();
  const scheme = url.protocol.replace(/:$/, '') || 'https';
  const authorityAndPath = `${url.host}${url.pathname}${url.search}`;

  // Omit S.browser_fallback_url intentionally to avoid Firefox Android's fallback-redirect bug.
  const firefoxIntentUrl = `intent://${authorityAndPath}#Intent;scheme=${scheme};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=org.mozilla.firefox;end`;
  const genericIntentUrl = `intent://${authorityAndPath}#Intent;scheme=${scheme};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;

  return { webUrl, firefoxIntentUrl, genericIntentUrl };
}

export function publishHandoffSyncCompleted(payload: HandoffSyncCompletion): void {
  if (typeof window === 'undefined') return;
  const safePayload: HandoffSyncCompletion = {
    completedAt: payload.completedAt,
    status: payload.status,
    ...(typeof payload.uploadedNotesCount === 'number'
      ? { uploadedNotesCount: payload.uploadedNotesCount }
      : {}),
    ...(typeof payload.downloadedNotesCount === 'number'
      ? { downloadedNotesCount: payload.downloadedNotesCount }
      : {}),
  };

  try {
    localStorage.setItem(HANDOFF_DONE_STORAGE_KEY, JSON.stringify(safePayload));
  } catch {
    // Non-fatal
  }

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(HANDOFF_CHANNEL_NAME);
      ch.postMessage({ type: 'handoff_sync_completed', ...safePayload });
      ch.close();
    }
  } catch {
    // Non-fatal
  }
}

export function readHandoffSyncCompleted(): HandoffSyncCompletion | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(HANDOFF_DONE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HandoffSyncCompletion>;
    if (
      parsed &&
      typeof parsed.completedAt === 'string' &&
      (parsed.status === 'synced' || parsed.status === 'conflict')
    ) {
      return {
        completedAt: parsed.completedAt,
        status: parsed.status,
        ...(typeof parsed.uploadedNotesCount === 'number'
          ? { uploadedNotesCount: parsed.uploadedNotesCount }
          : {}),
        ...(typeof parsed.downloadedNotesCount === 'number'
          ? { downloadedNotesCount: parsed.downloadedNotesCount }
          : {}),
      };
    }
  } catch {
    // Ignore malformed value
  }
  return null;
}

export function subscribeHandoffSyncCompleted(
  onCompleted: (payload: HandoffSyncCompletion) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleStorage = (e: StorageEvent) => {
    if (e.key !== HANDOFF_DONE_STORAGE_KEY || !e.newValue) return;
    const latest = readHandoffSyncCompleted();
    if (latest) onCompleted(latest);
  };

  window.addEventListener('storage', handleStorage);

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(HANDOFF_CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent) => {
        const data = event.data as Partial<HandoffSyncCompletion> & { type?: string };
        if (
          data?.type === 'handoff_sync_completed' &&
          typeof data.completedAt === 'string' &&
          (data.status === 'synced' || data.status === 'conflict')
        ) {
          onCompleted({
            completedAt: data.completedAt,
            status: data.status,
            ...(typeof data.uploadedNotesCount === 'number'
              ? { uploadedNotesCount: data.uploadedNotesCount }
              : {}),
            ...(typeof data.downloadedNotesCount === 'number'
              ? { downloadedNotesCount: data.downloadedNotesCount }
              : {}),
          });
        }
      };
    }
  } catch {
    channel = null;
  }

  return () => {
    window.removeEventListener('storage', handleStorage);
    try {
      channel?.close();
    } catch {
      // Ignore
    }
  };
}

function ensureFirebaseAuth(): Auth {
  if (firebaseAuthInstance) return firebaseAuthInstance;
  const cfg = getFirebaseConfig();
  if (!cfg) {
    throw new Error('Firebase Auth yapılandırması bu dağıtımda bulunamadı.');
  }
  const existingApps = getApps();
  firebaseAppInstance = existingApps.length > 0 ? existingApps[0] : initializeApp(cfg);
  firebaseAuthInstance = getAuth(firebaseAppInstance);
  return firebaseAuthInstance;
}

export function subscribeFirebaseAuthUser(
  listener: (user: { email: string; displayName?: string } | null) => void,
): () => void {
  const cfg = getFirebaseConfig();
  if (!cfg) {
    listener(null);
    return () => {};
  }
  const auth = ensureFirebaseAuth();
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user?.email) {
      listener({
        email: user.email,
        ...(user.displayName ? { displayName: user.displayName } : {}),
      });
    } else {
      listener(null);
    }
  });
}

export function getValidMemoryAccessToken(): InMemoryGoogleToken | null {
  if (!memoryToken) return null;
  // Refresh 90 seconds early to avoid mid-upload expiry
  if (Date.now() >= memoryToken.expiresAtMs - 90_000) {
    return null;
  }
  return memoryToken;
}

export function clearMemoryAccessToken(): void {
  memoryToken = null;
}

async function loadGisScript(): Promise<void> {
  if (typeof window === 'undefined') {
    throw new Error('Google kimlik doğrulama yalnızca tarayıcı ortamında çalışır.');
  }
  if (window.google?.accounts?.oauth2?.initTokenClient) {
    return;
  }
  if (gisScriptLoadPromise) return gisScriptLoadPromise;

  gisScriptLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    if (existing) {
      if (window.google?.accounts?.oauth2?.initTokenClient) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Google kimlik doğrulama betiği yüklenemedi.')),
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptLoadPromise = null;
      reject(
        new Error(
          'Google kimlik doğrulama servisine ulaşılamadı. İnternet bağlantınızı veya reklam engelleyicinizi kontrol edin.',
        ),
      );
    };
    document.head.appendChild(script);
  });

  return gisScriptLoadPromise;
}

export function preloadGisScript(): void {
  if (typeof window === 'undefined' || !navigator.onLine) return;
  if (window.google?.accounts?.oauth2?.initTokenClient) return;
  void loadGisScript().catch(() => {
    // Non-fatal: manual sign-in will retry loading GIS on click
  });
}

async function requestGisToken(params: {
  clientId: string;
  prompt: 'none' | 'consent' | 'select_account' | '';
  hint?: string;
}): Promise<{ accessToken: string; expiresAtMs: number }> {
  if (typeof window === 'undefined') {
    throw new Error('Google kimlik doğrulama yalnızca tarayıcı ortamında çalışır.');
  }
  // Only await if the GIS script is not already ready; keeping initTokenClient +
  // requestAccessToken synchronous when loaded preserves user gesture on Android Firefox & PWAs.
  if (!window.google?.accounts?.oauth2?.initTokenClient) {
    await loadGisScript();
  }
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2?.initTokenClient) {
    throw new Error('Google OAuth istemcisi başlatılamadı.');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const timeoutMs = params.prompt === 'none' ? 6_000 : 120_000;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('Google yetkilendirme zaman aşımına uğradı.'));
    }, timeoutMs);

    const client = oauth2.initTokenClient({
      client_id: params.clientId,
      scope: DRIVE_FILE_SCOPE,
      callback: (resp) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (resp.error || !resp.access_token) {
          const msg =
            resp.error === 'access_denied'
              ? 'Google Drive erişim izni iptal edildi.'
              : resp.error_description || resp.error || 'Google Drive erişim anahtarı alınamadı.';
          reject(new Error(msg));
          return;
        }
        const expiresSec = Number(resp.expires_in) || 3500;
        resolve({
          accessToken: resp.access_token,
          expiresAtMs: Date.now() + expiresSec * 1000,
        });
      },
      error_callback: (err) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (err.type === 'popup_closed') {
          reject(new Error('Google oturum açma penceresi kapatıldı.'));
        } else if (err.type === 'popup_failed_to_open') {
          reject(new Error('Tarayıcı açılır pencereyi (popup) engelledi. Lütfen izin verin.'));
        } else {
          reject(new Error(err.message || 'Google yetkilendirme penceresi açılamadı.'));
        }
      },
    });

    client.requestAccessToken({
      prompt: params.prompt,
      ...(params.hint ? { hint: params.hint } : {}),
    });
  });
}

export async function signInWithGoogleForDrive(options?: {
  customClientId?: string;
  preferredEmail?: string;
}): Promise<AuthSessionResult> {
  if (isAndroidFirefoxStandalonePwa()) {
    throw new Error(
      'Android Firefox PWA penceresinde Google açılır penceresi desteklenmiyor. Lütfen yetkilendirmeyi normal Firefox tarayıcı sekmesinde tamamlayın.',
    );
  }

  const customId = (options?.customClientId || '').trim();
  const envGisId = getEnvGisClientId();
  const fbCfg = getFirebaseConfig();

  // Prefer standalone GIS when user explicitly sets a custom Client ID, VITE_GOOGLE_CLIENT_ID is set,
  // or firebase-applet-config.json is absent (e.g. GitHub Pages static deployment).
  const shouldUseGisDirectly = Boolean(customId || envGisId || !fbCfg);

  if (shouldUseGisDirectly) {
    const clientId = customId || envGisId || fbCfg?.oAuthClientId || '';
    if (!clientId) {
      throw new Error(
        'Google OAuth İstemci Kimliği (Client ID) tanımlı değil. Ayarlar bölümünden veya VITE_GOOGLE_CLIENT_ID ile ekleyin.',
      );
    }

    const emailHint =
      options?.preferredEmail && options.preferredEmail.includes('@')
        ? options.preferredEmail.trim()
        : undefined;

    const { accessToken, expiresAtMs } = await requestGisToken({
      clientId,
      // When renewing an existing session with a known email hint on explicit user click,
      // prompt: '' avoids redundant consent dialogs if Google still recognizes the session.
      prompt: emailHint ? '' : 'select_account',
      hint: emailHint,
    });

    memoryToken = {
      accessToken,
      expiresAtMs,
      providerKind: 'gis',
    };

    return {
      accessToken,
      expiresAtMs,
      providerKind: 'gis',
    };
  }

  // AI Studio / Firebase Auth flow
  const auth = ensureFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_FILE_SCOPE);
  const fbEmailHint =
    options?.preferredEmail && options.preferredEmail.includes('@')
      ? options.preferredEmail.trim()
      : undefined;
  provider.setCustomParameters({
    ...(fbEmailHint ? { login_hint: fbEmailHint } : {}),
    prompt: 'select_account',
  });

  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken;
    if (!accessToken) {
      throw new Error(
        'Google oturumu açıldı ancak Drive erişim izni alınamadı. Lütfen Drive iznini onaylayarak tekrar deneyin.',
      );
    }

    const expiresAtMs = Date.now() + 55 * 60 * 1000;
    memoryToken = {
      accessToken,
      expiresAtMs,
      providerKind: 'firebase',
    };

    return {
      accessToken,
      expiresAtMs,
      providerKind: 'firebase',
      ...(result.user.email ? { email: result.user.email } : {}),
      ...(result.user.displayName ? { displayName: result.user.displayName } : {}),
    };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Google oturum açma penceresi kapatıldı.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Tarayıcı açılır pencereyi engelledi. Lütfen popup izni verin.');
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        'Bu alan adı Firebase / Google OAuth yetkili alan adları listesinde yer almıyor.',
      );
    }
    throw err instanceof Error ? err : new Error('Google ile oturum açılamadı.');
  }
}

// GIS OAuth2 Token Client (initTokenClient) uses window.open() even with prompt: 'none'
// and has no hidden-iframe flow; calling it on startup or in background opens OAuth tabs/popups
// on Android Firefox and installed PWAs. Keep silent checks strictly in-memory without popups.
export async function trySilentDriveTokenRefresh(_options?: {
  customClientId?: string;
  emailHint?: string;
}): Promise<InMemoryGoogleToken | null> {
  return getValidMemoryAccessToken();
}

export async function signOutFromGoogleDrive(): Promise<void> {
  const currentToken = memoryToken?.accessToken;
  memoryToken = null;

  if (currentToken && typeof window !== 'undefined' && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(currentToken);
    } catch {
      // Non-fatal
    }
  }

  const fbCfg = getFirebaseConfig();
  if (fbCfg) {
    try {
      const auth = ensureFirebaseAuth();
      await signOut(auth);
    } catch {
      // Non-fatal
    }
  }
}
