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

/**
 * What of the chosen entity goes into the formula (0.18, Fund 160): its state or one of its
 * attributes, each with its value right now (a password helper's state reads "verdeckt"). Another entity
 * starts with its state again. While HA is asked, and when it does not answer, the state is still there;
 * `isLoading` and `isFailed` say so.
 */
export function useFormulaAttributes(entity: Ref<EntityOption | null>): {
  attribute: Ref<string>;
  options: ComputedRef<SelectOption<string>[]>;
  isLoading: Ref<boolean>;
  isFailed: Ref<boolean>;
} {
  const { t, locale } = useI18n();
  const nameOf = useAttributeText();
  const valueText = useAttributeValueText();
  const currentStateText = useCurrentStateText();

  const attribute = ref(STATE_CHOICE);
  const found = ref<EntityAttribute[]>([]);
  const isLoading = ref(false);
  const isFailed = ref(false);

  async function load(entityId: string): Promise<void> {
    const isStillChosen = (): boolean => entity.value?.entityId === entityId;
    try {
      const { attributes } = await fetchEntityAttributes(entityId);
      if (isStillChosen()) found.value = attributes;
    } catch (error) {
      console.error("Loading the attributes failed", error);
      if (isStillChosen()) isFailed.value = true;
    } finally {
      if (isStillChosen()) isLoading.value = false;
    }
  }

  watch(
    () => entity.value?.entityId,
    (entityId) => {
      attribute.value = STATE_CHOICE;
      found.value = [];
      isFailed.value = false;
      isLoading.value = entityId !== undefined;
      if (entityId !== undefined) void load(entityId);
    },
    { immediate: true },
  );

  const options = computed<SelectOption<string>[]>(() => {
    const chosen = entity.value;
    const state = { value: STATE_CHOICE, label: t("flow.formula.attribute.state") };
    // Nothing chosen yet: the field is there, switched off, so choosing moves nothing
    if (!chosen) return [state];

    const { entityId } = chosen;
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

    return [{ ...state, hint: currentStateText(chosen) }, ...attributes];
  });

  return { attribute, options, isLoading, isFailed };
}
