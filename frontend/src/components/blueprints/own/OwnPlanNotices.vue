<template>
  <!-- Said before saving (owner 10.12.): what happens to the file changed outside, what drops, names -->
  <div v-if="notices.length > 0" class="plan-notices">
    <p
      v-for="notice in notices"
      :key="notice.kind"
      class="plan-notices__note"
      :data-own-notice="notice.kind"
    >
      <span class="mdi" :class="notice.icon" />
      <span>{{ notice.text }}</span>
    </p>
  </div>
</template>

<script setup lang="ts">
import type { PlanNotice } from "@/utils/blueprints/planNotices";

/**
 * The notices above the save line of an own blueprint (`footerNoticesOf`), and of a new one before
 * it is saved (names HA does not know there, 0.17.3, Fund 86 and 101).
 */
defineProps<{
  notices: readonly PlanNotice[];
}>();
</script>

<style scoped>
.plan-notices {
  display: grid;
  gap: 6px;
  padding: 10px 28px 0;
  border-top: 1px solid var(--line);
  background: var(--surface);
}

.plan-notices__note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  padding: 10px 12px;
  border: 1px solid var(--warn);
  border-radius: var(--radius-md);
  background: var(--warn-soft);
  color: var(--fg);
  font-size: var(--font-size-13);
}

.plan-notices__note > .mdi {
  color: var(--warn);
}

@media (max-width: 820px) {
  .plan-notices {
    padding-right: 16px;
    padding-left: 16px;
  }
}
</style>
