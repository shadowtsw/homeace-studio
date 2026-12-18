<template>
  <div v-if="noteText || canRemove || needsApply" class="chip-editor-end">
    <!-- A line before the change: why a state offers no setting on a blueprint's recipe page
         (R36-6), what follows a trigger's new ID (G2) -->
    <p v-if="noteText" class="chip-editor__keep" data-chip-note>{{ noteText }}</p>
    <!-- Why "Entfernen" is grey, said before the click: the last limit of a numeric state, a
         trigger ID a condition asks for -->
    <p
      v-if="canRemove && keepText"
      id="chip-editor-keep-why"
      class="chip-editor__keep"
      data-keep-reason
    >
      {{ keepText }}
    </p>
    <div v-if="canRemove || needsApply" class="chip-editor__buttons">
      <button
        v-if="canRemove"
        type="button"
        class="btn"
        :disabled="Boolean(keepText)"
        :title="keepText || undefined"
        :aria-describedby="keepText ? 'chip-editor-keep-why' : undefined"
        data-chip-remove
        @click="emit('remove')"
      >
        {{ t("flow.edit.remove") }}
      </button>
      <button
        v-if="needsApply"
        type="button"
        class="btn btn--primary"
        :disabled="isBlocked"
        @click="emit('apply')"
      >
        {{ t("flow.edit.apply") }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { ChipEdit } from "@/types/editor";

/** The end of the chip editor: its lines before the change, "Entfernen" and "Übernehmen". */
const props = defineProps<{
  edit: ChipEdit;
  /** A line the page adds (a blueprint's recipe page); else the edit's own one. */
  note?: string | null;
  canRemove: boolean;
  needsApply: boolean;
  /** What is typed would be refused; the editor says why. */
  isBlocked: boolean;
}>();

const emit = defineEmits<{ remove: []; apply: [] }>();

const { t } = useI18n();

const noteText = computed(() => props.note || props.edit.note || "");
/** Why "Entfernen" is grey: HA saves no numeric state without a limit (R36-6), or the edit's own. */
const keepText = computed(
  () => props.edit.keepNote ?? (props.edit.keepReason ? t("flow.edit.keepLastLimit") : ""),
);
</script>

<style scoped>
.chip-editor-end {
  display: grid;
  gap: 8px;
}

.chip-editor__keep {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.4;
  text-align: right;
}

.chip-editor__buttons {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}
</style>
