import { computed, type ComputedRef } from "vue";
import { useI18n } from "vue-i18n";

import { useTemplateWords } from "@/composables/templates/useTemplateWords";
import { EDITABLE_TEMPLATE_KINDS, type EditableTemplateKind } from "@/constants/templateHelpers";

/**
 * The template kinds a new helper can be, named in HA's words. They load when the caller is set up,
 * so the kinds are named in them by the time they show.
 */
export function useTemplateKindOptions(): ComputedRef<
  { value: EditableTemplateKind; label: string }[]
> {
  const { t } = useI18n();
  const templateWords = useTemplateWords();

  return computed(() =>
    EDITABLE_TEMPLATE_KINDS.map((kind) => ({
      value: kind,
      label: templateWords.words.value?.kinds[kind] ?? t(`templateHelper.kinds.${kind}`),
    })),
  );
}
