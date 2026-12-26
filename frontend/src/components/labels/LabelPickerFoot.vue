<template>
  <!-- The reason of a blocked click takes the footer's place, so the picker keeps its size. -->
  <div class="label-picker-foot">
    <MissingNote v-if="reason" :labels="[]" :reason="reason" data-blocked-reason />
    <template v-else>
      <span class="mdi mdi-information-outline" />{{ t("labels.footer") }}
    </template>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import MissingNote from "@/components/common/MissingNote.vue";

/** The label picker's last line: where labels apply, or why a click did not add one (useLabelPick). */
defineProps<{ reason: string | null }>();

const { t } = useI18n();
</script>

<style scoped>
.label-picker-foot {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 6px 0 0;
  padding: 8px 6px 2px;
  border-top: 1px solid var(--line);
  color: var(--faint);
  font-size: var(--font-size-11-5);
}
</style>
