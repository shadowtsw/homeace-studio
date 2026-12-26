<template>
  <span v-if="marks.hasMissing" class="flow-fold-mark" data-fold-missing>
    <span class="mdi mdi-alert-circle-outline" />{{ t("flow.fold.missing") }}
  </span>
  <span v-if="marks.hasGone" class="flow-fold-mark flow-fold-mark--gone" data-fold-gone>
    <span class="mdi mdi-alert-circle-outline" />{{ t("flow.fold.gone") }}
  </span>
  <!-- A loop or group left empty inside: what HA does with it stays in sight (Session 101) -->
  <span
    v-for="note in notes"
    :key="note.key"
    class="flow-fold-mark"
    :class="{ 'flow-fold-mark--quiet': !note.isBlocking }"
    :title="noteText(note)"
    :data-fold-note="note.key"
  >
    <span class="mdi mdi-alert-circle-outline" />{{ t(markKey(note)) }}
  </span>
</template>

<script setup lang="ts">
import { computed, inject } from "vue";
import { useI18n } from "vue-i18n";

import { FLOW_IN_DISABLED } from "@/composables/flow/flowEditing";
import type { DisplayBlock } from "@/types/editor";
import { type AlwaysNote, emptyListNotesIn, noteLeadKey } from "@/utils/flow/branchNotes";
import { foldMarks } from "@/utils/flow/foldMarks";

/** What a folded block keeps visible at its head: a value missing, an entity gone, an empty list. */
const props = defineProps<{ block: DisplayBlock }>();

const { t } = useI18n();
const marks = computed(() => foldMarks(props.block));
/** Under a disabled block nothing runs, so no mark says what would: as unfolded (finding 10). */
const isAboveOff = inject(FLOW_IN_DISABLED, null);
const notes = computed(() => (isAboveOff?.value ? [] : emptyListNotesIn(props.block)));

/** The short mark; a list with only disabled conditions is not called empty. */
const markKey = (note: AlwaysNote): string =>
  `flow.fold.${note.key}${note.isActiveOnly ? "Active" : ""}`;

/** The full words of the note, in the tooltip: the head only keeps the short mark. */
const noteText = (note: AlwaysNote): string =>
  t(`flow.branch.${note.key}`, { lead: t(`flow.branch.${noteLeadKey(note)}`) });
</script>

<style scoped>
.flow-fold-mark {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 3px;
  padding: 0 7px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--warn) 16%, transparent);
  color: var(--warn);
  font-size: var(--font-size-12);
  font-weight: 700;
  line-height: 20px;
  white-space: nowrap;
}

.flow-fold-mark--gone {
  background: color-mix(in srgb, var(--err) 14%, transparent);
  color: var(--err);
}

/* An empty group that counts as met: a note, not a warning */
.flow-fold-mark--quiet {
  background: color-mix(in srgb, var(--muted) 16%, transparent);
  color: var(--muted);
}
</style>
