<template>
  <div class="values-editor">
    <div class="values-editor__items">
      <button
        v-for="item in items"
        :key="item.value"
        type="button"
        class="values-editor__item"
        :data-value="item.value"
        :title="t('flow.edit.remove')"
        @click="emit('toggle', item.value)"
      >
        {{ item.label }}<span class="mdi mdi-close" aria-hidden="true" />
      </button>
      <span v-if="items.length === 0" class="values-editor__none">{{ emptyText }}</span>
    </div>
    <div class="values-editor__new">
      <input
        v-model="typed"
        class="field-input"
        autocomplete="off"
        :placeholder="t(isSingle ? 'flow.edit.otherValue' : 'flow.edit.newValue')"
        @keydown.enter.prevent="emit('enter')"
      />
      <button
        v-if="!isSingle"
        type="button"
        class="btn"
        :disabled="typed.trim() === ''"
        @click="emit('add')"
      >
        {{ t("flow.edit.addValue") }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { ChoiceOption } from "@/types/editor";

/** One or several values: the chosen ones to take away again, and a field for another one. */
defineProps<{
  items: ChoiceOption[];
  /** Shown while nothing is chosen: that there is nothing, or that any will do. */
  emptyText: string;
  /** Exactly one: what is typed takes its place, so there is nothing to add to. */
  isSingle: boolean;
}>();

const emit = defineEmits<{
  toggle: [value: string];
  add: [];
  /** Enter in the field: adds what is there, or applies when nothing is. */
  enter: [];
}>();

const typed = defineModel<string>("typed", { required: true });

const { t } = useI18n();
</script>

<style scoped>
.values-editor {
  display: grid;
  gap: 8px;
}

/* Two lines of values; more scroll, so choosing does not move what is below. */
.values-editor__items {
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  gap: 5px;
  height: 64px;
  overflow: auto;
}

.values-editor__item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  padding: 3px 7px 3px 10px;
  border: 0;
  border-radius: 7px;
  background: var(--sunken);
  box-shadow: inset 0 -2px 0 var(--line-strong);
  color: inherit;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  overflow-wrap: anywhere;
  text-align: left;
  cursor: pointer;
}

.values-editor__item .mdi {
  color: var(--muted);
  font-size: 15px;
}

.values-editor__item:hover .mdi {
  color: var(--err);
}

.values-editor__none {
  padding: 4px 2px;
  color: var(--muted);
  font-size: 13px;
}

.values-editor__new {
  display: flex;
  gap: 6px;
}
</style>
