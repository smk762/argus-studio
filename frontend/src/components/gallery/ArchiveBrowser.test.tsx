// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ArchiveItem, ArchiveQuery } from "@/lib/galleryApi";
import { QuarryTokenRequired } from "@/lib/quarryToken";

import { ArchiveBrowser } from "./ArchiveBrowser";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

const { searches, listArchives, searchArchive, getArchiveFacets, planSlice, fetchSlice } = vi.hoisted(() => {
  const searches: { name: string; query: ArchiveQuery }[] = [];
  return {
    searches,
    listArchives: vi.fn(async () => ({
      fetch_allowed: false,
      archives: [
        { name: "pd12m", title: "PD12M", description: "photos", configured: true, present: true, indexed: true, items: 10 },
        { name: "megalith", title: "Megalith", description: "flickr", configured: true, present: true, indexed: true, items: 10 },
      ],
    })),
    searchArchive: vi.fn(async (name: string, query: ArchiveQuery) => {
      searches.push({ name, query });
      const row: ArchiveItem = {
        id: `${name}-1`,
        url: "https://example.test/a.jpg",
        thumb_url: null,
        source_url: "https://example.test/a",
        caption: `${name}-1`,
        width: 100,
        height: 100,
        licence: "CC0",
        collection: "commons",
        mime: "image/jpeg",
      };
      return { total: 1, offset: 0, limit: 48, items: [row] };
    }),
    getArchiveFacets: vi.fn(async () => ({
      total: 2,
      sized: 2,
      n_collections: 0,
      collections: [],
      licences: [
        { name: "CC0", count: 1 },
        { name: "PD", count: 1 },
      ],
      mimes: [],
    })),
    planSlice: vi.fn(),
    fetchSlice: vi.fn(),
  };
});

function item(id: string): ArchiveItem {
  return {
    id,
    url: "https://example.test/a.jpg",
    thumb_url: null,
    source_url: "https://example.test/a",
    caption: id,
    width: 100,
    height: 100,
    licence: "CC0",
    collection: "commons",
    mime: "image/jpeg",
  };
}

vi.mock("@/lib/galleryApi", async () => {
  const actual = await vi.importActual<typeof import("@/lib/galleryApi")>("@/lib/galleryApi");
  return { ...actual, listArchives, searchArchive, getArchiveFacets, planSlice, fetchSlice, archiveThumbUrl: () => "data:," };
});

afterEach(() => {
  searches.length = 0;
  planSlice.mockReset();
  fetchSlice.mockReset();
  cleanup();
});

