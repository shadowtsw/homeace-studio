import type { Selector } from "@/core/blueprints/blueprintFormat";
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

function fixedPlace(block: DisplayBlock, chip: BlockChip): FixedPlace | null {
  if (chip.input || chip.formula || !chip.edit || chip.edit.value === undefined) return null;
  if (chip.edit.wrap || (chip.edit.variants?.length ?? 0) > 1) return null;
  const selector = selectorForEdit(chip.edit);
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
