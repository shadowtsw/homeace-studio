import { computed, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import { useOwnChangeText } from "@/composables/blueprints/useOwnChangeText";
import type { OwnDraft } from "@/stores/ownBlueprintStore";
import { ownChanges } from "@/utils/blueprints/ownChanges";

/** So many changes the save line names; more become "…". */
const NAMED_AT_MOST = 2;

/** What changed in an own blueprint's draft, in the save line's words. */
export function useOwnChangeWords(draft: ComputedRef<OwnDraft | null>) {
  const { t } = useI18n();
  const changeText = useOwnChangeText();

  const changes = computed(() => (draft.value ? ownChanges(draft.value) : []));
  /** Every change; a version brought back says so first ("Version 2 zurückgeholt"). */
  const noteWords = computed(() => {
    const restored = draft.value?.restoredFrom;
    const words = changes.value.map(changeText);
    return restored ? [t("blueprints.versions.restored", { number: restored }), ...words] : words;
  });
  /** The note saving sends; asking what saving would do sends the same (it counts towards the size). */
  const noteText = computed(() => noteWords.value.join(", "));
  /** The save line's second line. */
  const changesNote = computed(() =>
    noteWords.value.length > NAMED_AT_MOST
      ? `${noteWords.value.slice(0, NAMED_AT_MOST).join(", ")} …`
      : noteText.value,
  );
  /** The save line's first line: how many changes. */
  const changesLabel = computed(() => {
    const count = changes.value.length;
    return count > 0 || !draft.value?.restoredFrom
      ? t("blueprints.own.changes", { count }, count)
      : t("blueprints.versions.restored", { number: draft.value.restoredFrom });
  });

  return { noteWords, noteText, changesNote, changesLabel };
}
