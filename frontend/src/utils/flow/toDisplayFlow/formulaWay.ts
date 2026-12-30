import type { BlockChip, BlockSection, ChipEdit, EditVariant, ValueEditor } from "@/types/editor";

import { classicFieldEditor } from "../valueEditors";
import type { FlowTexts } from "./context";

/**
 * The two ways to give a value of an action (0.18, "Zahlfeld"): fixed, in the field its selector asks
 * for, or a formula in the formula window. Both go to the same place in the config.
 */
export const VALUE_WAY = { fixed: "fixed", formula: "formula" } as const;

/**
 * Selectors with a field of their own that no formula stands beside (yet): a value they cannot show
 * is edited as text, and that text field gets no switch either. An object has no field at all: what
 * is typed as its "Fester Wert" would be a text.
 */
const OWN_FIELD_SELECTORS: ReadonlySet<string> = new Set([
  "icon",
  "duration",
  "time",
  "date",
  "object",
]);

/** How a direct script call starts ("script.gute_nacht"); its rest is the script's key. */
export const SCRIPT_CALL_PREFIX = "script.";

/**
 * What becomes of a formula's result: HA checks it for an action (a number field refuses a word), a
 * script gets it as it is.
 */
export type FormulaTake = "checked" | "asItIs";

/** How the fields of a block take a formula; undefined where they do not (triggers, conditions). */
export function formulaTake({
  section,
  key,
}: {
  section: BlockSection;
  key: string;
}): FormulaTake | undefined {
  if (section !== "action") return undefined;
  return key.startsWith(SCRIPT_CALL_PREFIX) ? "asItIs" : "checked";
}

type SentEditOptions = Pick<FormulaWayOptions, "edit" | "fixed" | "selector"> & {
  take: FormulaTake;
};

/** The edit of a value HA sends, with what the formula window has to know about its field. */
export function sentEdit({ edit, fixed, selector, take }: SentEditOptions): ChipEdit {
  return {
    ...edit,
    isSent: true,
    ...(fixed?.type === "number" && take === "checked" && { isNumberOnly: true }),
    ...(take === "asItIs" && { isTakenAsIs: true }),
    ...(!selector && { isUndescribed: true }),
  };
}

/** Whether a value given in this field may be a formula as well: one number, text, choice or yes/no. */
function canSwitch(editor: ValueEditor): boolean {
  if (editor.type === "choice") return !editor.isMultiple;
  if (editor.type === "values") return editor.isSingle === true;

  return editor.type === "number" || editor.type === "text" || editor.type === "boolean";
}

type FormulaWayOptions = {
  edit: ChipEdit;
  /** The field of the value while it is no formula; for a formula the one of a value not set yet. */
  fixed: ValueEditor | null;
  /** How HA describes the value; decides about the few kinds without a switch. */
  selector?: Record<string, unknown> | null;
  texts: FlowTexts;
};

/**
 * The edit with the switch "Fester Wert · Helfer oder Formel" where its value takes both. Which side
 * it opens on says the value itself: a formula opens as one, everything else as it did before.
 */
export function withFormulaWay({
  edit,
  fixed,
  selector = null,
  texts,
}: FormulaWayOptions): ChipEdit {
  const kind = Object.keys(selector ?? {})[0] ?? "";
  if (!fixed || !canSwitch(fixed) || OWN_FIELD_SELECTORS.has(kind)) return edit;

  const isFormula = edit.editor.type === "template";
  const variantOf = (key: string, editor: ValueEditor): EditVariant => ({
    key,
    label: texts.variants[key] ?? key,
    editor,
    path: edit.path,
  });

  return {
    ...edit,
    variant: isFormula ? VALUE_WAY.formula : VALUE_WAY.fixed,
    variants: [
      variantOf(VALUE_WAY.fixed, fixed),
      variantOf(VALUE_WAY.formula, { type: "template" }),
    ],
  };
}

/**
 * How often "Wiederholen" runs, with the switch: the one field of a hand-made block HA takes a formula
 * for in its place (measured: `continue_on_timeout` and `error` refuse one).
 */
export function withCountWay(chip: BlockChip, texts: FlowTexts): BlockChip {
  const { edit } = chip;
  if (edit?.path.at(-1) !== "count") return chip;

  // A count written as text ("5") keeps its text field: the number field would save it as a number
  const isFormula = edit.editor.type === "template";
  const fixed = isFormula
    ? classicFieldEditor({ field: "count", kind: "repeat", raw: {} })
    : edit.editor;
  return { ...chip, edit: withFormulaWay({ edit, fixed, texts }) };
}
