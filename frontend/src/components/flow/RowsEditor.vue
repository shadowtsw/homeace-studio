<template>
  <div class="rows-editor">
    <div class="rows-editor__rows">
      <div v-for="(row, index) in rows" :key="index" class="rows-editor__row chip-editor__row">
        <!-- A helper among the times: known by its name, not typed -->
        <span v-if="names[row] !== undefined" class="rows-editor__name">{{ names[row] }}</span>
        <input
          v-else
          class="field-input"
          autocomplete="off"
          :type="input"
          :step="input === 'time' ? 1 : undefined"
          :value="row"
          :aria-label="label"
          @input="(event) => emit('set', index, (event.target as HTMLInputElement).value)"
          @keydown.enter="emit('enter')"
        />
        <button
          v-if="rows.length > 1"
          type="button"
          class="icon-btn rows-editor__remove"
          :title="t('flow.edit.remove')"
          :aria-label="t('flow.edit.remove')"
          @click="emit('remove', index)"
        >
          <span class="mdi mdi-close" />
        </button>
      </div>
    </div>
    <!-- Its line is always there, so the window does not move when it fills -->
    <p v-if="isSentence" class="rows-editor__problem" role="alert">{{ problem }}</p>
    <button type="button" class="btn btn--sm rows-editor__add" @click="emit('add')">
      <span class="mdi mdi-plus" />{{ addText }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

/** One or several values, typed one below the other. */
const { input, isSentence = false } = defineProps<{
  rows: string[];
  input: "text" | "time";
  /** Names of rows that are entities; those are shown, not typed. */
  names: Record<string, string>;
  /** Read out for every field. */
  label: string;
  /** Sentences for Assist. */
  isSentence?: boolean;
  /** Why what is typed cannot be applied. */
  problem?: string | null;
}>();

const emit = defineEmits<{
  set: [index: number, text: string];
  add: [];
  remove: [index: number];
  /** Enter in one of the fields. */
  enter: [];
}>();

const { t } = useI18n();

const addText = computed(() => {
  if (isSentence) return t("flow.edit.addSentence");

  return input === "time" ? t("flow.edit.addTime") : t("flow.edit.addRow");
});
</script>

<style scoped>
/* The rows scroll, the button below stays where it is. */
.rows-editor {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  min-height: 0;
}

.rows-editor__rows {
  display: grid;
  flex: 0 1 auto;
  align-content: start;
  gap: 6px;
  width: 100%;
  min-height: 0;
  overflow: auto;
}

.rows-editor__row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.rows-editor__name {
  flex: 1;
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--sunken);
  font-weight: 600;
}

.rows-editor__problem {
  min-height: 2.6em;
  margin: 0;
  color: var(--err);
  font-size: var(--font-size-12);
  line-height: 1.3;
}

.rows-editor__remove {
  flex: none;
  width: 32px;
  height: 32px;
  color: var(--muted);
}
</style>
