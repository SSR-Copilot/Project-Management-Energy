// @vitest-environment jsdom
/**
 * Azure bug 15497 (CA-52): after a Milestones (or General Data) save the Generators page stayed locked for up to 30 s.
 * `app/generatorsWarmup.ts` reads the Generators project into the cache a moment after any Project Management screen opens, i.e.
 * BEFORE the save, and the app's 30 s `staleTime` (`app/Providers.tsx`) kept that copy "fresh", so opening Generators right after the
 * save showed the old, blank dates (the lock banner) until the copy expired. The fix: the saves' refresh lists include
 * `qk.generatorsAll`, which marks the cached Generators reads stale (a mounted Generators screen re-reads, a closed one costs no request).
 */
import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, type QueryKey } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { qk } from "@/data/keys";

const loader = vi.fn();
vi.mock("@/data/generators", async (orig) => ({
  ...(await orig<typeof import("@/data/generators")>()),
  loadGeneratorsProject: (...args: unknown[]) => loader(...args),
}));

import { useGeneratorsProject } from "./hooks";
import { generatorsProjectQueryOptions } from "./queries";
import { milestoneReloadKeys } from "../milestones/hooks";
import { generalDataReloadKeys } from "../general-data/reload";
import { isPageLocked, pageLock } from "./rulesCore";

const PID = "p1";
const before = { id: PID, projectIdText: "DE-1", projectStartDate: null, endDate: null };
const saved = { id: PID, projectIdText: "DE-1", projectStartDate: "2027-01-01", endDate: "2050-01-01" };

// The app's cache defaults (app/Providers.tsx): staleTime 30 s.
const newClient = () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
const wrap = (qc: QueryClient) => ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={qc}>{children}</QueryClientProvider>
);

/** The warm-up read (project before the save), the save landing, the save's refresh, then Generators opens. */
async function openGeneratorsAfterSave(refreshKeys: readonly QueryKey[]) {
  const qc = newClient();
  loader.mockReset().mockResolvedValue(before);
  await qc.prefetchQuery(generatorsProjectQueryOptions(PID));
  loader.mockResolvedValue(saved);
  await Promise.all(refreshKeys.map((queryKey) => qc.invalidateQueries({ queryKey })));
  return renderHook(() => useGeneratorsProject(PID), { wrapper: wrap(qc) });
}

describe("UT-GENLOCK Generators unlocks at once after the Milestones or General Data save (bug 15497, CA-52)", () => {
  it("UT-GENLOCK-001 the old refresh list (without the Generators key) leaves the pre-save copy on screen: the bug", async () => {
    const withoutGenerators = milestoneReloadKeys(PID).filter((k) => k[0] !== "generators");
    const { result } = await openGeneratorsAfterSave(withoutGenerators);
    await new Promise((r) => setTimeout(r, 50));
    expect(loader).toHaveBeenCalledTimes(1);
    expect(isPageLocked(result.current.data as never)).toBe(true);
  });

  it("UT-GENLOCK-002 after a Milestones save, opening Generators reads the saved project and the lock is gone", async () => {
    const { result } = await openGeneratorsAfterSave(milestoneReloadKeys(PID));
    await waitFor(() => expect(isPageLocked(result.current.data as never)).toBe(false));
    expect(pageLock(result.current.data as never)).toEqual([]);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("UT-GENLOCK-003 after a General Data save, opening Generators reads the saved project", async () => {
    const { result } = await openGeneratorsAfterSave(generalDataReloadKeys(PID));
    await waitFor(() => expect(isPageLocked(result.current.data as never)).toBe(false));
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("UT-GENLOCK-004 a save costs no Generators request while that screen is closed (the keys are only marked stale)", async () => {
    const qc = newClient();
    loader.mockReset().mockResolvedValue(before);
    await qc.prefetchQuery(generatorsProjectQueryOptions(PID));
    await Promise.all(milestoneReloadKeys(PID).map((queryKey) => qc.invalidateQueries({ queryKey })));
    expect(loader).toHaveBeenCalledTimes(1);
    expect(qc.getQueryState(qk.generators(PID, "project"))?.isInvalidated).toBe(true);
  });

  it("UT-GENLOCK-005 both save lists carry the Generators key, and the Milestones list keeps its earlier keys", () => {
    for (const keys of [milestoneReloadKeys(PID), generalDataReloadKeys(PID)]) {
      expect(keys.map((k) => JSON.stringify(k))).toContain(JSON.stringify(qk.generatorsAll(PID)));
      expect(keys.map((k) => JSON.stringify(k))).toContain(JSON.stringify(qk.project(PID)));
    }
    expect(milestoneReloadKeys(PID).map((k) => JSON.stringify(k))).toEqual(expect.arrayContaining([
      qk.milestoneProject(PID), qk.generalDataProject(PID), qk.milestoneRecalculationRunning(PID), qk.projectRevenueCount(PID), qk.revenuesAll(PID),
    ].map((k) => JSON.stringify(k))));
  });
});
