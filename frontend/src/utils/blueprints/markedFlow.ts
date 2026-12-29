import { FIELD_KIND, INPUT_TAG } from "@/core/blueprints/import/blueprintFormat";
import { inputRef, isInputRef, isRecord, type Raw } from "@/core/blueprints/import/tree";
import type { Recipe } from "@/core/blueprints/recipe/recipe";

import { MARK, MARK_TARGET_FORMS, MARK_WHOLE } from "./inputMarks";
import { spotOf, spotOfItem, targetMark, wholeTargetKey, type FlowSpot } from "./targetSpots";

/**
 * A recipe's flow with markers in place of its ingredients, as the app's flow view and flow editor
 * take it, and the way back. Without an edit, there and back gives the same flow word for word.
 */

/** A place for own steps, as an item of its list. */
const SLOT_KEY = "homeace_slot";
/**
 * How the place stood in the blueprint, so it goes back the same way: the whole list (`then: !input
 * x`, `whole`) or a step of its own (`- sequence: !input x`, `sequence`, the way HomeAce makes one,
 * 0.17-Fund 15). A plain `- !input x` in a list has none.
 */
const SLOT_FORM = "homeace_slot_form";
const SLOT_FORMS = { whole: "whole", sequence: "sequence" } as const;

/** The flow with every `!input` replaced by a marker the flow view can show. */
export function markedFlow(recipe: Recipe): Raw {
  const slots = new Set(
    recipe.ingredients.filter((item) => item.field === FIELD_KIND.slot).map((item) => item.key),
  );
  const targetKeys = targetKeysOf(recipe);
  return mark({ value: recipe.flow, spot: "flow", isInList: false, slots, targetKeys }) as Raw;
}

type MarkOptions = {
  value: unknown;
  spot: FlowSpot;
  isInList: boolean;
  slots: ReadonlySet<string>;
  targetKeys: ReadonlySet<string>;
};

function mark({ value, spot, isInList, slots, targetKeys }: MarkOptions): unknown {
  if (isInputRef(value)) {
    const key = value[INPUT_TAG];
    if (slots.has(key)) {
      return isInList ? { [SLOT_KEY]: key } : [{ [SLOT_KEY]: key, [SLOT_FORM]: SLOT_FORMS.whole }];
    }
    // A whole target is shown like a target that names entities
    if (spot === "target") {
      return { entity_id: targetMark({ key, form: MARK_TARGET_FORMS.whole, targetKeys }) };
    }
    return spot === "targetEntity"
      ? targetMark({ key, form: MARK_TARGET_FORMS.entity, targetKeys })
      : MARK + key;
  }
  if (Array.isArray(value)) {
    return value.map((item) => {
      // A step that only runs a place shows as the place itself
      const sequence = isRecord(item) && Object.keys(item).length === 1 ? item.sequence : null;
      if (isInputRef(sequence) && slots.has(sequence[INPUT_TAG])) {
        return { [SLOT_KEY]: sequence[INPUT_TAG], [SLOT_FORM]: SLOT_FORMS.sequence };
      }
      return mark({ value: item, spot: spotOfItem(spot), isInList: true, slots, targetKeys });
    });
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        mark({
          value: item,
          spot: spotOf({ key, parent: value, spot }),
          isInList: false,
          slots,
          targetKeys,
        }),
      ]),
    );
  }
  return value;
}

/**
 * The way back from `markedFlow` (0.17 scene E2: the app's flow editor changed the marked flow):
 * markers become `!input` again, a list holding only a slot item becomes the slot input itself.
 * A block's target that only names a marker goes back the way it stood (`targetMark`). One put there
 * by an edit becomes the whole target input only for an ingredient that is a target (`targetKeys`);
 * for an entity it stays `target: { entity_id: !input … }`, since HA takes no target that is a plain
 * text.
 */
export function unmarkedFlow(config: Raw, targetKeys: ReadonlySet<string> = new Set()): Raw {
  return unmark({ value: config, spot: "flow", targetKeys }) as Raw;
}

/** Ingredients that stand for a whole target (selector "target"). */
export function targetKeysOf(recipe: Recipe): Set<string> {
  return new Set(
    recipe.ingredients.filter((item) => item.selector.kind === "target").map((item) => item.key),
  );
}

type UnmarkOptions = Pick<MarkOptions, "value" | "spot" | "targetKeys">;

/** A block's own form again: `unmarkedFlow` for a part of the flow. */
export function unmark({ value, spot, targetKeys }: UnmarkOptions): unknown {
  if (typeof value === "string") {
    const found = MARK_WHOLE.exec(value);
    return found ? inputRef(found[1] ?? "") : value;
  }
  if (Array.isArray(value)) {
    const only = value.length === 1 ? value[0] : undefined;
    if (slotOf(only) !== null && formOf(only) !== SLOT_FORMS.sequence) {
      return inputRef(slotOf(only) ?? "");
    }
    return value.map((item) => {
      const slot = slotOf(item);
      if (slot === null) return unmark({ value: item, spot: spotOfItem(spot), targetKeys });
      // Next to other steps a place is a step of its own: HA takes no list inside a list
      return formOf(item) === null ? inputRef(slot) : { sequence: inputRef(slot) };
    });
  }
  if (isRecord(value)) {
    const whole = spot === "target" ? wholeTargetKey(value, targetKeys) : null;
    if (whole !== null) return inputRef(whole);
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        unmark({ value: item, spot: spotOf({ key, parent: value, spot }), targetKeys }),
      ]),
    );
  }
  return value;
}

/** The marker of an input, as the flow view gets it (a target that names it, a value). */
export function markOf(key: string, { isTarget = false } = {}): unknown {
  return isTarget ? { entity_id: MARK + key } : MARK + key;
}

/** How a place stood in the blueprint; null for a plain `- !input x` in a list. */
function formOf(raw: unknown): string | null {
  if (!isRecord(raw)) return null;
  const form = raw[SLOT_FORM];
  return typeof form === "string" ? form : null;
}

/** The place for own steps a list item stands for; null for any other block. */
export function slotOf(raw: unknown): string | null {
  if (!isRecord(raw)) return null;
  const key = raw[SLOT_KEY];
  return typeof key === "string" ? key : null;
}
