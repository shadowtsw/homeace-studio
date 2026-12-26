import { computed, onScopeDispose, ref, watch, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import { checkOwnNames } from "@/services/ownNamesService";
import type { FreshDraft } from "@/stores/ownBlueprintStore";
import type { NameCheck } from "@/types/ownPlan";
import { forSaving } from "@/utils/blueprints/forSaving";
import { nameNotice } from "@/utils/blueprints/nameNotice";

/** After the last change, the names are asked again (like the plan of one in HA, `useOwnSave`). */
const ASK_DELAY = 800;

/**
 * The names in the trigger formulas of a new own blueprint, before it is saved (0.17.3, Fund 86):
 * the same answer `own/plan` gives for one in HA. `check` goes to `useOwnBlocked`, so a name that
 * fails whatever the home's state greys "Speichern" out with the reason before the click; the others
 * are `notices` above the save line (Fund 101). The newest answer wins; no answer blocks nothing.
 */
export function useOwnNewNames(draft: ComputedRef<FreshDraft | null>) {
  const { t } = useI18n();
  const answer = ref<NameCheck | null>(null);
  let asked = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** Null once saved: the page then shows what was saved, not a save line. */
  const recipe = computed(() => (draft.value?.savedAs ? null : (draft.value?.recipe ?? null)));

  async function ask(): Promise<NameCheck | null> {
    if (!recipe.value) return null;
    const mine = ++asked;
    const check = await checkOwnNames(forSaving(recipe.value));
    if (mine === asked) answer.value = check;
    return check;
  }

  watch(
    recipe,
    (current) => {
      clearTimeout(timer);
      if (current) timer = setTimeout(() => void ask().catch(() => undefined), ASK_DELAY);
      else {
        asked += 1;
        answer.value = null;
      }
    },
    { deep: true, immediate: true },
  );
  onScopeDispose(() => clearTimeout(timer));

  const check = computed(() => answer.value);
  const notices = computed(() => {
    const notice = nameNotice({ hints: answer.value?.nameHints ?? [], t });
    return notice ? [notice] : [];
  });

  /**
   * Asked once more right before saving, so a click within the delay does not end in a refusal
   * after it: false when a name stops it (the save line then says why). No answer stops nothing.
   */
  async function allowsSave(): Promise<boolean> {
    clearTimeout(timer);
    const check = await ask().catch(() => null);
    return !check?.unknownName;
  }

  return { check, notices, allowsSave };
}
