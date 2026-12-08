// @vitest-environment jsdom
/**
 * D183 (Azure bug 15497 for ALL screens): a save that can change what a page lock reads marks the cached project row of EVERY Project
 * Management screen stale, so no page opened soon after keeps a lock the save has lifted. The list (`pmProjectCopyKeys`) is pinned to each
 * screen's own query key, the `usePlanWrite` option is tested on its own, and the five saves that change a lock input (General Data,
 * Milestones, Generators, Production, Check List) are run for real against a cache holding every screen's copy.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import type { WritePlan } from "@/data/writePlan";

const h = vi.hoisted(() => ({ session: { session: { userPrincipalName: "pm@vsb.example" }, envVars: {} as Record<string, string | undefined> } }));
vi.mock("@/data/executePlan", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/data/executePlan")>();
  return { ...mod, executePlan: vi.fn(async () => ({ done: 1, createdIds: [], createdRows: {}, landed: [], deleted: [], maybeLanded: [] })) };
});
vi.mock("@/app/SessionContext", () => ({ useSession: () => h.session }));

import { qk } from "@/data/keys";
import { usePlanWrite } from "@/data/usePlanWrite";
import { pmProjectCopyKeys } from "@/data/pmProjectCopies";
import { planningProjectRowKey } from "@/data/planningProjectKey";
import { productionProjectQueryOptions } from "@/features/pm/production/queries";
import { generatorsProjectQueryOptions } from "@/features/pm/generators/queries";
import { gridOperatorProjectQuery } from "@/features/pm/grid-operator/queries";
import { planningProjectQuery } from "@/features/pm/planning/queries";
import { revenueProjectQueryOptions } from "@/features/pm/revenues/queries";
import { useGeneralDataWrites } from "@/features/pm/general-data/hooks";
import { useMilestoneWrites } from "@/features/pm/milestones/hooks";
import { useGeneratorWrites } from "@/features/pm/generators/hooks";
import { useProductionWrites } from "@/features/pm/production/hooks";
import { useChecklistWrites } from "@/features/pm/checklist/hooks";

const PID = "11111111-1111-1111-1111-111111111111";
const text = (k: unknown) => JSON.stringify(k);
const plan: WritePlan = { writes: [{ op: "update", entitySet: "vsb_xs", id: "1", data: {}, reason: "x" }], log: [] };

beforeEach(() => { h.session = { session: { userPrincipalName: "pm@vsb.example" }, envVars: {} }; });

describe("UT-PMCOPIES the list of project copies", () => {
  it("UT-PMCOPIES-001 it holds the project read of every screen, each as that screen's own query key", () => {
    const listed = pmProjectCopyKeys(PID).map(text);
    const qc = new QueryClient();
    const own = [
      generatorsProjectQueryOptions(PID).queryKey, productionProjectQueryOptions(PID).queryKey,
      gridOperatorProjectQuery(PID).queryKey, planningProjectQuery(PID).queryKey, revenueProjectQueryOptions(qc, PID).queryKey,
    ];
    for (const key of own) expect(listed, text(key)).toContain(text(key));
    for (const key of [qk.project(PID), qk.generalDataProject(PID), qk.milestoneProject(PID), qk.checklist(PID, "project"), qk.team(PID, "project"), qk.finance(PID, "project"),
      planningProjectRowKey(PID, "planning"), planningProjectRowKey(PID, "gridOperator")]) expect(listed, text(key)).toContain(text(key));
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("UT-PMCOPIES-002 the screens whose project read is built inside their hook still use the key listed (a renamed key fails here)", () => {
    const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
    expect(read("../features/pm/team/hooks.ts")).toContain('queryKey: qk.team(projectId ?? "", "project")');
    expect(read("../features/pm/checklist/hooks.ts")).toContain('queryKey: qk.checklist(projectId ?? "", "project")');
    expect(read("../features/pm/finance/hooks.ts")).toContain('queryKey: qk.finance(projectId ?? "", "project")');
  });

  it("UT-PMCOPIES-003 every screen with a page lock is covered: General Data, Milestones, Generators, Production, Check List, Team, Planning, Grid Operator, Revenues, Finance", () => {
    const prefixes = new Set(pmProjectCopyKeys(PID).map((k) => (k as readonly unknown[])[0]));
    for (const p of ["generalDataProject", "milestoneProject", "generators", "production", "pmChecklist", "pmTeam", "pmPlanning", "pmRevenues", "pmFinance", "project"]) {
      expect(prefixes.has(p), p).toBe(true);
    }
    // Grid Operator shares Planning's row while the PB-10 switch is on, or has its own key; either way it is listed.
    expect(pmProjectCopyKeys(PID).map(text)).toContain(text(planningProjectRowKey(PID, "gridOperator")));
  });
});

function client() {
  const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  return { qc, wrapper };
}
/** A cache that holds every screen's copy of the project, fresh and read before the save. */
function warm(qc: QueryClient) {
  for (const key of pmProjectCopyKeys(PID)) qc.setQueryData(key, { id: PID, preSave: true });
}
const invalidated = (qc: QueryClient) => pmProjectCopyKeys(PID).filter((key) => qc.getQueryState(key)?.isInvalidated === true);

