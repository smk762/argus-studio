"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  archiveThumbUrl,
  externalUrl,
  fetchSlice,
  getArchiveFacets,
  getArchiveItem,
  listArchives,
  planSlice,
  searchArchive,
  sliceLimit,
  type ArchiveFacets,
  type ArchiveItem,
  type ArchiveListing,
  type ArchiveQuery,
  type SliceFetchFrame,
  type SlicePlan,
} from "@/lib/galleryApi";
import { replaceQuery, useDeepLink } from "@/lib/deepLink";
import { downloadText } from "@/lib/download";
import { CapabilityNotice } from "@/components/CapabilityNotice";
import { Modal } from "@/components/Modal";
import { ArchiveDateFilters } from "@/components/gallery/ArchiveDateFilters";
import { EMPTY_DATES, dateQuery, itemDateRows, type DateForm } from "@/lib/archiveDates";
import { tileLoading } from "@/lib/imageLoading";
import { QuarryTokenRequired, saveQuarryToken } from "@/lib/quarryToken";

const PAGE_SIZE = 48;
/** One empty list, so the rows derived for a not-yet-loaded archive keep a stable identity. */
const NO_ITEMS: ArchiveItem[] = [];
const CATEGORIES = ["identity", "wardrobe", "setting", "concept"] as const;
const MIN_SIZES = [0, 512, 768, 1024, 1536] as const;
/** Explicit selections travel as an `ids=` query parameter, so keep them URL-sized. */
const SELECTION_MAX = 200;

const selectClass =
  "cursor-pointer rounded-lg border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-accent-amber/50 focus:outline-none";
const inputClass =
  "rounded-lg border border-border bg-surface px-3 py-2 text-xs text-foreground placeholder:text-muted/60 focus:border-accent-amber/50 focus:outline-none";

interface Form extends DateForm {
  q: string;
  exclude: string;
  collection: string;
  licence: string;
  minShort: number;
  orientation: "" | "landscape" | "portrait" | "square";
  sizedOnly: boolean;
  tone: "" | "bw" | "color";
  medium: string;
  sort: "shuffle" | "largest";
}

const EMPTY_FORM: Form = { q: "", exclude: "", collection: "", licence: "", minShort: 0, orientation: "", sizedOnly: false, tone: "", medium: "", ...EMPTY_DATES, sort: "shuffle" };

const MEDIUM_LABELS: Record<string, string> = {
  photo: "photograph",
  painting: "painting",
  drawing: "drawing / illustration",
  print: "print / engraving",
  map: "map",
  text: "text / document",
  object: "object / sculpture",
};

function toQuery(f: Form): ArchiveQuery {
  return {
    q: f.q || undefined,
    exclude: f.exclude || undefined,
    collections: f.collection ? [f.collection] : undefined,
    licences: f.licence ? [f.licence] : undefined,
    min_short_side: f.minShort || undefined,
    orientation: f.orientation || undefined,
    sized_only: f.sizedOnly || undefined,
    tone: f.tone || undefined,
    mediums: f.medium ? [f.medium] : undefined,
    ...dateQuery(f),
    sort: f.sort,
  };
}

/**
 * Browse, filter and slice the public-domain metadata archives quarry indexes
 * (PD12M, Megalith-10m). Nothing here is downloaded until a slice is landed:
 * the grid shows thumbnails straight from the archive's own hosting.
 *
 * Landing a slice goes through quarry's ingest pipeline (licence gate, SHA256
 * dedup, provenance DB). When the host has `ARGUS_QUARRY_ALLOW_FETCH=1` the server
 * does it and streams progress; otherwise (the demo-safe default) the page
 * hands over the `slice.json` and the CLI command that lands it.
 */

