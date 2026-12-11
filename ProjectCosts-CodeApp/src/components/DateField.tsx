/**
 * The shared MODERN DATE FIELD (modern controls sweep, 20 Oct 2026, D35 §6) — the canvas
 * `ModernDatePicker@1.0.1` / `DatePicker@0.0.46` as one control, in the modern field skin of
 * `Fields.tsx` (`fieldSkin.ts`): the filled grey box with no outline, the calendar icon at the
 * right, the `*` before the caption.
 *
 *  - `format`: the control's own canvas `Format` (`domain/canvasDate.ts`) — `"LongDate"` for a
 *    `ModernDatePicker` with no Format, `"LongAbbreviated"` for a `DatePicker@0.0.46` with none
 *    or `LongAbbreviated`, `"dd.mm.yyyy"` for that literal. Never a native `<input type="date">`,
 *    which cannot show any of them.
 *  - `StartOfWeek: Monday` on every PM picker → `firstDayOfWeek` Monday.
 *  - `IsEditable: true` → `allowTextInput` (typing a date is possible, parsed by
 *    `parseCanvasDate`); otherwise only the calendar sets it.
 *  - `readOnly` = `DisplayMode.View` (the text in black in the grey box, focusable, the calendar
 *    never opens); `disabled` = `DisplayMode.Disabled` (greyed).
 *  - `standard`: the canvas standard-assumption pair (blue + italic) via the shared
 *    `useStandardValueClass` (CONVENTIONS rule 20).
 *  - The value is a stored date (`YYYY-MM-DD`, or a date-time whose date part is used) or a
 *    `Date`; `onChange` gets the picked LOCAL date as `YYYY-MM-DD` (`dateOnly`, rule 18).
 *
 * Identity (rule 16): `name` is the canvas control name on BOTH `data-testid` and `aria-label`
 * (as `CostField`) — the usual case, where the canvas `AccessibleLabel` is the control name. Pass
 * `testId` + `ariaLabel` instead where they differ. Both scripts know these props
 * (`check-control-labels.mjs` `PRIMITIVE_PROPS`, `check-canvas-identities.mjs` `NAME_PRIMITIVES`).
 *
 * `DateInput` is the bare box, for a screen that lays out its own caption row (a gallery cell, the
 * General Data cluster panel with its CalendarAdd button); `DateField` adds the Fluent `Field`.
 */
import { useCallback, useMemo, type ComponentProps } from "react";
import { Field, Input, Tooltip, makeStyles, mergeClasses } from "@fluentui/react-components";
import { DatePicker } from "@fluentui/react-datepicker-compat";
import { CalendarMonthRegular } from "@fluentui/react-icons";
import { dateOnly } from "@/data/odata";
import { dateFromIso, formatCanvasDate, parseCanvasDate, type CanvasDateFormat } from "@/domain/canvasDate";
import { FIELD_APPEARANCE, displayModeOf, useFieldControlClass, useFieldSkin } from "./fieldSkin";
import { useStandardValueClass, type StandardProp } from "./standardValue";

/** `StartOfWeek.Monday` / `"Monday"` — Fluent's `DayOfWeek.Monday`. */
const MONDAY = 1;

/**
 * The caption of the picker's own calendar button (CA-30, D80, 4 Nov 2026). The compat `DatePicker` renders it as a
 * `span[role="button"]` after the input with neither a `data-testid` nor a caption of its own (its name came from
 * `aria-labelledby` = the input), which failed rule 16 in every state with a date field. The canvas picker has no
 * separate control for it, so there is no canvas string to transcribe: the caption says what the button does.
 */
const CALENDAR_BUTTON_LABEL = "Open calendar";

/** The calendar button's identity: `<field test id>-calendar`, the field's own id plus a stable suffix (rule 16). */
const calendarButtonTestId = (fieldTestId: string | undefined): string | undefined =>
  fieldTestId ? `${fieldTestId}-calendar` : undefined;

/** The props handed to the picker's `contentAfter` slot (the calendar button): span props plus the test id. */
type CalendarButtonProps = ComponentProps<"span"> & { "data-testid"?: string };

export interface DateInputProps {
  /** The stored date (`YYYY-MM-DD` / an ISO date-time) or a `Date`; blank = no date. */
  value: string | Date | null | undefined;
  /** The picked local date as `YYYY-MM-DD`, or null when cleared. */
  onChange?: (value: string | null) => void;
  /** The control's canvas `Format`. */
  format: CanvasDateFormat;
  /** Overrides `format` with a screen's own pure formatter (e.g. Planning's `permitInputDate`). */
  formatDate?: (date: Date | null | undefined) => string;
  /** The language for the long / abbreviated texts; `en-US` by default. */
  locale?: string;
  placeholder?: string;
  /** Canvas `DisplayMode.Disabled`. */
  disabled?: boolean;
  /** Canvas `DisplayMode.View`. */
  readOnly?: boolean;
  /** Canvas `IsEditable` (typing allowed). True by default — every PM picker sets it except a few. */
  allowTextInput?: boolean;
  /** The canvas standard-assumption pair on the date text (rule 20). */
  standard?: StandardProp;
  /** The canvas control name — `data-testid` and `aria-label`. */
  name?: string;
  /** `data-testid` when it differs from `name`. */
  testId?: string;
  /** `aria-label` when it differs from `name` (the canvas `AccessibleLabel`). */
  ariaLabel?: string;
  /** Marks the box invalid (the caller shows the message). */
  invalid?: boolean;
  className?: string;
}

