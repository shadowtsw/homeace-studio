<template>
  <button
    v-if="cleanup.isHintCompact"
    class="cleanup-hint-line"
    type="button"
    @click="cleanup.open()"
  >
    <span class="mdi mdi-auto-fix" />
    <span>{{ t("cleanup.hintLine", { count: proposals.length }, proposals.length) }}</span>
  </button>
  <div v-else class="cleanup-hint">
    <span class="mdi mdi-auto-fix cleanup-hint__icon" />
    <div>
      <b>{{ t("cleanup.hintTitle") }}</b>
      {{ t("cleanup.hintText", { count: proposals.length, example }, proposals.length) }}
      <div class="cleanup-hint__buttons">
        <button class="btn btn--primary" type="button" @click="cleanup.open()">
          {{ t("cleanup.hintShow") }}
        </button>
        <button class="btn cleanup-hint__later" type="button" @click="cleanup.putOffHint()">
          {{ t("cleanup.hintLater") }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useCleanupStore } from "@/stores/cleanupStore";

/** Hint above the folders while the tidy-up assistant has proposals. */
const { t } = useI18n();
const cleanup = useCleanupStore();
const { proposals } = storeToRefs(cleanup);

const example = computed(() => {
  const first = proposals.value[0];

  if (!first) return "";

  return first.kind === "split" ? first.from : first.names.join(t("cleanup.and"));
});
</script>

<style scoped>
.cleanup-hint {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin: 2px 2px 12px;
  padding: 10px 10px 10px 11px;
  border-radius: var(--radius-md);
  background: var(--accent-soft);
  color: var(--muted);
  font-size: var(--font-size-12-5);
  line-height: 1.4;
}

.cleanup-hint b {
  display: block;
  margin-bottom: 1px;
  color: var(--fg);
  font-size: var(--font-size-13);
}

.cleanup-hint__icon {
  margin-top: 1px;
  color: var(--accent);
  font-size: var(--font-size-18);
}

.cleanup-hint__buttons {
  display: flex;
  gap: 4px;
  margin-top: 8px;
}

.cleanup-hint__buttons .btn {
  height: 28px;
  padding: 0 10px;
  font-size: var(--font-size-12-5);
}

.cleanup-hint__later {
  border-color: transparent;
  background: transparent;
}

.cleanup-hint-line {
  display: flex;
  align-items: center;
  gap: 8px;
  width: calc(100% - 4px);
  margin: 2px 2px 10px;
  padding: 6px 10px;
  border: 0;
  border-radius: 8px;
  background: none;
  color: var(--muted);
  cursor: pointer;
  font: inherit;
  font-size: var(--font-size-12-5);
  text-align: left;
}

.cleanup-hint-line .mdi {
  color: var(--accent);
  font-size: var(--font-size-16);
}

.cleanup-hint-line:hover {
  background: var(--accent-soft);
  color: var(--fg);
}
</style>