export function ArchiveBrowser({
  onLanded,
  selectionMax = SELECTION_MAX,
}: {
  onLanded?: () => void;
  /** How many rows a selection may hold. The page uses {@link SELECTION_MAX}; tests pass a smaller cap. */
  selectionMax?: number;
}) {
  const [listing, setListing] = useState<ArchiveListing | null>(null);
  const [archive, setArchive] = useState<string>("");
  const [facets, setFacets] = useState<ArchiveFacets | null>(null);
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [query, setQuery] = useState<ArchiveQuery>(toQuery(EMPTY_FORM));
  // The loaded rows carry the archive they came from: until the new archive's
  // search answers, the old rows must not be drawn (or opened) against its name.
  const [results, setResults] = useState<{ archive: string; items: ArchiveItem[]; total: number }>({
    archive: "",
    items: [],
    total: 0,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // The open item. `seed` is its grid row, shown while GET .../items/{id} answers;
  // an `?item=` link has none.
  const [detail, setDetail] = useState<{ archive: string; id: string; seed: ArchiveItem | null } | null>(null);
  const linkedArchive = useRef<string | null>(null);
  const capNote = useId();

  useDeepLink((params) => {
    const name = params.get("archive");
    const item = params.get("item");
    linkedArchive.current = name;
    if (name && item) setDetail({ archive: name, id: item, seed: null });
  });

  const openItem = (item: ArchiveItem) => {
    setDetail({ archive, id: item.id, seed: item });
    replaceQuery({ view: "sources", archive, item: item.id });
  };
  const closeItem = () => {
    setDetail(null);
    replaceQuery({ archive: null, item: null });
  };

  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const l = await listArchives(ctrl.signal);
        setListing(l);
        // A linked archive wins. Then PD12M when it's ready: per-image licence + institution make it the structured set.
        const first =
          l.archives.find((a) => a.name === linkedArchive.current) ??
          l.archives.find((a) => a.indexed && a.name === "pd12m") ??
          l.archives.find((a) => a.indexed) ??
          l.archives[0];
        if (first) setArchive(first.name);
      } catch (err) {
        if (!ctrl.signal.aborted) setError(err instanceof Error ? err.message : "Failed to list archives");
      }
    })();
    return () => ctrl.abort();
  }, []);

  const items = results.archive === archive ? results.items : NO_ITEMS;
  const total = results.archive === archive ? results.total : 0;

  const current = listing?.archives.find((a) => a.name === archive);
  const ready = Boolean(current?.indexed);

  // Facets + a clean form whenever the archive changes.
  useEffect(() => {
    if (!ready) return;
    const ctrl = new AbortController();
    (async () => {
      setForm(EMPTY_FORM);
      setQuery(toQuery(EMPTY_FORM));
      setSelected(new Set());
      // The old archive's collections and licences must not sit under the new one's labels while its own loads.
      setFacets(null);
      try {
        setFacets(await getArchiveFacets(archive, ctrl.signal));
      } catch {
        if (!ctrl.signal.aborted) setFacets(null);
      }
    })();
    return () => ctrl.abort();
  }, [archive, ready]);

  // One search in flight at a time: a fresh search (filter, sort, archive) or
  // another "Load more" aborts the last, so a stale page is never appended to
  // a new result set and its `finally` never clears the newer spinner.
  const searchCtrl = useRef<AbortController | null>(null);
  const load = useCallback(
    async (offset: number, append: boolean) => {
      searchCtrl.current?.abort();
      const ctrl = new AbortController();
      searchCtrl.current = ctrl;
      const { signal } = ctrl;
      setLoading(true);
      setError(null);
      try {
        const page = await searchArchive(archive, query, { limit: PAGE_SIZE, offset }, signal);
        if (signal.aborted) return;
        setResults((cur) => ({
          archive,
          items: append && cur.archive === archive ? [...cur.items, ...page.items] : page.items,
          total: page.total,
        }));
      } catch (err) {
        if (signal.aborted) return;
        setError(err instanceof Error ? err.message : "Search failed");
      } finally {
        if (!signal.aborted) setLoading(false);
        if (searchCtrl.current === ctrl) searchCtrl.current = null;
      }
    },
    [archive, query],
  );

  useEffect(() => {
    if (!ready) return;
    (async () => {
      await load(0, false);
    })();
    return () => searchCtrl.current?.abort();
  }, [load, ready]);

  const apply = (next: Partial<Form>, immediate = true) => {
    const merged = { ...form, ...next };
    setForm(merged);
    if (immediate) {
      setQuery(toQuery(merged));
      setSelected(new Set());
    }
  };

  // Reset the query in the same turn as the archive, so the search effect does not
  // fire once with the previous archive's filters (audit pack-argus-studio-2d57b474c2).
  const selectArchive = (name: string) => {
    if (name === archive) return;
    setForm(EMPTY_FORM);
    setQuery(toQuery(EMPTY_FORM));
    setSelected(new Set());
    setFacets(null);
    setArchive(name);
  };

  const toggle = (id: string) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else if (next.size < selectionMax) next.add(id);
      return next;
    });

  const atCap = selected.size >= selectionMax;

  if (!listing) {
    return error ? <ErrorBox message={error} /> : <p className="py-12 text-center text-sm text-muted">Loading archives…</p>;
  }

  return (
    <div className="space-y-5">
      {/* Archive picker */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-border bg-surface p-1">
          {listing.archives.map((a) => (
            <button
              key={a.name}
              type="button"
              onClick={() => selectArchive(a.name)}
              className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                archive === a.name ? "bg-accent-amber text-on-accent" : "text-muted hover:text-foreground"
              }`}
            >
              {a.title}
              {a.items != null && <span className="ml-1.5 font-mono opacity-70">{compact(a.items)}</span>}
            </button>
          ))}
        </div>
        {current && <p className="min-w-0 flex-1 text-xs text-muted">{current.description}</p>}
      </div>

      {current && !ready && <NotReady archive={current.name} configured={current.configured} present={current.present} />}

      {ready && (
        <>
          {/* Filters */}
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              apply({});
            }}
          >
            <input
              value={form.q}
              onChange={(e) => apply({ q: e.target.value }, false)}
              placeholder='must mention, e.g. harbor boats or "red dress"'
              title='All terms must appear in the caption. "Quoted phrases" stay whole; -term excludes. Captions use US spelling.'
              className={`${inputClass} w-72`}
            />
            <input
              value={form.exclude}
              onChange={(e) => apply({ exclude: e.target.value }, false)}
              placeholder="must not mention, e.g. painting drawing"
              title="None of these terms may appear in the caption. Uncaptioned items are kept."
              aria-label="exclude caption terms"
              className={`${inputClass} w-60 border-accent-red/30 focus:border-accent-red/60`}
            />
            <button
              type="submit"
              className="cursor-pointer rounded-lg border border-accent-amber/40 bg-accent-amber/10 px-3 py-2 text-xs font-medium text-accent-amber-ink hover:bg-accent-amber/20"
            >
              Search
            </button>
            {facets && (
              <select value={form.collection} onChange={(e) => apply({ collection: e.target.value })} className={`${selectClass} max-w-56`}>
                <option value="">
                  {archive === "megalith" ? "All Flickr accounts" : "All institutions"} ({facets.n_collections.toLocaleString()})
                </option>
                {facets.collections.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.count.toLocaleString()})
                  </option>
                ))}
              </select>
            )}
            {facets && facets.licences.length > 1 && (
              <select value={form.licence} onChange={(e) => apply({ licence: e.target.value })} className={selectClass}>
                <option value="">All licences</option>
                {facets.licences.map((l) => (
                  <option key={l.name} value={l.name}>
                    {l.name} ({l.count.toLocaleString()})
                  </option>
                ))}
              </select>
            )}
            <select value={form.minShort} onChange={(e) => apply({ minShort: Number(e.target.value) })} className={selectClass}>
              {MIN_SIZES.map((s) => (
                <option key={s} value={s}>
                  {s ? `short side ≥ ${s}px` : "any size"}
                </option>
              ))}
            </select>
            <select
              value={form.orientation}
              onChange={(e) => apply({ orientation: e.target.value as Form["orientation"] })}
              className={selectClass}
            >
              <option value="">any shape</option>
              <option value="landscape">landscape</option>
              <option value="portrait">portrait</option>
              <option value="square">square</option>
            </select>
            {facets && facets.sized < facets.total && (
              <label className="flex items-center gap-1.5 text-xs text-muted">
                <input type="checkbox" checked={form.sizedOnly} onChange={(e) => apply({ sizedOnly: e.target.checked })} />
                known size only
              </label>
            )}
            {facets?.tones && facets.tones.length > 0 && (
              <select
                value={form.tone}
                onChange={(e) => apply({ tone: e.target.value as Form["tone"] })}
                title="Read from the caption; images whose caption doesn't say are left out when set"
                className={selectClass}
              >
                <option value="">any tone</option>
                {facets.tones.map((t) => (
                  <option key={t.name} value={t.name}>
                    {t.name === "bw" ? "black & white" : "colour"} ({t.count.toLocaleString()})
                  </option>
                ))}
              </select>
            )}
            {facets?.mediums && facets.mediums.length > 1 && (
              <select
                value={form.medium}
                onChange={(e) => apply({ medium: e.target.value })}
                title="Read from the caption's opening words, e.g. 'The image shows a painting of…'"
                className={selectClass}
              >
                <option value="">any medium</option>
                {facets.mediums.map((m) => (
                  <option key={m.name} value={m.name}>
                    {MEDIUM_LABELS[m.name] ?? m.name} ({m.count.toLocaleString()})
                  </option>
                ))}
              </select>
            )}
            <ArchiveDateFilters facets={facets} form={form} apply={apply} />
            <select value={form.sort} onChange={(e) => apply({ sort: e.target.value as Form["sort"] })} className={selectClass}>
              <option value="shuffle">shuffled</option>
              <option value="largest">largest first</option>
            </select>
            <span className="text-xs text-muted">{total.toLocaleString()} match{total === 1 ? "" : "es"}</span>
          </form>

          {error && <ErrorBox message={error} />}

          {atCap ? (
            <p id={capNote} role="status" className="text-xs text-foreground">
              Selection is full ({selectionMax.toLocaleString()}). Untick one to add another.
            </p>
          ) : null}

          {/* Grid */}
          {items.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {items.map((it, position) => {
                const on = selected.has(it.id);
                return (
                  <div
                    key={it.id}
                    className={`group relative overflow-hidden rounded-lg border bg-surface transition-colors ${
                      on ? "border-accent-amber" : "border-border hover:border-accent-amber/50"
                    }`}
                  >
                    <button type="button" onClick={() => openItem(it)} className="block w-full cursor-pointer text-left">
                      {/* eslint-disable-next-line @next/next/no-img-element -- archive-hosted thumbnails, not Next assets */}
                      <img
                        src={archiveThumbUrl(archive, it.id, 320)}
                        alt={it.caption ?? it.id}
                        loading={tileLoading(position)}
                        className="aspect-square w-full bg-background object-cover"
                      />
                      <div className="space-y-0.5 p-2">
                        <span className="line-clamp-2 text-[11px] leading-snug text-foreground/85">{it.caption ?? "—"}</span>
                        <span className="block truncate font-mono text-[10px] text-muted">
                          {it.width ? `${it.width}×${it.height}` : "size ?"} · {it.collection}
                        </span>
                      </div>
                    </button>
                    <label
                      className={`absolute top-1.5 left-1.5 flex items-center rounded bg-black/60 p-1 ${
                        atCap && !on
                          ? "cursor-not-allowed opacity-100"
                          : `cursor-pointer ${on ? "" : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"}`
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        aria-disabled={atCap && !on ? true : undefined}
                        aria-describedby={atCap && !on ? capNote : undefined}
                        onChange={() => {
                          if (atCap && !on) return;
                          toggle(it.id);
                        }}
                        aria-label={`select ${it.id}`}
                      />
                    </label>
                  </div>
                );
              })}
            </div>
          )}

          {items.length < total && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => void load(items.length, true)}
                disabled={loading}
                className="cursor-pointer rounded-lg border border-border bg-surface px-5 py-2.5 text-sm text-foreground transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
              >
                {loading ? "Loading…" : `Load more (${items.length.toLocaleString()} of ${total.toLocaleString()})`}
              </button>
            </div>
          )}
          {!loading && items.length === 0 && !error && (
            <p className="py-16 text-center text-sm text-muted">No matches; loosen the filters.</p>
          )}

          <SliceBar
            archive={archive}
            query={query}
            total={total}
            selected={[...selected]}
            fetchAllowed={listing.fetch_allowed}
            onClearSelection={() => setSelected(new Set())}
            onLanded={onLanded}
          />
        </>
      )}

      {detail && <ItemDetail key={`${detail.archive}/${detail.id}`} {...detail} onClose={closeItem} />}
    </div>
  );
}

