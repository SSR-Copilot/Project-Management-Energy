/**
 * Project Production Screen — composition only (connected 19 Oct 2026, D28).
 *
 * Canvas screen: `Project Production Screen.pa.yaml` (PM app). Every decision lives in `rules.ts`,
 * every query and write in `hooks.ts`.
 *
 * Structure, matching the canvas containers:
 *   command bar    `pcf_ProjectRevenues_Content_ContractCommandBar_1` (in the header slot)
 *   page lock      `con_Milestones_Page_LockMessage_2`
 *   summary form   `txt_Production_DisplayProject_Body_Form_*` — the project's STORED roll-up
 *   record list    `gal_Production_Items` — one collapsible card per `Energy Yields` row
 *   right panel    `con_AddEditWTG_ProjectProd` / `con_AddEditPV_ProjectProd` as ONE panel
 *                  parameterised by technology, with the Seasonality and Negative Prices columns
 *   dialogs        `cmp_Delete_ProjectProd`, `cmp_ActivateDeactivate_ProjectProd`,
 *                  `con_Main_PopUp_Common_Generators_PreventTotalCapacity_Information_1`,
 *                  `cmp_PopUp_LoadingSpinner_Production` (`WriteFeedback`)
 */
import { memo, useMemo, useState } from "react";
import {
  Button,
  Input, MessageBar, MessageBarBody, Switch, Text, Tooltip,
  makeStyles, mergeClasses, tokens,
} from "@fluentui/react-components";
import {
  ArrowClockwiseRegular, InfoRegular, LockClosedRegular,
  RadioButtonFilled, RadioButtonRegular,
} from "@fluentui/react-icons";
import {
  Choices, type Command, CommandBar, ConfirmDialog, EmptyState, FormPanel, InformationPopUp, LoadingOverlay,
  FIELD_APPEARANCE, NumericField, PanelButtons, ReadOnlyField, TextField, UnsavedChangesGuard, WriteFeedback,
  useFieldControlClass, useStandardValueClass, useStableCallback,
  ExpandChevron,
} from "@/components";
import { useSession } from "@/app/SessionContext";
import { probeRender } from "@/platform/renderProbe";
import { CHOICE_PRODUCTION } from "@/data/dataverseNames";
import { media, palette, space } from "@/theme/tokens";
import {
  ACCESSIBLE_LABEL, COMMAND_BAR_LABEL, COMMAND_ICON, DELETE_DIALOG, MAX_LENGTH, MSG, PAGE_LOCK_TITLE,
  PREVENT_LAST_YIELD_DIALOG, PRODUCTION_COMMAND_KEYS, PRODUCTION_SCREEN_TEXT, SUMMARY_LABELS, UI,
  applyMonthEdit, applyReductionEdit, assessmentLabel, blocksLastYieldRemoval, buildNegativePriceRows,
  buildSeasonalityRows, buildYieldPayload, canSaveYield, changeAllocationMode, changeIrradiation, changeLossesMode,
  changeUncertaintyMode, commandBarState, deriveYieldView, detailValues, fieldModes, fmtPercentTotal,
  formFromRow, negativeRowsForEdit, newYieldForm, onCardHeader, pageLock, panelTitle, productionRowLabel,
  productionStatusLabel, resetNegativePriceRow, seasonalityFromStored, seasonalityTotal, seasonalityTotalError,
  selectedYield, statusDialog, summaryValues, validateCellPercent, yearOf, yieldErrors,
  type AllocationInputMode, type EnergyYieldRow, type LossesInputMode, type NegativePriceRow,
  LEAVE_DIALOG, shouldConfirmLeave,
  type ProductionCommandKey, type SeasonalityRow, type Technology, type UncertaintyInputMode, type YieldFormState,
} from "./rules";
import {
  CAN_EDIT_SELECTED_PROJECT, useEnergyYields, useProductionProject, useProductionWrites, useRevenueAssumptions,
  useStoredNegativePrices, useStoredSeasonality,
} from "./hooks";

/* ────────────────────────────────────────────────────────────────── styles */

