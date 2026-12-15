<template>
  <VersionTargetDialog
    v-if="versions.move"
    mode="move"
    :number="versions.move.number"
    :rows="versions.move.rows"
    :changes="versions.move.changes"
    :changes-from="versions.move.changesFrom"
    :is-from-entry="versions.move.isFromEntry"
    :is-busy="versions.isBusy"
    @cancel="versions.closeMove()"
    @confirm="(picked) => versions.confirmMove(picked)"
    @fill="fill"
  />
</template>

<script setup lang="ts">
import { useBlueprintVersionsStore } from "@/stores/blueprintVersionsStore";

import VersionTargetDialog from "./versions/VersionTargetDialog.vue";

/**
 * "Auf Version N umstellen …" (E3 c): one dialog for the blueprint's "Benutzt von", an automation's
 * head and the check-up. "Wert eintragen …" opens the automation with the tiles of version N.
 */
const emit = defineEmits<{ open: [entityId: string] }>();

const versions = useBlueprintVersionsStore();

function fill(entityId: string): void {
  if (versions.startFilling(entityId)) emit("open", entityId);
}
</script>