/** Target + action for a slice: the whole match set, or just the ticked items. */
function SliceBar({
  archive,
  query,
  total,
  selected,
  fetchAllowed,
  onClearSelection,
  onLanded,
}: {
  archive: string;
  query: ArchiveQuery;
  total: number;
  selected: string[];
  fetchAllowed: boolean;
  onClearSelection: () => void;
  onLanded?: () => void;
}) {
  const [category, setCategory] = useState<string>("setting");
  const [subject, setSubject] = useState("");
  const [limit, setLimit] = useState("100");
  // The plan is kept with the settings it was made for: once the archive, the
  // query or the target changes, its count and command no longer describe it.
  const [saved, setPlan] = useState<{ key: string; plan: SlicePlan } | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; counts: Record<string, number> } | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // quarry wants ARGUS_QUARRY_API_TOKEN: ask for it, keep it for this tab (sessionStorage), and retry.
  const [tokenAsk, setTokenAsk] = useState<string | null>(null);
  const [tokenDraft, setTokenDraft] = useState("");
  const tokenId = useId();
  const ctrlRef = useRef<AbortController | null>(null);
  useEffect(() => () => ctrlRef.current?.abort(), []);

  const useSelection = selected.length > 0;
  const sliceQuery = useMemo<ArchiveQuery>(() => (useSelection ? { ...query, ids: selected } : query), [query, selected, useSelection]);
  // The count shown is the count fetched: the same whole, capped limit target() sends (sliceLimit).
  const max = sliceLimit(limit);
  const n = useSelection ? selected.length : Math.min(total, max ?? 0);
  const ready = subject.trim() !== "" && n > 0;
  const planKey = JSON.stringify([archive, sliceQuery, category, subject.trim(), limit]);
  const plan = saved?.key === planKey ? saved.plan : null;

  const target = () => ({
    category,
    subject: subject.trim(),
    // `ready` keeps an invalid limit from getting here.
    limit: useSelection ? selected.length : (max ?? 1),
  });

  const save = async () => {
    setError(null);
    try {
      const p = await planSlice(archive, sliceQuery, target());
      setPlan({ key: planKey, plan: p });
      downloadText("slice.json", JSON.stringify(p.slice, null, 2) + "\n", "application/json");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not plan the slice");
    }
  };

  const land = async () => {
    setError(null);
    setTokenAsk(null);
    setResult(null);
    setRunning(true);
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    try {
      const p = await planSlice(archive, sliceQuery, target(), ctrl.signal);
      const counts: Record<string, number> = {};
      setProgress({ done: 0, total: p.will_fetch, counts });
      const summary = await fetchSlice(
        p.slice,
        (f: SliceFetchFrame) => {
          if (f.type === "item" && f.status) {
            counts[f.status] = (counts[f.status] ?? 0) + 1;
            setProgress({ done: f.done ?? 0, total: f.total ?? p.will_fetch, counts: { ...counts } });
          }
        },
        ctrl.signal,
      );
      setResult(
        `Landed ${summary.complete ?? 0} in ${p.slice.category}/${p.slice.subject}` +
          ` (skipped ${summary.skipped ?? 0}, duplicate ${summary.duplicate ?? 0}, failed ${summary.failed ?? 0})` +
          (summary.budget_reached ? " — pool budget reached, rerun after raising ARGUS_QUARRY_MAX_GB" : ""),
      );
      onClearSelection();
      onLanded?.();
    } catch (err) {
      if (ctrl.signal.aborted) return;
      if (err instanceof QuarryTokenRequired) {
        setProgress(null);
        setTokenAsk(err.message);
      } else {
        setError(err instanceof Error ? err.message : "Fetch failed");
      }
    } finally {
      if (!ctrl.signal.aborted) setRunning(false);
      if (ctrlRef.current === ctrl) ctrlRef.current = null;
    }
  };

  return (
    <section className="sticky bottom-3 z-10 space-y-3 rounded-xl border border-accent-amber/30 bg-surface/95 px-5 py-4 shadow-lg backdrop-blur-sm">
      <div className="flex flex-wrap items-end gap-3">
        <div className="text-xs">
          <div className="text-[10px] uppercase tracking-wide text-muted">Slice</div>
          <div className="font-medium text-foreground">
            {useSelection ? (
              <>
                {selected.length} selected{" "}
                <button type="button" onClick={onClearSelection} className="cursor-pointer text-muted underline hover:text-foreground">
                  clear
                </button>
              </>
            ) : (
              <>first {n.toLocaleString()} of {total.toLocaleString()} matches</>
            )}
          </div>
        </div>
        <label className="space-y-1 text-[10px] uppercase tracking-wide text-muted">
          <span className="block">Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={selectClass}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-[10px] uppercase tracking-wide text-muted">
          <span className="block">Subject folder</span>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Harbor_views" className={`${inputClass} w-44`} />
        </label>
        {!useSelection && (
          <label className="space-y-1 text-[10px] uppercase tracking-wide text-muted">
            <span className="block">Max images</span>
            <input value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="numeric" className={`${inputClass} w-24`} />
          </label>
        )}
        {fetchAllowed ? (
          <button
            type="button"
            onClick={land}
            disabled={!ready || running}
            className="cursor-pointer rounded-lg bg-accent-amber px-4 py-2 text-sm font-medium text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {running ? "Fetching…" : `Fetch ${n.toLocaleString()} into the pool`}
          </button>
        ) : (
          <button
            type="button"
            onClick={save}
            disabled={!ready}
            className="cursor-pointer rounded-lg border border-accent-amber/50 bg-accent-amber/10 px-4 py-2 text-sm font-medium text-accent-amber-ink hover:bg-accent-amber/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Download slice.json
          </button>
        )}
      </div>

      {!fetchAllowed && (
        <CapabilityNotice
          reason={
            plan ? (
              <>
                Saved <span className="font-mono">slice.json</span> ({plan.will_fetch.toLocaleString()} image
                {plan.will_fetch === 1 ? "" : "s"}). Land it on the quarry host with{" "}
                <span className="font-mono">{plan.command}</span>.
              </>
            ) : (
              <>
                This quarry server doesn&apos;t fetch slices itself (set <span className="font-mono">ARGUS_QUARRY_ALLOW_FETCH=1</span>{" "}
                to enable). Download the slice and run <span className="font-mono">argus-quarry archives fetch slice.json</span>{" "}
                on the quarry host instead.
              </>
            )
          }
        />
      )}

      {progress && running && (
        <div className="flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-hover">
            <div
              className="h-full rounded-full bg-accent-amber transition-all duration-300 motion-reduce:transition-none"
              style={{ width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }}
            />
          </div>
          <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
            {progress.done} / {progress.total}
            {Object.entries(progress.counts).map(([k, v]) => ` · ${k} ${v}`)}
          </span>
        </div>
      )}
      {tokenAsk && (
        <form
          method="post"
          aria-label="argus-quarry service token"
          onSubmit={(e) => {
            e.preventDefault();
            saveQuarryToken(tokenDraft);
            setTokenDraft("");
            void land();
          }}
          className="flex flex-wrap items-end gap-3"
        >
          {/* A hidden username lets password managers file the token under this server. */}
          <input type="text" name="username" autoComplete="username" value="argus-quarry" readOnly hidden />
          <label htmlFor={tokenId} className="space-y-1 text-[10px] uppercase tracking-wide text-muted">
            <span className="block">Quarry token</span>
            <input
              id={tokenId}
              name="token"
              type="password"
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              required
              value={tokenDraft}
              onChange={(e) => setTokenDraft(e.target.value)}
              aria-describedby={`${tokenId}-why`}
              className={`${inputClass} w-72`}
            />
          </label>
          <button
            type="submit"
            disabled={running}
            className="cursor-pointer rounded-lg bg-accent-amber px-4 py-2 text-sm font-medium text-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Use token and fetch
          </button>
          <p id={`${tokenId}-why`} role="status" className="basis-full text-xs text-accent-red-ink">
            {tokenAsk} It is kept for this tab only.
          </p>
        </form>
      )}
      {result && <p className="text-xs text-accent-green-ink">{result}</p>}
      {error && <p className="text-xs text-accent-red-ink">{error}</p>}
    </section>
  );
}

