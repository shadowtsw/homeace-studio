<template>
  <InlineNameInput
    :value="entry.name"
    :label="label"
    :draft="kept?.draft"
    :is-busy="kept?.isSaving"
    @save="(name) => emit('save', name)"
    @cancel="emit('cancel')"
  />
</template>

<script setup lang="ts">
import { computed } from "vue";

import InlineNameInput from "@/components/common/InlineNameInput.vue";
import { useStudioStore } from "@/stores/studioStore";
import type { Entry } from "@/types/entry";

/**
 * The name of an entry typed in place, in its list row or in the title: the same field at both
 * places. While the name is being saved it stays with the typed name; after a failed save it is
 * still open with that name, so nothing typed is lost (0.17.3, Session 146 point 2).
 */
const props = defineProps<{
  entry: Entry;
  label: string;
}>();

const emit = defineEmits<{
  save: [name: string];
  cancel: [];
}>();

const studio = useStudioStore();
/** What the rename in place of this entry keeps: the typed name and whether it is being saved. */
const kept = computed(() =>
  studio.renaming?.entityId === props.entry.entityId ? studio.renaming : null,
);
</script>
