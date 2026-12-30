<template>
  <p v-if="elsewhere" class="unread-hint" data-deps-unread>
    <span class="mdi mdi-eye-off-outline" />
    <span>{{ t("deps.unread", { names: elsewhere }) }}</span>
  </p>
  <p v-if="failed" class="unread-hint" data-deps-read-failed>
    <span class="mdi mdi-eye-off-outline" />
    <span>{{ t("deps.readFailed", { names: failed }) }}</span>
  </p>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { UnreadFlow } from "@/services/dependenciesService";
import { listedNames } from "@/utils/entries/listedNames";

/**
 * Under every list of who uses something, and where HomeAce says that nobody does: the automations
 * and scripts disabled in Home Assistant that it could not read (Fund 116) and the template helpers
 * (0.18), named, so nobody takes the list for complete. One line for those in no file Home Assistant
 * hands out, one for those it did not hand out this time.
 */
const props = defineProps<{
  unread: readonly UnreadFlow[];
}>();

const { t } = useI18n();

const namesOf = (flows: UnreadFlow[]): string =>
  listedNames({ names: flows.map((flow) => flow.name), moreKey: "deps.unreadMore" });

const elsewhere = computed(() => namesOf(props.unread.filter((flow) => !flow.isFailed)));
const failed = computed(() => namesOf(props.unread.filter((flow) => flow.isFailed)));
</script>

<style scoped>
.unread-hint {
  display: flex;
  gap: 6px;
  margin: 8px 2px 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}
</style>
