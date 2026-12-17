// @vitest-environment jsdom
// The pattern for a component test (#358): jsdom on the first line (the rest of
// the suite stays on node), render with @testing-library/react, and clean up
// after each test.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Confirmed } from "@/lib/confirmed";

import { PurgeRuns } from "./PurgeRuns";

// jsdom's events are never `isTrusted`, so the real confirmedBy refuses every
// click here (confirmed.test.ts covers that). This stand-in records the click it
// was handed and mints a token, so the test can follow the yes into the fetcher.
const clicks: unknown[] = [];
const token = Object.freeze({}) as Confirmed;
vi.mock("@/lib/confirmed", () => ({
  confirmedBy: (event: unknown) => {
    clicks.push(event);
    return token;
  },
}));

const purgeRun = vi.fn<(runId: string, confirmed: Confirmed) => Promise<unknown>>();
const purgeAllRuns = vi.fn<(confirmed: Confirmed) => Promise<unknown>>();
vi.mock("@/lib/proofApi", () => ({
  purgeRun: (runId: string, confirmed: Confirmed) => purgeRun(runId, confirmed),
  purgeAllRuns: (confirmed: Confirmed) => purgeAllRuns(confirmed),
}));

const button = (name: string | RegExp) => screen.getByRole("button", { name });

beforeEach(() => {
  clicks.length = 0;
  purgeRun.mockReset().mockResolvedValue({});
  purgeAllRuns.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

describe("PurgeRuns", () => {
  it("offers no single-run delete until a run is selected", () => {
    render(<PurgeRuns selected={null} onPurged={vi.fn()} />);
    expect(button("Delete this run")).toHaveProperty("disabled", true);
    expect(button("Delete all runs")).toHaveProperty("disabled", false);
  });

  it("asks first, with focus on Keep, and Keep deletes nothing", () => {
    const onPurged = vi.fn();
    render(<PurgeRuns selected="run-1" onPurged={onPurged} />);
    fireEvent.click(button("Delete this run"));

    expect(screen.getByRole("group", { name: "Confirm deleting runs" }).textContent).toContain("run-1");
    expect(document.activeElement).toBe(button("Keep"));
    expect(purgeRun).not.toHaveBeenCalled();

    fireEvent.click(button("Keep"));
    expect(screen.queryByRole("group", { name: "Confirm deleting runs" })).toBeNull();
    expect(purgeRun).not.toHaveBeenCalled();
    expect(purgeAllRuns).not.toHaveBeenCalled();
    expect(onPurged).not.toHaveBeenCalled();
  });

  it("deletes the selected run only on the confirm click, with that click's yes", async () => {
    const onPurged = vi.fn();
    render(<PurgeRuns selected="run-1" onPurged={onPurged} />);
    fireEvent.click(button("Delete this run"));
    fireEvent.click(button("Delete run for good"));

    expect(clicks).toHaveLength(1);
    expect(purgeRun).toHaveBeenCalledExactlyOnceWith("run-1", token);
    await screen.findByRole("button", { name: "Delete this run" });
    expect(onPurged).toHaveBeenCalledExactlyOnceWith("run-1");
    expect(purgeAllRuns).not.toHaveBeenCalled();
  });

  it("deletes every run on its own confirm, and reports null as removed", async () => {
    const onPurged = vi.fn();
    render(<PurgeRuns selected={null} onPurged={onPurged} />);
    fireEvent.click(button("Delete all runs"));
    fireEvent.click(button("Delete all for good"));

    expect(purgeAllRuns).toHaveBeenCalledExactlyOnceWith(token);
    await screen.findByRole("button", { name: "Delete all runs" });
    expect(onPurged).toHaveBeenCalledExactlyOnceWith(null);
    expect(purgeRun).not.toHaveBeenCalled();
  });

  it("keeps the question open and shows proof's refusal when the delete fails", async () => {
    purgeRun.mockRejectedValue(new Error("run-1 is still generating"));
    const onPurged = vi.fn();
    render(<PurgeRuns selected="run-1" onPurged={onPurged} />);
    fireEvent.click(button("Delete this run"));
    fireEvent.click(button("Delete run for good"));

    expect(await screen.findByText("run-1 is still generating")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Confirm deleting runs" })).toBeTruthy();
    expect(button("Delete run for good")).toHaveProperty("disabled", false);
    expect(onPurged).not.toHaveBeenCalled();
  });
});
