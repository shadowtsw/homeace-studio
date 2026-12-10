<template>
  <!-- A field HomeAce Studio cannot change here: looks like the field, with a lock; the hint below
       it (in the FormField) says why. A long text ends with "…", the whole text is the tooltip. -->
  <button :id="id" class="field-input locked-field" type="button" :title="text" disabled>
    <span>{{ text }}</span>
    <span class="mdi mdi-lock-outline" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
/**
 * A locked field (docs/ui/layout.md → Consistency): the value as HA has it, greyed with a lock.
 * Used by the area of an entity named like its device and by template settings HA does not let
 * change after creating.
 */
defineProps<{
  /** The value as shown, e.g. "Bathroom (vom Gerät Bathroom thermostat)". */
  text: string;
  id?: string;
}>();
</script>

<style scoped>
.locked-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  text-align: left;
  cursor: not-allowed;
}

.locked-field span:first-child {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
</style>
