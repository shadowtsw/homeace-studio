<template>
  <!-- Next to the save or create button, after a click while required fields were empty. -->
  <p v-if="labels.length" class="missing-note" role="alert">
    <span class="mdi mdi-alert-circle-outline" />
    {{ t("required.open", { names: labels.join(", ") }) }}
  </p>
  <p v-else-if="reason" class="missing-note" role="alert">
    <span class="mdi mdi-alert-circle-outline" />
    {{ reason }}
  </p>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

/** "Noch offen: Name, Minimum", or another reason the click did not save. */
defineProps<{
  labels: readonly string[];
  /** Shown when nothing is missing but saving is not possible anyway, e.g. a wrong value. */
  reason?: string | null;
}>();

const { t } = useI18n();
</script>

<style scoped>
.missing-note {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0 auto 0 0;
  color: var(--warn);
  font-size: var(--font-size-12-5);
  font-weight: 600;
}
</style>