// Layout transcribed from `con_Production_DisplayProject_Body_RightContent` and the two
// `con_AddEdit{WTG|PV}_ProjectProd` panels (UI layout pass, 20 Oct 2026). The shell's content
// area scrolls, so the page grows with its content and never clips itself to the viewport.
const useStyles = makeStyles({
  // The command bar row: a thin rule under it on the live screen.
  // The command bar's first icon starts on the left edge of the content under it (PO, 21 Oct 2026); `CommandBar` has no inset of its own. Over "Gross Yield" (the yield grid's 20 px inset).
  commandRow: {
    paddingLeft: "20px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: palette.Grayscale30,
  },
  // The right content: a white vertical autolayout, no padding and no gap.
  page: { display: "flex", flexDirection: "column", flex: "1 0 auto", minWidth: 0, backgroundColor: palette.white },
  /**
   * `con_Milestones_Page_LockMessage_2` (Y:278-400): the FIRST thing in the right content, above the
   * command bar — a horizontal auto-layout, Fill RGBA(89, 89, 89, 1), PaddingLeft 20, LayoutGap 10,
   * items centred; `icon_milestones_lock_2` is a white 20-px `Icon.Lock`.
   */
  lockBanner: {
    display: "flex", alignItems: "center", columnGap: "10px",
    paddingLeft: "20px", backgroundColor: "rgb(89, 89, 89)", color: palette.white,
  },
  /** `con_Milestones_pagelock_section_2`: vertical, Padding 8; the title and bullets are Regular weight, white. */
  lockList: {
    display: "flex", flexDirection: "column", gap: space.xxs, color: palette.white,
    paddingTop: "8px", paddingBottom: "8px", paddingLeft: "8px", paddingRight: "8px",
  },
  // `con_Production_DisplayProject_Body_Form_FirstRow` / `_ThirdRow`: horizontal, wrapping,
  // PaddingTop 20, `Min(Parent.Width, 1200)` wide.
  summaryRow: { display: "flex", flexWrap: "wrap", width: "100%", maxWidth: "1200px", paddingTop: "20px", boxSizing: "border-box" },
  // Each tile: a 300 x 74 ManualLayout; label and input at X = 20, `Parent.Width - 40` wide; the
  // label Semibold, the input right-aligned (`Align.Right`).
  summaryField: {
    flex: "0 0 300px", minHeight: "74px", paddingLeft: "20px", paddingRight: "20px", boxSizing: "border-box",
    "& label": { fontWeight: tokens.fontWeightSemibold },
    "& input": { textAlign: "right" },
  },
  // `gal_Production_Items`: TemplatePadding 0, so the cards touch; each is `Parent.Width - 10` wide.
  // 10 px above the first card, not 20: the canvas card header sits 10 px higher (canvas pair, 17 Nov 2026).
  list: { display: "flex", flexDirection: "column", minWidth: 0, paddingTop: "10px" },
  /** Every record is a raised card on the live screen (DropShadow, 4 px radius) — folded too (canvas pair, 17 Nov 2026). */
  card: {
    width: "calc(100% - 10px)", backgroundColor: palette.white, borderRadius: "4px",
    // Below and to the right only: the canvas card has no line above its header (canvas pair, 17 Nov 2026).
    boxShadow: "0 2px 3px -1px rgba(0, 0, 0, 0.18), 1px 0 2px -1px rgba(0, 0, 0, 0.12)",
  },
  cardOpen: { marginTop: "4px", marginBottom: "8px" },
  // `con_Production_CardHeader`: 42 high, Fill #fdffff, a 1 px Grayscale20 bottom line (`shp_Production_BottomLine`).
  cardHeader: {
    display: "flex", alignItems: "center", height: "42px", backgroundColor: "#fdffff",
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: palette.Grayscale20,
    // `btn_Production_CardHeader_TransparentButton.HoverFill: ColorValue("#E3E3E322")` — the button fills the
    // header, so the whole header takes the faint grey while the pointer is on it.
    ":hover": { backgroundImage: "linear-gradient(#E3E3E322, #E3E3E322)" },
  },
  // `btn_Production_CardHeader_TransparentButton` fills the header; the radio image sits at X = 10
  // (18 px) and the label at X = 36, `gblAppSizes.Font.Medium` (11 pt).
  cardSelect: {
    display: "flex", alignItems: "center", gap: "8px", flexGrow: 1, minWidth: 0, height: "42px",
    justifyContent: "flex-start", paddingLeft: "10px", paddingRight: 0, fontWeight: tokens.fontWeightRegular,
    // The selection radio is the theme blue (Fluent Radio), as on the live screen.
    "& svg": { fontSize: "18px", color: palette.themePrimary },
    // The canvas transparent button never recolours the label or draws a focus box (canvas pair,
    // 17 Nov 2026): Fluent turned the text brand blue on hover / press and boxed the header after a click.
    color: tokens.colorNeutralForeground1,
    ":hover": { color: tokens.colorNeutralForeground1 },
    ":hover:active": { color: tokens.colorNeutralForeground1 },
    ":focus": { outlineStyle: "none" },
    ":focus-visible": { outlineStyle: "none" },
    "&[data-fui-focus-visible]": { outlineStyle: "none", borderTopColor: "transparent", borderRightColor: "transparent", borderBottomColor: "transparent", borderLeftColor: "transparent" },
  },
  cardLabel: {
    flexGrow: 1, minWidth: 0, textAlign: "left", fontSize: "14.67px",
    overflowX: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
  },
  cardLabelSelected: { fontWeight: tokens.fontWeightSemibold },
  // `con_Production_Status` / `con_Production_InternalExternal`: 72 x 24 (`Max(label 72, 50)`), a
  // 1 px border, the label `gblAppSizes.Font.ExtraSmall` (9 pt) Grayscale00, centred. The
  // Internal/External chip is 20 left of the status chip; the status chip ends 10 + 40 from the edge.
  chips: { display: "flex", alignItems: "center", gap: "20px", flexShrink: 0, marginRight: "10px" },
  chip: {
    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
    // Rounded pills on the live screen (`Radius*: 34`); a little wider than the 72 minimum.
    minWidth: "90px", height: "24px", paddingLeft: "12px", paddingRight: "12px", borderRadius: "34px",
    boxSizing: "border-box", fontSize: "12px", color: palette.Grayscale00,
    borderTopWidth: "1px", borderRightWidth: "1px", borderBottomWidth: "1px", borderLeftWidth: "1px",
    borderTopStyle: "solid", borderRightStyle: "solid", borderBottomStyle: "solid", borderLeftStyle: "solid",
    borderTopColor: palette.Grayscale10, borderRightColor: palette.Grayscale10,
    borderBottomColor: palette.Grayscale10, borderLeftColor: palette.Grayscale10,
  },
  // Status: Fill SuccessLight / Grayscale40, border Green / Grayscale10 (`ThisItem.Status = 0`).
  statusChip: { backgroundColor: palette.Grayscale40 },
  statusChipActive: {
    backgroundColor: palette.SuccessLight,
    borderTopColor: palette.Green, borderRightColor: palette.Green, borderBottomColor: palette.Green, borderLeftColor: palette.Green,
  },
  // Assessment: Fill hoverButton / Grayscale20, border Green / Grayscale10 (`= 300`, External).
  assessmentChip: { backgroundColor: palette.Grayscale20 },
  assessmentChipExternal: {
    backgroundColor: palette.hoverButton,
    borderTopColor: palette.Green, borderRightColor: palette.Green, borderBottomColor: palette.Green, borderLeftColor: palette.Green,
  },
  // `ico_Production_CardHeader_Down` / `_Up`: 40 x 30 at the right edge.
  // No focus box after a click: the canvas chevron icon draws none (canvas pair, 17 Nov 2026).
  fold: {
    flex: "0 0 40px", minWidth: "40px", height: "30px",
    ":focus": { outlineStyle: "none" }, ":focus-visible": { outlineStyle: "none" },
    "&[data-fui-focus-visible]": { outlineStyle: "none", borderTopColor: "transparent", borderRightColor: "transparent", borderBottomColor: "transparent", borderLeftColor: "transparent" },
  },
  // `con_ProductionDeatils_VerticalMain` (PaddingLeft 20, PaddingTop 10) holding
  // `con_ProductionDetails_VerticalAdjust`: a wrapping row of four 260-wide vertical columns.
  details: { display: "flex", flexWrap: "wrap", alignItems: "flex-start", paddingLeft: "20px", paddingTop: "10px", paddingBottom: "10px" },
  // `con_ProductionDetails_Vertical1..4`: vertical, LayoutGap 5; label and input `Parent.Width - 20`.
  // On the live screen the four columns share the card width equally.
  detailColumn: { display: "flex", flexDirection: "column", gap: "5px", flex: "1 1 0", minWidth: "200px", paddingRight: "20px", boxSizing: "border-box" },
  // Each label Semibold `gblAppSizes.Font.Medium`; the numeric inputs right-aligned (`Align.Right`).
  detailField: {
    width: "100%",
    "& label": { fontWeight: tokens.fontWeightSemibold, fontSize: "14.67px" },
  },
  alignRight: { "& input": { textAlign: "right" } },
  /*
   * The panel chrome (`con_ProductionData{WTG|PV}_RightPanel`): no body padding — each column carries
   * its own — and the body does not scroll: the fields column and each side gallery scroll on their
   * own (`LayoutOverflowY: Scroll`, canvas screenshot 3 Nov 2026). The 45-high footer has no rule
   * above it, and the ✕ the drawer focuses on open shows no focus box (as the Finance panels).
   */
  panelSkin: {
    "&.canvas-panel .canvas-panel-body": {
      paddingTop: 0, paddingRight: 0, paddingBottom: 0, paddingLeft: 0, display: "flex", overflowY: "hidden",
      [media.belowMd]: { overflowY: "auto" },
    },
    "&.canvas-panel .canvas-panel-footer": { height: "45px", borderTopColor: "transparent" },
    // Every `lbl_ProductionData{PV|WTG}_*` caption is `Weight: Semibold` (Description, Irradiation, Gross
    // Yield, …). canvas.css `.canvas-panel .fui-Field label { font-weight: 400 }` (0,2,1) outranked
    // `.pm-canvas-panel .fui-Field__label`'s 600 (0,2,0), so they showed regular (17 Nov 2026).
    "&.canvas-panel .fui-Field label.fui-Field__label": { fontWeight: tokens.fontWeightSemibold },
    "&.canvas-panel .canvas-panel-header button::after": { display: "none" },
    "&.canvas-panel .canvas-panel-header button:focus, &.canvas-panel .canvas-panel-header button:focus-visible, &.canvas-panel .canvas-panel-header button[data-fui-focus-visible]": {
      outlineStyle: "none", boxShadow: "none", backgroundColor: "transparent",
      borderTopColor: "transparent", borderRightColor: "transparent",
      borderBottomColor: "transparent", borderLeftColor: "transparent",
    },
  },
  // `con_ProductionData{WTG|PV}_RightPanelBodyParent`: horizontal, the fields column, then the
  // Seasonality and Negative Prices columns when their toggles are on: 450, 280 + 360 or 280 + 2 x 360.
  // The side columns always open to the RIGHT of the fields (PO, 21 Oct 2026); they only stack on a
  // phone-sized window.
  columns: {
    display: "flex", alignItems: "stretch", flex: "1 1 auto", minHeight: 0, minWidth: 0,
    [media.belowMd]: { flexDirection: "column", minHeight: "auto" },
  },
  // `con_ProductionData{WTG|PV}_Fields`: vertical, LayoutGap 2, padding 5, scrolls; 450 wide
  // (`gblAppSizes.RightPanel.MinWidth`), 280 once a side column shows. Each container puts caption
  // and box at X 20 (25 from the column edge) and a text input is `Parent.Width/2 + X` wide —
  // 155 of the 270 container, i.e. half the caption width + 30.
  column: {
    display: "flex", flexDirection: "column", gap: "2px", flex: "0 0 450px", maxWidth: "100%", minWidth: 0,
    overflowY: "auto", overflowX: "hidden",
    // 17, not 25: the live canvas puts captions and boxes 8 px further left (PV panel pair, 30 Nov 2026).
    paddingTop: "5px", paddingBottom: "5px", paddingLeft: "17px", paddingRight: "5px", boxSizing: "border-box",
    "& .fui-Input": { width: "calc(50% + 30px)", maxWidth: "100%" },
    // An unselected option caption is grey, the selected one black (canvas radio `FontColor`, same pair).
    "& .canvas-radio-group label:not(:has(input:checked))": { color: tokens.colorNeutralForeground3 },
    // The containers keep their heights; the column scrolls instead of squeezing them together.
    "& > *": { flexShrink: 0 },
    // The radio groups: `rad_…_Assesment` at Y 25 of a 100-high container; the captionless ones at Y 5
    // of 75 (`_Allocation`) or 80 (`_Lossessp50`, `_UncertaintyNet`).
    "& .canvas-radio-group": { paddingBottom: "11px" },
    "& .canvas-radio-group legend + label": { marginTop: "5px" },
    "& .canvas-radio-group:not(:has(legend))": { paddingTop: "5px" },
    "& .canvas-radio-group[data-testid$='_Allocation']": { paddingBottom: "6px" },
    // `con_…_ConsiderSeasonality` / `_ConsiderNegativePrice`: 50 high, the toggle at X 10.
    "& .fui-Switch": { minHeight: "50px", alignItems: "center", marginLeft: "-7px" },
    [media.belowMd]: { overflowY: "visible" },
  },
  columnNarrow: { flex: "0 0 280px" },
  // `con_ProductionData{WTG|PV}_SeasonalityYeildRightPanelBody` / `_NegativePriceRightPanelBody`:
  // 360 wide, padding 5; the 340-wide header, rule and gallery centred in it.
  sideColumn: {
    display: "flex", flexDirection: "column", flex: "0 0 360px", width: "360px", minHeight: 0, boxSizing: "border-box",
    paddingTop: "5px", paddingBottom: "5px", paddingLeft: "10px", paddingRight: "10px",
    [media.belowMd]: { flex: "none" },
  },
  // `con_ProductionWTGSeoasonalityHeader`: 36 high; the title `Size 14.5` Semibold with `PaddingLeft 8`
  // and 300 wide, then the 20-px Reset All icon.
  columnHead: { display: "flex", alignItems: "center", flexShrink: 0, height: "36px" },
  columnTitle: { width: "300px", flexShrink: 0, paddingLeft: "8px", boxSizing: "border-box", fontSize: "14.5px", fontWeight: tokens.fontWeightSemibold, color: "#242424" },
  // `shp_Production{WTG|PV}_Seasonality` / `_NegativePrice`: a 1-px themePrimary rule.
  columnRule: { flexShrink: 0, height: "1px", backgroundColor: "rgb(0, 120, 212)" },
  // `gal_…Details`: fills the column and scrolls; 80-high templates, 5 apart.
  gallery: {
    display: "flex", flexDirection: "column", gap: "5px", flex: "1 1 0", minHeight: 0, overflowY: "auto", overflowX: "hidden",
    [media.belowMd]: { overflowY: "visible", flex: "none" },
  },
  /*
   * One gallery template, 80 high (a ManualLayout): the 100-wide month / year at X 10, the 180-wide
   * Semibold 14 px caption at X 118 (month + 8) over the 160-wide value at X 118, Y 25; the 20-px reset
   * icon at the value's right edge + 8, centred on it; the error 2 under the value.
   */
  cellRow: {
    display: "grid", flexShrink: 0, height: "80px", boxSizing: "border-box",
    gridTemplateColumns: "10px 100px 8px 160px 8px 20px", gridTemplateRows: "20px 5px 32px auto",
  },
  cellCaption: {
    gridColumn: "4", gridRow: "1", width: "180px", whiteSpace: "nowrap", lineHeight: "20px",
    fontSize: "14px", fontWeight: tokens.fontWeightSemibold, color: "#242424",
  },
  cellMonth: { gridColumn: "2", gridRow: "3", minWidth: 0 },
  cellValue: { gridColumn: "4", gridRow: "3", minWidth: 0 },
  cellReset: {
    gridColumn: "6", gridRow: "3", alignSelf: "center", minWidth: "20px", width: "20px", height: "20px",
    paddingTop: 0, paddingRight: 0, paddingBottom: 0, paddingLeft: 0, color: "rgb(0, 120, 212)",
    "& svg": { width: "20px", height: "20px" },
    ":hover": { color: "rgb(16, 110, 190)" },
  },
  cellError: { gridColumn: "4 / 7", gridRow: "4", marginTop: "2px", fontSize: "10px", fontWeight: tokens.fontWeightSemibold, color: palette.Error },
  /**
   * `con_ProductionSeasonality{WTG|PV}_TotalDetails` (Y:4755-4801): 80 high under the gallery; "Total
   * Sum [%]" (`ModernText`, 160 wide) over a read-only `ModernTextInput` (`DisplayMode.View`, 160 wide,
   * 4 px below) at `Parent.Width - 160 - 60`, i.e. 2 right of the Distribution column.
   */
  totalRow: { gridTemplateRows: "20px 4px 32px auto", paddingLeft: "2px" },
  error: { color: palette.Error, fontSize: tokens.fontSizeBase200 },
  /*
   * `InfoButtonCanvas2`: 30 x 30 at `X: =txt_…_Irradation.X + .Width + 10` with no `Y`, so Y 0 of the
   * 70-high container — level with the caption row, not beside the box (25 down). The canvas (i)
   * circle is ~20 px across; Fluent's `InfoRegular` draws its circle at 16/20 of the glyph, so 24 px.
   */
  // 17 px more above Irradiation than the column gap: the canvas leaves ~51 px from "Input Gross Yield"
  // to the Irradiation caption, the code app had ~34 (PV panel pair, 30 Nov 2026; 16 px then, 17 px since
  // Azure bug 15418, 8 Dec 2026, measured in Chromium against the canvas screenshot).
  info: { display: "flex", alignItems: "flex-start", gap: "10px", marginTop: "17px" },
  // Azure bug 15418 (8 Dec 2026): the canvas stacks Description (70) + gap 2 + Allocation (95) + gap 2 before the
  // Irradiation container, so the Description caption sits 169 px above the Irradiation caption; the code app
  // had 165. 3 px of that go above the "Input Irradiation / Input Gross Yield" radios, 1 px (the line above) below.
  allocationRadios: { marginTop: "3px" },
  // As wide as every other box (`calc(50% + 30px)` of the column), the input filling it — it was ~10 px
  // narrower, so the ⓘ sat left of the canvas one (PV panel pair, 30 Nov 2026).
  infoField: { flex: "0 1 calc(50% + 30px)", minWidth: 0, "& .fui-Field .fui-Input": { width: "100%" } },
  infoButton: {
    flexShrink: 0, width: "30px", height: "30px", minWidth: "30px",
    paddingTop: 0, paddingRight: 0, paddingBottom: 0, paddingLeft: 0, color: "#000",
    "& .fui-Button__icon": { fontSize: "24px", width: "24px", height: "24px", color: "#000" },
  },
});

