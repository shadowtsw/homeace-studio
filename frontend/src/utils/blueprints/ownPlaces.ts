import type { Selector } from "@/core/blueprints/import/blueprintFormat";
import { INGREDIENT_ROLE, type Ingredient } from "@/core/blueprints/recipe/recipe";
import type { BlockChip, ChipEdit, DisplayBlock, DisplayFlow } from "@/types/editor";

/**
 * The fixed values of an own blueprint's flow (0.17 scene B/E, "Fest eingestellt"): every chip the
 * flow view can edit that is no ingredient's place and no formula. Each can become an ingredient,
 * with the selector its editor stands for.
 */
export type FixedPlace = {
  /** Its path in the recipe's flow, dotted ("actions.0.data.brightness_pct"). */
  path: string;
  blockId: string;
  /** The field's name ("Helligkeit"), else the block's title. */
  title: string;
  /** The value as the chip shows it. */
  text: string;
  /** The block's icon, for the tile. */
  icon: string;
  edit: ChipEdit;
  selector: Selector;
};

/**
 * HA's selector for a value the flow view edits this way; null for values that do not become an
 * ingredient here (formulas, lists of rows, things the flow names otherwise).
 */
export function selectorForEdit(edit: ChipEdit): Selector | null {
  const editor = edit.editor;
  switch (editor.type) {
    case "number": {
      const options: Record<string, unknown> = { mode: "box" };
      if (editor.min !== undefined) options.min = editor.min;
      if (editor.max !== undefined) options.max = editor.max;
      if (editor.step !== undefined) options.step = editor.step;
      if (editor.unit) options.unit_of_measurement = editor.unit;
      return { kind: "number", options };
    }
    case "boolean":
      return { kind: "boolean", options: {} };
    case "choice":
      if (editor.options.length === 0) return null;
      return {
        kind: "select",
        options: {
          options: editor.options.map((option) => ({ value: option.value, label: option.label })),
          ...(editor.isMultiple ? { multiple: true } : {}),
        },
      };
    case "duration":
      return { kind: "duration", options: {} };
    case "time":
      return { kind: "time", options: {} };
    case "date":
      return { kind: "date", options: {} };
    case "text":
      return { kind: "text", options: editor.isMultiline ? { multiline: true } : {} };
    default:
      return null;
  }
}

/** The "aktiv" of a block in a list, not a field of that name (`data.enabled`). */
const ENABLED_OF_BLOCK = /\.\d+\.enabled$/;

/**
 * The value an ingredient's places get at "Fest". Without one it counts as missing, and its chip asks
 * for it; a block's `enabled` has no chip with a value to fill in, so the block is on, as without the
 * ingredient (Session 111, finding 3).
 */
export function valueWhenFixed({
  ingredient,
  fallback,
  paths,
}: {
  ingredient: Ingredient;
  /** The value it had before it became required. */
  fallback: unknown;
  paths: readonly string[];
}): unknown {
  const value = ingredient.role === INGREDIENT_ROLE.optional ? ingredient.default : fallback;
  const isOnlyEnabled = paths.length > 0 && paths.every((path) => ENABLED_OF_BLOCK.test(path));
  return isOnlyEnabled && (value === undefined || value === null || value === "") ? true : value;
}

/** The fixed values of a recipe's flow, top to bottom (branches included). */
export function fixedPlacesIn(flow: DisplayFlow): FixedPlace[] {
  const found: FixedPlace[] = [];
  const seen = new Set<string>();
  const visit = (block: DisplayBlock): void => {
    if (!block.slot) {
      for (const chip of block.chips) {
        const place = fixedPlace(block, chip);
        if (place && !seen.has(place.path)) {
          seen.add(place.path);
          found.push(place);
        }
      }
    }
    for (const branch of block.branches) branch.blocks.forEach(visit);
  };
  [...flow.triggers, ...flow.conditions, ...flow.actions].forEach(visit);
  return found;
}

/**
 * Kinds of a value with two (R36-6, 0.17.0) that become a setting: "unter 30" (a number, or an
 * entity's value), "um 07:00:00" (a time, or a helper's). The setting takes the fixed kind; a helper
 * there is a thing of its own (R36-7). A value of an action with the switch "Fester Wert · Helfer
 * oder Formel" (0.18) is one while it is fixed. "ist" / "ist nicht" of a state stays fixed: no kind of
 * value fits whatever entity is chosen for it.
 */
const FIXED_KINDS: ReadonlySet<string> = new Set(["number", "time", "fixed"]);

/** Keys of the variants of a state ("ist" / "ist nicht"): such a value stays fixed in a blueprint. */
const STATE_VARIANTS: ReadonlySet<string> = new Set(["is", "isNot"]);

/**
 * A value that stays fixed in a blueprint because it is a state: the recipe page says why in its
 * value editor, instead of leaving the missing setting unexplained (R36-6, owner 13.12.).
 */
export function isFixedState(edit: ChipEdit): boolean {
  return (edit.variants ?? []).some((variant) => STATE_VARIANTS.has(variant.key));
}

/** The selector a fixed value becomes; null for values that stay fixed. */
function placeSelector(edit: ChipEdit): Selector | null {
  const variants = edit.variants ?? [];
  if (variants.length <= 1) return selectorForEdit(edit);
  const fixedKind = variants[0]?.key ?? "";
  if (edit.variant !== fixedKind || !FIXED_KINDS.has(fixedKind)) return null;
  // A time trigger edits its times as rows: one time (or none yet) becomes a time, several stay
  if (edit.editor.type === "rows") {
    const isOne = typeof edit.value === "string" || edit.value === null;
    return isOne ? { kind: "time", options: {} } : null;
  }
  return selectorForEdit(edit);
}

function fixedPlace(block: DisplayBlock, chip: BlockChip): FixedPlace | null {
  if (chip.input || chip.formula || !chip.edit || chip.edit.value === undefined) return null;
  if (chip.edit.wrap) return null;
  const selector = placeSelector(chip.edit);
  if (!selector) return null;
  return {
    path: chip.edit.path.join("."),
    blockId: block.id,
    title: chip.label || chip.edit.title || block.title,
    text: chip.text,
    icon: block.icon,
    edit: chip.edit,
    selector,
  };
}
