import { computed, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useRequiredFields, type RequiredField } from "@/composables/forms/useRequiredFields";
import { isConditionOpen, isValueOpen } from "@/utils/blueprints/conditionalValues";

import type { ConditionalDraft } from "./useConditionalDraft";

/**
 * What "Je nachdem" still needs before "Übernehmen" (the app's required fields): every condition
 * and value of a row, "Sonst", and at least one row. "Noch offen: …" names each row once.
 */
export function useConditionalRequired(draft: Ref<ConditionalDraft | null>) {
  const { t } = useI18n();

  const required = useRequiredFields(() => {
    const current = draft.value;
    if (!current) return [];
    const fields: RequiredField[] = current.rows.flatMap((row, index) => [
      ...row.conditions.map((condition, at) => ({
        key: `r${index}c${at}`,
        label: t("blueprints.conditional.openCondition", { row: index + 1 }),
        isEmpty: isConditionOpen(condition),
      })),
      {
        key: `r${index}v`,
        label: t("blueprints.conditional.openValue", { row: index + 1 }),
        isEmpty: isValueOpen(row.value),
      },
    ]);
    fields.push(
      {
        key: "otherwise",
        label: t("blueprints.conditional.otherwise"),
        isEmpty: isValueOpen(current.otherwise),
      },
      {
        key: "rows",
        label: t("blueprints.conditional.openRows"),
        isEmpty: current.rows.length === 0,
      },
    );
    // One label per row is enough for "Noch offen: …"
    const seen = new Set<string>();
    return fields.filter((field) => {
      if (!field.isEmpty) return true;
      if (seen.has(field.label)) return false;
      seen.add(field.label);
      return true;
    });
  });
  const isAsked = computed(() => required.openLabels.value.length > 0);

  return { required, isAsked };
}
