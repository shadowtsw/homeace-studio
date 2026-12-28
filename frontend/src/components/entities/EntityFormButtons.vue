<template>
  <div class="entity-form-buttons">
    <span v-if="$slots.default" class="entity-form-buttons__hint"><slot /></span>
    <MissingNote :labels="[]" :reason="lock.shown.value" data-blocked-reason />
    <button class="btn" type="button" :disabled="!isReady" @click="emit('reset')">
      {{ t("common.reset") }}
    </button>
    <button
      class="btn btn--primary"
      :class="{ 'btn--dimmed': isReady && lock.isBlocked.value }"
      type="submit"
      :disabled="!isReady"
      :aria-busy="isSaving"
      :aria-disabled="lock.isBlocked.value || undefined"
      :title="lock.reason.value ?? undefined"
    >
      {{ t("common.save") }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import MissingNote from "@/components/common/MissingNote.vue";
import type { useBlockedReason } from "@/composables/forms/useBlockedReason";

/** "Zurücksetzen" and "Speichern" of an entity's cards; the slot is the hint in front of them. */
defineProps<{
  /** Something is edited, and nothing is being saved. */
  isReady: boolean;
  isSaving: boolean;
  /** From `useEntitySaveLock`; the form's submit goes through its `run`. */
  lock: ReturnType<typeof useBlockedReason>;
}>();

const emit = defineEmits<{ reset: [] }>();

const { t } = useI18n();
</script>

<style scoped>
.entity-form-buttons {
  display: flex;
  grid-column: 1 / -1;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.entity-form-buttons__hint {
  flex: 1;
  color: var(--faint);
  font-size: var(--font-size-12-5);
}
</style>