/* ────────────────────────────────────────────────────────────────── helpers */

/** The PM `cmp_PopUp_Confirmation` look, as the Team delete pop-up renders it (see the dialogs below). */
const PM_CONFIRMATION_POPUP = {
  canvasFooter: true, footerDivider: false, darkScrim: true, confirmWidth: 128, classicPopUp: true,
  confirmIcon: "checkmark", cancelIcon: "dismiss",
} as const;

const ASSESSMENT_OPTIONS = ["Internal", "External"] as const;
const ALLOCATION_INPUT_OPTIONS: readonly AllocationInputMode[] = ["Input Irradiation", "Input Gross Yield"];
const LOSSES_OPTIONS: readonly LossesInputMode[] = ["Input losses", "Input Net Yield p50"];
const UNCERTAINTY_OPTIONS: readonly UncertaintyInputMode[] = ["Input Uncertainty", "Input Net Yield p75/p90"];

/**
 * `con_ProductionData{WTG|PV}_RightPanel.Width` = the fields column (450, or 280 beside a side
 * column) + 360 per visible side column: 450, 640 or 1000 — exactly, as the body has no padding.
 */
const panelWidth = (seasonality: boolean, negative: boolean) =>
  seasonality && negative ? 1000 : seasonality || negative ? 640 : 450;

