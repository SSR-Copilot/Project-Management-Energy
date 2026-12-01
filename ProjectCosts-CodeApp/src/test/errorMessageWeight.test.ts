/**
 * UT-ERRWEIGHT — the error messages that the canvas draws REGULAR are not drawn bold (bug 15434, audit of 1 Dec 2026,
 * `ProjectDocs/app-docs/ERROR-MESSAGE-WEIGHT-AUDIT-2026-12-01.md`).
 *
 * `canvas.css` draws every Fluent `Field` validation message 600 (`.fui-Field .fui-Field__validationMessage`, 0,2,0). A screen that
 * wants regular needs a rule at least as strong (a descendant rule, `& .fui-Field .fui-Field__validationMessage`) and that rule has to
 * be INSIDE the element that holds the field: a `FormPanel` drawer renders in a portal, outside the page, so a class on the page body
 * never reaches it (it needs `panelClassName`, or a wrapper inside the panel). A single class on the message (`errorClassName`) loses.
 *
 * jsdom cannot compute that cascade, so this reads the sources, as the label gate does: each place must carry the descendant rule, and the
 * panel must be given the class that carries it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(SRC, rel), "utf8");

/** The text of the object literal that follows `key: {` (braces balanced), or "" when the key is absent. */
function styleBlock(source: string, key: string): string {
  const start = source.search(new RegExp(`(^|\\s)${key}:\\s*\\{`, "m"));
  if (start < 0) return "";
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}" && --depth === 0) return source.slice(open, i + 1);
  }
  return "";
}

/** A descendant rule that sets the validation message to regular (400 or the regular token). */
const REGULAR_MESSAGE =
  /"& \.fui-Field \.fui-Field__validationMessage":\s*\{[^}]*fontWeight:\s*(400|tokens\.fontWeightRegular)\b/;

describe("UT-ERRWEIGHT: error messages the canvas draws regular", () => {
  it("UT-ERRWEIGHT-001 General Data: both side panels carry the regular-message class (they render outside the page body)", () => {
    const src = read("features/pm/general-data/Screen.tsx");
    expect(styleBlock(src, "panelMessages")).toMatch(REGULAR_MESSAGE);
    // The shareholding panel and the cluster-change panel: the two `FormPanel`s.
    expect(src.match(/<FormPanel\b/g)?.length).toBe(2);
    expect(src.match(/panelClassName=\{s\.panelMessages\}/g)?.length).toBe(2);
  });

  it("UT-ERRWEIGHT-002 Checklist: the change-cluster panel's comment block holds a rule that beats the single-class errorClassName", () => {
    const src = read("features/pm/checklist/Screen.tsx");
    expect(styleBlock(src, "commentBlock")).toMatch(REGULAR_MESSAGE);
    // The comment error is still given its size class, and that class is a single class (it cannot carry the weight by itself).
    expect(src).toMatch(/errorClassName=\{s\.commentErrorSmall\}/);
  });

  it("UT-ERRWEIGHT-003 Admin Default Checklists: the task editor's form body holds the regular rule for its Description error", () => {
    const src = read("features/admin/admin-default-checklists/TaskEditorDrawer.tsx");
    expect(styleBlock(src, "body")).toMatch(REGULAR_MESSAGE);
    expect(src).toMatch(/className=\{mergeClasses\(styles\.body, requiredMark\.root\)\}/);
  });

  it("UT-ERRWEIGHT-004 Admin Gates Approvals: the panel body holds the regular rule for the two dropdowns and the four pickers", () => {
    const src = read("features/admin/admin-gates-approvals/ApprovalsPanel.tsx");
    expect(styleBlock(src, "body")).toMatch(REGULAR_MESSAGE);
    expect(src).toMatch(/className=\{mergeClasses\(styles\.body, requiredMark\.root\)\}/);
  });

  it("UT-ERRWEIGHT-005 Admin Cost: only the DEVEX drawer is regular; the contract / period drawer keeps its semibold errors", () => {
    const styles = read("features/admin/admin-cost/drawerStyles.ts");
    expect(styleBlock(styles, "devexMessages")).toMatch(REGULAR_MESSAGE);
    expect(styleBlock(styles, "error")).toMatch(/fontWeight:\s*tokens\.fontWeightSemibold/);
    expect(read("features/admin/admin-cost/DevexCostDrawer.tsx")).toMatch(/mergeClasses\(styles\.form, styles\.devexMessages\)/);
    expect(read("features/admin/admin-cost/ContractPeriodDrawer.tsx")).not.toMatch(/devexMessages/);
  });

  it("UT-ERRWEIGHT-006 Add Costs from Table: the validation heading is not bold, and its text is unchanged", () => {
    const src = read("features/cost/add-costs-from-table/Screen.tsx");
    expect(src).not.toMatch(/<strong>[^<]*validation error/);
    expect(src).toContain("`${errors.length} validation error(s):`");
  });
});
