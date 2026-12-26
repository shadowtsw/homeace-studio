import { useI18n } from "vue-i18n";

import { EXTRA_PREFIX } from "@/composables/flow/useFlowPopover";
import { onlyUsedIn, slotKeyOfStep } from "@/core/blueprints/recipe/ownEdit";
import { SLOT_LOCK, slotLockOf } from "@/core/blueprints/recipe/placeSteps";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { valueAt } from "@/core/blueprints/import/tree";
import type { ChoiceOption, ConfigPath, DisplayBlock } from "@/types/editor";

/** The lines places for own steps add to the block menu and the type picker. */
export const SLOT_ACTION = {
  /** "Zum Platz für eigene Schritte machen": this step. */
  one: `${EXTRA_PREFIX}slot`,
  /** "Alle N Schritte von hier zum Platz machen": the whole branch. */
  all: `${EXTRA_PREFIX}slotAll`,
  /** "Wieder zu festen Schritten machen". */
  back: `${EXTRA_PREFIX}unslot`,
  /** "+ Aktion → Platz für eigene Schritte". */
  add: `${EXTRA_PREFIX}place`,
} as const;

/**
 * The menu lines of a step of an own blueprint that make it a place for own steps (0.17-Fund 15):
 * "Zum Platz für eigene Schritte machen" and, in a branch of several steps, "Alle N Schritte von
 * hier …". Steps that would run differently in a place (review 16.12., finding 7: several steps of
 * "Gleichzeitig", a variable that would hold only in the place, also set by a step inside) keep
 * their line, grey with the reason, like "Bisherige Schritte als Vorgabe" when the steps use an
 * ingredient.
 */
export function useSlotStepOptions({ recipe }: { recipe: () => Recipe }) {
  const { t } = useI18n();
  const quoted = (name: string): string => t("blueprints.own.quoted", { name });

  /** Why these steps cannot become a place, in words; null when they can. */
  function lockText({
    listPath,
    steps,
    isWhole,
  }: {
    listPath: ConfigPath;
    steps: unknown[];
    isWhole: boolean;
  }): string | null {
    const found = slotLockOf({ listPath: listPath.join("."), steps });
    if (!found) return null;
    if (found.lock === SLOT_LOCK.parallel) return t("blueprints.own.slot.lockParallel");
    if (isWhole) {
      return t("blueprints.own.slot.lockVariablesAll", { count: found.count }, found.count);
    }
    // The variable is set by a step inside it (then/else, choose …; finding 7 v2)
    return found.isInner
      ? t("blueprints.own.slot.lockVariablesInner")
      : t("blueprints.own.slot.lockVariables");
  }

  /** A grey line with its reason, or the line as it is. */
  const locked = (option: ChoiceOption, why: string | null): ChoiceOption =>
    why ? { ...option, sub: why, isDisabled: true } : option;

  function stepOptions(block: DisplayBlock): ChoiceOption[] {
    if (block.section !== "action") return [];
    const { listPath, index } = block.position;
    const list = valueAt(recipe().flow, listPath.join("."));
    const steps = Array.isArray(list) ? (list as unknown[]) : [];
    const gone = onlyUsedIn(recipe(), block.id);
    const one: ChoiceOption = {
      value: SLOT_ACTION.one,
      label: t("blueprints.own.slot.make"),
      icon: "mdi-playlist-plus",
      sub:
        gone.length > 0
          ? t(
              "blueprints.own.removeNote",
              { names: gone.map((item) => quoted(item.name)).join(", ") },
              gone.length,
            )
          : t("blueprints.own.slot.makeSub"),
      isSubPlain: true,
    };
    const options = [
      locked(one, lockText({ listPath, steps: steps.slice(index, index + 1), isWhole: false })),
    ];
    // A branch with several steps can become one place as a whole
    const hasPlace = steps.some((step) => slotKeyOfStep(recipe(), step) !== null);
    if (listPath.length > 1 && steps.length > 1 && !hasPlace) {
      const all: ChoiceOption = {
        value: SLOT_ACTION.all,
        label: t("blueprints.own.slot.makeAll", { count: steps.length }),
        icon: "mdi-playlist-plus",
        sub: t("blueprints.own.slot.makeAllSub"),
        isSubPlain: true,
      };
      options.push(locked(all, lockText({ listPath, steps, isWhole: true })));
    }
    return options;
  }

  return { stepOptions };
}
