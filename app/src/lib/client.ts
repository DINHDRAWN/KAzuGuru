/**
 * How the app reaches the server. In the browser, the app comes from the server itself, so it
 * calls `/api/...` with its login cookie. The store app (milestone 8) carries its screens inside;
 * it calls the server address entered at login, with a session token instead of a cookie.
 */

/**
 * True in the store app: its native shell (Capacitor, in the kazuguru-android repository) marks
 * the page with window.Capacitor. VITE_APP_MODE=app builds the web app the same way, for tests.
 */
export const IS_APP =
  (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() === true ||
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_APP_MODE === 'app';

const SERVER_KEY = 'kazuguru-server';
const TOKEN_KEY = 'kazuguru-token';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Without storage, the app asks again next time.
  }
}

/** The server's address, for example https://laptop.example.ts.net; null until entered. */
export function serverAddress(): string | null {
  return read(SERVER_KEY);
}

/**
 * The address as typed, cleaned up: the scheme added if missing, no path. HTTPS only, except for
 * this device itself (for tests). Null if it is not an address.
 */
export function normalizeServerAddress(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return null;
  return url.origin;
}

export function setServerAddress(address: string): void {
  write(SERVER_KEY, address);
}

export function setAppToken(token: string | null): void {
  write(TOKEN_KEY, token);
}

export function appToken(): string | null {
  return read(TOKEN_KEY);
}

/** The full address of a server path such as /api/session. */
export function apiUrl(path: string): string {
  return IS_APP ? `${serverAddress() ?? ''}${path}` : path;
}

/** Headers for a request: in the store app, the token and that it is the app. */
export function apiHeaders(headers: Record<string, string> = {}): Record<string, string> {
  if (!IS_APP) return headers;
  const token = appToken();
  return { ...headers, 'x-kazuguru-client': 'app', ...(token ? { authorization: `Bearer ${token}` } : {}) };
}

/** fetch() for the server: the right address, login and cookie handling. */
export function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(apiUrl(path), {
    ...init,
    credentials: IS_APP ? 'omit' : 'same-origin',
    headers: apiHeaders((init.headers ?? {}) as Record<string, string>),
  });
}
