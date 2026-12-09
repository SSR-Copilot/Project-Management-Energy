// @vitest-environment jsdom
/**
 * UT-GENWARM-FRESH-* — D187 (`GENERATORS_WARMUP_SKIP_NEW`): the Generators warm-up does not read the generator data of a project this page
 * load has just created (it has none yet), but still loads the screen's chunk. A project that was not created here, and the switch off, keep
 * today's reads exactly.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const spies = vi.hoisted(() => ({
  chunk: vi.fn(async () => ({})), prefetch: vi.fn(async (_qc: unknown, _id: string) => undefined), action: vi.fn(),
}));
vi.mock("./screenLoaders", () => ({ loadGeneratorsScreen: spies.chunk }));
vi.mock("@/features/pm/generators/queries", () => ({ prefetchGenerators: spies.prefetch }));
vi.mock("@/platform/requestLog", () => ({ logAction: spies.action }));

import { GENERATORS_WARMUP_SKIP_NEW, resetBootDvopt, setBootDvoptForTests } from "@/data/bootDvoptFlags";
import { isFreshProject, markFreshProject, resetFreshProjects } from "@/data/freshProjects";
import {
  GENERATORS_WARMUP_DELAY_MS, resetGeneratorsWarmup, shouldPrefetchGeneratorReads, useGeneratorsWarmup,
} from "./generatorsWarmup";

const NEW_ID = "c18ac7a1-aef3-f111-84e9-7ced8d000001";
const OLD_ID = "9f5aade5-2b7c-ef11-ac20-000d3a466ab7";
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;

beforeEach(() => {
  vi.useFakeTimers();
  spies.chunk.mockClear(); spies.prefetch.mockClear(); spies.action.mockClear();
  resetGeneratorsWarmup(); resetFreshProjects(); resetBootDvopt();
});
afterEach(() => { vi.useRealTimers(); resetBootDvopt(); resetFreshProjects(); });

const flush = async () => { await vi.advanceTimersByTimeAsync(GENERATORS_WARMUP_DELAY_MS + 10); };

describe("the fresh-project registry", () => {
  it("UT-GENWARM-FRESH-001 a marked project is fresh, whatever the letter case; others, blank and undefined are not", () => {
    markFreshProject(NEW_ID);
    expect(isFreshProject(NEW_ID)).toBe(true);
    expect(isFreshProject(NEW_ID.toUpperCase())).toBe(true);
    expect(isFreshProject(OLD_ID)).toBe(false);
    expect(isFreshProject(undefined)).toBe(false);
    expect(isFreshProject("")).toBe(false);
    markFreshProject("");
    expect(isFreshProject("")).toBe(false);
  });
});

describe("shouldPrefetchGeneratorReads", () => {
  it("UT-GENWARM-FRESH-010 only a fresh project with the switch on is left to the screen", () => {
    expect(shouldPrefetchGeneratorReads({ fresh: true, skipNew: true })).toBe(false);
    expect(shouldPrefetchGeneratorReads({ fresh: true, skipNew: false })).toBe(true);
    expect(shouldPrefetchGeneratorReads({ fresh: false, skipNew: true })).toBe(true);
    expect(shouldPrefetchGeneratorReads({ fresh: false, skipNew: false })).toBe(true);
    expect(GENERATORS_WARMUP_SKIP_NEW).toBe(true);
  });
});

describe("useGeneratorsWarmup with a created project", () => {
  it("UT-GENWARM-FRESH-020 a project created here: the chunk loads, the generator reads do not start, and one trace line says why", async () => {
    markFreshProject(NEW_ID);
    renderHook(() => useGeneratorsWarmup(NEW_ID, "/project/general"), { wrapper });
    await flush();
    expect(spies.chunk).toHaveBeenCalledTimes(1);
    expect(spies.prefetch).not.toHaveBeenCalled();
    expect(spies.action).toHaveBeenCalledTimes(1);
    expect(String(spies.action.mock.calls[0]![0])).toContain("Generators prefetch skipped");
  });

  it("UT-GENWARM-FRESH-021 a project that was not created here still reads, as before", async () => {
    markFreshProject(NEW_ID);
    renderHook(() => useGeneratorsWarmup(OLD_ID, "/project/general"), { wrapper });
    await flush();
    expect(spies.prefetch).toHaveBeenCalledTimes(1);
    expect(spies.prefetch.mock.calls[0]![1]).toBe(OLD_ID);
    expect(spies.action).not.toHaveBeenCalled();
  });

  it("UT-GENWARM-FRESH-022 the switch off (the way back): a project created here reads too", async () => {
    setBootDvoptForTests({ generatorsWarmupSkipNew: false });
    markFreshProject(NEW_ID);
    renderHook(() => useGeneratorsWarmup(NEW_ID, "/project/general"), { wrapper });
    await flush();
    expect(spies.prefetch).toHaveBeenCalledTimes(1);
    expect(spies.action).not.toHaveBeenCalled();
  });

  it("UT-GENWARM-FRESH-023 once per project: moving to another screen of a created project neither reads nor traces again", async () => {
    markFreshProject(NEW_ID);
    const { rerender } = renderHook(({ path }: { path: string }) => useGeneratorsWarmup(NEW_ID, path), { wrapper, initialProps: { path: "/project/general" } });
    await flush();
    rerender({ path: "/project/milestones" });
    await flush();
    expect(spies.prefetch).not.toHaveBeenCalled();
    expect(spies.action).toHaveBeenCalledTimes(1);
    expect(spies.chunk).toHaveBeenCalledTimes(1);
  });
});
