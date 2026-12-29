<template>
  <FormField :label="t('helperValue.now')" :hint="initialHint" is-group>
    <span class="helper-value-now" data-helper-now>{{ text }}</span>
  </FormField>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import type { AvailableHelperValue } from "@/core/helpers/helperValue";
import { useHelperValueText } from "@/composables/helpers/useHelperValueText";

/** "Jetzt": always what HA has, never what is typed. */
const props = defineProps<{
  entityId: string;
  current: AvailableHelperValue;
  /** A password text shows its value. */
  isRevealed: boolean;
}>();

/** The same length for every password, so it says nothing about it. */
const MASK = "••••••••";

const { t } = useI18n();
const valueText = useHelperValueText();

const text = computed(() => {
  const { current, entityId, isRevealed } = props;
  const isHidden = current.kind === "input_text" && current.isSecret && !isRevealed;
  return isHidden && current.now ? MASK : valueText({ entityId, current });
});

/** Only a number's state names the value HA goes back to with every restart. */
const initialHint = computed(() => {
  const { current, entityId } = props;
  if (current.kind !== "input_number" || current.initial === null) return undefined;

  const value = valueText({ entityId, current: { ...current, now: current.initial } });
  return t("helperValue.initial", { value });
});
</script>

<style scoped>
.helper-value-now {
  font-size: var(--font-size-16);
  font-weight: 700;
  overflow-wrap: anywhere;
}
</style>
