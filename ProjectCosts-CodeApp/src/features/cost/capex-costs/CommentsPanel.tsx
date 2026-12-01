/**
 * DEVEX/CAPEX comments panel - stage 2.4.
 *
 * Replaces the flat string-list panel with the canvas' actual model: threaded, typed
 * (General / payment-date), resolvable, sortable, with a client-side identity for unsaved
 * drafts because a new comment has no Dataverse id until it is saved.
 *
 * The layout is transcribed from the canvas Power Fx itself —
 * `ProjectDocs/Existing Solution/PCF Git Repo Clones/DevexCapexSummaryPCF/Powerapps code/CapexScreenCode.txt`,
 * `con_Capex_Comments_Right_Panel` at `:8014` through the Save button at `:10056` — with the
 * screenshots in `ProjectDocs/Existing Solution/UI Screenshots/Cost App - Comment Panel contract Row - *.png`
 * used only to confirm it. Every control below carries the line number it came from.
 *
 * The shape: a 600 px drawer (`:8041`), a blue 48 px header `Comments : {name}` cut at 45
 * characters (`:8073`), the `{Category} / {Account}` line cut at 50 (`:8147`), a grey
 * `RGBA(243,243,243)` filter block holding `Sort by` + `Pin general comments to top` +
 * `Show resolved comments` (`:8176-8246`), then `gal_Capex_Comments` (`:8276`) — read cards
 * (`:9407`), edit cards (`:8907`), an indented reply gallery (`:8358`) and the `Add Comment`
 * placeholder row pinned last (`:8808`) — with Save / Cancel in a 50 px footer (`:9894`).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Button, Checkbox, Dropdown, Field, Option, Text, Textarea, makeStyles, mergeClasses, tokens,
} from "@fluentui/react-components";
import {
  AddRegular, ArrowReplyRegular, ArrowUndoRegular, CheckmarkCircleRegular, DeleteRegular,
  EditRegular, InfoRegular,
} from "@fluentui/react-icons";
import { FormPanel, LoadingOverlay, PanelButtons, WriteStatus } from "@/components";
import { space } from "@/theme/tokens";
import { useSession } from "@/app/SessionContext";
import { useCurrentUser } from "@/app/useCurrentUser";
import { CAPEX_OPT } from "@/data/capexOptFlags";
import { mapLimitFirstFailure } from "@/data/concurrency";
import { writeCommandsDisabled } from "@/domain/writeGuard";
import { useCapexComments, useCommentWrites } from "../costing/useCostBook";
import { useCostWriteInFlight, useWriteFailureReport } from "../costing/useCostWriteFlight";
import type { Payment } from "../costing/model";
import {
  COMMENTS_SAVING, COMMENT_MAX_LENGTH, COMMENT_TYPE, MONTH_NAMES, PAYMENT_DATE_NOT_ALLOWED, canSaveComments,
  commentBreadcrumb, commentEditable, commentHeading, commentsSaveFailed, commentMonthOptions, commentPanelTitle,
  commentThreads, commentTypeLabel, commentTypeValue, commentYearOptions,
  paymentDateCommentsAllowed, paymentDateComplete,
  reopenThread, resolveThread, sortComments, truncateComment,
  canEditOrDeleteComment, canResetComment,
  type CapexComment, type CommentThread, type CommentViewer,
} from "./comments";

interface Working extends CapexComment { isNew: boolean }

const isTemp = (id: string) => id.startsWith("draft-");

/** CA-15: how many comment deletes of one Save run at once (the panel's own delete gate in `data/capexWrites.ts` is 4 too). */
const COMMENT_DELETE_LIMIT = 4;

/** One month of this contract that a payment-date comment can be attached to. */
interface CostOption { id: string; year: number; month: number }

