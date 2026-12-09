/**
 * The projects this page load has just created (D187). A project created a moment ago has no generators, types or planning
 * rows yet, so the Generators warm-up (`app/generatorsWarmup.ts`) does not read them ahead of the person: its eight family
 * reads are certain to answer with nothing, and the PV module catalogue (184 rows) is not needed until the screen opens.
 *
 * In memory only, per page load: nothing is stored and nothing is decided about rights or data.
 */
const fresh = new Set<string>();

/** Remember a project this page load has created. */
export function markFreshProject(projectId: string): void {
  if (projectId) fresh.add(projectId.toLowerCase());
}

/** Was this project created in this page load? */
export function isFreshProject(projectId: string | undefined): boolean {
  return Boolean(projectId) && fresh.has((projectId as string).toLowerCase());
}

/** For tests: forget every project. */
export const resetFreshProjects = (): void => fresh.clear();
