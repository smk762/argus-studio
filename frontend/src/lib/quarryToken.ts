/**
 * The argus-quarry fetch token (`QUARRY_FETCH_TOKEN`), as the studio keeps it.
 *
 * A quarry armed to land slices (`QUARRY_ALLOW_FETCH=1`) also wants a bearer token on that one write route; reads
 * stay open. The studio asks for it the first time the route answers 401 and keeps it in sessionStorage: one tab's
 * session, gone when the tab closes, never in localStorage, a cookie or the bundle.
 */

/** sessionStorage key. */
export const QUARRY_TOKEN_KEY = "argus.quarry.fetchToken";

/** The slice of the Storage interface this module uses (sessionStorage in the browser, a fake in tests). */
export type TokenStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The tab's sessionStorage, or null where there is none (SSR) or it refuses access. */
function sessionStore(): TokenStore | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** The stored token, or null when none is kept (or storage is unavailable). */
export function readQuarryToken(store: TokenStore | null = sessionStore()): string | null {
  try {
    const value = store?.getItem(QUARRY_TOKEN_KEY)?.trim();
    return value ? value : null;
  } catch {
    return null;
  }
}

/** Keep a token for this tab's session; a blank value forgets the stored one instead. */
export function saveQuarryToken(token: string, store: TokenStore | null = sessionStore()): void {
  const value = token.trim();
  if (!value) return forgetQuarryToken(store);
  try {
    store?.setItem(QUARRY_TOKEN_KEY, value);
  } catch {
    // Storage full or blocked: the token is simply not remembered, and the next 401 asks again.
  }
}

/** Drop the stored token (quarry refused it, or the user cleared it). */
export function forgetQuarryToken(store: TokenStore | null = sessionStore()): void {
  try {
    store?.removeItem(QUARRY_TOKEN_KEY);
  } catch {
    // Nothing kept to drop.
  }
}

/** The Authorization header for a token, or none without one. */
export function quarryAuthHeaders(token: string | null): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/**
 * quarry answered 401 on the fetch route: it wants `QUARRY_FETCH_TOKEN`. `rejected` says a token was sent and
 * refused (so it was wrong, and has been forgotten) rather than none being kept yet.
 */
export class QuarryTokenRequired extends Error {
  readonly rejected: boolean;

  constructor(rejected: boolean) {
    super(
      rejected
        ? "argus-quarry refused that fetch token: enter this server's QUARRY_FETCH_TOKEN."
        : "This argus-quarry server needs its fetch token (QUARRY_FETCH_TOKEN) to land a slice.",
    );
    this.name = "QuarryTokenRequired";
    this.rejected = rejected;
  }
}