const useStyles = makeStyles({
  breadcrumb: {
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
  },
  /*
   * `Container10` — `CapexScreenCode.txt:8176-8188`: the filter block is `RGBA(243, 243, 243, 1)`
   * with square corners, holding `Sort by` (`Text2`, size 14, `RGBA(89,89,89)`, at X 15 / Y 5),
   * `modernDropdown1` (Width 232, `:8215`) and the two checkboxes below it (`:8218-8246`).
   */
  filters: {
    display: "flex", flexDirection: "column", rowGap: space.m,
    marginTop: space.m, marginBottom: space.l,
    paddingTop: space.s, paddingRight: space.m, paddingBottom: space.m, paddingLeft: "15px",
    backgroundColor: "#f3f3f3",
  },
  /* `modernDropdown1.Width = 232` (`:8215`). */
  sortBy: { width: "232px", minWidth: 0 },
  checkboxes: {
    display: "grid", gridTemplateColumns: "240px 215px", columnGap: space.m, minWidth: 0,
  },
  threads: { display: "flex", flexDirection: "column", rowGap: space.l },
  /* `rec_Capec_Comment_Seprator` — a 1 px `RGBA(231, 231, 231, 1)` rule (`:8345-8356`). */
  thread: {
    display: "flex", flexDirection: "column", rowGap: space.m,
    paddingBottom: space.l,
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: "#e7e7e7",
  },
  /*
   * `gal_Capex_Replies` sits at `X: =30` with `Width: =Parent.Width-60` (`:8427-8428`) inside a
   * parent whose own read card starts at X 2, and both label stacks carry `PaddingLeft: =12` —
   * so a reply's text is indented 28 px from its root's.
   */
  reply: { marginLeft: "28px" },
  headRow: {
    display: "flex", alignItems: "center", justifyContent: "space-between",
    columnGap: space.s, minWidth: 0,
  },
  /* `lbl_Read_Header` / `lbl_Read_Header_Reply`: `RGBA(89,89,89,1)`, Lighter, `Size: =14`. */
  headLabel: {
    color: "#595959", fontSize: tokens.fontSizeBase300,
    overflowX: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
  },
  actions: { display: "flex", alignItems: "center", flexShrink: 0 },
  /* The icons are all `fill='#006EB9'` — `gblAppTheme.palette.themePrimary`. */
  actionButton: { color: tokens.colorBrandForeground1, minWidth: "28px" },
  readCard: { display: "flex", flexDirection: "column", rowGap: space.m },
  readValue: { display: "flex", flexDirection: "column", rowGap: space.xxs },
  /*
   * `lbl_Read_Type_Title` / `lbl_Read_Comment_Title` and their reply twins: `RGBA(89,89,89,1)`,
   * `FontWeight.Lighter`, `Size: =14` — the SAME 14 px as the value below them, not a small
   * caption. Rendering them at 12 px made every card visibly shorter than the canvas'.
   */
  readLabel: { color: "#595959", fontSize: tokens.fontSizeBase300 },
  /* `lbl_Read_Type_Value` / `lbl_Read_Comment_Value`: `RGBA(0,0,0,1)`, Semibold, `Size: =14`. */
  readText: {
    color: "#000000", fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    overflowWrap: "break-word", whiteSpace: "pre-wrap",
  },
  /*
   * `con_Comment_Draft_Edit` (`:8910-8919`) / `con_Reply_Comment_Draft_Edit` (`:8664-8672`):
   * `BorderColor: =RGBA(125, 125, 125, 1)`, `BorderStyle: =BorderStyle.Dotted`, and a Radius of 8
   * on all four corners. DOTTED, not solid — it is what tells the user at a glance which cards are
   * unsaved. (The canvas' 0.5 px renders as nothing in a browser, so 1 px.)
   */
  card: {
    display: "flex", flexDirection: "column", rowGap: space.m,
    paddingTop: space.m, paddingRight: space.m, paddingBottom: space.m, paddingLeft: space.m,
    borderTopWidth: "1px",
    borderRightWidth: "1px",
    borderBottomWidth: "1px",
    borderLeftWidth: "1px",
    borderTopStyle: "dotted",
    borderRightStyle: "dotted",
    borderBottomStyle: "dotted",
    borderLeftStyle: "dotted",
    borderTopColor: "#7d7d7d",
    borderRightColor: "#7d7d7d",
    borderBottomColor: "#7d7d7d",
    borderLeftColor: "#7d7d7d",
    borderRadius: "8px",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  /*
   * Type alone, or Type + Year + Month on one row for a payment-date comment.
   *
   * FIXED widths, not fractions: the canvas lays these out by hand at
   * `drp_Draft_Edit_Type_Value.Width = 250` (`CapexScreenCode.txt:9011`),
   * `drp_Draft_Edit_Year_Value.Width = 100` (`:9118`) and `drp_Draft_Edit_Month_Value.Width = 100`
   * (`:9258`), spaced 22 px apart (`X: =…+Width+10+12`). So the Type dropdown is 250 px whether or
   * not the date fields are showing — stretching it to the full width when the comment is General,
   * which is what fractional columns did, is visibly not the canvas card.
   */
  /*
   * Fluent's Dropdown carries `min-width: 160px`. A 100 px grid column cannot hold it, so the
   * Year and Month boxes pushed past the card, overlapped each other and gave the whole panel a
   * horizontal scrollbar — the "distorted" comments panel. The floor has to be lifted for the
   * hand-laid canvas widths above to mean anything.
   */
  /*
   * `alignItems: start`, not the grid default `stretch`: each Fluent `Field` is itself a grid of
   * `auto` rows. A taller Year cell (it once carried a "Required" message, CA-14) made stretch
   * grow Type and Month to that height, so their dropdowns sat lower than Year's. Kept as a guard.
   */
  typeRow: {
    display: "grid", columnGap: "22px", minWidth: 0, alignItems: "start",
    "& .fui-Dropdown": { minWidth: "unset", width: "100%" },
  },
  typeOnly: { gridTemplateColumns: "250px" },
  typeWithDate: { gridTemplateColumns: "250px 100px 100px" },
  /*
   * `con_Draft_Edit_Comment_Warning` — `CapexScreenCode.txt:9362-9406`. A 40 px strip filled
   * `RGBA(225, 236, 244, 1)` with an information icon and one line of 10 pt text, shown on an
   * equal-distributed contract only.
   */
  warning: {
    display: "flex", alignItems: "center", columnGap: space.s,
    minHeight: "40px",
    paddingTop: space.xs, paddingRight: space.m, paddingBottom: space.xs, paddingLeft: space.m,
    backgroundColor: "#e1ecf4",
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase200,
  },
  /*
   * `txt_Read_Comment_Resolved_Tag` — `CapexScreenCode.txt:9769-9794`: a centred pill, fill
   * `RGBA(231, 231, 231, 1)`, 2 px `RGBA(106, 122, 127, 1)` border, fully rounded, 85 x 22,
   * semibold. It replaces the four action icons, it is not a caption next to them.
   */
  resolvedPill: {
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    width: "85px", height: "22px", flexShrink: 0,
    marginRight: space.xs,
    backgroundColor: "#e7e7e7",
    borderRadius: "20px",
    borderTopWidth: "2px", borderRightWidth: "2px",
    borderBottomWidth: "2px", borderLeftWidth: "2px",
    borderTopStyle: "solid", borderRightStyle: "solid",
    borderBottomStyle: "solid", borderLeftStyle: "solid",
    borderTopColor: "#6a7a7f", borderRightColor: "#6a7a7f",
    borderBottomColor: "#6a7a7f", borderLeftColor: "#6a7a7f",
    fontSize: tokens.fontSizeBase200, fontWeight: tokens.fontWeightSemibold,
  },
  counterRow: {
    display: "flex", alignItems: "baseline", justifyContent: "space-between",
    columnGap: space.s, marginBottom: space.xxs,
  },
  /* `lbl_Draft_Edit_Comment_Length`: `Align.Right`, `RGBA(89,89,89,1)`, Lighter, `Size: =14`. */
  counter: { color: "#595959", fontSize: tokens.fontSizeBase300 },
  /*
   * `txt_Draft_Edit_Comment_Value.Width = Parent.Width - 40` — the box spans the card, under the
   * whole Type/Year/Month row. Fluent sizes a Textarea to its own content, which left it about a
   * third of the card wide (see `Cost App - Comment Panel contract Row - Comment to payment
   * date.png` for the width it should be).
   */
  commentBox: { width: "100%", maxWidth: "100%" },
  addRow: { marginTop: space.l, display: "flex" },
  addButton: { color: tokens.colorBrandForeground1, paddingLeft: 0 },
});

export interface CommentsPanelProps {
  open: boolean;
  contractId: string | null;
  contractDescription: string;
  breadcrumb: string;
  payments: readonly Payment[];
  distribution: "equal" | "individual";
  onDismiss: () => void;
  /**
   * Told when the whole commit starts and ends, so the screen can refuse to reopen the panel (and
   * its other write commands) mid-save — D58 decision 2b. Called directly from `commit`, not from
   * an effect, so it still reaches the screen if this panel unmounts while the save runs.
   */
  onSavingChange?: (saving: boolean) => void;
  /** Render the panel's own "Saving comments..." line (default). Off when the host shows it. */
  writeStatus?: boolean;
  /**
   * CA-15 / CA-18 — shows a failed commit on the HOST screen's error banner (CAPEX passes its
   * `actionError` setter). The panel itself is already closed when the writes run. Without it, or
   * once the host has unmounted, the failure becomes the app-wide error toast.
   */
  onSaveError?: (text: string) => void;
  /**
   * Called when a commit starts, before any write. CAPEX clears its error banner here, so a
   * failure shown through `onSaveError` does not outlive a later, successful commit.
   */
  onSaveStart?: () => void;
}

export function CommentsPanel(props: CommentsPanelProps) {
  const {
    open, contractId, contractDescription, breadcrumb, payments, distribution, onDismiss,
    onSavingChange, writeStatus = true, onSaveError, onSaveStart,
  } = props;
  const styles = useStyles();
  const { session, projectId } = useSession();
  /**
   * Who is looking, for the canvas author gate (D90): Edit and Delete are enabled for the comment's author only, and
   * Reset for the author or the resolver (`:9761-9766`, `:9818-9823`, `:10023`). An unknown identity gates nothing.
   */
  const viewer: CommentViewer = { systemUserId: useCurrentUser().data?.systemUserId, entraObjectId: session?.entraObjectId };
  const query = useCapexComments(contractId ? [contractId] : []);
  const writes = useCommentWrites();
  /** CA-15 — a Cost write of this project still running, from any screen or an earlier visit. */
  const writeInFlight = useCostWriteInFlight(projectId);
  /**
   * CA-15 / CA-18 — the comments Save closes the panel BEFORE it writes, so a failure has no panel
   * left to show it in (before CA-15 it was shown nowhere at all): it goes to the host's banner
   * (`onSaveError`) while the screen is mounted, else to the error toast.
   */
  const reportFailure = useWriteFailureReport("DEVEX/CAPEX comments");

  const [working, setWorking] = useState<Working[]>([]);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [editingIds, setEditingIds] = useState<Set<string>>(new Set());
  /**
   * Comments changed WITHOUT opening an editor — resolve and reopen.
   *
   * The canvas enables Save on `_hasModifiedRecords`, i.e. any `colCapexComments` row with
   * `IsModified = true`, which resolving sets (`CapexScreenCode.txt:9950`). Deriving the draft
   * list from `editingIds` alone meant resolving a thread changed nothing Save could see, so
   * Save stayed disabled and the resolve was silently discarded on dismiss.
   */
  const [touchedIds, setTouchedIds] = useState<Set<string>>(new Set());
  /**
   * `SelectedYear` — the canvas keeps the year OUTSIDE the cost lookup.
   *
   * `colCapexComments` carries `SelectedYear`, `SelectedMonth` and `RelatedCost` as three separate
   * fields (`CapexScreenCode.txt:7482-7484`): picking a year sets `SelectedYear` and blanks
   * `SelectedMonth` (`:9107-9115`), and only picking a MONTH resolves the CAPEX Cost row and sets
   * `RelatedCost` (`:9229-9252`). A year on its own therefore cannot be represented by `costId`,
   * which is why it lives here instead of being read back off the chosen cost.
   */
  const [yearById, setYearById] = useState<Record<string, number>>({});
  const [pinGeneral, setPinGeneral] = useState(true);
  const [showResolved, setShowResolved] = useState(false);
  const [order, setOrder] = useState<"oldest" | "newest">("oldest");
  /**
   * One flag for the WHOLE commit, not `mutation.isPending`.
   *
   * `commit` awaits a sequence of independent mutations (every delete, then every root, then
   * every reply). `useMutation().isPending` goes false between each pair, so driving the
   * overlay off it made the "Saving comments..." card blink once per row instead of standing
   * still for the save — which is the loader the client reports as wrong.
   */
  const [saving, setSaving] = useState(false);
  /** D58 decision 2b — Save, Add Comment and every card action, while loading or saving. */
  const writesDisabled = writeCommandsDisabled({
    loading: query.isLoading, writePending: saving, writeInFlight,
  });

  /**
   * Seed the editable copy ONCE per opening.
   *
   * Keying the effect on `query.data` alone re-seeded on every background refetch — react-query
   * hands back a new array identity — which threw away whatever the user had typed since.
   */
  const seededFor = useRef<string | null>(null);
  useEffect(() => {
    if (!open) { seededFor.current = null; return; }
    if (!query.data || seededFor.current === contractId) return;
    seededFor.current = contractId;
    setWorking(query.data.map((c) => ({ ...c, isNew: false })));
    setDeletedIds([]);
    setEditingIds(new Set());
    setTouchedIds(new Set());
    setYearById({});
  }, [open, contractId, query.data]);

  const threads = useMemo(
    () => sortComments(commentThreads(working), { pinGeneral, order, showResolved }),
    [working, pinGeneral, order, showResolved],
  );

  const originalById = useMemo(
    () => new Map((query.data ?? []).map((c) => [c.id, c])),
    [query.data],
  );

  /*
   * A payment-date comment links to the CAPEX COST row for that month (`vsb_CapexCost`), which
   * is where its year and month come from — the comment itself has neither column. So the
   * Year/Month dropdowns have to resolve to a real `vsb_capexcostid`, and only months that
   * actually have a cost row can be offered. A payment with no `id` has not been saved yet and
   * has nothing to point at.
   */
  const costOptions = useMemo<CostOption[]>(
    () => payments
      .filter((p) => p.id)
      .map((p) => ({ id: p.id as string, year: p.year, month: p.month }))
      .sort((a, b) => a.year - b.year || a.month - b.month),
    [payments],
  );
  const costById = useMemo(
    () => new Map(costOptions.map((c) => [c.id, c])),
    [costOptions],
  );
  /*
   * The canvas freezes the whole Type dropdown on an equal-distributed contract
   * (`drp_Draft_Edit_Type_Value.DisplayMode`, `CapexScreenCode.txt:8978-8983`) and explains why
   * with `con_Draft_Edit_Comment_Warning` (`:9362-9406`).
   */
  const equalDistribution = !paymentDateCommentsAllowed({ distribution });
  // Offering "Comments to payment date" with nothing to attach it to is how a comment ends up
  // with a null `vsb_CapexCost` and no dot forever (`paymentDateComplete`). The canvas has no
  // such check — it offers the type and then shows an empty Year list — so this is the one
  // deliberate addition to the dropdown.
  const canPaymentDate = !equalDistribution && costOptions.length > 0;

  const patch = (id: string, fields: Partial<Working>) =>
    setWorking((w) => w.map((c) => (c.id === id ? { ...c, ...fields } : c)));

  const addComment = () => {
    if (!contractId || !session) return;
    const id = `draft-${crypto.randomUUID()}`;
    setWorking((w) => [...w, {
      id, text: "", contractId, costId: null, parentId: null, rootId: null,
      commentType: COMMENT_TYPE.general, resolved: false, resolvedById: null,
      createdOn: new Date().toISOString(), createdByName: session.fullName ?? "",
      isNew: true,
    }]);
    setEditingIds((s) => new Set(s).add(id));
  };

  const addReply = (root: CommentThread) => {
    if (!contractId || !session) return;
    const id = `draft-${crypto.randomUUID()}`;
    setWorking((w) => [...w, {
      id, text: "", contractId, costId: root.root.costId, parentId: root.root.id,
      rootId: root.root.id, commentType: root.root.commentType, resolved: false,
      resolvedById: null, createdOn: new Date().toISOString(),
      createdByName: session.fullName ?? "", isNew: true,
    }]);
    setEditingIds((s) => new Set(s).add(id));
  };

  const startEdit = (id: string) => setEditingIds((s) => new Set(s).add(id));

  /**
   * Deleting a root takes its replies with it — `img_Read_Comment_Delete.OnSelect`,
   * `CapexScreenCode.txt:9533-9557`: stage `Filter(colCapexComments, id = ThisItem.id Or
   * ParentCommentID = GUID(ThisItem.id))` into `colDeletedComments`, then `RemoveIf` the children
   * and `Remove` the parent locally.
   *
   * REPLIES FIRST in the staged order. The canvas stages them in collection order and hopes; a
   * root deleted before its replies leaves `vsb_parentcomment` pointing at a row that is gone,
   * which is a 400 under a restricted relationship and a silent orphan under a referential one.
   * Children first is correct under either.
   */
  const deleteWorking = (id: string) => {
    const isRoot = working.some((c) => c.id === id && c.parentId === null);
    const ids = isRoot
      ? [...working.filter((c) => c.parentId === id).map((c) => c.id), id]
      : [id];
    setWorking((w) => w.filter((c) => !ids.includes(c.id)));
    setDeletedIds((d) => [...d, ...ids.filter((x) => !isTemp(x))]);
    const forget = (s: Set<string>) => {
      const next = new Set(s); ids.forEach((x) => next.delete(x)); return next;
    };
    setEditingIds(forget);
    setTouchedIds(forget);
  };

  /** Resolving a root resolves its replies, so every one of them becomes savable. */
  const markTouched = (rootId: string) =>
    setTouchedIds((s) => {
      const next = new Set(s);
      for (const c of working) if (c.id === rootId || c.parentId === rootId) next.add(c.id);
      return next;
    });

  /**
   * Resolving CLOSES any editor on the thread.
   *
   * `img_Read_Comment_Check.OnSelect` patches `{Resolved: Yes, IsModified: true, Resolver: …,
   * IsEdit: false, IsNew: false}` (`CapexScreenCode.txt:9683-9689`) — the last two matter, because
   * a resolved row's card is read-only and leaving an editor open on it strands a card the canvas
   * would have closed.
   */
  const closeEditors = (rootId: string) =>
    setEditingIds((s) => {
      const next = new Set(s);
      for (const c of working) if (c.id === rootId || c.parentId === rootId) next.delete(c.id);
      return next;
    });

  const resolve = (rootId: string) => {
    setWorking((w) => resolveThread(w, rootId, session?.entraObjectId ?? "") as Working[]);
    markTouched(rootId);
    closeEditors(rootId);
  };
  const reopen = (rootId: string) => {
    setWorking((w) => reopenThread(w, rootId) as Working[]);
    markTouched(rootId);
  };

  /**
   * Switching type BLANKS the date, as the canvas does.
   *
   * `drp_Draft_Edit_Type_Value.OnChange` patches `{IsGeneralComment: …, IsModified: true,
   * SelectedMonth: Blank(), SelectedYear: Blank(), IsRoot: true}`
   * (`CapexScreenCode.txt:8995-9009`). Auto-selecting the contract's first cost row instead —
   * which is what this did — silently bound the comment to a month the user never picked and
   * never saw. Now the Year/Month fields open empty, with no "Required" text (CA-32), and Save
   * reads the comment text only, as the canvas does (D90).
   */
  const changeType = (id: string, commentType: number) => {
    patch(id, { commentType, costId: null });
    setYearById((y) => { const next = { ...y }; delete next[id]; return next; });
  };

  /** Picking a year blanks the month — `:9107-9115`, `{SelectedYear: …, SelectedMonth: Blank()}`. */
  const changeYear = (id: string, year: number) => {
    setYearById((y) => ({ ...y, [id]: year }));
    patch(id, { costId: null });
  };

  const selectedYearOf = (c: Working): number | null =>
    yearById[c.id] ?? (c.costId ? costById.get(c.costId)?.year ?? null : null);

  const drafts = [...new Set([...editingIds, ...touchedIds])].map((id) => {
    const c = working.find((x) => x.id === id);
    const original = originalById.get(id);
    return {
      id, text: c?.text ?? "",
      isDirty: c ? c.text !== (original?.text ?? "") : false,
      isModified: c && original
        ? c.resolved !== original.resolved || c.commentType !== original.commentType
          || c.costId !== original.costId
        : Boolean(c?.isNew),
      // Replies inherit their root's type but never its cost editor, so only roots can be
      // incomplete here.
      missingPaymentDate: Boolean(c && c.parentId === null && !paymentDateComplete(c)),
      // `(ThisItem.IsNew Or ThisItem.IsEdit)` — only a card with its editor open can be invalid
      // (`tgl_Root_IsInvalid`, `:9885`). A row that was merely resolved must not deadlock Save.
      isOpen: editingIds.has(id),
    };
  });
  const valid = canSaveComments(drafts, deletedIds);

  /**
   * CA-33: re-reads the comment threads (the panel's and the grid's category query) and resolves when they have landed. A failed
   * re-read is never thrown: the grid's own query shows its error state, and the save's outcome has already been reported.
   */
  const refreshGrid = async (): Promise<void> => {
    try { await writes.invalidate(); } catch { /* shown by the grid's own query (rule 19) */ }
  };

  const commit = async () => {
    if (!contractId || saving) return;
    /*
     * THE PANEL CLOSES FIRST, THEN THE SPINNER APPEARS — the same order every other save on
     * this app follows (`CapexScreenCode.txt:17413`, `OpexCostScreenCode.txt:8695`), and the
     * one the client's reference screenshot names outright: "Panel Closes and Spinner is shown".
     * Dismissing after the writes drew the saving spinner on top of the panel it was saving,
     * which on a thread with several changed comments is the whole visible duration of the save.
     *
     * Since D58 the "spinner" is the non-blocking `WriteStatus` line; the order is unchanged
     * (decision 7a).
     */
    setSaving(true);
    onSaveStart?.();
    onSavingChange?.(true);
    onDismiss();
    try {
      // CA-15 (`COMMENT_DELETES_OVERLAP`): the deletes touch disjoint rows, so they run together, 4 at a time, before any create or
      // edit (roots in `createdOn` order and replies after their parent's real id stay strictly sequential below). `mapLimitFirstFailure`
      // stops STARTING deletes after a refusal and throws the failure of the lowest id in input order, as the loop's first throw
      // did (CA-18: a refused delete stops the remaining writes).
      if (CAPEX_OPT.COMMENT_DELETES_OVERLAP) {
        await mapLimitFirstFailure(deletedIds, (id) => writes.remove.mutateAsync(id), COMMENT_DELETE_LIMIT);
      } else {
        for (const id of deletedIds) await writes.remove.mutateAsync(id);
      }

      const idMap = new Map<string, string>();
      /*
       * SOURCE DEFECT: N-4 — the sequence number is persisted into the row's `Name`
       * (`Name: $"Comment - {SequenceNumber} - {User().FullName}"`, `CapexScreenCode.txt:10012`),
       * and it is assigned client-side by position, oldest root first. Deleting a thread
       * therefore renumbers the survivors and the next save rewrites the stored `Name` of
       * comments nobody edited. Reproduced, not fixed — see `ProjectDocs/app-docs/01-BUGS-FOUND.md` N-4.
       *
       * The ordering IS load-bearing though: `renumberThreads` numbers by `createdOn`, and the
       * panel's `Comment #01` headers come from it. Numbering by array position instead — which
       * is what this did — gave the saved `Name` a different number from the one on screen.
       */
      const roots = working
        .filter((c) => c.parentId === null && !deletedIds.includes(c.id))
        .sort((a, b) => a.createdOn.localeCompare(b.createdOn));
      for (let i = 0; i < roots.length; i += 1) {
        const c = roots[i] as Working;
        const original = originalById.get(c.id);
        const changed = c.isNew || !original
          || c.text !== original.text || c.resolved !== original.resolved
          || c.commentType !== original.commentType || c.costId !== original.costId;
        if (!changed) { idMap.set(c.id, c.id); continue; }
        const realId = await writes.save.mutateAsync({
          id: c.isNew ? undefined : c.id, text: c.text, contractId,
          costId: c.costId ?? undefined, commentType: c.commentType, resolved: c.resolved,
          resolvedById: c.resolvedById ?? undefined, sequenceNumber: i + 1,
          // `User().FullName` — the canvas stamps whoever is SAVING into `Name`, not the author
          // (`:10012`; see `commentName` for the live row that proves the two differ).
          authorFullName: session?.fullName ?? "",
        });
        idMap.set(c.id, realId);
      }
      const replies = working.filter((c) => c.parentId !== null && !deletedIds.includes(c.id));
      for (const c of replies) {
        const original = originalById.get(c.id);
        const changed = c.isNew || !original || c.text !== original.text
          || c.resolved !== original.resolved;
        if (!changed) continue;
        const parentId = idMap.get(c.parentId as string) ?? (c.parentId as string);
        await writes.save.mutateAsync({
          id: c.isNew ? undefined : c.id, text: c.text, contractId,
          costId: c.costId ?? undefined, parentId, rootId: parentId,
          commentType: c.commentType, resolved: c.resolved,
          resolvedById: c.resolvedById ?? undefined,
          // A reply has NO sequence number (`:7435-7439`), and the canvas writes that blank into
          // `Name`: every live reply is called `Comment -  - <name>`. `0` would have written
          // `Comment - 0 - <name>`, which no canvas row has.
          sequenceNumber: null, authorFullName: session?.fullName ?? "",
        });
      }
      // NOTES 4 of the integration spec: re-fetch so the grid's red dots refresh.
      // CA-33: WAITED FOR. The canvas keeps its spinner up through `Select(btn_Capex_Cost_Refresh_Capex_Cost_Code)`
      // (`Capex Costs Screen.pa.yaml:10216-10222`); the status here ended as soon as the re-read STARTED, so the grid still showed
      // a deleted comment's red dot for the length of that read, with nothing on screen saying the screen was not current yet.
      await refreshGrid();
    } catch (e) {
      // CA-15 / CA-18: a refused save or delete (`deleteComment` throws since CA-18) stops the
      // remaining writes. Part of the commit may have landed, so the threads are refetched as on
      // success, and the failure is shown — never swallowed (rule 3).
      reportFailure(commentsSaveFailed(e instanceof Error ? e.message : String(e)), onSaveError);
      await refreshGrid();
    } finally {
      setSaving(false);
      onSavingChange?.(false);
    }
  };

  return (
    <>
      <FormPanel centerClose open={open} width="comments" title={commentPanelTitle(contractDescription)}
        titleTooltip={`Comments : ${contractDescription}`}
        onDismiss={onDismiss}
        footer={<PanelButtons onSave={() => { void commit(); }} onCancel={onDismiss}
          disabled={!valid || writesDisabled}
          saveTestId="btn_Capex_Comment_Save" cancelTestId="btn_Capex_Comment_Cancel" />}>
        <Text className={styles.breadcrumb} title={breadcrumb}>
          {commentBreadcrumb(breadcrumb)}
        </Text>

        <div className={styles.filters}>
          <div className={styles.sortBy}>
            <Field label="Sort by">
              <Dropdown value={order === "oldest" ? "Date added [Oldest]" : "Date added [Newest]"}
                aria-label="Sort by" data-testid="modernDropdown1"
                selectedOptions={[order]}
                onOptionSelect={(_, d) => setOrder(d.optionValue as "oldest" | "newest")}>
                <Option value="oldest">Date added [Oldest]</Option>
                <Option value="newest">Date added [Newest]</Option>
              </Dropdown>
            </Field>
          </div>
          <div className={styles.checkboxes}>
            <Checkbox label="Pin general comments to top" checked={pinGeneral}
              aria-label="Pin general comments to top" value="pin-general"
              data-testid="CheckboxCanvas1"
              onChange={(_, d) => setPinGeneral(Boolean(d.checked))} />
            <Checkbox label="Show resolved comments" checked={showResolved}
              aria-label="Show resolved comments" value="show-resolved"
              data-testid="CheckboxCanvas1_1"
              onChange={(_, d) => setShowResolved(Boolean(d.checked))} />
          </div>
        </div>

        {/*
          * DIVERGENCE (D58): this was an inline "Loading comments..." spinner (app text; the
          * canvas loads `colCapexComments` behind its `cmp_Costs_PopUpLoading`). While the
          * comments load the list is now simply EMPTY — no spinner, no text, and not the previous
          * contract's threads, which `working` still holds until the new rows seed it — and
          * the write controls are greyed by `writeCommandsDisabled`.
          */}
        <div className={styles.threads} aria-busy={query.isLoading || undefined}
          data-testid="capex-comments-list">
          {query.isLoading ? (
            <LoadingOverlay mode="inline" label="Loading comments..." testId="capex-comments-loading" />
          ) : null}
          {(query.isLoading ? [] : threads).map((thread) => (
            <div key={thread.root.id} className={styles.thread}>
              {editingIds.has(thread.root.id) ? (
                <DraftCard comment={working.find((c) => c.id === thread.root.id) as Working}
                  sequenceNumber={thread.sequenceNumber} isRoot
                  canPaymentDate={canPaymentDate} equalDistribution={equalDistribution}
                  costOptions={costOptions}
                  selectedYear={selectedYearOf(
                    working.find((c) => c.id === thread.root.id) as Working)}
                  onChangeText={(t) => patch(thread.root.id, { text: t })}
                  onChangeType={(commentType) => changeType(thread.root.id, commentType)}
                  onChangeYear={(year) => changeYear(thread.root.id, year)}
                  onChangeCost={(costId) => patch(thread.root.id, { costId })}
                  onDelete={() => deleteWorking(thread.root.id)} />
              ) : (
                <ReadCard comment={thread.root} sequenceNumber={thread.sequenceNumber}
                  cost={thread.root.costId ? costById.get(thread.root.costId) : undefined}
                  onEdit={() => startEdit(thread.root.id)}
                  onDelete={() => deleteWorking(thread.root.id)}
                  onResolve={() => resolve(thread.root.id)} onReopen={() => reopen(thread.root.id)}
                  onReply={() => addReply(thread)} disabled={writesDisabled} viewer={viewer} />
              )}
              {thread.replies.map((reply) => (
                <div key={reply.id} className={styles.reply}>
                  {editingIds.has(reply.id) ? (
                    <DraftCard comment={working.find((c) => c.id === reply.id) as Working}
                      sequenceNumber={0} isRoot={false}
                      canPaymentDate={false} equalDistribution={false} costOptions={[]}
                      selectedYear={null}
                      onChangeText={(t) => patch(reply.id, { text: t })}
                      onChangeType={() => {}} onChangeYear={() => {}} onChangeCost={() => {}}
                      onDelete={() => deleteWorking(reply.id)} />
                  ) : (
                    <ReadCard comment={reply} sequenceNumber={null} cost={undefined}
                      onEdit={() => startEdit(reply.id)} onDelete={() => deleteWorking(reply.id)}
                      onResolve={() => {}} onReopen={() => {}} onReply={() => {}}
                      disabled={writesDisabled} viewer={viewer} />
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>

        {/*
          * `con_Comment_Add_Button` / `btn_Add_Comment` — `CapexScreenCode.txt:8808-8906`.
          *
          * In the canvas this is not a free-floating button under the list: it is a REAL ITEM of
          * `gal_Capex_Comments`, a `{IsButton: true}` row appended to `colCapexComments` at load
          * (`:7465-7488`) and re-appended after every add (`:8881-8903`), held at the bottom by
          * tier 1 of the gallery sort — `If(IsButton, 1, 0)` Ascending (`:8309-8315`). It is
          * therefore ALWAYS present: there is no `Visible` that hides it, it survives
          * `Show resolved comments` being off because the placeholder's `Resolved` is `No`
          * (`:7478`), and it renders in the empty state too. Rendering it after the mapped threads
          * puts it in exactly that position, so the gallery-item mechanics are not reproduced —
          * only the placement is. It suppresses its own separator (`:8351-8355`,
          * `Or(IsButton <> true, Not(IsBlank(SequenceNumber)))` is false for the placeholder).
          *
          * The canvas has no empty-state text; an empty contract shows this row and nothing else.
          */}
        <div className={styles.addRow}>
          <Button appearance="transparent" className={styles.addButton} icon={<AddRegular />}
            aria-label="Add Comment" data-testid="btn_Add_Comment"
            onClick={addComment} disabled={!contractId || writesDisabled}>Add Comment</Button>
        </div>
      </FormPanel>
      {/*
        * DIVERGENCE (D58): `cmp_Costs_PopUpLoading` with `locSpinnerInformationText: "Saving
        * comments..."` (`btn_Capex_Comment_Save.OnSelect`, `CapexScreenCode.txt:10141`) was a
        * blocking spinner pop-up. It is now this non-blocking status line, same text, rendered
        * OUTSIDE the drawer — the drawer has already closed (7a) — so it sits in the screen's
        * own flow beside its message area. One panel-level `saving` flag drives it for the whole
        * commit, so it does not blink between mutations. A host that shows the commit on its own
        * line (the CAPEX screen's `capex-write-status`, fed by `onSavingChange`) turns this one
        * off with `writeStatus={false}`, so the text is not announced twice.
        */}
      {writeStatus ? (
        <WriteStatus testId="capex-comments-write-status"
          label={saving ? COMMENTS_SAVING : null} />
      ) : null}
    </>
  );
}

/**
 * One saved comment — `con_Comment_Read_Only`, `CapexScreenCode.txt:9407-9507`.
 *
 * Four stacked labels, all size 14, `App.Theme.Font`, left padding 12:
 *
 *   lbl_Read_Header      `Comment #NN [Full Name - dd.mm.yyyy]` grey RGBA(89,89,89) Lighter (:9437)
 *   lbl_Read_Type_Title  `Type`        same grey, Lighter, +10 px                      (:9451)
 *   lbl_Read_Type_Value  see `commentTypeValue`, black RGBA(0,0,0) Semibold, +2 px     (:9466)
 *   lbl_Read_Comment_Title `Comment`   same grey, Lighter, +10 px                      (:9489)
 *   lbl_Read_Comment_Value `ThisItem.Comment` black Semibold, +2 px                    (:9504)
 *
 * The REPLY card (`con_Reply_Comment_Read_Only`, `:8456-8516`) is the same minus the `Type` pair,
 * with `Reply [Full Name - dd.mm.yyyy]` as its heading (`:8484`) — which is why `Type` is rendered
 * only for a root here.
 */
function ReadCard(props: {
  comment: CapexComment; sequenceNumber: number | null;
  cost: { year: number; month: number } | undefined;
  onEdit: () => void; onDelete: () => void; onResolve: () => void; onReopen: () => void;
  onReply: () => void;
  /** `writeCommandsDisabled` — every action on the card is a write or opens an editor (D58). */
  disabled: boolean;
  /** The signed-in user, for the author / resolver gates (D90). */
  viewer: CommentViewer;
}) {
  const {
    comment, sequenceNumber, cost, onEdit, onDelete, onResolve, onReopen, onReply, disabled, viewer,
  } = props;
  const notAuthor = !canEditOrDeleteComment(comment, viewer);
  const cannotReset = !canResetComment(comment, viewer);
  const styles = useStyles();
  const isReply = sequenceNumber === null;
  const editable = commentEditable({ resolved: comment.resolved });
  return (
    <div className={styles.readCard}>
      <div className={styles.headRow}>
        <Text className={styles.headLabel}>{commentHeading(comment, sequenceNumber)}</Text>
        {editable ? (
          <div className={styles.actions}>
            {!isReply ? (
              <Button appearance="transparent" size="small" className={styles.actionButton} disabled={disabled}
                icon={<ArrowReplyRegular />} onClick={onReply} aria-label="Reply" title="Reply"
                data-testid={`btn_Read_Comment_Reply-${comment.id}`} />
            ) : null}
            {!isReply ? (
              <Button appearance="transparent" size="small" className={styles.actionButton} disabled={disabled}
                icon={<CheckmarkCircleRegular />} onClick={onResolve}
                aria-label="Mark as Resolved" title="Mark as Resolved." data-testid={`btn_Read_Comment_Check-${comment.id}`} />
            ) : null}
            <Button appearance="transparent" size="small" className={styles.actionButton} disabled={disabled || notAuthor}
              icon={<EditRegular />} onClick={onEdit} aria-label="Edit" title="Edit"
              data-testid={`${isReply ? "btn_Read_Comment_Edit_Reply" : "btn_Read_Comment_Edit"}-${comment.id}`} />
            <Button appearance="transparent" size="small" className={styles.actionButton} disabled={disabled || notAuthor}
              icon={<DeleteRegular />} onClick={onDelete} aria-label="Delete" title="Delete"
              data-testid={`${isReply ? "btn_Read_Comment_Delete_Reply" : "btn_Read_Comment_Delete"}-${comment.id}`} />
          </div>
        ) : isReply ? null : (
          /*
           * The `Resolved` pill and `Reset` live in `con_Comment_Read_Only` ONLY — the reply card
           * (`:8456-8516`) has no equivalent of either, so a resolved reply shows its heading and
           * its comment and nothing else. Rendering a pill and a dead Reset button on it, which is
           * what this did, invented a control the canvas has not got.
           */
          <div className={styles.actions}>
            <Text className={styles.resolvedPill}>Resolved</Text>
            <Button appearance="transparent" size="small" className={styles.actionButton} disabled={disabled || cannotReset}
              icon={<ArrowUndoRegular />} onClick={onReopen} aria-label="Reset" title="Reset"
              data-testid={`btn_Read_Comment_Reset-${comment.id}`} />
          </div>
        )}
      </div>
      {!isReply
        ? <ReadValue label="Type" value={commentTypeValue(comment.commentType, cost)} />
        : null}
      <ReadValue label="Comment" value={comment.text} />
    </div>
  );
}

/** The screenshot's read-only pair: a small grey caption over a semibold value. */
function ReadValue({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <div className={styles.readValue}>
      <Text className={styles.readLabel}>{label}</Text>
      <Text className={styles.readText}>{value}</Text>
    </div>
  );
}

/**
 * The edit card — `con_Comment_Draft_Edit` (`CapexScreenCode.txt:8907-8925`) and its reply twin
 * `con_Reply_Comment_Draft_Edit` (`:8660-8675`): a 0.5 px dotted `RGBA(125,125,125,1)` box with
 * 8 px corners, `Visible: Not(IsButton) && (IsNew || IsEdit)`.
 *
 * Contents, in canvas order:
 *   lbl_Draft_Edit_Header      `$"Comment #{Text(SequenceNumber,"00")}"`            (:8939)
 *                              reply: `"Reply to comment"`                          (:8691)
 *   img_Draft_Edit_Delete      the ONLY icon on an open card, top-right             (:9261)
 *   con_Draft_Edit_Comment_Warning  equal-distribution info strip                   (:9362)
 *   lbl/drp Type (250)  lbl/drp Year (100)  lbl/drp Month (100)                     (:8942-9260)
 *   lbl_Draft_Edit_Comment_Title `Comment` + lbl_Draft_Edit_Comment_Length `n / 250`(:9014,:9358)
 *   txt_Draft_Edit_Comment_Value multiline, MaxLength 250, height 60                (:9029)
 *
 * Year and Month are `Visible: And(ThisItem.IsGeneralComment = false)` (`:9066`, `:9117`, `:9134`,
 * `:9254`), and a reply has no Type/Year/Month at all.
 */
function DraftCard(props: {
  comment: Working | undefined; sequenceNumber: number; isRoot: boolean; canPaymentDate: boolean;
  equalDistribution: boolean;
  costOptions: readonly CostOption[]; selectedYear: number | null;
  onChangeText: (text: string) => void; onChangeType: (type: number) => void;
  onChangeYear: (year: number) => void;
  onChangeCost: (costId: string | null) => void; onDelete: () => void;
}) {
  const {
    comment, sequenceNumber, isRoot, canPaymentDate, equalDistribution, costOptions, selectedYear,
    onChangeText, onChangeType, onChangeYear, onChangeCost, onDelete,
  } = props;
  const styles = useStyles();
  if (!comment) return null;
  const { counter } = truncateComment(comment.text);
  const isPaymentDate = comment.commentType === COMMENT_TYPE.paymentDate;
  const selectedCost = costOptions.find((c) => c.id === comment.costId);
  const years = commentYearOptions(costOptions);
  const monthsInYear = commentMonthOptions(costOptions, selectedYear);
  return (
    <div className={styles.card}>
      <div className={styles.headRow}>
        <Text className={styles.headLabel}>
          {isRoot ? `Comment #${String(sequenceNumber).padStart(2, "0")}` : "Reply to comment"}
        </Text>
        <div className={styles.actions}>
          <Button appearance="transparent" size="small" className={styles.actionButton}
            icon={<DeleteRegular />} onClick={onDelete} aria-label="Delete" title="Delete"
            data-testid={`${isRoot ? "btn_Draft_Edit_Delete" : "btn_Draft_Edit_Delete_Reply"}-${comment.id}`} />
        </div>
      </div>
      {isRoot && equalDistribution ? (
        <div className={styles.warning} role="note">
          <InfoRegular />
          <Text>{PAYMENT_DATE_NOT_ALLOWED}</Text>
        </div>
      ) : null}
      {isRoot ? (
        <div className={mergeClasses(
          styles.typeRow, isPaymentDate ? styles.typeWithDate : styles.typeOnly,
        )}>
          <Field label="Type">
            {/*
              * `DisplayMode.View` on an equal-distributed contract (`:8978-8983`) — the canvas
              * freezes the whole control rather than greying one option.
              */}
            <Dropdown value={commentTypeLabel(comment.commentType)}
              aria-label="Type" data-testid={`drp_Draft_Edit_Type_Value-${comment.id}`}
              disabled={equalDistribution}
              selectedOptions={[String(comment.commentType)]}
              onOptionSelect={(_, d) => onChangeType(Number(d.optionValue))}>
              <Option value={String(COMMENT_TYPE.general)}>General Comment</Option>
              <Option value={String(COMMENT_TYPE.paymentDate)} disabled={!canPaymentDate}>
                Comments to payment date
              </Option>
            </Dropdown>
          </Field>
          {isPaymentDate ? (
            <>
              {/*
                * No "Required" text under Year (CA-32). `drp_Draft_Edit_Year_Value` has no validation
                * label in the canvas, and the canvas Save reads blank comment text only
                * (`tgl_Root_IsInvalid`, `:10058-10067`), so an empty Year is not an error.
                */}
              <Field label="Year">
                <Dropdown value={selectedYear === null ? "" : String(selectedYear)}
                  aria-label="Year" data-testid={`drp_Draft_Edit_Year_Value-${comment.id}`}
                  selectedOptions={selectedYear === null ? [] : [String(selectedYear)]}
                  onOptionSelect={(_, d) => onChangeYear(Number(d.optionValue))}>
                  {years.map((y) => <Option key={y} value={String(y)}>{String(y)}</Option>)}
                </Dropdown>
              </Field>
              <Field label="Month">
                <Dropdown aria-label="Month" data-testid={`drp_Draft_Edit_Month_Value-${comment.id}`}
                  value={selectedCost ? MONTH_NAMES[selectedCost.month - 1] ?? "" : ""}
                  selectedOptions={comment.costId ? [comment.costId] : []}
                  disabled={selectedYear === null}
                  onOptionSelect={(_, d) => onChangeCost(d.optionValue ?? null)}>
                  {monthsInYear.map((c) => (
                    <Option key={c.id} value={c.id}>
                      {MONTH_NAMES[c.month - 1] ?? String(c.month)}
                    </Option>
                  ))}
                </Dropdown>
              </Field>
            </>
          ) : null}
        </div>
      ) : null}
      <div>
        {/* The counter sits on the label line, right-aligned — `Comment        9 / 250`. */}
        <div className={styles.counterRow}>
          <Text className={styles.readLabel}>Comment</Text>
          <Text className={styles.counter}>{counter}</Text>
        </div>
        <Textarea className={styles.commentBox} value={comment.text} rows={3} aria-label="Comment"
          data-testid={`${isRoot ? "txt_Draft_Edit_Comment_Value" : "txt_Draft_Edit_Comment_Value_Reply"}-${comment.id}`}
          onChange={(_, d) => onChangeText(d.value)} maxLength={COMMENT_MAX_LENGTH} />
      </div>
    </div>
  );
}