describe("ArchiveBrowser", () => {
  it("searches a new archive without the previous archive's licence", async () => {
    render(<ArchiveBrowser />);
    await waitFor(() => expect(searches.some((s) => s.name === "pd12m")).toBe(true));
    await waitFor(() => expect(screen.getAllByRole("combobox").some((el) => el.querySelector("option[value='CC0']"))).toBe(true));
    const licence = screen.getAllByRole("combobox").find((el) => el.querySelector("option[value='CC0']"));
    expect(licence).toBeTruthy();
    fireEvent.change(licence!, { target: { value: "CC0" } });
    await waitFor(() => expect(searches.some((s) => s.name === "pd12m" && s.query.licences?.[0] === "CC0")).toBe(true));

    fireEvent.click(screen.getByRole("button", { name: /Megalith/ }));
    await waitFor(() => expect(searches.some((s) => s.name === "megalith")).toBe(true));
    expect(searches.filter((s) => s.name === "megalith").every((s) => s.query.licences == null)).toBe(true);
  });

  it("issues one search on mount and one on archive switch", async () => {
    render(<ArchiveBrowser />);
    await screen.findByRole("checkbox", { name: "select pd12m-1" });
    await waitFor(() => expect(screen.getAllByRole("combobox").some((el) => el.querySelector("option[value='CC0']"))).toBe(true));
    expect(searches.filter((s) => s.name === "pd12m")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: /Megalith/ }));
    await screen.findByRole("checkbox", { name: "select megalith-1" });
    await waitFor(() => expect(screen.getAllByRole("combobox").some((el) => el.querySelector("option[value='CC0']"))).toBe(true));
    expect(searches.filter((s) => s.name === "megalith")).toHaveLength(1);
  });

  it("says the selection is full and does not tick past the cap", async () => {
    const cap = 3;
    searchArchive.mockImplementation(async (name: string, query: ArchiveQuery) => {
      searches.push({ name, query });
      const items = Array.from({ length: cap + 1 }, (_, i) => item(String(i)));
      return { total: items.length, offset: 0, limit: items.length, items };
    });
    render(<ArchiveBrowser selectionMax={cap} />);
    const boxes = await screen.findAllByRole("checkbox", { name: /^select / });
    expect(boxes).toHaveLength(cap + 1);
    for (let i = 0; i < cap; i += 1) fireEvent.click(boxes[i]);

    expect(screen.getByRole("status").textContent).toMatch(/Selection is full \(3\)/);
    const next = screen.getByRole("checkbox", { name: "select 3" });
    expect(next.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(next);
    expect((next as HTMLInputElement).checked).toBe(false);
  });

  it("clears previous query rows and Load more when a new filter search fails", async () => {
    let calls = 0;
    searchArchive.mockImplementation(async (name: string, query: ArchiveQuery) => {
      searches.push({ name, query });
      calls += 1;
      if (calls === 1) {
        return { total: 10, offset: 0, limit: 48, items: [item("old-1"), item("old-2")] };
      }
      throw new Error("search boom");
    });

    render(<ArchiveBrowser />);
    await screen.findByRole("checkbox", { name: "select old-1" });
    expect(screen.getByRole("button", { name: /Load more/ })).toBeTruthy();

    await waitFor(() => expect(screen.getAllByRole("combobox").some((el) => el.querySelector("option[value='CC0']"))).toBe(true));
    const licence = screen.getAllByRole("combobox").find((el) => el.querySelector("option[value='CC0']"))!;
    fireEvent.change(licence, { target: { value: "CC0" } });

    await screen.findByText(/search boom/);
    expect(screen.queryByRole("checkbox", { name: "select old-1" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Load more/ })).toBeNull();
    expect(screen.getByText("0 matches")).toBeTruthy();
  });

  it("refuses to fetch from the quarry token form when the limit becomes invalid", async () => {
    listArchives.mockResolvedValueOnce({
      fetch_allowed: true,
      archives: [
        { name: "pd12m", title: "PD12M", description: "photos", configured: true, present: true, indexed: true, items: 5 },
      ],
    });
    searchArchive.mockResolvedValueOnce({ total: 5, offset: 0, limit: 48, items: [item("p-1")] });
    planSlice.mockResolvedValue({
      will_fetch: 5,
      command: "argus-quarry archives fetch slice.json",
      slice: { archive: "pd12m", category: "setting", subject: "Harbor", limit: 5, query: {} },
    });
    fetchSlice.mockRejectedValueOnce(new QuarryTokenRequired(false));

    render(<ArchiveBrowser />);
    await screen.findByRole("checkbox", { name: "select p-1" });

    fireEvent.change(screen.getByLabelText("Subject folder"), { target: { value: "Harbor" } });
    fireEvent.click(screen.getByRole("button", { name: /Fetch 5 into the pool/ }));

    const tokenInput = await screen.findByLabelText("Quarry token");
    expect(planSlice).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText("Max images"), { target: { value: "0" } });
    const submitBtn = screen.getByRole("button", { name: "Use token and fetch" }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    fireEvent.change(tokenInput, { target: { value: "tok" } });
    fireEvent.submit(screen.getByRole("form", { name: "argus-quarry service token" }));
    expect(planSlice).toHaveBeenCalledTimes(1);
  });
});
