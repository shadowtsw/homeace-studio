<template>
  <FormField :label="t('helperValue.newValue')" is-group>
    <div class="helper-value-options">
      <button
        v-for="option in current.options"
        :key="option"
        type="button"
        class="helper-value-options__option"
        :class="{ 'helper-value-options__option--on': option === current.now }"
        :aria-pressed="option === current.now"
        :aria-busy="pending === buttonOf(option) || undefined"
        :disabled="pending !== null"
        :title="option === current.now ? t('helperValue.same') : undefined"
        @click="choose(option)"
      >
        <span class="helper-value-options__name">{{ option }}</span>
        <span v-if="option === current.now" class="mdi mdi-check" aria-hidden="true" />
      </button>
    </div>
  </FormField>
  <HelperValueReaction :text="reaction" />
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import FormField from "@/components/common/FormField.vue";
import { HELPER_VALUE_COMMAND, type SelectHelperValue } from "@/core/helpers/helperValue";
import type { SendHelperValue } from "@/composables/helpers/useHelperValue";

import HelperValueReaction from "./HelperValueReaction.vue";

/** A selection: the options, the one that holds marked; a click sets at once. */
const props = defineProps<{
  current: SelectHelperValue;
  pending: string | null;
  reaction: string | null;
}>();

const emit = defineEmits<{ send: [request: SendHelperValue] }>();

const { t } = useI18n();

const buttonOf = (option: string): string => `option:${option}`;

function choose(option: string): void {
  if (option === props.current.now) return;
  emit("send", { command: HELPER_VALUE_COMMAND.set, value: option, button: buttonOf(option) });
}
</script>

<style scoped>
.helper-value-options {
  display: grid;
  gap: 2px;
  padding: 4px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
}

.helper-value-options__option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 34px;
  padding: 6px 10px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  text-align: left;
  cursor: pointer;
}

.helper-value-options__option:hover {
  background: var(--hover);
}

.helper-value-options__option--on,
.helper-value-options__option--on:hover {
  background: var(--accent-soft);
  font-weight: 600;
  cursor: default;
}

.helper-value-options__option:disabled {
  cursor: default;
}

.helper-value-options__name {
  min-width: 0;
  overflow-wrap: anywhere;
}

@media (pointer: coarse) {
  .helper-value-options__option {
    min-height: 42px;
  }
}
</style>
