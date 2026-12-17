/**
 * The cluster movement process — `cmp_Project_States` (the stepper) and the action row under it
 * (`con_Checklist_DisplayProject_Body_Content_Buttons`), split out of `Screen.tsx` (PO screenshot
 * parity, 20 Oct 2026, D29).
 *
 * Presentation only: every value arrives through props, already decided by `rules.ts` in the
 * screen. Nothing here fetches, writes or branches on data beyond picking a style for a value the
 * screen passed in.
 *
 * Colours are `gblAppColors.ApprovalClusterStates` (`App.pa.yaml`), built from the PM app's
 * `gblAppTheme.palette` with the 8-digit hex alphas: NotStarted `Grayscale20` + "90",
 * InProgress `Success` + "60", Completed `Success`, Rejected `Warning` + "20", RequestCanceled
 * `Warning` + "10", Inactive `Warning`.
 */
import { memo, type ReactElement } from "react";
import { Button, Tooltip, makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import {
  ArrowClockwiseRegular, ArrowLeftRegular, CheckmarkFilled, CheckmarkRegular, ClockAlarmRegular, DismissRegular, FlashRegular,
  InfoFilled, InfoRegular, LockClosedRegular, bundleIcon, MailRegular, PeopleRegular, SubtractCircleFilled, SubtractCircleRegular,
} from "@fluentui/react-icons";
import { palette } from "@/theme/tokens";
import { probeRender } from "@/platform/renderProbe";
import { ARIA, UI, stepCardDescription, type TerminalKind } from "./rules";

/** Outline at rest, filled on hover (Fluent's bundled-icon pair). */
const InfoBundle = bundleIcon(InfoFilled, InfoRegular);

/* ─────────────────────────────────────────────────────────────── colours */

/** `gblAppColors.ApprovalClusterStates.*` — the 8-digit hex alphas, transcribed. */
const STATE_FILL = {
  notStarted: "rgba(227, 227, 227, 0.565)",
  inProgress: "rgba(60, 152, 86, 0.376)",
  completed: palette.Success,
  rejected: "rgba(238, 148, 12, 0.125)",
  canceled: "rgba(238, 148, 12, 0.063)",
  inactive: palette.Warning,
} as const;
/** `cmp_CheckList_Project_States.LineColor` = `ColorValue("#6C6C6C50")`. */
const LINE_COLOR = "rgba(108, 108, 108, 0.31)";
/** `gblAppColors.Label.Color` = `palette.black`. */
const LABEL_COLOR = palette.black;
/** The PM app's `palette.Grayscale40` is #FFFFFF (`ButtonSelectedBg`); the Cost palette's is #FAFAFA. */
const PM_GRAYSCALE40 = palette.white;

const edges = (color: string) => ({
  borderTopWidth: "1px", borderRightWidth: "1px", borderBottomWidth: "1px", borderLeftWidth: "1px",
  borderTopStyle: "solid" as const, borderRightStyle: "solid" as const, borderBottomStyle: "solid" as const, borderLeftStyle: "solid" as const,
  borderTopColor: color, borderRightColor: color, borderBottomColor: color, borderLeftColor: color,
});
const radius = (r: string) => ({ borderTopLeftRadius: r, borderTopRightRadius: r, borderBottomLeftRadius: r, borderBottomRightRadius: r });

const useStyles = makeStyles({
  // `cmp_CheckList_Project_States`: 104 high, `Parent.Width - 8`. `con_Project_States` is
  // `Parent.Width - 32` when the refresh button shows; `btn_Refresh` is 24 x 24 at X = W - 29, Y = 12.
  // Canvas pair (3 Nov 2026): the refresh sits on its own row at the top right and the steps run
  // the full width under it.
  wrap: { display: "flex", flexDirection: "column", alignItems: "stretch", width: "calc(100% - 8px)", flex: "none", boxSizing: "border-box" },
  stepper: {
    // 104 high; it grows instead of clipping when a narrow card wraps its title to a third line.
    display: "flex", alignItems: "stretch", flex: "1 1 auto", minWidth: 0, minHeight: "104px", boxSizing: "border-box",
    paddingTop: "7px", paddingBottom: "5px", overflowX: "auto",
  },
  // With no clusters (New Project mode) the canvas keeps 40 px more under the lock (canvas pair, 3 Nov 2026).
  stepperEmpty: { minHeight: "144px" },
  // `but_Project_States_CheckList_Refresh`: `Icon: ="ArrowReset"`, IconOnly, 24 high. The canvas draws it as a plain blue
  // glyph with no box (27 Oct 2026: it was a boxed `ArrowSync`, the developers-only `btn_Refresh` icon).
  refresh: {
    // `order: -1`: drawn above the steps although it follows them in the markup.
    order: -1, flex: "none", alignSelf: "flex-end", marginTop: "8px", marginBottom: "11px", marginRight: "8px", minWidth: "24px", width: "24px", height: "24px", paddingLeft: 0, paddingRight: 0,
    color: palette.themePrimary, fontSize: "20px",
  },
  // `con_State_Card`: radius 2; selected = Fill ButtonSelectedBg, a 1 px `gblAppColors.BorderColor`
  // (Grayscale30) border and `DropShadow.Light`.
  card: {
    display: "flex", flexDirection: "column", alignItems: "stretch", justifyContent: "flex-start",
    position: "relative", flex: "1 1 0", minWidth: "120px", overflowX: "visible", overflowY: "visible", paddingTop: 0, paddingBottom: "4px", paddingLeft: 0, paddingRight: 0,
    ...edges("transparent"), ...radius("2px"), fontWeight: tokens.fontWeightRegular, backgroundColor: "transparent",
    ":hover": { backgroundColor: "transparent" },
    // No focus square after a click; the selected card's grey border and shadow are the only mark.
    "::after": { display: "none" },
    "&:focus:not(:focus-visible):not([data-fui-focus-visible])": { outlineStyle: "none" },
    // CU-8 (17 Nov 2026): a KEYBOARD focus keeps a visible ring (it was removed for both).
    "&:focus-visible, &[data-fui-focus-visible]": {
      outlineStyle: "solid", outlineWidth: "2px", outlineColor: palette.themePrimary, outlineOffset: "-2px",
    },
  },
  cardSelected: {
    backgroundColor: PM_GRAYSCALE40, ...edges(palette.Grayscale30), boxShadow: tokens.shadow4,
    ":hover": { backgroundColor: PM_GRAYSCALE40 },
    // The grey border and the shadow stay on keyboard focus; the themePrimary ring of `card` shows on top of them.
    "&[data-fui-focus-visible], &:focus-visible": { ...edges(palette.Grayscale30), boxShadow: tokens.shadow4 },
  },
  cardSkipped: { opacity: 0.55 },
  // `con_State_Card_Button` (the top half): rec_First (10 x 2) · but_State (24 high, radius 4) ·
  // rec_Last (10 x 2) · the gate (32) and its 10 px line.
  track: { display: "flex", alignItems: "center", height: "36px", flex: "none" },
  line: { flex: "0 0 10px", height: "2px", backgroundColor: LINE_COLOR },
  // Over the card's 1-px transparent border, so two cards' lines meet with no white gap.
  lineStart: { marginLeft: "-1px", flexBasis: "11px" },
  lineEnd: { marginRight: "-1px", flexBasis: "11px" },
  lineHidden: { visibility: "hidden" },
  bar: {
    display: "flex", alignItems: "center", justifyContent: "center", flex: "1 1 auto", minWidth: 0,
    height: "24px", color: "#ffffff", ...radius("4px"), backgroundColor: STATE_FILL.notStarted,
    // The canvas ✓ is a large 18-px glyph (pair of 3 Nov 2026), drawn bold (PO, 3 Nov 2026):
    // the Filled glyph plus a thin outline of its own colour.
    // Always white — clicking the card (a Fluent Button) must not recolour it to the bar's green.
    "& svg": { fontSize: "18px", width: "18px", height: "18px", color: "#ffffff !important" },
    "& svg path": { fill: "#ffffff !important", stroke: "#ffffff !important", strokeWidth: "0.75px", strokeLinejoin: "round" },
  },
  // `circ_State_Card_Gate_Approval` (30, the state fill) under `but_State_Card_Gate_Approval`
  // (32, IconOnly): Transparent once Completed, so the filled circle shows; Secondary otherwise —
  // a white rounded box over it.
  gate: {
    display: "flex", alignItems: "center", justifyContent: "center", flex: "0 0 30px", width: "30px", height: "30px",
    boxSizing: "border-box",
    // The modern IconOnly `but_State_Card_Gate_Approval` draws its glyph at 20 px (27 Oct 2026: it was 16 px, a small faint icon).
    fontSize: "20px",
  },
  gatePassed: { ...radius("50%"), backgroundColor: STATE_FILL.completed, color: STATE_FILL.notStarted },
  // `but_State_Card_Gate_Approval` is 32 wide (the 30 px circle behind it is hidden by its white fill).
  gatePending: {
    ...radius("4px"), ...edges(tokens.colorNeutralStroke1), backgroundColor: palette.white, color: LABEL_COLOR,
    flex: "0 0 32px", width: "32px", height: "32px",
  },
  gateInProgress: { color: STATE_FILL.inProgress },
  // `con_State_Card_Data`: the title (Bold, ExtraSmall 9 pt, RGBA(50, 49, 48, 1)) over the state.
  // Under the bar only (the gate's 42 px excluded), as `lbl_State_Card_Data_Title` is; the name
  // breaks at ": " only while that is under 200 px wide (`If(Self.Width < 200, …)`).
  title: {
    display: "flex", flexDirection: "column", alignItems: "center", paddingLeft: "10px", paddingRight: "10px",
    containerType: "inline-size", marginTop: "-2px",
    fontSize: "12px", fontWeight: tokens.fontWeightBold, color: "rgb(50, 49, 48)", lineHeight: "16px",
    // `lbl_State_Card_Data_Title` is 2/3 of a fixed 60 px block and `lbl_State_Card_Data_SubTitle` sits at a fixed Y
    // under it, so the state text is on one line across the cards whether the name takes one line or two.
    minHeight: "32px",
  },
  titleGate: { paddingRight: "52px" },
  stateGate: { paddingRight: "43px" },
  titleSplit: { display: "flex", flexDirection: "column", alignItems: "center", "@container (min-width: 200px)": { display: "none" } },
  titleWhole: { display: "none", whiteSpace: "nowrap", "@container (min-width: 200px)": { display: "block" } },
  // 34 px under the title's first line (canvas pairs, 3 Nov 2026).
  state: { marginTop: "3px", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "4px", fontSize: "12px", minHeight: "16px", color: LABEL_COLOR },
  // `btn_clockAlarm_Icon`: 32 wide at `X: =con_State_Card_Gate.X`, `Y: =40` (under the gate), `RGBA(125, 125, 125)`, outline.
  // The gate sits 10 px (its line) from the card's right edge and is 30 / 32 wide, so a 32 wide clock starts at its left edge.
  // Bug 15632: it takes the pointer (it had `pointerEvents: "none"`), so the hover reaches the Pending tooltip; a click on it still
  // bubbles to the card, which selects the cluster as before.
  clock: {
    position: "absolute", top: "40px", right: "8px", width: "32px", height: "32px", display: "flex",
    alignItems: "center", justifyContent: "center", color: "rgb(125, 125, 125)", fontSize: "20px",
  },
  preLine: { whiteSpace: "pre-line" },

  // `con_Checklist_DisplayProject_Body_Content_Buttons`: horizontal, LayoutGap 10, 86 high,
  // PaddingLeft 12, PaddingTop 8, `LayoutOverflowX: Scroll`. Every button is 32 high.
  actions: {
    display: "flex", alignItems: "flex-start", gap: "10px", minHeight: "86px", flex: "none", boxSizing: "border-box",
    paddingLeft: "12px", paddingTop: "3px", overflowX: "auto",
  },
  // PowerCAT `Icon` ActionButtons. Outlined = FillColor white, BorderColor / FontColor / IconColor
  // themePrimary; primary (NextCluster) = FillColor themePrimary, FontColor white.
  action: {
    height: "32px", flexShrink: 0, whiteSpace: "nowrap", fontWeight: tokens.fontWeightRegular, ...radius("2px"),
    paddingLeft: "7px", paddingRight: "10px",
  },
  outlined: {
    backgroundColor: palette.white, color: palette.themePrimary, ...edges(palette.themePrimary),
    "& .fui-Button__icon": { color: palette.themePrimary },
    // `HoverFillColor: =hoverButton`, `HoverFontColor: =themePrimary`.
    ":hover": { backgroundColor: palette.hoverButton, color: palette.themePrimary, ...edges(palette.themePrimary) },
  },
  /** The terminal button of the project's own terminal state: FillColor themePrimary, white text. */
  outlinedActive: {
    backgroundColor: palette.themePrimary, color: palette.white,
    "& .fui-Button__icon": { color: palette.white },
  },
  // Abandon / Inactivate while disabled (the page locked): no box, a dark-grey caption, the icon still
  // blue; enabled they are the outlined buttons (canvas pairs, 3 Nov 2026).
  plain: {
    backgroundColor: "transparent", color: "rgb(50, 49, 48)", ...edges("transparent"),
    "& .fui-Button__icon": { color: palette.themePrimary },
    // Hover, press, focus and disabled (the page locks, or a write runs, after a click) look the same.
    ...Object.fromEntries([":hover", ":hover:active", ":active", ":focus", ":disabled", ":disabled:hover", ":disabled:hover:active"]
      .flatMap((state) => [
        [`&${state}`, { backgroundColor: "transparent", color: "rgb(50, 49, 48)", ...edges("transparent") }],
        [`&${state} .fui-Button__icon`, { color: palette.themePrimary }],
      ])),
  },
  primary: {
    backgroundColor: palette.themePrimary, color: palette.white, ...edges(palette.themePrimary),
    // `HoverFillColor: =hoverButton`, `HoverFontColor` / `HoverIconColor: =themePrimary` (Y:1868-1870);
    // canvas pair of 3 Nov 2026: pale blue fill, blue caption and bolt, no dark outline.
    ...Object.fromEntries([":hover", ":hover:active"].flatMap((state) => [
      [`&${state}`, { backgroundColor: palette.hoverButton, color: palette.themePrimary, ...edges(palette.hoverButton) }],
      [`&${state} .fui-Button__icon`, { color: palette.themePrimary }],
    ])),
    "&:focus-visible, &[data-fui-focus-visible]": { outlineStyle: "none", ...edges(palette.themePrimary) },
  },
  // Disabled, the canvas draws the next-cluster button without a box: grey caption and icon (pair of 3 Nov 2026).
  nextWrap: { display: "inline-flex", flexShrink: 0 },
  primaryDisabled: {
    "&:disabled, &:disabled:hover, &:disabled:hover:active, &:disabled:focus": {
      backgroundColor: "transparent", color: "rgb(96, 94, 92)", ...edges("transparent"), cursor: "default", outlineStyle: "none",
      // The hover goes to the wrapper, which carries the tooltip.
      pointerEvents: "none",
    },
    "&:disabled .fui-Button__icon, &:disabled:hover .fui-Button__icon": { color: "rgb(96, 94, 92)" },
    "::after": { display: "none" },
  },
  // The transcribed widths: CancelApproval 250, Return 220, Next 260, Abandon 120, Inactive 200
  // (100 while it reads "Activate").
  // `FontSize: =16` on CancelApproval, Return_1 and NextCluster (Abandoned and Inactive set none, so they keep the default).
  text16: { fontSize: "16px" },
  w250: { minWidth: "250px" },
  w220: { minWidth: "220px" },
  w260: { minWidth: "257px" },
  w120: { minWidth: "120px" },
  w200: { minWidth: "200px" },
  w100: { minWidth: "100px" },
  // `con_…_Buttons_Info`: 120 x 32; the 24 px InfoButton then "Info" in Warning, ExtraExtraSmall (8 pt).
  info: { display: "inline-flex", alignItems: "center", width: "120px", height: "32px", flexShrink: 0, color: palette.Warning, fontSize: "10.67px" },
  // Canvas pair (3 Nov 2026): no focus square; on hover the outline glyph becomes a filled grey one.
  infoButton: {
    color: palette.Warning,
    "::after": { display: "none" },
    "&:focus-visible, &[data-fui-focus-visible]": { outlineStyle: "none", ...edges("transparent") },
    ":hover .fui-Icon-filled, :hover:active .fui-Icon-filled": { display: "inline", color: "rgb(96, 94, 92)" },
    ":hover .fui-Icon-regular, :hover:active .fui-Icon-regular": { display: "none" },
  },
  // Bug 15435: the gate's persona list, one line per `Char(13)` as the canvas tooltip draws it.
  gateTip: { whiteSpace: "pre-line", fontSize: "12px", lineHeight: "16px", maxWidth: "360px", overflowWrap: "anywhere" },
  infoIcon: { color: palette.Warning },
  // The tooltip: a white card, the message in Warning orange at 12 px, no arrow.
  infoTip: {
    backgroundColor: palette.white, color: palette.Warning, fontSize: "12px", lineHeight: "18px",
    paddingTop: "10px", paddingBottom: "10px", paddingLeft: "12px", paddingRight: "12px", maxWidth: "280px",
    boxShadow: tokens.shadow8,
  },
});

/* ─────────────────────────────────────────────────────────────── stepper */

/** The card's state as `stepStateLabel` gives it; blank is Not Started. */
type StateLabel = string;

const BAR_FILL: Record<string, keyof typeof STATE_FILL> = {
  "In Progress": "inProgress", Completed: "completed", Rejected: "rejected", Canceled: "canceled",
  Abandoned: "inactive", "Inactive/ On-hold": "inactive",
};

export interface ProjectStateStep {
  id: string;
  name: string;
  /** `lbl_State_Card_Data_Title.Text` — `stepDescriptionLines`. */
  lines: string[];
  /** `lbl_State_Card_Data_SubTitle.Text` — `stepStateLabel`. */
  stateLabel: StateLabel;
  selected: boolean;
  skipped: boolean;
  /** `con_State_Card_Gate` — null when hidden (`stepGateVisible`). */
  gate: {
    icon: "Mail" | "People";
    /** `circ_State_Card_Gate_Approval.Fill` reads the card's raw state progress (no first-card default). */
    progressLabel: StateLabel;
    tooltip: string | null;
  } | null;
  /** `btn_clockAlarm_Icon.Visible` — `stepClockVisible`. */
  clock: boolean;
  /**
   * Bug 15632: `circ_State_Card_Gate_Approval_ToolTip_1.Tooltip` — the "Pending: …" hover text of the clock (`Char(13)` line
   * breaks), decided by `pendingApprovalTooltip`; null shows no tooltip (an Only Notifications gate).
   */
  clockTooltip: string | null;
}

export interface ProjectStatesProps {
  steps: ProjectStateStep[];
  onSelect: (id: string) => void;
  /** CU-11: the cards cannot be pressed while a write runs (the selection would move under it). */
  selectDisabled?: boolean;
  /**
   * The refresh button at the top right (`but_Project_States_CheckList_Refresh`'s action); null
   * hides it (its canvas container is Wind / PV only).
   */
  refresh: { onClick: () => void; disabled: boolean } | null;
}

/** The `Char(13)` tooltips, one line per piece. */
const lines = (text: string | null): string => (text ?? "").replace(/\r/g, "\n");

/**
 * Memoized (FE-P1-03, D162): the Screen passes memoized `steps`, a stable `onSelect` and a memoized `refresh`, so a
 * keystroke in a Check List panel does not re-render the stepper (UT-CHK-FE-001).
 */
export const ProjectStates = memo(function ProjectStates({ steps, onSelect, selectDisabled = false, refresh }: ProjectStatesProps) {
  probeRender("ProjectStates");
  const s = useStyles();
  return (
    <div className={s.wrap}>
      {/*
        * CU-16: the refresh button comes FIRST in the markup, as it does on screen (it was drawn above the steps with
        * `order: -1` although it followed them, so keyboard order and visual order disagreed).
        * The canvas shows `cmp_Project_States.btn_Refresh` (ArrowSync, 24 x 24) here, to developers
        * only (`RefreshButtonVisibility`, not ported, D29). The visible refresh of this app is
        * `but_Project_States_CheckList_Refresh` (canvas Width 0), shown in that place.
        */}
      {refresh ? (
        <Tooltip content={UI.refresh} relationship="description" withArrow>
          <Button appearance="transparent" size="small" className={s.refresh} icon={<ArrowClockwiseRegular />}
            aria-label="RefreshProjectStates" data-testid="but_Project_States_CheckList_Refresh"
            disabled={refresh.disabled} onClick={refresh.onClick} />
        </Tooltip>
      ) : null}
      {/* CU-2: one description per card, outside the stepper so its children stay the cards. */}
      <div hidden>
        {steps.map((step) => (
          <span key={step.id} id={`cmp_CheckList_Project_States-desc-${step.id}`}>{stepCardDescription(step.stateLabel, step.gate?.tooltip ?? null, step.clockTooltip)}</span>
        ))}
      </div>
      <div className={mergeClasses(s.stepper, steps.length === 0 && s.stepperEmpty)} data-testid="cmp_CheckList_Project_States">
        {steps.map((step, index) => {
          const fill = BAR_FILL[step.stateLabel];
          const gateFill = step.gate ? BAR_FILL[step.gate.progressLabel] : undefined;
          const passed = gateFill === "completed";
          return (
            <Button
              key={step.id}
              appearance="transparent"
              className={mergeClasses(s.card, step.selected && s.cardSelected, step.skipped && s.cardSkipped)}
              aria-label={step.name}
              aria-describedby={`cmp_CheckList_Project_States-desc-${step.id}`}
              data-testid={`cmp_CheckList_Project_States-${step.id}`}
              aria-pressed={step.selected}
              // Bug 15435: `title=""` — the card has no tooltip of its own in the canvas (`con_State_Card` is a
              // GroupContainer); the cluster name shows only over the bar (`but_State.Tooltip`) and the state text
              // over its label (`lbl_State_Card_Data_SubTitle.Tooltip = Self.Text`). Around the gate icon (its
              // border, the lines) no tooltip shows.
              title=""
              disabled={selectDisabled}
              onClick={() => onSelect(step.id)}
            >
              <span className={s.track}>
                <span className={mergeClasses(s.line, s.lineStart, index === 0 && s.lineHidden)} />
                <span className={s.bar} title={step.name} style={fill ? { backgroundColor: STATE_FILL[fill] } : undefined}>
                  {step.stateLabel === "Completed" ? <CheckmarkFilled aria-hidden /> : null}
                </span>
                <span className={mergeClasses(s.line, !step.gate && s.lineEnd, index === steps.length - 1 && s.lineHidden)} />
                {step.gate ? (
                  <>
                    {/* Bug 15435 (DIVERGENCE): the canvas shows `but_State_Card_Gate_Approval.Tooltip` however the mouse
                        arrives. A native `title` here lost to the card's own `title` when the mouse came in from the top
                        (the browser keeps the card's tooltip), so the gate uses a Fluent Tooltip, which opens on the
                        icon's own hover. The card itself carries no name tooltip (see `title=""` on the card). */}
                    <Tooltip
                      content={{ children: lines(step.gate.tooltip), className: s.gateTip }}
                      relationship="description"
                      positioning="below-start"
                      visible={step.gate.tooltip ? undefined : false}
                    >
                      <span
                        title=""
                        data-testid={`cmp_CheckList_Project_States-gate-${step.id}`}
                        className={mergeClasses(s.gate, s.preLine, passed ? s.gatePassed : s.gatePending, gateFill === "inProgress" && s.gateInProgress)}
                      >
                        {step.gate.icon === "Mail" ? <MailRegular aria-hidden /> : <PeopleRegular aria-hidden />}
                      </span>
                    </Tooltip>
                    <span className={mergeClasses(s.line, s.lineEnd)} />
                  </>
                ) : null}
              </span>
              <span className={mergeClasses(s.title, step.gate !== null && s.titleGate)}>
                <span className={s.titleSplit}>{step.lines.map((l) => <span key={l}>{l}</span>)}</span>
                <span className={s.titleWhole}>{step.lines.join(": ")}</span>
              </span>
              <span className={mergeClasses(s.state, step.gate !== null && s.stateGate)}>
                <span title={step.stateLabel || undefined}>{step.stateLabel}</span>
              </span>
              {step.clock ? (
                // Bug 15632: the canvas puts `circ_State_Card_Gate_Approval_ToolTip_1` (a transparent circle with this Tooltip)
                // over `btn_clockAlarm_Icon`; here the icon itself is the hover target, like the gate icon beside it. The same
                // text is already in the card's hidden description (`stepCardDescription`), so the tooltip adds no second copy.
                <Tooltip
                  content={{ children: lines(step.clockTooltip), className: s.gateTip }}
                  relationship="inaccessible"
                  positioning="below-start"
                  visible={step.clockTooltip ? undefined : false}
                >
                  <span className={s.clock} data-testid={`cmp_CheckList_Project_States-clock-${step.id}`}>
                    <ClockAlarmRegular aria-hidden />
                  </span>
                </Tooltip>
              ) : null}
            </Button>
          );
        })}
      </div>
    </div>
  );
});

/* ─────────────────────────────────────────────────────────────── actions */

export interface TerminalAction {
  kind: TerminalKind;
  label: string;
  /** The project already sits in this terminal state (the button reads "Activate"). */
  active: boolean;
  disabled: boolean;
  onClick: () => void;
}

export interface ClusterActionsProps {
  /** `pcf_…_Buttons_CancelApproval` — null when hidden; runs the cancellation flow (D81, before that disabled under D29). */
  cancelApproval: { disabled: boolean; onClick: () => void } | null;
  reset: { caption: string; disabled: boolean; onClick: () => void } | null;
  next: {
    caption: string;
    tooltip: string;
    icon: "TriggerApproval" | "CheckMark";
    disabled: boolean;
    onClick: () => void;
  } | null;
  /** `con_…_Buttons_Info` — its InfoButton content, or null when hidden. */
  info: string | null;
  terminals: TerminalAction[];
}

export function ClusterActions({ cancelApproval, reset, next, info, terminals }: ClusterActionsProps) {
  const s = useStyles();
  // `pcf_…_Buttons_Abandoned.IconName: If(<project abandoned>, "Blocked2Solid", "Blocked2")` (Y:2110-2115): the filled
  // circle once it reads "Activate", the outlined one while it reads "Abandon". `pcf_…_Buttons_Inactive` is always "Lock".
  const terminalIcon = (t: TerminalAction): ReactElement =>
    t.kind === "abandon" ? (t.active ? <SubtractCircleFilled /> : <SubtractCircleRegular />) : <LockClosedRegular />;
  return (
    <div className={s.actions}>
      {cancelApproval ? (
        <Button appearance="secondary" className={mergeClasses(s.action, s.outlined, s.text16, s.w250)} icon={<DismissRegular />}
          disabled={cancelApproval.disabled} title={UI.cancelApprovalRequestTooltip} aria-label={UI.cancelApprovalRequest}
          data-testid="pcf_CheckList_RightPanel_ChangeCluster_Form_Buttons_CancelApproval" onClick={cancelApproval.onClick}>
          {UI.cancelApprovalRequest}
        </Button>
      ) : null}
      {reset ? (
        <Button appearance="secondary" className={mergeClasses(s.action, s.outlined, s.text16, s.w220)} icon={<ArrowLeftRegular />}
          disabled={reset.disabled} aria-label={ARIA.returnToPrevious}
          data-testid="pcf_CheckList_RightPanel_ChangeCluster_Form_Buttons_Return_1" onClick={reset.onClick}>
          {reset.caption}
        </Button>
      ) : null}
      {next ? (
        // `pcf_…_Buttons_NextCluster.Tooltip` is the PowerCAT button's native hover text (the canvas shows the browser
        // tooltip under the cursor, user screenshot 25 Nov 2026), as the Cancel Approval button's `title` here. It sits on
        // the wrapper AND the button: the wrapper still shows it while the button is disabled (a disabled button gets no
        // hover events; `primaryDisabled` passes them through), the button shows it at once when enabled. The Fluent
        // Tooltip that wrapped the button did not show in the player (user, 25 Nov 2026).
        <span className={s.nextWrap} title={next.tooltip} data-testid="pcf_Checklist_DisplayProject_Body_Content_Buttons_NextCluster-wrap">
          <Button appearance="primary" className={mergeClasses(s.action, s.text16, next.disabled ? s.primaryDisabled : s.primary, s.w260)}
            disabled={next.disabled} aria-label={ARIA.nextCluster} title={next.tooltip}
            // `IconName`: "TriggerApproval" (a lightning bolt) for an active gate, "CheckMark" otherwise.
            icon={next.icon === "TriggerApproval" ? <FlashRegular /> : <CheckmarkRegular />}
            data-testid="pcf_Checklist_DisplayProject_Body_Content_Buttons_NextCluster" onClick={next.onClick}>
            {next.caption}
          </Button>
        </span>
      ) : null}
      {info !== null ? (
        <span className={s.info} data-testid="con_Checklist_DisplayProject_Body_Content_Buttons_Info">
          <Tooltip content={{ children: info, className: s.infoTip }} relationship="label" positioning="above-start">
            <Button appearance="transparent" size="small" className={s.infoButton} icon={<InfoBundle className={s.infoIcon} />}
              aria-label={info} data-testid="but_Checklist_DisplayProject_Body_Content_Buttons_Info" />
          </Tooltip>
          <span>{UI.info}</span>
        </span>
      ) : null}
      {terminals.map((t) => (
        <Button key={t.kind} appearance="secondary"
          aria-label={t.kind === "abandon" ? ARIA.abandon : ARIA.inactive}
          data-testid={t.kind === "abandon" ? ARIA.abandon : ARIA.inactive}
          className={mergeClasses(s.action, s.outlined, t.kind === "abandon" ? s.w120 : t.active ? s.w100 : s.w200, t.active && s.outlinedActive, t.disabled && s.plain)}
          aria-pressed={t.active} icon={terminalIcon(t)} disabled={t.disabled} onClick={t.onClick}>
          {t.label}
        </Button>
      ))}
    </div>
  );
}
