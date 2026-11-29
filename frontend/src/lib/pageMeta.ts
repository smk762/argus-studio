import type { Metadata } from "next";

import { DEMO_SITE_URL, STATIC_DEMO } from "@/lib/staticDemo";

/** The share card every page carries (public/og.png). */
export const SITE_NAME = "Dragonhound Labs";
export const OG_IMAGE = {
  url: "/og.png",
  width: 1200,
  height: 630,
  alt: "Argus Studio docs in dark mode: the handbook page listing the pipeline from Acquire to Darkroom, with the tool tabs above",
};
/** The root layout's openGraph/twitter fields a page must repeat: Next merges both objects shallowly, so a page's own replaces the layout's whole. */
export const OG_SHARED = { type: "website" as const, siteName: SITE_NAME, images: [OG_IMAGE] };
export const TWITTER_SHARED = { card: "summary_large_image" as const, images: [{ url: OG_IMAGE.url, alt: OG_IMAGE.alt }] };

/**
 * One route's metadata: its own <title> (the root layout's template appends
 * "· Argus Studio demo"), description, and, in the static demo, its own canonical
 * and Open Graph URL and title (S6: every page used to claim "/" as canonical).
 * `path` is the route as served, with the trailing slash the export uses.
 */
export function pageMetadata({
  title,
  path,
  description,
  section = false,
}: {
  title: string;
  path: string;
  description?: string;
  /** A layout with pages under it (/docs): it re-states the template, which a plain string title would drop for its children. */
  section?: boolean;
}): Metadata {
  const suffix = STATIC_DEMO ? "Argus Studio demo" : "Argus Studio";
  const t = section ? { default: title, template: `%s · ${suffix}` } : title;
  if (!STATIC_DEMO) return { title: t, ...(description ? { description } : {}) };
  const full = `${title} · ${suffix}`;
  return {
    title: t,
    ...(description ? { description } : {}),
    alternates: { canonical: path },
    openGraph: { ...OG_SHARED, title: full, url: new URL(path, DEMO_SITE_URL).href, ...(description ? { description } : {}) },
    twitter: { ...TWITTER_SHARED, title: full, ...(description ? { description } : {}) },
  };
}
