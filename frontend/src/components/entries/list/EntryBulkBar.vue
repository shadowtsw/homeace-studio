<template>
  <div ref="bar" class="entry-bulk" role="toolbar" :aria-label="t('list.bulk')">
    <b>{{ t("list.checkedCount", { count }) }}</b>
    <MissingNote
      class="entry-bulk__why"
      :labels="[]"
      :reason="waiting.shown.value"
      data-blocked-reason
    />
    <button
      class="btn btn--primary"
      type="button"
      :class="{ 'btn--dimmed': isWaiting }"
      :aria-disabled="isWaiting || undefined"
      :title="waitTitle"
      @click="waiting.run(() => emit('move'))"
    >
      <span class="mdi mdi-folder-move-outline" />{{ t("list.moveTo") }}
    </button>
    <button
      class="btn"
      type="button"
      :class="{ 'btn--dimmed': isWaiting }"
      :aria-disabled="isWaiting || undefined"
      :title="waitTitle"
      @click="waiting.run(() => emit('setArea'))"
    >
      <span class="mdi mdi-map-marker-outline" />{{ t("areas.set.button") }}
    </button>
    <button
      class="btn"
      type="button"
      :class="{ 'btn--dimmed': isWaiting }"
      :aria-disabled="isWaiting || undefined"
      :title="waitTitle"
      data-label-toggle
      @click="waiting.run(() => bar && emit('label', bar))"
    >
      <span class="mdi mdi-label-outline" />{{ t("labels.add") }}
    </button>
    <button
      class="btn"
      type="button"
      :class="{ 'btn--dimmed': isWaiting }"
      :aria-disabled="isWaiting || undefined"
      :title="waitTitle"
      @click="waiting.run(() => emit('takeOut'))"
    >
      {{ t("list.takeOut") }}
    </button>
    <button
      class="btn entry-bulk__quiet"
      type="button"
      :class="{ 'btn--dimmed': isWaiting }"
      :aria-disabled="isWaiting || undefined"
      :title="waitTitle"
      @click="waiting.run(() => emit('checkAll'))"
    >
      {{ t("list.checkAll") }}
    </button>
    <button
      class="icon-btn"
      type="button"
      :aria-label="t('list.clearChecked')"
      :title="t('list.clearChecked')"
      @click="emit('clear')"
    >
      <span class="mdi mdi-close" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import MissingNote from "@/components/common/MissingNote.vue";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";

/**
 * The selection bar while entries are ticked: into a folder, an area, labels, out of the folder,
 * all, none.
 */
const props = defineProps<{
  count: number;
  /** Ticked rows are on their way into a folder: the bar waits, with its reason (0.17.0). */
  isWaiting?: boolean;
}>();

const emit = defineEmits<{
  move: [];
  setArea: [];
  /** "Label": the picker opens next to the bar and never covers it. */
  label: [bar: HTMLElement];
  takeOut: [];
  checkAll: [];
  clear: [];
}>();

const { t } = useI18n();
const waitTitle = computed(() => (props.isWaiting ? t("list.waitForMove") : undefined));
/** While a move runs the buttons are dimmed; a click says why (Fund 19). */
const waiting = useBlockedReason(waitTitle);
const bar = useTemplateRef<HTMLElement>("bar");
</script>

<style scoped>
.entry-bulk__why {
  margin: 0;
}

.entry-bulk {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding: 8px 8px 8px 12px;
  border-radius: var(--radius-md);
  background: var(--accent-soft);
}

.entry-bulk b {
  margin-right: auto;
  color: var(--accent);
  font-size: var(--font-size-13);
}

.entry-bulk .btn {
  height: 30px;
  padding: 0 10px;
  font-size: var(--font-size-12-5);
}

.entry-bulk__quiet {
  border-color: transparent;
  background: transparent;
}
</style>