describe("UT-PMCOPIES the usePlanWrite option", () => {
  it("UT-PMCOPIES-010 without the option a save leaves the other screens' copies fresh: the bug", async () => {
    const { qc, wrapper } = client(); warm(qc);
    const { result } = renderHook(() => usePlanWrite({ invalidate: [qk.milestoneProject(PID)], action: "x" }), { wrapper });
    await act(async () => { await result.current.run({ progress: "go", plan }); });
    expect(invalidated(qc).map(text)).toEqual([text(qk.milestoneProject(PID))]);
  });

  it("UT-PMCOPIES-011 with the option every copy is stale after the save, and nothing is fetched for a closed screen", async () => {
    const { qc, wrapper } = client(); warm(qc);
    const fetchSpy = vi.fn(async () => ({ refetched: true }));
    // The copies have no observer (their screens are closed): marking them stale must not read anything.
    for (const key of pmProjectCopyKeys(PID)) qc.setQueryDefaults(key, { queryFn: fetchSpy });
    const { result } = renderHook(() => usePlanWrite({ invalidate: [qk.milestoneProject(PID)], action: "x", projectCopiesOf: PID }), { wrapper });
    await act(async () => { await result.current.run({ progress: "go", plan }); });
    expect(invalidated(qc).map(text).sort()).toEqual(pmProjectCopyKeys(PID).map(text).sort());
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("UT-PMCOPIES-012 a screen that opens after the save reads the saved project, not the pre-save copy", async () => {
    const { qc, wrapper } = client(); warm(qc);
    const read = vi.fn(async () => ({ id: PID, preSave: false }));
    const { result } = renderHook(() => usePlanWrite({ invalidate: [qk.milestoneProject(PID)], action: "x", projectCopiesOf: PID }), { wrapper });
    await act(async () => { await result.current.run({ progress: "go", plan }); });
    const { useQuery } = await import("@tanstack/react-query");
    const opened = renderHook(() => useQuery({ queryKey: qk.team(PID, "project"), queryFn: read }), { wrapper });
    await vi.waitFor(() => expect(opened.result.current.data).toEqual({ id: PID, preSave: false }));
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("UT-PMCOPIES-013 a key the job already refreshes keeps its real refetch (it is not downgraded to stale-only)", async () => {
    const { qc, wrapper } = client(); warm(qc);
    const read = vi.fn(async () => ({ id: PID, preSave: false }));
    const { useQuery } = await import("@tanstack/react-query");
    const screen = renderHook(() => useQuery({ queryKey: qk.milestoneProject(PID), queryFn: read }), { wrapper });
    await vi.waitFor(() => expect(screen.result.current.data).toBeDefined());
    read.mockClear();
    const { result } = renderHook(() => usePlanWrite({ invalidate: [qk.milestoneProject(PID)], action: "x", projectCopiesOf: PID }), { wrapper });
    await act(async () => { await result.current.run({ progress: "go", plan }); });
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
  });

  it("UT-PMCOPIES-014 a failed save marks the copies stale as well (the rows may have changed part-way)", async () => {
    const { qc, wrapper } = client(); warm(qc);
    const { result } = renderHook(() => usePlanWrite({ invalidate: [qk.milestoneProject(PID)], action: "x", projectCopiesOf: PID }), { wrapper });
    await act(async () => { await result.current.run({ progress: "go", plan: () => Promise.reject(new Error("boom")) }); });
    expect(invalidated(qc)).toHaveLength(pmProjectCopyKeys(PID).length);
  });
});

describe("UT-PMCOPIES the saves that change a lock input", () => {
  const each = [
    ["General Data", () => useGeneralDataWrites(PID), (w: any) => w.run({ progress: "go", plan })],
    ["Milestones", () => useMilestoneWrites(PID), (w: any) => w.run({ progress: "go", plan })],
    ["Generators", () => useGeneratorWrites(PID), (w: any) => w.run({ progress: "go", plan })],
    ["Check List", () => useChecklistWrites(PID), (w: any) => w.patchRow({ id: "r1", title: "t" }, { x: 1 }, { progress: "go", error: (d: string) => d })],
  ] as const;
  for (const [name, hook, save] of each) {
    it(`UT-PMCOPIES-02x ${name}: after a save every screen's project copy is stale (no page keeps a lock the save lifted)`, async () => {
      const { qc, wrapper } = client(); warm(qc);
      const { result } = renderHook(() => hook(), { wrapper });
      await act(async () => { await save(result.current); });
      expect(invalidated(qc).map(text).sort()).toEqual(pmProjectCopyKeys(PID).map(text).sort());
    });
  }

  it("UT-PMCOPIES-029 Production is covered by UT-PRODHOOK-006; a PM screen whose save cannot change a lock input is left alone (Team, Planning, Grid Operator, Revenues, Finance)", () => {
    const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
    for (const file of ["team", "planning", "grid-operator", "revenues", "finance"]) {
      expect(read(`../features/pm/${file}/hooks.ts`), file).not.toContain("projectCopiesOf");
    }
    for (const file of ["general-data", "milestones", "generators", "production", "checklist"]) {
      expect(read(`../features/pm/${file}/hooks.ts`), file).toContain("projectCopiesOf");
    }
  });
});
