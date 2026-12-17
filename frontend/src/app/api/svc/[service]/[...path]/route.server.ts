/**
 * Forwards a browser's write to argus-lens, argus-curator, argus-forge or
 * argus-proof with the service token added, so the token never reaches the
 * browser (ADR 0016).
 * The rules (target, token, plain http, cross-site) are in lib/serviceProxy.ts.
 * Only write methods are exported: a GET here is 405, and reads go to each
 * service directly.
 */

import {
  authHeaders,
  crossSiteRefusal,
  forwardRequestHeaders,
  forwardResponseHeaders,
  proxyTarget,
  TOKEN_SERVICES,
} from "@/lib/serviceProxy";

type Params = { params: Promise<{ service: string; path: string[] }> };

const refuse = (status: number, detail: string) => Response.json({ detail }, { status });

async function forward(request: Request, { params }: Params): Promise<Response> {
  // Computed, as in runtimeConfig.ts: read the container's environment per request.
  const env = process.env as Record<string, string | undefined>;
  const { service, path } = await params;
  const found = proxyTarget(service, path, new URL(request.url).search, env);
  if (!("url" in found)) return refuse(found.status, found.detail);
  const target = found.url;
  const refusal = crossSiteRefusal(request.headers, env);
  if (refusal) return refuse(403, refusal);

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: request.method,
      headers: forwardRequestHeaders(request.headers, authHeaders(service, target, env)),
      body: request.body,
      // Stream the upload rather than buffer it (Node's fetch needs this for a stream body).
      duplex: "half",
      redirect: "manual",
      signal: request.signal,
      cache: "no-store",
    } as RequestInit);
  } catch (err) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    console.warn(`[argus] write proxy: ${service} at ${target.origin} is unreachable: ${String(err)}`);
    // Name the variable: a pre-rename .env line (ARGUS_LENS_URL=http://localhost:8100, once the browser's URL)
    // points the proxy at the frontend container's own loopback.
    const urlEnv = TOKEN_SERVICES[service]?.urlEnv ?? "its URL";
    return refuse(502, `argus-${service} is unreachable from the studio server: check ${urlEnv} there`);
  }
  return new Response(upstream.body, { status: upstream.status, headers: forwardResponseHeaders(upstream.headers) });
}

export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
