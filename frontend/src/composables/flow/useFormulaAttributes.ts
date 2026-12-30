import { computed, ref, watch, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useAttributeText } from "@/composables/texts/useAttributeText";
import { useAttributeValueText } from "@/composables/texts/useAttributeValueText";
import { useCurrentStateText } from "@/composables/texts/useCurrentStateText";
import { fetchEntityAttributes } from "@/services/editorService";
import type { EntityOption } from "@/types/editor";
import type { EntityAttribute } from "@/types/entityAttributes";
import type { SelectOption } from "@/types/selectOption";
import { hiddenAttributes } from "@/utils/flow/hiddenAttributes";

/** The choice "Zustand": no attribute has an empty name. */
export const STATE_CHOICE = "";

/** The same names the attribute of a state condition leaves out. */
const HIDDEN: ReadonlySet<string> = new Set(hiddenAttributes({ kind: "state", isCondition: true }));
/** May hold a password; its value never stands here in clear. */
const TEXT_HELPER_DOMAIN = "input_text";

/**
 * What of the chosen entity goes into the formula (0.18, Fund 160): its state or one of its
 * attributes, each with its value right now. Another entity starts with its state again. When HA does
 * not answer, the state is still there and `isFailed` says so.
 */
export function useFormulaAttributes(entity: Ref<EntityOption | null>): {
  attribute: Ref<string>;
  options: ComputedRef<SelectOption<string>[]>;
  isFailed: Ref<boolean>;
} {
  const { t, locale } = useI18n();
  const nameOf = useAttributeText();
  const valueText = useAttributeValueText();
  const currentStateText = useCurrentStateText();

  const attribute = ref(STATE_CHOICE);
  const found = ref<EntityAttribute[]>([]);
  const isFailed = ref(false);

  async function load(entityId: string): Promise<void> {
    const isStillChosen = (): boolean => entity.value?.entityId === entityId;
    try {
      const { attributes } = await fetchEntityAttributes(entityId);
      if (isStillChosen()) found.value = attributes;
    } catch (error) {
      console.error("Loading the attributes failed", error);
      if (isStillChosen()) isFailed.value = true;
    }
  }

  watch(
    () => entity.value?.entityId,
    (entityId) => {
      attribute.value = STATE_CHOICE;
      found.value = [];
      isFailed.value = false;
      if (entityId !== undefined) void load(entityId);
    },
    { immediate: true },
  );

  const options = computed<SelectOption<string>[]>(() => {
    const chosen = entity.value;
    if (!chosen) return [];

    const { entityId } = chosen;
    const state = chosen.domain === TEXT_HELPER_DOMAIN ? "" : currentStateText(chosen);
    const shown = found.value.filter(({ name }) => !HIDDEN.has(name));
    const names = shown.map(({ name }) =>
      nameOf({ attribute: name, of: { entityIds: [entityId] } }),
    );
    const attributes = shown.map((item, index) => {
      const label = names[index] ?? item.name;
      // Two with the same name ("modus", "Modus"): the key tells them apart
      const isTwice = names.filter((name) => name === label).length > 1;
      return {
        value: item.name,
        label: isTwice ? `${label} (${item.name})` : label,
        hint: valueText({ entityId, attribute: item }),
        isHintFaint: item.value === null,
      };
    });
    attributes.sort((first, second) => first.label.localeCompare(second.label, locale.value));

    return [
      { value: STATE_CHOICE, label: t("flow.formula.attribute.state"), hint: state },
      ...attributes,
    ];
  });

  return { attribute, options, isFailed };
}
