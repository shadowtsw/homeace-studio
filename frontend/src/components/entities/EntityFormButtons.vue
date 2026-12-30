<template>
  <div class="entity-form-buttons">
    <!-- One place for the hint and for what comes instead of it. The longest sentences hold it open
         (unseen, no text of the page), so nothing moves when one of them comes or goes -->
    <div class="entity-form-buttons__say">
      <span
        v-for="text in reserved"
        :key="text"
        class="entity-form-buttons__room"
        :data-room="text"
      />
      <MissingNote
        v-if="lock?.shown.value"
        :labels="[]"
        :reason="lock.shown.value"
        data-blocked-reason
      />
      <p v-else-if="isOvertaken" class="entity-form-buttons__news" role="status" data-overtaken>
        <span class="mdi mdi-alert-circle-outline" />
        {{ t("save.remoteChanged") }}
      </p>
      <span v-else-if="hint" class="entity-form-buttons__hint">{{ hint }}</span>
    </div>
    <button class="btn" type="button" :disabled="!isReady" @click="emit('reset')">
      {{ t("common.reset") }}
    </button>
    <button
      class="btn btn--primary"
      :class="{ 'btn--dimmed': isReady && lock?.isBlocked.value }"
      type="submit"
      :disabled="!isReady"
      :aria-busy="isSaving"
      :aria-disabled="lock?.isBlocked.value || undefined"
      :title="lock?.reason.value ?? undefined"
    >
      {{ t("common.save") }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import MissingNote from "@/components/common/MissingNote.vue";
import type { useBlockedReason } from "@/composables/forms/useBlockedReason";

/** "Zurücksetzen" and "Speichern" of the cards under "Eigenschaften", and what there is to say in front of them. */
const props = defineProps<{
  /** Something is edited, and nothing is being saved. */
  isReady: boolean;
  isSaving: boolean;
  /** From `useEntitySaveLock`; the form's submit goes through its `run`. Entries have none. */
  lock?: ReturnType<typeof useBlockedReason>;
  /** HA has something newer in an edited field: "Speichern" overwrites it (Fund 144). */
  isOvertaken: boolean;
  /** What stands there otherwise. */
  hint?: string;
}>();

const emit = defineEmits<{ reset: [] }>();

const { t } = useI18n();
const reserved = computed(() => [
  ...(props.hint ? [props.hint] : []),
  t("save.remoteChanged"),
  ...(props.lock ? [t("save.earlier.blockedAway")] : []),
]);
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

/* Beside the buttons where a sentence has room, else in a row above them */
.entity-form-buttons__say {
  display: grid;
  flex: 1 1 260px;
  align-items: center;
  font-size: var(--font-size-12-5);
}

.entity-form-buttons__say > * {
  grid-area: 1 / 1;
  margin: 0;
}

.entity-form-buttons__room {
  visibility: hidden;
  /* The icon in front of the sentence and its gap */
  padding-left: 20px;
  font-weight: 600;
}

.entity-form-buttons__room::before {
  content: attr(data-room);
}

.entity-form-buttons__hint {
  color: var(--faint);
}

.entity-form-buttons__news {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--warn);
  font-weight: 600;
}
</style>