/** `canvas.css` `.pm-canvas-panel`: the canvas field-container metrics shared with the Finance panels. */
const PM_PANEL = "pm-canvas-panel";

type PanelState = { technology: Technology; editing: EnergyYieldRow | null };
type Confirm = { kind: "delete"; row: EnergyYieldRow } | { kind: "status"; row: EnergyYieldRow } | { kind: "prevent" };

/**
 * One month row of the seasonality column (`gal_ProductionSeasonalityYield{WTG|PV}`). Memoized (FE-P2-03, D162): the
 * Screen holds the panel form, so a keystroke in any panel field re-rendered all 12 rows, and a cell edit all 12 again.
 * `row` is the row's own object (`applyMonthEdit` keeps the rows it does not change) and `onEdit` the Screen's stable
 * setter. Markup, captions, `aria-label`s and test ids are those the Screen rendered inline.
 */
const SeasonalityRowView = memo(function SeasonalityRowView({ row, technology, lang, onEdit }: {
  row: SeasonalityRow; technology: Technology; lang: string; onEdit: (id: number, text: string) => void;
}) {
  probeRender(`ProductionSeasonRow:${row.id}`);
  const s = useStyles();
  const standardClass = useStandardValueClass();
  const controlClass = useFieldControlClass();
  const error = validateCellPercent(row.text, lang);
  return (
    <div className={s.cellRow}>
      <Text className={s.cellCaption}>{UI.distribution}</Text>
      {/* `txt_…_Month`: a `DisplayMode.View` input — the grey box, dark text. */}
      <Input readOnly value={row.month} appearance={FIELD_APPEARANCE}
        className={mergeClasses(s.cellMonth, controlClass("view"))} aria-label={row.month}
        data-testid={`txt_ProductionSeasonalityYield${technology}_Month-${row.id}`} />
      <Input value={row.text}
        appearance={FIELD_APPEARANCE}
        className={mergeClasses(s.cellValue, controlClass("edit", standardClass(row.isStandard)))}
        aria-label={`${row.month} ${UI.distribution}`} aria-invalid={error ? true : undefined}
        data-testid={`txt_ProductionSeasonalityYield${technology}_MonthValue-${row.id}`}
        onChange={(_, d) => onEdit(row.id, d.value)} />
      {error ? <Text className={s.cellError} role="alert">{error}</Text> : null}
    </div>
  );
});

/**
 * One year row of the negative-price column (`gal_ProductionNegativePrice{WTG|PV}`), memoized as `SeasonalityRowView`
 * (FE-P2-03): `applyReductionEdit` / `resetNegativePriceRow` keep the other years' objects, so an edit or a reset renders
 * one row of 15.
 */
const NegativePriceRowView = memo(function NegativePriceRowView({ row, technology, lang, onEdit, onReset }: {
  row: NegativePriceRow; technology: Technology; lang: string;
  onEdit: (year: number, text: string) => void; onReset: (year: number) => void;
}) {
  probeRender(`ProductionNegativeRow:${row.year}`);
  const s = useStyles();
  const standardClass = useStandardValueClass();
  const controlClass = useFieldControlClass();
  const error = validateCellPercent(row.text, lang);
  return (
    <div className={s.cellRow}>
      <Text className={s.cellCaption}>{UI.reduction}</Text>
      <Input readOnly value={String(row.year)} appearance={FIELD_APPEARANCE}
        className={mergeClasses(s.cellMonth, controlClass("view"))} aria-label={String(row.year)}
        data-testid={`txt_ProductionNegativePrice${technology}_Year-${row.year}`} />
      <Input value={row.text}
        appearance={FIELD_APPEARANCE}
        className={mergeClasses(s.cellValue, controlClass("edit", standardClass(row.standardAssumption)))}
        aria-label={`${row.year} ${UI.reduction}`} aria-invalid={error ? true : undefined}
        data-testid={`txt_ProductionNegativePrice${technology}_YearValue-${row.year}`}
        onChange={(_, d) => onEdit(row.year, d.value)} />
      <Tooltip content={UI.resetToStandard} relationship="label" withArrow>
        <Button appearance="transparent" icon={<ArrowClockwiseRegular />} className={s.cellReset}
          aria-label={`${UI.resetToStandard} ${row.year}`}
          data-testid={`ico_ProductionNegativePrice${technology}_YearValueReset-${row.year}`}
          onClick={() => onReset(row.year)} />
      </Tooltip>
      {error ? <Text className={s.cellError} role="alert">{error}</Text> : null}
    </div>
  );
});

/* ────────────────────────────────────────────────────────────────── screen */

