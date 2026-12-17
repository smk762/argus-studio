import { NextResponse, type NextRequest } from "next/server";

import {
  COMPANION_HEADERS,
  contentSecurityPolicy,
  CSP_ENV,
  cspHeaderName,
  cspMode,
  trustedTypesFor,
  cspModeRecognised,
  newNonce,
} from "@/lib/csp";

/** So an unrecognised `ARGUS_CSP` is reported once, not on every request. */
let warnedUnknownMode = false;

/**
 * Per-request Content-Security-Policy (see lib/csp.ts). A fresh nonce goes on
 * the request as `x-nonce` (the root layout puts it on its inline scripts) and
 * inside the request's own CSP header, which is where Next reads it to nonce
 * its framework scripts. The response carries the policy, enforced or
 * report-only per `ARGUS_CSP`.
 */
export function proxy(request: NextRequest) {
  // Computed key, as in runtimeConfig.ts: a literal process.env.ARGUS_CSP
  // could be fixed at build time, and one image must serve any deployment.
  const env = process.env as Record<string, string | undefined>;
  const raw = env[CSP_ENV];
  if (!warnedUnknownMode && !cspModeRecognised(raw)) {
    warnedUnknownMode = true;
    console.warn(`[argus] ${CSP_ENV}=${JSON.stringify(raw)} is not enforce, report-only or off; enforcing.`);
  }
  const mode = cspMode(raw);
  const header = cspHeaderName(mode);

  const requestHeaders = new Headers(request.headers);
  // Only this proxy may hand the layout a nonce: never pass a client's through.
  requestHeaders.delete("x-nonce");
  let policy: string | null = null;
  if (header) {
    const nonce = newNonce();
    policy = contentSecurityPolicy(nonce, {
      dev: process.env.NODE_ENV === "development",
      trustedTypes: trustedTypesFor(mode),
    });
    requestHeaders.set("x-nonce", nonce);
    requestHeaders.set("Content-Security-Policy", policy);
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  if (header && policy) response.headers.set(header, policy);
  for (const [name, value] of COMPANION_HEADERS) response.headers.set(name, value);
  return response;
}

export const config = {
  matcher: [
    {
      // Pages only: not Next's static chunks, image optimisation, the favicon,
      // or the bundled demo samples, and not link prefetches. Not the write
      // proxy (app/api/svc) either: a request this proxy matches has its body
      // buffered and cut at proxyClientMaxBodySize (10 MB), which would
      // truncate an image upload on its way to lens or curator.
      source: "/((?!_next/static|_next/image|favicon.ico|curator-sample|darkroom-sample|api/svc/).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
