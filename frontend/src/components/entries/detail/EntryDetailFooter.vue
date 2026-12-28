<template>
  <!-- The save footer: the flow's here, helper settings and scenes teleport theirs in. -->
  <div id="entry-detail-footer" class="entry-detail-footer">
    <FlowSaveFooter v-if="hasFlowEdits" :entity-id="entityId" @save="emit('saveFlow')" />
    <template v-else>
      <!-- With unsaved edits the save footer says it -->
      <EarlierLine :entity-id="entityId" />
      <VersionSaveNote v-if="!editorStore.isDirty" :entity-id="entityId" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import EarlierLine from "@/components/common/EarlierLine.vue";
import VersionSaveNote from "@/components/versions/VersionSaveNote.vue";
import { useEditorStore } from "@/stores/editorStore";

import FlowSaveFooter from "./FlowSaveFooter.vue";

/** Below the scrolling part of an entry's details, always in view. */
const props = defineProps<{
  entityId: string;
  hasFlow: boolean;
}>();

const emit = defineEmits<{ saveFlow: [] }>();

const editorStore = useEditorStore();
const hasFlowEdits = computed(() => props.hasFlow && editorStore.isDirty);
</script>

<style scoped>
.entry-detail-footer {
  flex: none;
}
</style>