export default function ProductionScreen() {
  const s = useStyles();
  // The italic "calculated default" treatment of a standard-assumption cell (rule 20) is in the row views above.
  const controlClass = useFieldControlClass();
  const { projectId, locale } = useSession();
  const lang = locale;

  const projectQ = useProductionProject(projectId);
  const yieldsQ = useEnergyYields(projectId);
  const project = projectQ.data;
  const standardQ = useRevenueAssumptions(project?.countryName);
  const standard = standardQ.data;
  const writes = useProductionWrites(projectId);
  const yields = yieldsQ.data;

  /** `undefined` = the first row (`First(colEnergyYieldsInProject)`); `null` = nothing selected. */
  const [selectedId, setSelectedId] = useState<string | null | undefined>(undefined);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [panel, setPanel] = useState<PanelState | null>(null);
  const [form, setForm] = useState<YieldFormState>(() => newYieldForm(lang));
  const [seasonEdits, setSeasonEdits] = useState<SeasonalityRow[] | null>(null);
  const [negativeEdits, setNegativeEdits] = useState<NegativePriceRow[] | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);

  const editingId = panel?.editing?.id ?? null;
  const storedSeason = useStoredSeasonality(projectId, editingId);
  const storedNegative = useStoredNegativePrices(projectId, editingId);

  const selected = selectedYield(yields, selectedId);
  const technology: Technology = panel?.technology ?? "WTG";
  // The progress dialog closes once the writes land; the rows reload behind it (D108). Until they have,
  // the commands stay off, so no Edit / Delete / status change acts on a row that is about to change.
  const busy = writes.progress !== null || writes.refreshing === true;

  /* ── command bar — `commandBarState` is the canvas `Items` table one-for-one. */
  const state = commandBarState({ canEdit: CAN_EDIT_SELECTED_PROJECT, project, selected, newProject: !projectId });
  const commands: Command[] = PRODUCTION_COMMAND_KEYS
    .filter((key) => state[key].visible)
    .map((key) => ({ key, label: state[key].label, icon: COMMAND_ICON[key], enabled: state[key].enabled && !busy }));

  const openPanel = (tech: Technology, row: EnergyYieldRow | null) => {
    writes.clear();
    setPanel({ technology: tech, editing: row });
    setForm(row ? formFromRow(row, tech, lang) : newYieldForm(lang));
    setSeasonEdits(null);
    setNegativeEdits(null);
  };

  const onCommand = (key: string) => {
    const k = key as ProductionCommandKey;
    if (k === "newProductionWTG") openPanel("WTG", null);
    else if (k === "newProductionPV") openPanel("PV", null);
    else if (!selected) return;
    else if (k === "editProductionWTG") openPanel("WTG", selected);
    else if (k === "editProductionPV") openPanel("PV", selected);
    else if (k === "activateProdItem") setConfirm({ kind: "status", row: selected });
    else if (blocksLastYieldRemoval({ project, selected, yields })) setConfirm({ kind: "prevent" });
    else setConfirm(k === "deleteProductionItem" ? { kind: "delete", row: selected } : { kind: "status", row: selected });
  };

  /** The panel's close X and Cancel close at once and clear the selection (`btn_Seasonality_NegativePrice_Reset_Hidden`). */
  const closePanel = () => { setPanel(null); setSelectedId(null); };

  const set = <K extends keyof YieldFormState>(field: K, value: YieldFormState[K]) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  /* ── the panel's derived fields, modes and errors. */
  const view = deriveYieldView(form, technology, { lang });
  const modes = fieldModes(form, technology, panel?.editing != null);
  const errors = yieldErrors(view, form, technology, lang);

  // The rows before any edit, memoized so the memoized row views keep their props across panel keystrokes (FE-P2-03).
  const editing = panel?.editing ?? null;
  const cod = project?.cod ?? null;
  const seasonBase = useMemo(
    () => (editing ? seasonalityFromStored(storedSeason.data, lang) : buildSeasonalityRows(standard.seasonality, technology, lang)),
    [editing, storedSeason.data, standard.seasonality, technology, lang],
  );
  const negativeBase = useMemo(
    () => (editing?.considerNegativePrices
      ? negativeRowsForEdit({ stored: storedNegative.data, standard: standard.negativePrices, technology, cod, lang })
      : []),
    [editing, storedNegative.data, standard.negativePrices, technology, cod, lang],
  );
  const seasonRows: SeasonalityRow[] = seasonEdits ?? seasonBase;
  const negativeRows: NegativePriceRow[] = negativeEdits ?? negativeBase;
  // The cell `OnChange`s and the per-year reset, applied to the CURRENT rows: one identity for the visit (FE-P2-03).
  const editMonth = useStableCallback((id: number, text: string) =>
    setSeasonEdits((cur) => applyMonthEdit(cur ?? seasonBase, id, text, lang)));
  const editReduction = useStableCallback((year: number, text: string) =>
    setNegativeEdits((cur) => applyReductionEdit(cur ?? negativeBase, year, text, lang)));
  const resetReduction = useStableCallback((year: number) =>
    setNegativeEdits((cur) => resetNegativePriceRow(cur ?? negativeBase, year, lang)));
  const storedLoading = panel?.editing != null && (storedSeason.isLoading || storedNegative.isLoading);

  const saveable = panel !== null && project !== null && !storedLoading && !busy
    && canSaveYield({ form, view, technology, seasonality: seasonRows, negativePrices: negativeRows, lang, errors });

  const toggleSeasonality = (on: boolean) => {
    set("considerSeasonality", on);
    // `OnCheck` seeds from the standard (discarding the stored months); `OnUncheck` clears.
    setSeasonEdits(on ? buildSeasonalityRows(standard.seasonality, technology, lang) : []);
  };
  const toggleNegativePrices = (on: boolean) => {
    set("considerNegativePrices", on);
    const y = yearOf(project?.cod);
    setNegativeEdits(on && y !== null ? buildNegativePriceRows(y, standard.negativePrices, technology, lang) : []);
  };

  const onSave = () => {
    if (!saveable || !panel || !project) return;
    const payload = buildYieldPayload({ form, view, technology, project, lang });
    const request = {
      editing: panel.editing, payload, project,
      seasonality: { on: form.considerSeasonality, rows: seasonRows },
      negativePrices: { on: form.considerNegativePrices, rows: negativeRows },
    };
    // The canvas closes the panel first, then saves behind the spinner (Y:5284).
    closePanel();
    setExpanded(new Set());
    void writes.saveYield(request);
  };

  const onConfirmDelete = (row: EnergyYieldRow) => {
    setConfirm(null);
    void writes.deleteYield(row).then(() => { setSelectedId(undefined); setExpanded(new Set()); });
  };
  const onConfirmStatus = (row: EnergyYieldRow) => {
    setConfirm(null);
    void writes.changeStatus(row).then(() => setExpanded(new Set()));
  };

  /* ── the page lock and the summary. */
  // New Project mode (no project yet) opens locked on every condition, as the canvas does.
  const lockBullets = projectId ? pageLock(project) : ["• General", "• Milestones", "• Generator"];
  const locked = lockBullets.length > 0;
  const summary = summaryValues(project, lang);

  const toggleFold = (id: string) => {
    setSelectedId(id);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const prefix = technology === "PV" ? "ProductionDataPV" : "ProductionDataWTG";
  const loading = projectQ.isLoading || yieldsQ.isLoading;

  if (projectQ.error || yieldsQ.error) {
    return (
      <div className={s.page} data-testid="Project Production Screen">
        <EmptyState title={PRODUCTION_SCREEN_TEXT.loadFailedTitle} description={PRODUCTION_SCREEN_TEXT.loadFailedDescription} />
      </div>
    );
  }

  return (
    <div className={s.page} data-testid="Project Production Screen">
      {locked ? (
        <div className={s.lockBanner} role="status" data-testid="con_Milestones_Page_LockMessage_2">
          <LockClosedRegular aria-hidden fontSize={20} color={palette.white} />
          <span className={s.lockList}>
            <span>{PAGE_LOCK_TITLE}</span>
            {lockBullets.map((b) => <span key={b}>{b}</span>)}
          </span>
        </div>
      ) : null}

      {/* The canvas command bar sits in the screen BODY (`…_DisplayProject_Body_…CommandBar`), not the header. */}
      <div className={s.commandRow}>
        <CommandBar commands={commands} onCommand={onCommand} ariaLabel={COMMAND_BAR_LABEL} />
      </div>

      <WriteFeedback progress={writes.progress} error={writes.error} success={writes.success} testIdPrefix="production" />


      {/* `con_Production_DisplayProject_Body_Form` — the project's stored roll-up, read-only. */}
      <div className={s.summaryRow}>
        <div className={s.summaryField}><ReadOnlyField label={SUMMARY_LABELS.grossYield} value={summary.grossYield}
          testId="txt_Production_DisplayProject_Body_Form_GrossYield" ariaLabel="txt_Production_DisplayProject_Body_Form_GrossYield" /></div>
        <div className={s.summaryField}><ReadOnlyField label={SUMMARY_LABELS.windSpeed} value={summary.windSpeed}
          testId="txt_Production_DisplayProject_Body_Form_WindSpeed" ariaLabel="txt_Production_DisplayProject_Body_Form_WindSpeed" /></div>
        <div className={s.summaryField}><ReadOnlyField label={SUMMARY_LABELS.irradiation} value={summary.irradiation}
          testId="txt_Production_DisplayProject_Body_Form_Irradation" ariaLabel="txt_Production_DisplayProject_Body_Form_Irradation" /></div>
      </div>
      <div className={s.summaryRow}>
        <div className={s.summaryField}><ReadOnlyField label={SUMMARY_LABELS.netP50} value={summary.netP50}
          testId="txt_Production_DisplayProject_Body_Form_NetYield_p50" ariaLabel="txt_Production_DisplayProject_Body_Form_NetYield_p50" /></div>
        <div className={s.summaryField}><ReadOnlyField label={SUMMARY_LABELS.netP75} value={summary.netP75}
          testId="txt_Production_DisplayProject_Body_Form_NetYield_p75" ariaLabel="txt_Production_DisplayProject_Body_Form_NetYield_p75" /></div>
        <div className={s.summaryField}><ReadOnlyField label={SUMMARY_LABELS.netP90} value={summary.netP90}
          testId="txt_Production_DisplayProject_Body_Form_NetYield_p90" ariaLabel="txt_Production_DisplayProject_Body_Form_NetYield_p90" /></div>
      </div>

      {/* `gal_Production_Items` — hidden while the page is locked. */}
      {locked ? null : (
        <div className={s.list} data-testid="gal_Production_Items">
          {yields.map((row) => {
            const open = expanded.has(row.id);
            const isSelected = selected?.id === row.id;
            const assessed = assessmentLabel(row.assessment);
            const d = detailValues(row, lang);
            return (
              <section key={row.id} className={mergeClasses(s.card, open && s.cardOpen)} data-testid="con_Production_MainRow">
                <div className={s.cardHeader}>
                  {/* `btn_Production_CardHeader_TransparentButton` selects only (Y:2341). */}
                  <Button appearance="transparent" className={s.cardSelect}
                    aria-label="btn_Production_CardHeader_TransparentButton" aria-pressed={isSelected}
                    data-testid="btn_Production_CardHeader_TransparentButton"
                    onClick={() => setSelectedId(onCardHeader(selected?.id ?? null, row.id))}>
                    {/* `img_Production_CardHeader_RadioSelection` — decorative; the button carries the selection (aria-pressed). */}
                    <span aria-hidden>
                      {isSelected ? <RadioButtonFilled /> : <RadioButtonRegular />}
                    </span>
                    <span className={mergeClasses(s.cardLabel, isSelected && s.cardLabelSelected)} data-testid="lbl_Production_CardHeader_LabelWithDescription">
                      {productionRowLabel(row.type, row.description)}
                    </span>
                  </Button>
                  <span className={s.chips}>
                    {assessed ? <span className={mergeClasses(s.chip, s.assessmentChip, row.assessment === CHOICE_PRODUCTION.yieldAssessment.external && s.assessmentChipExternal)} data-testid="lbl_Production_InternalExternal">{assessed}</span> : null}
                    <span className={mergeClasses(s.chip, s.statusChip, row.status === 0 && s.statusChipActive)} data-testid="lbl_Production_Status">{productionStatusLabel(row.status)}</span>
                  </span>
                  {/* `ico_Production_CardHeader_Down` / `_Up` toggle the fold and select (Y:2381-2440). */}
                  <Button appearance="transparent" className={s.fold} icon={<ExpandChevron open={open} />}
                    aria-label={open ? "ico_Production_CardHeader_Up" : "ico_Production_CardHeader_Down"} aria-expanded={open}
                    data-testid={open ? "ico_Production_CardHeader_Up" : "ico_Production_CardHeader_Down"}
                    onClick={() => toggleFold(row.id)} />
                </div>
                {open ? (
                  <div className={s.details}>
                    {/* `con_ProductionDetails_Vertical1` */}
                    <div className={s.detailColumn}>
                      <div className={s.detailField}><ReadOnlyField label={UI.detail.description} value={d.description} testId="txt_ProductionDetails_Description" ariaLabel="txt_ProductionDetails_Description" /></div>
                      <div className={mergeClasses(s.detailField, s.alignRight)}><ReadOnlyField label={UI.detail.grossYield} value={d.grossYield} testId="txt_ProductionDetails_GrossYield" ariaLabel="txt_ProductionDetails_GrossYield" /></div>
                      <div className={s.detailField}><ReadOnlyField label={UI.detail.considerSeasonality} value={d.considerSeasonality} testId="txt_ProductionDetails_Seasonality" ariaLabel={ACCESSIBLE_LABEL.detailSeasonality} /></div>
                    </div>
                    {/* `con_ProductionDetails_Vertical2` */}
                    <div className={s.detailColumn}>
                      <div className={mergeClasses(s.detailField, s.alignRight)}>
                        <ReadOnlyField label={row.type === CHOICE_PRODUCTION.yieldType.wtg ? UI.detail.windSpeed : UI.detail.irradiation}
                          value={d.windOrIrradiation} testId="txt_ProductionDetails_WindSpeed" ariaLabel="txt_ProductionDetails_WindSpeed" />
                      </div>
                      <div className={mergeClasses(s.detailField, s.alignRight)}><ReadOnlyField label={UI.detail.netP50} value={d.netP50} testId="txt_ProductionDetails_NetYieldP50" ariaLabel="txt_ProductionDetails_NetYieldP50" /></div>
                      <div className={s.detailField}><ReadOnlyField label={UI.detail.considerNegativePrices} value={d.considerNegativePrices} testId="txt_ProductionDetails_NegaticePricesPV" ariaLabel={ACCESSIBLE_LABEL.detailNegativePrices} /></div>
                    </div>
                    {/* `con_ProductionDetails_Vertical3` */}
                    <div className={s.detailColumn}>
                      <div className={mergeClasses(s.detailField, s.alignRight)}><ReadOnlyField label={UI.detail.totalLosses} value={d.totalLosses} testId="txt_ProductionDetails_TotalLosses" ariaLabel="txt_ProductionDetails_TotalLosses" /></div>
                      <div className={mergeClasses(s.detailField, s.alignRight)}><ReadOnlyField label={UI.detail.netP75} value={d.netP75} testId="txt_ProductionDetails_NetYieldP75" ariaLabel="txt_ProductionDetails_NetYieldP75" /></div>
                    </div>
                    {/* `con_ProductionDetails_Vertical4` */}
                    <div className={s.detailColumn}>
                      <div className={mergeClasses(s.detailField, s.alignRight)}><ReadOnlyField label={UI.detail.uncertainty} value={d.uncertainty} testId="txt_ProductionDetails_Uncertainty" ariaLabel="txt_ProductionDetails_Uncertainty" /></div>
                      <div className={mergeClasses(s.detailField, s.alignRight)}><ReadOnlyField label={UI.detail.netP90} value={d.netP90} testId="txt_ProductionDetails_NetYieldP90" ariaLabel="txt_ProductionDetails_NetYieldP90" /></div>
                    </div>
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      )}

      {/* ONE panel for both technologies — the canvas ships two near-identical copies. */}
      <FormPanel
        open={panel !== null}
        title={panelTitle(technology, panel?.editing ?? null)}
        width={panelWidth(form.considerSeasonality, form.considerNegativePrices)}
        panelClassName={mergeClasses(s.panelSkin, PM_PANEL)} keepOpenOnOutsideClick
        onDismiss={closePanel}
        closeTestId={technology === "PV" ? "pcf_CommandBar_ProductionDataWTG_1" : "pcf_CommandBar_ProductionDataWTG"}
        // Both Saves are PowerCAT `IconType: ActionButton` with `IconColor: If(Disabled, black, white)`
        // (Y:5267-5281, Y:7947-7961): disabled, a transparent "✓ Save", not Fluent's grey primary.
        footer={<PanelButtons onSave={onSave} onCancel={closePanel} disabled={!saveable} subtleWhenDisabled
          saveTestId={technology === "PV"
            ? "pcf_btn_GeneratorData_RightPanel_Form_PVModuleType_Buttons_Save"
            : "pcf_btn_GeneratorData_RightPanel_Form_PvModuleType_Buttons_Save_1"}
          saveLabel={technology === "PV" ? "Save" : "pcf_btn_GeneratorData_RightPanel_Form_PvModuleType_Buttons_Save_1"}
          cancelTestId={`btn_Cancel_${prefix}`}
          cancelLabel={technology === "PV" ? "Cancel" : "btn_Cancel_ProductionDataWTG"} />}
      >
        <div className={s.columns}>
          <div className={mergeClasses(s.column, (form.considerSeasonality || form.considerNegativePrices) && s.columnNarrow)}>
            <Choices
              label={UI.panel.assessment}
              name={`rad_${prefix}_Assesment`}
              ariaLabel={technology === "PV" ? ACCESSIBLE_LABEL.pvAssessment : undefined}
              value={assessmentLabel(form.assessment)}
              options={ASSESSMENT_OPTIONS}
              disabled={modes.modesLocked}
              onChange={(v) => set("assessment", v === "External"
                ? CHOICE_PRODUCTION.yieldAssessment.external : CHOICE_PRODUCTION.yieldAssessment.internal)}
            />
            <TextField label={UI.panel.description} value={form.description} required maxLength={MAX_LENGTH.description} counter={false}
              onChange={(v) => set("description", v)} testId={`txt_${prefix}_Description`} ariaLabel={`txt_${prefix}_Description`} />

            {technology === "WTG" ? (
              <>
                <NumericField label={UI.panel.windSpeed} value={form.windSpeed} required maxLength={MAX_LENGTH.windSpeed} counter={false}
                  error={errors.windSpeed ?? undefined}
                  onChange={(v) => set("windSpeed", v)} testId="txt_ProductionDataWTG_WindSpeed" ariaLabel="txt_ProductionDataWTG_WindSpeed" />
                {/* `rad_ProductionDataWTG_Allocation` — always `DisplayMode.View`, Whole plant (Y:3031). `Items:
                    Choices('Yield Allocation')` lists in the option set's order — Each turbine (200) first, as
                    `Vsb_energyyieldsvsb_allocation` and the live canvas show (17 Nov 2026). */}
                <Choices label="" name="rad_ProductionDataWTG_Allocation" value="Whole plant"
                  options={["Each turbine", "Whole plant"]} disabled onChange={() => undefined} />
              </>
            ) : (
              <>
                <div className={s.allocationRadios}>
                  <Choices label="" name="rad_ProductionDataPV_Allocation" value={form.allocationInput}
                    options={ALLOCATION_INPUT_OPTIONS} disabled={modes.modesLocked}
                    onChange={(v) => setForm((prev) => changeAllocationMode(prev, v as AllocationInputMode, lang))} />
                </div>
                <div className={s.info}>
                  <div className={s.infoField}>
                    <NumericField label={UI.panel.irradiation} value={view.irradiation} required={modes.irradiationRequired}
                      readOnly={!modes.irradiationEditable} maxLength={MAX_LENGTH.irradiation} counter={false}
                      error={errors.irradiation ?? undefined}
                      onChange={(v) => setForm((prev) => changeIrradiation(prev, v, project?.plantPvCapacity ?? null, lang))} testId="txt_ProductionDataPV_Irradation" ariaLabel="txt_ProductionDataPV_Irradation" />
                  </div>
                  <Tooltip content={UI.irradiationInfo} relationship="label" withArrow>
                    <Button appearance="transparent" className={s.infoButton} icon={<InfoRegular />} aria-label={UI.irradiationInfo} data-testid="InfoButtonCanvas2" />
                  </Tooltip>
                </div>
              </>
            )}

            {/* The mode-driven boxes are `DisplayMode.View` in the canvas, never `Disabled` (Y:3300, 3418,
                3623, 3787, 3962, 5786, 5921, …): the value stays in normal BLACK text, not greyed (17 Nov 2026). */}
            <NumericField label={UI.panel.grossYield} value={view.grossYield} required={modes.grossRequired}
              readOnly={!modes.grossEditable} maxLength={MAX_LENGTH.grossYield} counter={false}
              error={errors.grossYield ?? undefined}
              onChange={(v) => set("grossYield", v)} testId={`txt_${prefix}_GrossYield`} ariaLabel={`txt_${prefix}_GrossYield`} />

            <Choices label="" name={`rad_${prefix}_Lossessp50`} value={form.lossesInput}
              options={LOSSES_OPTIONS} disabled={modes.modesLocked}
              onChange={(v) => setForm((prev) => changeLossesMode(prev, v as LossesInputMode, technology, lang))} />
            <NumericField label={UI.panel.totalLosses} value={view.totalLosses} required={modes.lossesRequired}
              readOnly={!modes.lossesEditable} maxLength={MAX_LENGTH.totalLosses} counter={false}
              error={errors.totalLosses ?? undefined}
              onChange={(v) => set("totalLosses", v)} testId={`txt_${prefix}_TotalLosses`} ariaLabel={`txt_${prefix}_TotalLosses`} />
            <NumericField label={UI.panel.netP50} value={view.netP50} required={modes.p50Required}
              readOnly={!modes.p50Editable} maxLength={MAX_LENGTH.netP50} counter={false}
              error={errors.netP50 ?? undefined}
              onChange={(v) => set("netP50", v)} testId={`txt_${prefix}_NetYieldP50`} ariaLabel={`txt_${prefix}_NetYieldP50`} />

            <Choices label="" name={`rad_${prefix}_UncertaintyNet`} value={form.uncertaintyInput}
              options={UNCERTAINTY_OPTIONS} disabled={modes.modesLocked}
              onChange={(v) => setForm((prev) => changeUncertaintyMode(prev, v as UncertaintyInputMode))} />
            <NumericField label={UI.panel.uncertainty} value={view.uncertainty} required={modes.uncertaintyRequired}
              readOnly={!modes.uncertaintyEditable} maxLength={MAX_LENGTH.uncertainty} counter={false} placeholder="0.0"
              error={errors.uncertainty ?? undefined}
              onChange={(v) => set("uncertainty", v)} testId={`txt_${prefix}_Uncertainty`} ariaLabel={`txt_${prefix}_Uncertainty`} />
            <NumericField label={UI.panel.netP75} value={view.netP75} required={modes.p75p90Required}
              readOnly={!modes.p75p90Editable} maxLength={MAX_LENGTH.netP75} counter={false}
              error={errors.netP75 ?? undefined}
              onChange={(v) => set("netP75", v)} testId={`txt_${prefix}_NetYieldP75`} ariaLabel={`txt_${prefix}_NetYieldP75`} />
            <NumericField label={UI.panel.netP90} value={view.netP90} required={modes.p75p90Required}
              readOnly={!modes.p75p90Editable} maxLength={MAX_LENGTH.netP90} counter={false}
              error={errors.netP90 ?? undefined}
              onChange={(v) => set("netP90", v)} testId={`txt_${prefix}_NetYieldP90`} ariaLabel={`txt_${prefix}_NetYieldP90`} />

            <Switch label={UI.panel.considerSeasonality} aria-label={UI.panel.considerSeasonality}
              data-testid={`tgl_${prefix}_ConsiderSeasonality`} checked={form.considerSeasonality}
              onChange={(_, d) => toggleSeasonality(d.checked)} />
            <Switch label={UI.panel.considerNegativePrices} aria-label={UI.panel.considerNegativePrices}
              data-testid={`tgl_${prefix}_ConsiderNegativePrice`} checked={form.considerNegativePrices}
              onChange={(_, d) => toggleNegativePrices(d.checked)} />
            {(form.considerSeasonality || form.considerNegativePrices) && standardQ.error ? (
              <MessageBar intent="warning" data-testid="production-fabric-notice">
                <MessageBarBody>{PRODUCTION_SCREEN_TEXT.fabricUnavailable}</MessageBarBody>
              </MessageBar>
            ) : null}
          </div>

          {form.considerSeasonality ? (
            <div className={s.sideColumn} data-testid={`con_${prefix}_SeasonalityYeildRightPanelBody`}>
              <div className={s.columnHead}>
                <Text className={s.columnTitle}>{UI.seasonality}</Text>
                <Tooltip content={UI.resetToStandard} relationship="label" withArrow>
                  <Button appearance="transparent" className={s.cellReset} icon={<ArrowClockwiseRegular />} aria-label={UI.resetToStandard}
                    data-testid={technology === "PV" ? "ico_ProductionSeasonalityYieldPV_MonthValueReset_1" : "ico_ProductionSeasonalityYieldWTG_MonthValueResetAll"}
                    onClick={() => setSeasonEdits(buildSeasonalityRows(standard.seasonality, technology, lang))} />
                </Tooltip>
              </div>
              <div className={s.columnRule} aria-hidden="true" />
              <div className={s.gallery}>
                {seasonRows.map((row) => (
                  <SeasonalityRowView key={row.id} row={row} technology={technology} lang={lang} onEdit={editMonth} />
                ))}
              </div>
              <div className={mergeClasses(s.cellRow, s.totalRow)}>
                <Text className={s.cellCaption}>{UI.totalSum}</Text>
                <Input readOnly value={fmtPercentTotal(seasonalityTotal(seasonRows, lang), lang)}
                  appearance={FIELD_APPEARANCE}
                  className={mergeClasses(s.cellValue, controlClass("view"))}
                  aria-label={UI.totalSum}
                  data-testid={`txt_ProductionSeasonality${technology}_TotalValue`} />
                {seasonalityTotalError(seasonRows, lang) ? <Text className={s.cellError} role="alert">{MSG.seasonalityTotal}</Text> : null}
              </div>
            </div>
          ) : null}

          {form.considerNegativePrices ? (
            <div className={s.sideColumn} data-testid={`con_${prefix}_NegativePriceRightPanelBody`}>
              <div className={s.columnHead}>
                <Text className={s.columnTitle}>{UI.negativePrices}</Text>
              </div>
              <div className={s.columnRule} aria-hidden="true" />
              <div className={s.gallery}>
                {negativeRows.map((row) => (
                  <NegativePriceRowView
                    key={row.year} row={row} technology={technology} lang={lang} onEdit={editReduction} onReset={resetReduction}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </FormPanel>

      {/* `cmp_Delete_ProjectProd` / `cmp_ActivateDeactivate_ProjectProd` are the PM app's own
          `cmp_PopUp_Confirmation` (Components/cmp_PopUp_Confirmation.pa.yaml): 490 x 260 on a 70 % black
          scrim, a 40 px header with a 12-pt title, a themePrimary "✓ <confirm>" 128 wide, then "✕ Cancel".
          The instances' `IconLeftButton` / `IconRightButton` ("CheckMark" / "Trash") are never read — the
          component hard-codes CheckMark / Cancel — so Delete is NOT red with a bin (17 Nov 2026). */}
      <ConfirmDialog
        open={confirm?.kind === "delete"}
        title={DELETE_DIALOG.title}
        description={confirm?.kind === "delete" ? DELETE_DIALOG.description(confirm.row.description) : ""}
        confirmText={DELETE_DIALOG.confirm}
        cancelText={DELETE_DIALOG.cancel}
        {...PM_CONFIRMATION_POPUP}
        onConfirm={() => { if (confirm?.kind === "delete") onConfirmDelete(confirm.row); }}
        onCancel={() => setConfirm(null)}
      />

      {confirm?.kind === "status" ? (() => {
        const d = statusDialog(confirm.row);
        return (
          <ConfirmDialog open title={d.title} description={d.description} confirmText={d.confirm} cancelText={d.cancel}
            {...PM_CONFIRMATION_POPUP}
            onConfirm={() => onConfirmStatus(confirm.row)} onCancel={() => setConfirm(null)} />
        );
      })() : null}

      {/* Delete AND Deactivate of the last active yield (Y:1040-1076): the canvas pop-up's own
          card — `Width: =550`, `Height: =220`, gutter 30, the ⓘ tag `Height: =55` (Y:9314-9407). */}
      <InformationPopUp
        open={confirm?.kind === "prevent"}
        title={PREVENT_LAST_YIELD_DIALOG.title}
        message={PREVENT_LAST_YIELD_DIALOG.description}
        closeText={PREVENT_LAST_YIELD_DIALOG.close}
        canvasSuffix="_1"
        width={550} boxHeight={220} gutter={30} tagHeight={55}
        onClose={() => setConfirm(null)}
      />

      {loading ? <LoadingOverlay mode="inline" /> : null}
      {/* `cmp_PopUp_Leave_…_Confirmation` — the shared leave guard (D35, PO X1). */}
      <UnsavedChangesGuard when={shouldConfirmLeave(panel !== null)} dialog={LEAVE_DIALOG} />
    </div>
  );
}
