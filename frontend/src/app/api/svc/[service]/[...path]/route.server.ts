/**
 * Forwards a browser's write to argus-lens, argus-curator, argus-forge or
 * argus-proof with the service token added, so the token never reaches the
 * browser (ADR 0016).
 * The rules (target, token, plain http, cross-site) are in lib/serviceProxy.ts.
 * Reads go to each service directly, so a GET here is 405, but for curator's
 * thumbnails, which need its token as a write does (ADR 0021).
 */

import {
  authHeaders,
  crossSiteReadRefusal,
  crossSiteRefusal,
  failureReason,
  forwardRequestHeaders,
  forwardResponseHeaders,
  imageResponseHeaders,
  proxyTarget,
  readTarget,
  TOKEN_SERVICES,
} from "@/lib/serviceProxy";
import { isLive } from "@/lib/curatorEnv";

type Params = { params: Promise<{ service: string; path: string[] }> };

const refuse = (status: number, detail: string) => Response.json({ detail }, { status });

function unreachable(request: Request, service: string, target: URL, err: unknown): Response {
  if (request.signal.aborted) return new Response(null, { status: 499 });
  console.warn(`[argus] service proxy: ${service} at ${target.origin} is unreachable: ${failureReason(err)}`);
  // Name the variable: a pre-rename .env line (ARGUS_LENS_URL=http://localhost:8100, once the browser's URL)
  // points the proxy at the frontend container's own loopback.
  const urlEnv = TOKEN_SERVICES[service]?.urlEnv ?? "its URL";
  return refuse(502, `argus-${service} is unreachable from the studio server: check ${urlEnv} there`);
}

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
    return unreachable(request, service, target, err);
  }
  return new Response(upstream.body, { status: upstream.status, headers: forwardResponseHeaders(upstream.headers) });
}

/** A curator thumbnail for this studio's own page. */
export async function GET(request: Request, { params }: Params): Promise<Response> {
  const env = process.env as Record<string, string | undefined>;
  const { service, path } = await params;
  // Next answers HEAD through GET too, and curator has no HEAD.
  if (request.method !== "GET") return refuse(405, "only GET");
  const found = readTarget(service, path, new URL(request.url).search, env);
  if (!("url" in found)) return refuse(found.status, found.detail);
  const refusal = crossSiteReadRefusal(request.headers, env);
  if (refusal) return refuse(403, refusal);
  // In demo mode the page asks for none, so a public demo never serves curator's files.
  if (!isLive()) return refuse(404, "this studio shows curator's bundled sample");
  const target = found.url;

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      headers: { Accept: request.headers.get("accept") ?? "*/*", ...authHeaders(service, target, env) },
      redirect: "manual",
      signal: request.signal,
      cache: "no-store",
    });
  } catch (err) {
    return unreachable(request, service, target, err);
  }
  return new Response(upstream.body, { status: upstream.status, headers: imageResponseHeaders(upstream.headers) });
}

export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
