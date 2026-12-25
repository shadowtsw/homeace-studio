<template>
  <button
    class="btn keep-more"
    type="button"
    :disabled="isBusy"
    :title="t('history.keepMoreHint')"
    @click="emit('keep')"
  >
    {{ t("history.keepMore", { count: KEEP_MORE_RUNS }) }}
  </button>
  <RunningLine class="keep-more__running" :text="isRunning ? t('history.keepRunning') : null" />
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import RunningLine from "@/components/common/RunningLine.vue";
import { useRunningNote } from "@/composables/blueprints/useRunningNote";
import { KEEP_MORE_RUNS } from "@/constants/traces";

/**
 * "Die letzten 20 merken" on the "Verlauf" tab. It writes `trace: stored_traces` into the flow's
 * config, so HA reloads the flow and a run in progress ends: the line under the button says so
 * before the click (0.17.3, Fund 114). A hint, never a lock.
 */
const props = defineProps<{ entityId: string; isBusy: boolean }>();

const emit = defineEmits<{ keep: [] }>();

const { t } = useI18n();
const { isRunning } = useRunningNote({ entityId: () => props.entityId, isWanted: () => true });
</script>

<style scoped>
.keep-more {
  display: flex;
  height: 28px;
  margin-top: 6px;
  padding: 0 10px;
  font-size: var(--font-size-12-5);
}

.keep-more__running {
  margin-top: 6px;
}
</style>
