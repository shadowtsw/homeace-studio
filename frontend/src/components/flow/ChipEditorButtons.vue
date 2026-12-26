<template>
  <div v-if="noteText || canRemove || needsApply" class="chip-editor-end">
    <!-- What is typed or picked leads to, while it is (an ID another trigger has, Session 108) -->
    <p v-if="edit.liveNote" class="chip-editor__live" aria-live="polite" data-chip-live-note>
      {{ edit.liveNote(values) }}
    </p>
    <!-- A line before the change: why a state offers no setting on a blueprint's recipe page
         (R36-6), what follows a trigger's new ID (G2) -->
    <p v-if="noteText" class="chip-editor__keep" :title="noteTitle || undefined" data-chip-note>
      {{ noteText }}
    </p>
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
  /** What is typed or picked right now, for the edit's live line. */
  values: string[];
  canRemove: boolean;
  needsApply: boolean;
  /** What is typed would be refused; the editor says why. */
  isBlocked: boolean;
}>();

const emit = defineEmits<{ remove: []; apply: [] }>();

const { t } = useI18n();

const noteText = computed(() => props.note || props.edit.note || "");
/** Every name the edit's own line shortened („und 2 weitere“), when pointing at it. */
const noteTitle = computed(() => (props.note ? "" : (props.edit.noteTitle ?? "")));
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
  font-size: var(--font-size-12);
  line-height: 1.4;
  text-align: right;
}

/* Under the field; three lines from the start, so nothing moves while typing, longer ones scroll */
.chip-editor__live {
  height: calc(3 * 1.4em);
  margin: 0;
  overflow: auto;
  color: var(--muted);
  font-size: var(--font-size-12);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.chip-editor__buttons {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}
</style>
