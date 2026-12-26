<template>
  <BlueprintMoveDialog @open="(entityId) => emit('open', entityId)" />
  <BlueprintDeleteDialog />
  <OwnStartDialog />
</template>

<script setup lang="ts">
import BlueprintDeleteDialog from "./BlueprintDeleteDialog.vue";
import BlueprintMoveDialog from "./BlueprintMoveDialog.vue";
import OwnStartDialog from "./own/OwnStartDialog.vue";

/** The blueprint dialogs the whole page shares: moving to a version, deleting, "daraus machen". */
const emit = defineEmits<{
  /** "Wert eintragen …" while moving onto a newer blueprint version: the page opens it. */
  open: [entityId: string];
}>();
</script>
