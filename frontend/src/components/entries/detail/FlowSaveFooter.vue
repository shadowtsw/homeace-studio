<template>
  <SaveFooter
    :is-saving="editorStore.isSaving"
    :note="note"
    @save="emit('save')"
    @discard="editorStore.discard()"
  />
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import SaveFooter from "@/components/common/SaveFooter.vue";
import { useRunningNote } from "@/composables/blueprints/useRunningNote";
import { useEditorStore } from "@/stores/editorStore";

/**
 * The save footer of the flow editor, shown while the flow has unsaved edits. Its note says what
 * saving does beyond saving: it overwrites a change made in HA meanwhile, or it ends a run in
 * progress (0.17.3, Fund 114; the line of the values view of a blueprint automation). A hint, never
 * a lock.
 */
const props = defineProps<{ entityId: string }>();

const emit = defineEmits<{ save: [] }>();

const { t } = useI18n();
const editorStore = useEditorStore();
const { isRunning } = useRunningNote({ entityId: () => props.entityId, isWanted: () => true });

const note = computed(() => {
  if (editorStore.hasRemoteChange) return t("save.remoteChanged");
  return isRunning.value ? t("save.runningNote") : null;
});
</script>
