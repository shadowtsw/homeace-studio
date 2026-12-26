import { computed, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import { useFlowTexts } from "@/composables/texts/useFlowTexts";
import { ownSourceUrl } from "@/core/blueprints/recipe/identity";
import { useEditorStore } from "@/stores/editorStore";
import type { OwnDraft } from "@/stores/ownBlueprintStore";
import type { UpdatePlan } from "@/types/ownPlan";
import { useSettingsStore } from "@/stores/settingsStore";
import { stepTitle, unfinishedOf } from "@/utils/blueprints/unfinishedWords";

/**
 * Why an own blueprint cannot be saved yet (the save line's `blockedBy`): fixed values without a
 * value, steps that are not filled in (HA would refuse to load every automation on that version,
 * Fund 73), a trigger formula reading a name HA does not know there (`plan`: the newest answer of
 * the plan, or of the names check for a new one; 0.17.3, Fund 86), or a source that is no link. Null when nothing stands against it.
 */
export function useOwnBlocked(
  draft: ComputedRef<OwnDraft | null>,
  plan?: ComputedRef<Pick<UpdatePlan, "unknownName"> | null>,
): ComputedRef<string | null> {
  const { t } = useI18n();
  const flowTexts = useFlowTexts();
  const editorStore = useEditorStore();
  const settings = useSettingsStore();

  /** The first step that is not filled in, or how many there are. */
  const unfinished = computed(() => {
    const recipe = draft.value?.recipe;
    if (!recipe) return null;
    const catalog = editorStore.catalogs[settings.locale] ?? null;
    const steps = unfinishedOf(recipe, catalog);
    const step = steps[0];
    if (!step) return null;
    if (steps.length > 1) {
      return t("blueprints.own.blockedUnfinishedMany", { count: steps.length }, steps.length);
    }

    const name = stepTitle({ step, titles: flowTexts.value.titles, catalog });
    const place = recipe.ingredients.find((item) => item.key === step.place)?.name;
    return place === undefined
      ? t("blueprints.own.blockedUnfinished", { name })
      : t("blueprints.own.blockedUnfinishedPlace", { name, place });
  });

  /** A trigger reads a name HA does not know when it triggers: it would never start. */
  const unknownName = computed(() => {
    const found = plan?.value?.unknownName;
    if (!found) return null;
    const catalog = editorStore.catalogs[settings.locale] ?? null;
    const step = { section: "trigger" as const, kind: found.kind };
    const title = stepTitle({ step, titles: flowTexts.value.titles, catalog });
    return t("blueprints.own.blockedUnknownName", { step: title, name: found.name });
  });

  return computed(() => {
    const count = draft.value?.missing.length ?? 0;
    if (count > 0) return t("blueprints.own.blockedMissing", { count }, count);
    if (unfinished.value) return unfinished.value;
    if (unknownName.value) return unknownName.value;

    return draft.value && ownSourceUrl(draft.value.recipe.sourceUrl) === null
      ? t("blueprints.own.sourceInvalid")
      : null;
  });
}
