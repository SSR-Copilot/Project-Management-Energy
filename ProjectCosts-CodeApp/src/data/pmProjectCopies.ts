/**
 * D183 (Azure bug 15497, all screens): every Project Management screen keeps its OWN cached copy of the project row, and every page lock
 * (Project ID, End Date / milestone dates, Total Capacity, Net Yield p50, Draft cluster state) is decided from that copy. A save on one
 * screen refreshed its own copy and a few others, so a page opened soon after (the app's `staleTime` is 30 s) could still evaluate its lock
 * on the pre-save row and stay locked, the bug CA-52 / CA-54 fixed for Generators and Production only.
 *
 * `pmProjectCopyKeys` lists the project-row read of every screen that has one, the session project included. A save that can change a
 * lock input marks all of them stale (`usePlanWrite` option `projectCopiesOf`): a mounted screen re-reads, a closed one costs no request
 * and reads fresh the next time it opens. One list, so a screen added later is covered by adding its key here (UT-PMCOPIES-*).
 */
import type { QueryKey } from "@tanstack/react-query";
import { qk } from "./keys";
import { planningProjectRowKey } from "./planningProjectKey";

export function pmProjectCopyKeys(projectId: string): readonly QueryKey[] {
  const keys: QueryKey[] = [
    qk.project(projectId),
    qk.generalDataProject(projectId),
    qk.milestoneProject(projectId),
    qk.generators(projectId, "project"),
    qk.production(projectId, "project"),
    qk.checklist(projectId, "project"),
    qk.team(projectId, "project"),
    planningProjectRowKey(projectId, "planning"),
    planningProjectRowKey(projectId, "gridOperator"),
    qk.revenues(projectId, "project"),
    qk.finance(projectId, "project"),
  ];
  const seen = new Set<string>();
  return keys.filter((k) => { const t = JSON.stringify(k); if (seen.has(t)) return false; seen.add(t); return true; });
}
