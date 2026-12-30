import { computed, onMounted, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useLookupsStore } from "@/stores/lookupsStore";
import type { ValueEditor } from "@/types/editor";
import { formatNumber } from "@/utils/formatNumber";
import { numberValue } from "@/utils/flow/editValue";
import { limitsOfTargets, refusedBy, type TargetLimits } from "@/utils/flow/numberLimits";

type UseNumberLimitsOptions = {
  editor: Ref<ValueEditor>;
  /** What stands in the field. */
  text: Ref<string | number>;
};

/**
 * The bounds, step and unit of a number field: its own, else those of the entities the number goes to
 * (0.18, Fund 88), once they are loaded. A number outside is only said, never refused: whether the
 * change can be taken must not hang on what HA knows right now.
 */
export function useNumberLimits({ editor, text }: UseNumberLimitsOptions) {
  const { t, locale } = useI18n();
  const lookups = useLookupsStore();

  const limitsOf = computed(() =>
    editor.value.type === "number" ? editor.value.limitsOf : undefined,
  );
  const ofTargets = computed(() =>
    limitsOf.value
      ? limitsOfTargets({ of: limitsOf.value, entities: lookups.entities })
      : undefined,
  );
  const limits = computed((): TargetLimits["common"] => {
    if (editor.value.type !== "number") return {};
    const { min, max, step, unit } = editor.value;
    return { min, max, step, unit, ...ofTargets.value?.common };
  });
  /** The field asks its target, so the line below has its room from the start. */
  const isChecked = computed(() => limitsOf.value !== undefined);
  /** "Heizung nimmt nur Werte von 5 bis 30.", or "". */
  const note = computed(() => {
    const target = refusedBy(numberValue(text.value), ofTargets.value?.targets ?? []);
    if (!target) return "";

    const shown = (value: number): string => formatNumber({ value, locale: locale.value });
    const { name, min, max } = target;
    return t("flow.edit.outsideLimits", { name, min: shown(min), max: shown(max) });
  });

  onMounted(() => {
    if (limitsOf.value) void lookups.loadEntities();
  });

  return { limits, isChecked, note };
}
