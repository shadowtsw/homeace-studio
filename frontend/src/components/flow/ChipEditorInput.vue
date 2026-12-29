<template>
  <textarea
    v-if="isMultiline"
    v-model="text"
    class="field-input chip-editor__area"
    rows="4"
    spellcheck="false"
    data-chip-input
  />

  <div v-else class="chip-editor__line">
    <div class="chip-editor__row">
      <input
        v-model="text"
        class="field-input"
        :type="type"
        :step="limits.step ?? step"
        :min="limits.min"
        :max="limits.max"
        autocomplete="off"
        data-chip-input
        @keydown.enter="emit('enter')"
      />
      <span v-if="limits.unit" class="chip-editor__unit">
        {{ shownUnit(limits.unit, unitWords) }}
      </span>
    </div>
    <p v-if="isChecked" class="chip-editor__limits" data-limits-note>{{ limitsNote }}</p>
  </div>
</template>

<script setup lang="ts">
import { toRef } from "vue";

import { useNumberLimits } from "@/composables/flow/useNumberLimits";
import { useTimeUnitWords } from "@/composables/texts/useTimeUnitWords";
import type { ValueEditor } from "@/types/editor";
import { shownUnit } from "@/utils/timeUnit";

/** The chip editor's field for one typed value: a number with its unit, a time, a date or a text. */
const props = defineProps<{
  editor: ValueEditor;
  /** The `type` and `step` of the one-line field. */
  type: string;
  step: number | "any" | undefined;
  /** A text over several lines. */
  isMultiline: boolean;
}>();

const emit = defineEmits<{ enter: [] }>();

/** A number field gives a number while it holds one. */
const text = defineModel<string | number>({ required: true });

const unitWords = useTimeUnitWords();
const {
  limits,
  isChecked,
  note: limitsNote,
} = useNumberLimits({
  editor: toRef(props, "editor"),
  text,
});
</script>

<style scoped>
.chip-editor__row {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* Two lines from the start, so the sentence moves nothing when it appears */
.chip-editor__limits {
  min-height: calc(2 * 1.4em);
  margin: 8px 0 0;
  color: var(--muted);
  font-size: var(--font-size-12);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.chip-editor__unit {
  color: var(--muted);
  font-weight: 600;
}

.chip-editor__area {
  height: auto;
  min-height: 90px;
  padding: 8px 10px;
  resize: vertical;
  line-height: 1.45;
}
</style>
