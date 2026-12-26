<template>
  <span
    class="head-symbol"
    :class="[tone ?? 'head-symbol--plain', { 'head-symbol--pale': isPale }]"
  >
    <AppIcon :icon="icon" :fallback="fallback" />
  </span>
</template>

<script setup lang="ts">
import AppIcon from "@/components/common/AppIcon.vue";

/**
 * The symbol tile in the head of a detail: an entry in the colour of its kind (a new group as the
 * helper it becomes), a blueprint in the blueprint colour, an entity grey. One tile for all heads,
 * so they cannot drift apart (a test names the heads).
 */
defineProps<{
  /** Its own HA icon ("mdi:lamp"); the fallback shows when it has none. */
  icon?: string | null;
  /** MDI class of the symbol shown instead: the kind's, the domain's. */
  fallback: string;
  /** The class with the colour pair ("kind-script", "kind-blueprint"); none: grey. */
  tone?: string;
  /** Paler: a disabled entity. */
  isPale?: boolean;
}>();
</script>

<style scoped>
.head-symbol {
  display: grid;
  place-items: center;
  flex: none;
  width: 46px;
  height: 46px;
  border-radius: 12px;
  font-size: var(--font-size-26);
}

.head-symbol--plain {
  background: var(--sunken);
  color: var(--muted);
}

.head-symbol--pale {
  color: var(--faint);
}
</style>
