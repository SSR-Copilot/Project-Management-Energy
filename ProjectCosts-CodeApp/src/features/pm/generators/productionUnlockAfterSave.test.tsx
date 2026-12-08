// @vitest-environment jsdom
/**
 * Azure bug 15497 (CA-54, D181): after a Generators save (a WTG, a PV type, a BESS ...) the Production page stayed locked ("• Generator",
 * Total Capacity 0) for up to 30 s. `app/pmScreenPrefetch.ts` (and a visit to Production) puts the Production project read, key
 * `qk.production(id, "project")`, into the cache BEFORE the save, and the app's 30 s `staleTime` kept that copy "fresh". The Generators
 * saves refreshed the Generators key and the three project copies, but not this one. The fix: the Generators save lists (the hook's
 * default list and every targeted kind's project family) include the Production project key.
 */
import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, type QueryKey } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { qk } from "@/data/keys";

const loader = vi.fn();
vi.mock("@/data/production", async (orig) => ({
  ...(await orig<typeof import("@/data/production")>()),
  loadProductionProject: (...args: unknown[]) => loader(...args),
}));

import { useProductionProject } from "../production/hooks";
import { productionProjectQueryOptions } from "../production/queries";
import { isPageLocked, pageLock } from "../production/rules";
import { KIND_TABLES, reloadKeys, staleOnlyKeys, type ReloadKind } from "./reload";

const PID = "p1";
const before = { id: PID, projectIdText: "DE-1", endDate: "2050-01-01", totalCapacity: 0 };
const saved = { ...before, totalCapacity: 3.6 };
const KINDS = Object.keys(KIND_TABLES) as Exclude<ReloadKind, "full">[];
const has = (keys: readonly QueryKey[] | undefined, key: QueryKey) => (keys ?? []).map((k) => JSON.stringify(k)).includes(JSON.stringify(key));

const newClient = () => new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
const wrap = (qc: QueryClient) => ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

async function openProductionAfterSave(refreshKeys: readonly QueryKey[]) {
  const qc = newClient();
  loader.mockReset().mockResolvedValue(before);
  await qc.prefetchQuery(productionProjectQueryOptions(PID));
  loader.mockResolvedValue(saved);
  await Promise.all(refreshKeys.map((queryKey) => qc.invalidateQueries({ queryKey })));
  return renderHook(() => useProductionProject(PID), { wrapper: wrap(qc) });
}

describe("UT-PRODLOCK Production unlocks at once after a Generators save (bug 15497, CA-54)", () => {
  it("UT-PRODLOCK-001 without the Production key in the refresh the pre-save copy stays on screen, still locked: the bug", async () => {
    const old = reloadKeys(PID, "saveTurbine")!.filter((k) => k[0] !== "production");
    const { result } = await openProductionAfterSave(old);
    await new Promise((r) => setTimeout(r, 50));
    expect(loader).toHaveBeenCalledTimes(1);
    expect(pageLock(result.current.data as never)).toEqual(["• Generator"]);
  });

  it("UT-PRODLOCK-002 with the targeted refresh of a turbine save, opening Production reads the saved capacity and the lock is gone", async () => {
    const { result } = await openProductionAfterSave(reloadKeys(PID, "saveTurbine")!);
    await waitFor(() => expect(isPageLocked(result.current.data as never)).toBe(false));
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("UT-PRODLOCK-003 every kind of Generators save that rolls the project up refreshes the Production project copy", () => {
    for (const kind of KINDS) {
      const keys = reloadKeys(PID, kind)!;
      expect(has(keys, qk.production(PID, "project")), kind).toBe(true);
      expect(has(staleOnlyKeys(PID, kind), qk.production(PID, "project")), kind).toBe(true);
    }
  });

  it("UT-PRODLOCK-004 the save costs no Production request while that screen is closed (the key is only marked stale)", async () => {
    const qc = newClient();
    loader.mockReset().mockResolvedValue(before);
    await qc.prefetchQuery(productionProjectQueryOptions(PID));
    await Promise.all(reloadKeys(PID, "saveTurbine")!.map((queryKey) => qc.invalidateQueries({ queryKey })));
    expect(loader).toHaveBeenCalledTimes(1);
    expect(qc.getQueryState(qk.production(PID, "project"))?.isInvalidated).toBe(true);
  });

  it("UT-PRODLOCK-005 only the project read is touched: the yields and the other Production reads are not in the list", () => {
    const keys = reloadKeys(PID, "saveTurbine")!;
    expect(has(keys, qk.production(PID, "yields"))).toBe(false);
    expect(has(keys, qk.productionAll(PID))).toBe(false);
  });
});
