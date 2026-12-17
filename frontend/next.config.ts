import path from "node:path";
import { loadEnvConfig } from "@next/env";
import createMDX from "@next/mdx";
import type { NextConfig } from "next";
import { handbookRedirects } from "./src/lib/handbook";

// Load repo-root `.env` (this file lives in `frontend/`).
loadEnvConfig(path.join(__dirname, ".."));

// `NEXT_PUBLIC_DEMO_STATIC=1` builds the backend-free public demo as a plain
// static export (out/) for a static host such as Cloudflare Pages — see
// src/lib/staticDemo.ts. Unset, the build is the normal per-request server
// (`standalone`) that the published image and compose run.
const staticDemo = process.env.NEXT_PUBLIC_DEMO_STATIC === "1";

const nextConfig: NextConfig = {
  output: staticDemo ? "export" : "standalone",
  // Static hosts serve `/curate/index.html` for `/curate/` and redirect the
  // bare path, so emit directories rather than `curate.html` files.
  ...(staticDemo ? { trailingSlash: true, images: { unoptimized: true } } : {}),
  // The Caption tab is the root page; send the obvious guess there. The setup
  // guides and package docs moved to argus-handbook (src/lib/handbook.ts). The
  // static export can't redirect, so public/_redirects does the same on the
  // static host (src/lib/handbook.test.ts holds the two to one list).
  ...(staticDemo
    ? {}
    : {
        redirects: async () => [
          { source: "/caption", destination: "/", permanent: true },
          ...handbookRedirects(),
        ],
      }),
  // Let `.mdx` files be treated as routes/pages alongside TS/TSX. A
  // `route.server.ts` is a route only in the server build: the static export
  // has no server, and a write proxy (app/api/svc, ADR 0016) can't be exported.
  pageExtensions: staticDemo ? ["ts", "tsx", "mdx"] : ["server.ts", "ts", "tsx", "mdx"],
};

const withMDX = createMDX({
  // Turbopack serializes this config, so remark/rehype plugins must be given
  // as string module names (with optional options), not imported functions.
  options: {
    remarkPlugins: [["remark-gfm", {}]],
  },
});

export default withMDX(nextConfig);
