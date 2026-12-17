/**
 * Bug 15632 (`data/checklist.ts`, `listApprovalResponderMails`): who has answered an approval, for the clock alarm's "Pending" hint.
 * The canvas reads `Filter('Approval Responses', 'Approval Id Index' = FlowApprovalId)` and the responders' primary mail; here that
 * is two server-filtered reads (the SDK has no `$expand`). Ids: UT-CHKLST-RESP-NNN.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const svc = vi.hoisted(() => ({
  responses: vi.fn<(o: unknown) => Promise<unknown>>(),
  users: vi.fn<(o: unknown) => Promise<unknown>>(),
  /** A service no test here reads from: `checklist.ts` imports it, so it must exist. */
  none: { getAll: () => Promise.resolve({ success: true, data: [] }) },
}));
vi.mock("@/generated/services/Msdyn_flow_approvalresponsesService", () => ({ Msdyn_flow_approvalresponsesService: { getAll: (o: unknown) => svc.responses(o) } }));
vi.mock("@/generated/services/SystemusersService", () => ({ SystemusersService: { getAll: (o: unknown) => svc.users(o) } }));
vi.mock("@/generated/services/Vsb_projectsService", () => ({ Vsb_projectsService: svc.none }));
vi.mock("@/generated/services/Vsb_projectstatetrackingsService", () => ({ Vsb_projectstatetrackingsService: svc.none }));
vi.mock("@/generated/services/Vsb_projectchecklistsService", () => ({ Vsb_projectchecklistsService: svc.none }));
vi.mock("@/generated/services/Vsb_projectdefaultchecklistsesService", () => ({ Vsb_projectdefaultchecklistsesService: svc.none }));
vi.mock("@/generated/services/Vsb_projectdefaultapprovalsesService", () => ({ Vsb_projectdefaultapprovalsesService: svc.none }));
vi.mock("@/generated/services/Vsb_projectstatetrackingnotesService", () => ({ Vsb_projectstatetrackingnotesService: svc.none }));
vi.mock("@/generated/services/Vsb_projectchecklisttrackingnotesService", () => ({ Vsb_projectchecklisttrackingnotesService: svc.none }));
vi.mock("./adminGatesApprovals", () => ({
  findScopeCountryTechId: async () => null, getEntraPeople: async () => new Map(), listChecklistApprovals: async () => [], listGateApprovals: async () => [],
}));
vi.mock("./projectStatesRead", () => ({ listProjectStates: async () => [] }));

import { listApprovalResponderMails } from "./checklist";

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const ok = (data: unknown[]) => ({ success: true, data });
type Query = { select?: string[]; filter?: string };
const lastQuery = (m: typeof svc.responses): Query => m.mock.calls.at(-1)![0] as Query;

beforeEach(() => {
  svc.responses.mockReset();
  svc.users.mockReset();
});

describe("Bug 15632: who has answered an approval", () => {
  it("UT-CHKLST-RESP-001 a blank or missing approval id reads nothing", async () => {
    for (const blank of [null, undefined, "", "   "]) expect(await listApprovalResponderMails(blank)).toEqual([]);
    expect(svc.responses).not.toHaveBeenCalled();
    expect(svc.users).not.toHaveBeenCalled();
  });

  it("UT-CHKLST-RESP-002 reads the responses of that approval id (server filter, named columns), then the mails of their owners", async () => {
    svc.responses.mockResolvedValue(ok([
      { msdyn_flow_approvalresponseid: id(1), _ownerid_value: id(11) },
      { msdyn_flow_approvalresponseid: id(2), _ownerid_value: id(12) },
    ]));
    svc.users.mockResolvedValue(ok([
      { systemuserid: id(11), internalemailaddress: "b@vsb.energy" },
      { systemuserid: id(12), internalemailaddress: "c@vsb.energy" },
    ]));
    expect(await listApprovalResponderMails("ap-1")).toEqual(["b@vsb.energy", "c@vsb.energy"]);
    // CONVENTIONS rules 1 and 2: `$select` and a server `$filter`, never a whole table.
    expect(lastQuery(svc.responses)).toMatchObject({
      select: ["msdyn_flow_approvalresponseid", "_ownerid_value"],
      filter: "msdyn_flow_approvalresponseidx_approvalid eq 'ap-1'",
    });
    const users = lastQuery(svc.users);
    expect(users.select).toEqual(["systemuserid", "internalemailaddress"]);
    expect(users.filter).toContain(id(11));
    expect(users.filter).toContain(id(12));
  });

  it("UT-CHKLST-RESP-003 one person who answered twice is looked up once; an approval nobody answered reads no users", async () => {
    svc.responses.mockResolvedValue(ok([
      { msdyn_flow_approvalresponseid: id(1), _ownerid_value: id(11) },
      { msdyn_flow_approvalresponseid: id(2), _ownerid_value: id(11) },
    ]));
    svc.users.mockResolvedValue(ok([{ systemuserid: id(11), internalemailaddress: "b@vsb.energy" }]));
    expect(await listApprovalResponderMails("ap-1")).toEqual(["b@vsb.energy"]);
    expect(svc.users).toHaveBeenCalledTimes(1);
    expect(lastQuery(svc.users).filter!.split(id(11))).toHaveLength(2);

    svc.users.mockClear();
    svc.responses.mockResolvedValue(ok([]));
    expect(await listApprovalResponderMails("ap-2")).toEqual([]);
    expect(svc.users).not.toHaveBeenCalled();
  });

  it("UT-CHKLST-RESP-004 an apostrophe in the id cannot break out of the filter, and a user without a mail adds nothing", async () => {
    svc.responses.mockResolvedValue(ok([{ msdyn_flow_approvalresponseid: id(1), _ownerid_value: id(11) }]));
    svc.users.mockResolvedValue(ok([{ systemuserid: id(11), internalemailaddress: null }]));
    expect(await listApprovalResponderMails("a'b")).toEqual([]);
    expect(lastQuery(svc.responses).filter).toBe("msdyn_flow_approvalresponseidx_approvalid eq 'a''b'");
  });

  it("UT-CHKLST-RESP-005 a refused read is an error, never an empty answer (CONVENTIONS rule 3)", async () => {
    svc.responses.mockResolvedValue({ success: false, error: { message: "403 Forbidden" } });
    await expect(listApprovalResponderMails("ap-1")).rejects.toThrow();
  });
});
