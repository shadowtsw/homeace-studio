<template>
  <span class="select-option__label">{{ option.label }}</span>
  <span
    v-if="option.hint"
    class="select-option__hint"
    :class="{ 'select-option__hint--faint': option.isHintFaint }"
    :title="option.hint"
    >{{ option.hint }}</span
  >
  <span v-if="isSelected" class="mdi mdi-check select-option__check" aria-hidden="true" />
</template>

<script setup lang="ts">
import type { SelectOption } from "@/types/selectOption";

/** What stands in one row of the list of `SelectField`: the label, a grey hint, the tick. */
defineProps<{ option: SelectOption<unknown>; isSelected: boolean }>();
</script>

<style scoped>
.select-option__label {
  flex: 1;
}

.select-option__hint {
  flex: 0 1 auto;
  max-width: 55%;
  overflow: hidden;
  color: var(--muted);
  font-weight: 400;
  text-overflow: ellipsis;
}

.select-option__hint--faint {
  color: var(--faint);
}

.select-option__check {
  color: var(--accent);
}
</style>
