<template>
  <span :title="fullText || text || placeholder"
    >{{ text || placeholder }}<SameNameId :entity-id="sameNameId"
  /></span>
</template>

<script setup lang="ts">
import SameNameId from "@/components/common/SameNameId.vue";

/**
 * The words of a thing, a choice or a place on a tile while filling in (FillValue): the text, else
 * the placeholder, and the entity ID after a name another active entity has too (0.17.3, same name
 * twice). The look comes from the tile, which gives this its classes.
 */
defineProps<{
  text: string;
  /** The hint on hovering: all names, where the tile shows two and "+ 2". */
  fullText: string;
  placeholder: string;
  /** Set only when the tile names exactly one entity and its name is double. */
  sameNameId?: string;
}>();
</script>
