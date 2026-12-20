import { computed, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import { ownSourceUrl } from "@/core/blueprints/recipe/identity";
import type { OwnDraft } from "@/stores/ownBlueprintStore";

/**
 * Why an own blueprint cannot be saved yet (the save line's `blockedBy`): fixed values without a
 * value, or a source that is no link. Null when nothing stands against it.
 */
export function useOwnBlocked(draft: ComputedRef<OwnDraft | null>): ComputedRef<string | null> {
  const { t } = useI18n();

  return computed(() => {
    const count = draft.value?.missing.length ?? 0;
    if (count > 0) return t("blueprints.own.blockedMissing", { count }, count);

    return draft.value && ownSourceUrl(draft.value.recipe.sourceUrl) === null
      ? t("blueprints.own.sourceInvalid")
      : null;
  });
}
