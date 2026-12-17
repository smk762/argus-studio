/**
 * argus-quarry's service token (`ARGUS_QUARRY_API_TOKEN`), as the studio keeps it.
 *
 * quarry checks it with argus-cortex's `server.api_token` (cortex ADR-0012): every write route, today only the
 * archive fetch, wants `Authorization: Bearer <token>`; reads stay open. quarry's `/health` says whether a write needs
 * it now (`api_token_required`). The studio asks for it before the first fetch that needs it, or when the route answers
 * 401, and keeps it in sessionStorage: one tab's session, gone when the tab closes, never in localStorage, a cookie or
 * the bundle.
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
 * quarry wants `ARGUS_QUARRY_API_TOKEN` for the fetch: its `/health` said so and none is kept, or the route answered
 * 401. `rejected` says a token was sent and refused (so it was wrong, and has been forgotten) rather than none being
 * kept yet.
 */
export class QuarryTokenRequired extends Error {
  readonly rejected: boolean;

  constructor(rejected: boolean) {
    super(
      rejected
        ? "argus-quarry refused that token: enter this server's ARGUS_QUARRY_API_TOKEN."
        : "This argus-quarry server needs its service token (ARGUS_QUARRY_API_TOKEN) to land a slice.",
    );
    this.name = "QuarryTokenRequired";
    this.rejected = rejected;
  }
}
