<template>
  <div class="helper-value-counter">
    <button
      v-for="action in actions"
      :key="action.command"
      type="button"
      class="btn"
      :class="{ 'btn--dimmed': action.reason !== null }"
      :aria-disabled="action.reason !== null || undefined"
      :aria-busy="pending === action.command || undefined"
      :disabled="pending !== null"
      :title="action.reason ?? action.title"
      :aria-label="action.title"
      :data-helper-command="action.command"
      @click="act(action)"
    >
      {{ action.label }}
    </button>
    <!-- At a limit the reason stands beside the buttons before any click -->
    <span class="helper-value-counter__why" aria-live="polite">{{ limitReason }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { HELPER_VALUE_COMMAND, type CounterHelperValue } from "@/core/helpers/helperValue";
import { checkHelperValue } from "@/core/helpers/helperValueCheck";
import { useFormProblem } from "@/composables/helpers/useFormProblem";
import type { SendHelperValue } from "@/composables/helpers/useHelperValue";

/** "−", "+" and "Zurücksetzen" of a counter, at once. */
const props = defineProps<{
  current: CounterHelperValue;
  pending: string | null;
}>();

const emit = defineEmits<{ send: [request: SendHelperValue] }>();

const { t } = useI18n();
const problemText = useFormProblem();

const { decrement, increment, reset } = HELPER_VALUE_COMMAND;

const actions = computed(() => {
  const { step } = props.current;

  return [
    { command: decrement, label: "−", title: t("helperValue.decrement", { step }) },
    { command: increment, label: "+", title: t("helperValue.increment", { step }) },
    { command: reset, label: t("helperValue.reset"), title: t("helperValue.resetTitle") },
  ].map((action) => {
    const checked = checkHelperValue({ current: props.current, command: action.command });
    const reason = checked.isOk
      ? null
      : problemText({ check: { state: "problem", ...checked.problem } });
    return { ...action, reason };
  });
});

const limitReason = computed(() => actions.value.find((action) => action.reason)?.reason);

function act({ command, reason }: { command: SendHelperValue["command"]; reason: string | null }) {
  if (reason === null) emit("send", { command });
}
</script>

<style scoped>
.helper-value-counter {
  display: flex;
  grid-column: 1 / -1;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.helper-value-counter__why {
  color: var(--muted);
  font-size: var(--font-size-12-5);
}
</style>
