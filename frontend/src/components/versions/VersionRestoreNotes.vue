<template>
  <div class="restore-notes">
    <p class="version-dialog__keep restore-notes__keep">{{ t("versions.compare.restoreKeep") }}</p>
    <RunningLine
      :text="isRunning ? t('versions.compare.runningRestore') : null"
      :keeps-place="isFlow"
    />
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import RunningLine from "@/components/common/RunningLine.vue";
import { useRunningNote } from "@/composables/blueprints/useRunningNote";
import { FLOW_KINDS } from "@/constants/entries";
import type { Entry } from "@/types/entry";

/**
 * What "Zurückholen bestätigen" does beyond bringing the version back, said before the click: the
 * state of now stays a version, and a run in progress ends, because HA reloads the flow (0.17.3,
 * Fund 114). Only automations and scripts run; for them the line keeps its place.
 */
const props = defineProps<{ entry: Entry }>();

const { t } = useI18n();
const isFlow = FLOW_KINDS.includes(props.entry.kind);
const { isRunning } = useRunningNote({
  entityId: () => props.entry.entityId,
  isWanted: () => isFlow,
});
</script>

<style scoped>
.restore-notes {
  display: grid;
  gap: 4px;
}

/* Reads like the notes of the dialog's bar (VersionDialogFrame) */
.restore-notes__keep {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}
</style>
