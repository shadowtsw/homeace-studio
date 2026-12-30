<template>
  <div class="values-editor">
    <div class="values-editor__items">
      <!-- A choice among options: another one takes its place, so nothing is taken away here -->
      <span
        v-for="item in isOptionsOnly ? items : []"
        :key="item.value"
        class="values-editor__item values-editor__item--chosen"
        :data-value="item.value"
      >
        {{ item.label }}
      </span>
      <button
        v-for="item in isOptionsOnly ? [] : items"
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
    <div v-if="!isOptionsOnly" class="values-editor__new">
      <input
        v-model="typed"
        class="field-input"
        autocomplete="off"
        :placeholder="t(editor.isSingle ? 'flow.edit.otherValue' : 'flow.edit.newValue')"
        :aria-describedby="isChecked ? noteId : undefined"
        @keydown.enter.prevent="emit('enter')"
      />
      <button
        v-if="!editor.isSingle"
        type="button"
        class="btn"
        :disabled="typed.trim() === ''"
        @click="emit('add')"
      >
        {{ t("flow.edit.addValue") }}
      </button>
    </div>
    <StateWordNote v-if="isChecked" :id="noteId" :note="note" @replace="replace" />
  </div>
</template>

<script setup lang="ts">
import { computed, toRef, useId } from "vue";
import { useI18n } from "vue-i18n";

import { useKnownOptions } from "@/composables/flow/useKnownOptions";
import { useStateWordNote } from "@/composables/flow/useStateWordNote";
import type { ChoiceOption, ValuesEditorKind } from "@/types/editor";

import StateWordNote from "./StateWordNote.vue";

/**
 * One or several values: the chosen ones to take away again, and a field for another one. Where the
 * targets of an action list their options, those are the choice and there is no field.
 */
const props = defineProps<{
  items: ChoiceOption[];
  /** Shown while nothing is chosen: that there is nothing, or that any will do. */
  emptyText: string;
  /** Where it takes exactly one, what is typed takes its place: there is nothing to add to. */
  editor: ValuesEditorKind;
}>();

const emit = defineEmits<{
  toggle: [value: string];
  add: [];
  /** Enter in the field: adds what is there, or applies when nothing is. */
  enter: [];
  /** An option in place of the chosen one: applies at once, as a click on the option does. */
  pick: [value: string];
}>();

const typed = defineModel<string>("typed", { required: true });

const { t } = useI18n();
const noteId = useId();
const isOptionsOnly = useKnownOptions(toRef(props, "editor"));
const { isChecked, note } = useStateWordNote({
  editor: toRef(props, "editor"),
  chosen: computed(() => props.items.map((item) => item.value)),
  typed,
});

/** The state takes the place of the word; chosen already, the word only goes. */
function replace({ from, to }: { from: string; to: string }): void {
  if (isOptionsOnly.value) {
    emit("pick", to);
    return;
  }

  emit("toggle", from);
  if (!props.items.some((item) => item.value === to)) emit("toggle", to);
}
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
  border-radius: var(--radius-sm);
  background: var(--sunken);
  box-shadow: inset 0 -2px 0 var(--line-strong);
  color: inherit;
  font: inherit;
  font-size: var(--font-size-13);
  font-weight: 600;
  overflow-wrap: anywhere;
  text-align: left;
  cursor: pointer;
}

.values-editor__item--chosen {
  cursor: default;
}

.values-editor__item .mdi {
  color: var(--muted);
  font-size: var(--font-size-15);
}

.values-editor__item:hover .mdi {
  color: var(--err);
}

.values-editor__none {
  padding: 4px 2px;
  color: var(--muted);
  font-size: var(--font-size-13);
}

.values-editor__new {
  display: flex;
  gap: 6px;
}
</style>
