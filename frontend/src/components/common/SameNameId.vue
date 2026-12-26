<template>
  <!-- The space stays in the text: copied or read out, name and ID must not become one word. Where
       the name's box has a gap of its own (a chip of the flow), the space at the line's start shows
       nothing and the gap draws the room. -->
  <span v-if="entityId" class="same-name-id mono" data-same-name-id>{{ ` ${entityId}` }}</span>
</template>

<script setup lang="ts">
/**
 * The entity ID small and grey after a name that another active entity has too (0.17.3, same name
 * twice): for places that show only the name (a chip of the flow, a value on a tile). Rows show the
 * ID in their second line instead, as with "Technische Details". Whether a name is double is
 * `lookupsStore.doubleNameIds`; without an ID nothing is drawn.
 */
defineProps<{ entityId?: string | null }>();
</script>

<style scoped>
.same-name-id {
  color: var(--faint);
  font-size: var(--font-size-11-5);
  font-weight: 500;
}
</style>