const toDate = (value: DateInputProps["value"]): Date | null =>
  value instanceof Date ? (Number.isNaN(value.getTime()) ? null : value) : dateFromIso(value);

export function DateInput({
  value, onChange, format, formatDate, locale = "en-US", placeholder, disabled, readOnly,
  allowTextInput = true, standard, name, testId, ariaLabel, invalid, className,
}: DateInputProps) {
  const controlClass = useFieldControlClass();
  const standardClass = useStandardValueClass();
  // Stable identities: the picker re-formats its text whenever `value` or `formatDate` changes,
  // which would wipe a date being typed on every parent render.
  const key = value instanceof Date ? value.getTime() : value ?? null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const date = useMemo(() => toDate(value), [key]);
  const text = useCallback(
    (d: Date | null | undefined) => (formatDate ? formatDate(d) : formatCanvasDate(d, format, locale)),
    [formatDate, format, locale],
  );
  const mode = displayModeOf(disabled, readOnly);
  const label = ariaLabel ?? name;
  const id = testId ?? name;
  const classes = mergeClasses(controlClass(mode, standardClass(standard)), className);
  /*
   * CA-30: the calendar button gets this field's identity. The compat picker labels it with `aria-labelledby`
   * (the input), which would win over the caption, so that attribute is dropped; its `role="button"` and
   * `aria-expanded` stay.
   */
  const calendarButton: CalendarButtonProps = {
    "data-testid": calendarButtonTestId(id),
    "aria-label": CALENDAR_BUTTON_LABEL,
    "aria-labelledby": undefined,
  };
  if (mode === "view") {
    // `DisplayMode.View`: the text in the grey box, the icon shown, nothing to open.
    return (
      <Input
        appearance={FIELD_APPEARANCE}
        className={classes}
        value={text(date)}
        placeholder={placeholder}
        readOnly
        aria-readonly="true"
        contentAfter={<CalendarMonthRegular aria-hidden />}
        aria-label={label}
        data-testid={id}
      />
    );
  }
  return (
    <DatePicker
      appearance={FIELD_APPEARANCE}
      className={classes}
      value={date}
      placeholder={placeholder}
      disabled={disabled}
      allowTextInput={allowTextInput}
      formatDate={text}
      parseDateFromString={parseCanvasDate}
      firstDayOfWeek={MONDAY}
      onSelectDate={(d: Date | null | undefined) => onChange?.(d ? dateOnly(d) : null)}
      contentAfter={calendarButton}
      aria-invalid={invalid || undefined}
      aria-label={label}
      data-testid={id}
    />
  );
}

export interface DateFieldProps extends DateInputProps {
  /** The caption (the canvas `lbl_…` / `ModernText` beside the picker). */
  label: string;
  /** The canvas `lbl_…_Requered` asterisk — drawn BEFORE the caption by the skin. */
  required?: boolean;
  /** The canvas error label under the box. */
  error?: string;
  /** Extra class on the `Field` (e.g. a screen's 300-px cell). */
  fieldClassName?: string;
  /**
   * Shows the error text again as a hover hint on the message (D189, D190). The message is one line cut with an
   * ellipsis on Milestones, so the hint is where a long text can be read in full. Off by default: other
   * screens keep their message as it is. The one-line ellipsis then lives on the text itself (see `useHintStyles`).
   */
  errorTooltip?: boolean;
}

/**
 * The message with a hover hint (D189, corrected D190). Fluent positions a tooltip with floating-ui, whose `hide`
 * middleware sets `visibility: hidden` on the tooltip as soon as its trigger counts as clipped. A screen's one-line
 * message box (`overflow: hidden` + ellipsis, e.g. Milestones) is a clipping ancestor of anything inside it, so a
 * tooltip on a plain `span` there was created hidden: it showed for a frame at best. Measured on DEV (11 Dec 2026):
 * `visibility: hidden` for the whole hover. The fix keeps the one-line ellipsis but moves the clip onto the trigger
 * itself (an element is never its own clipping ancestor) and leaves the message box unclipped (inline style, so no
 * screen rule can win).
 */
const useHintStyles = makeStyles({
  trigger: {
    display: "block", minWidth: 0, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
  },
});

/** Beats any screen's stylesheet rule on `.fui-Field__validationMessage`. */
const UNCLIPPED_MESSAGE = { style: { overflow: "visible" } } as const;

export function DateField({ label, required, error, fieldClassName, errorTooltip, ...input }: DateFieldProps) {
  const skin = useFieldSkin();
  const hint = useHintStyles();
  const message = error && errorTooltip
    ? {
      ...UNCLIPPED_MESSAGE,
      // `inaccessible`: the message is already announced; "description" would add a hidden copy of the same text.
      children: (
        <Tooltip content={error} relationship="inaccessible" withArrow>
          <span className={hint.trigger}>{error}</span>
        </Tooltip>
      ),
    }
    : error;
  return (
    <Field
      className={mergeClasses(skin.field, fieldClassName)}
      label={label}
      required={required}
      validationState={error ? "error" : "none"}
      validationMessage={message}
    >
      {/* control-labels-ignore: DateInput is labelled by the DateField call site's name / ariaLabel. */}
      <DateInput {...input} ariaLabel={input.ariaLabel ?? input.name ?? label} invalid={Boolean(error)} />
    </Field>
  );
}