/**
 * One archive item, from `GET /archives/{name}/items/{id}`. The grid row shows at
 * once when there is one. A failed read keeps it on screen and says so.
 */
function ItemDetail({
  archive,
  id,
  seed,
  onClose,
}: {
  archive: string;
  id: string;
  seed: ArchiveItem | null;
  onClose: () => void;
}) {
  const [item, setItem] = useState<ArchiveItem | null>(seed);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    getArchiveItem(archive, id, ctrl.signal)
      .then(setItem)
      .catch((err) => {
        if (!ctrl.signal.aborted) setError(err instanceof Error ? err.message : "Failed to load item");
      });
    return () => ctrl.abort();
  }, [archive, id]);

  const titleId = useId();
  const sourceUrl = externalUrl(item?.source_url);
  const imageUrl = externalUrl(item?.url);
  const museumUrl = externalUrl(item?.museum_object_url);

  return (
    <Modal labelledBy={titleId} className="max-w-3xl" onClose={onClose}>
      <h2 id={titleId} className="sr-only">
        {`Archive item ${id}`}
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_280px]">
        {item ? (
          // eslint-disable-next-line @next/next/no-img-element -- archive-hosted image, not a Next asset
          <img src={archiveThumbUrl(archive, item.id, 1024)} alt={item.caption ?? item.id} className="max-h-[85vh] w-full bg-background object-contain" />
        ) : (
          <div className="flex min-h-64 items-center justify-center bg-background p-6 text-center text-xs text-muted">
            {error ? "Nothing to show." : "Loading…"}
          </div>
        )}
        <div className="space-y-3 p-4 text-xs">
          {error && <p className="text-accent-red-ink">{item ? `Showing the grid's copy. Couldn't reload this item: ${error}` : error}</p>}
          {item && (
            <>
              <p className="leading-relaxed text-foreground/90">{item.caption ?? "No caption."}</p>
              <dl className="space-y-1.5">
                <Row label="Licence" value={item.licence} />
                {item.collection && <Row label={archive === "megalith" ? "Flickr user" : "Institution"} value={item.collection} />}
                <Row label="Size" value={item.width ? `${item.width}×${item.height}` : "unknown"} />
                {item.mime && <Row label="Type" value={item.mime} />}
                {(item.medium || item.tone || item.year) && (
                  <Row
                    label="From caption"
                    value={[
                      item.medium && (MEDIUM_LABELS[item.medium] ?? item.medium),
                      item.tone && (item.tone === "bw" ? "black & white" : "colour"),
                      item.year && String(item.year),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                )}
                {itemDateRows(item).map((row) => (
                  <Row key={row.label} label={row.label} value={row.value} />
                ))}
                <Row label="ID" value={item.id} mono />
              </dl>
              {sourceUrl && (
                <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="block truncate text-accent-amber-ink hover:text-accent-amber-ink">
                  View source ↗
                </a>
              )}
              {museumUrl && (
                <a href={museumUrl} target="_blank" rel="noopener noreferrer" className="block truncate text-accent-amber-ink hover:text-accent-amber-ink">
                  Museum catalogue entry ↗
                </a>
              )}
              {imageUrl && imageUrl !== sourceUrl && (
                <a href={imageUrl} target="_blank" rel="noopener noreferrer" className="block truncate text-accent-amber-ink hover:text-accent-amber-ink">
                  Full-size image ↗
                </a>
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex gap-2">
      <dt className="w-20 shrink-0 text-muted">{label}</dt>
      <dd className={`min-w-0 break-all ${mono ? "font-mono text-foreground/80" : "text-foreground/90"}`}>{value}</dd>
    </div>
  );
}

function NotReady({ archive, configured, present }: { archive: string; configured: boolean; present: boolean }) {
  const env = `QUARRY_${archive.toUpperCase()}_DIR`;
  return (
    <div className="space-y-2 rounded-xl border border-border bg-surface px-5 py-4 text-sm text-muted">
      {!configured ? (
        <p>
          Not configured on this quarry server. Archive the metadata with{" "}
          <span className="font-mono text-foreground/80">scripts/fetch_public_domain_metadata.py</span>, point{" "}
          <span className="font-mono text-foreground/80">{env}</span> at it, then build the index.
        </p>
      ) : !present ? (
        <p>
          <span className="font-mono text-foreground/80">{env}</span> is set, but that directory isn&apos;t visible to the quarry
          server. Is the share mounted into the container?
        </p>
      ) : (
        <p>Archived but not indexed yet.</p>
      )}
      <p>
        Build the search index once on the quarry host:{" "}
        <span className="font-mono text-foreground/80">argus-quarry archives index {archive}</span>
      </p>
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  return <div className="rounded-lg border border-accent-red/30 bg-accent-red/5 p-4 text-sm text-accent-red-ink">{message}</div>;
}

function compact(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}k`;
  return String(n);
}
