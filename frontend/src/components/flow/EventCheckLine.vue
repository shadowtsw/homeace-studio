<template>
  <!-- The block's hint look comes from FlowBlock: this paragraph is its own element there -->
  <p v-if="line" class="flow-block__hint" data-event-check>
    {{ line.text }}
    <button
      v-if="line.more && editing?.isEditable.value"
      type="button"
      class="text-link"
      data-event-check-more
      @click="(event: MouseEvent) => line?.more?.open(event.currentTarget as HTMLElement)"
    >
      {{ line.more.label }}
    </button>
  </p>
</template>

<script setup lang="ts">
import { computed, inject } from "vue";

import { FLOW_EDITING, FLOW_EVENT_LINES } from "./flowEditing";

/**
 * The line under an event trigger of an entity that sends values (0.17.0, Fund 18), and in an
 * editable flow the link "Weitere Taste prüfen …" that opens the value menu for it (Fund 29).
 */
const props = defineProps<{ blockId: string }>();

const editing = inject(FLOW_EDITING, null);
const eventLines = inject(FLOW_EVENT_LINES, null);
const line = computed(() => eventLines?.lines.value.get(props.blockId) ?? null);
</script>
