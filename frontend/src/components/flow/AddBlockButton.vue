<template>
  <button v-if="editing?.isEditable.value" type="button" class="add-block-button" @click="onClick">
    <span class="mdi mdi-plus" /> {{ label ?? (target ? t(`flow.add.${target.section}`) : "") }}
  </button>
</template>

<script setup lang="ts">
import { inject } from "vue";
import { useI18n } from "vue-i18n";

import { FLOW_EDITING } from "@/composables/flow/flowEditing";
import type { AddTarget } from "@/types/editor";

/**
 * "+ Auslöser", "+ Bedingung" or "+ Aktion" at the end of a list opens the type picker. With a
 * `label` and no `target` it only says "add" ("+ Option 2", "+ Sonst", 0.17.0, Fund 39).
 */
const props = defineProps<{ target?: AddTarget; label?: string }>();
const emit = defineEmits<{ add: [] }>();

const { t } = useI18n();
const editing = inject(FLOW_EDITING, null);

function onClick(event: MouseEvent): void {
  if (!props.target) {
    emit("add");
    return;
  }
  editing?.openTypePicker({ target: props.target, anchor: event.currentTarget as HTMLElement });
}
</script>

<style scoped>
.add-block-button {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1.5px dashed var(--line-strong);
  border-radius: 9px;
  background: transparent;
  color: var(--muted);
  font-size: var(--font-size-13);
  font-weight: 600;
  cursor: pointer;
}

.add-block-button:hover {
  border-color: var(--section-color);
  background: var(--section-soft);
  color: var(--section-color);
}
</style>
