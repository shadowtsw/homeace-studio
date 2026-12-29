<template>
  <!-- Saving automatically: a calm status line instead of a toast per save. -->
  <div v-if="autoStatus" class="save-footer save-footer--auto" role="status">
    <span v-if="autoStatus === 'pending'" class="mdi mdi-sync save-footer__spin" />
    <span v-else class="mdi mdi-check-circle-outline save-footer__ok" />
    <span class="save-footer__status">
      {{
        autoStatus === "pending" ? t("save.autoPending") : t("save.autoSaved", { time: savedAt })
      }}
    </span>
    <button
      v-if="canUndoAll"
      type="button"
      class="btn"
      :disabled="isSaving"
      :aria-busy="isSaving"
      :title="t('save.undoAllTitle')"
      @click="emit('undoAll')"
    >
      <span class="mdi mdi-undo" />
      {{ t("save.undoAll") }}
    </button>
  </div>

  <div v-else class="save-footer" role="status">
    <span class="save-footer__dot" />
    <div class="save-footer__text">
      <strong>{{ label ?? t("save.unsaved") }}</strong>
      <small v-if="note">{{ note }}</small>
    </div>
    <MissingNote
      class="save-footer__missing"
      :labels="openLabels ?? []"
      :reason="blocked.shown.value"
    />
    <button type="button" class="btn" :disabled="isSaving" @click="emit('discard')">
      {{ discardLabel ?? t("save.discard") }}
    </button>
    <button
      type="button"
      class="btn btn--primary"
      :class="{ 'btn--dimmed': isIncomplete || Boolean(blockedBy) }"
      :disabled="isSaving"
      :aria-busy="isSaving"
      :aria-disabled="isIncomplete || Boolean(blockedBy) || undefined"
      :title="blockedBy ?? undefined"
      @click="clickSave"
    >
      <span class="mdi mdi-cloud-upload-outline" />
      {{ isSaving ? (savingLabel ?? t("save.saving")) : (saveLabel ?? t("save.save")) }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from "vue-i18n";

import { useBlockedReason } from "@/composables/forms/useBlockedReason";

import MissingNote from "./MissingNote.vue";

const props = defineProps<{
  isSaving: boolean;
  /** A short line below "Ungespeicherte Änderungen", e.g. that HA changed meanwhile. */
  note?: string | null;
  /**
   * Why saving is not possible right now, e.g. a wrong value. Dims the button and is its
   * tooltip; a click says it next to the button and saves nothing.
   */
  blockedBy?: string | null;
  /** The entry the block belongs to, for one that may end within a blink (`useBlockedReason`). */
  briefBlockOf?: string;
  /**
   * A required field is empty (useRequiredFields): the button looks dimmed but still emits
   * "save", whose handler calls check() to mark the fields.
   */
  isIncomplete?: boolean;
  /** The names for "Noch offen: …" from useRequiredFields' openLabels. */
  openLabels?: readonly string[];
  /** Set when the editor saves by itself: waiting for the next save, or saved. */
  autoStatus?: "pending" | "saved" | null;
  /** When the last automatic save happened, e.g. "14:25". */
  savedAt?: string | null;
  /** Offers "Alles rückgängig" (back to how it was when opened). */
  canUndoAll?: boolean;
  /** Other words where nothing exists yet, e.g. "Noch nicht in HA" and "In HA anlegen". */
  label?: string;
  saveLabel?: string;
  savingLabel?: string;
  discardLabel?: string;
}>();

const emit = defineEmits<{ save: []; discard: []; undoAll: [] }>();

const { t } = useI18n();

/** A click while blocked shows the reason until the problem is gone (the shared piece, Fund 19). */
const blocked = useBlockedReason(() => props.blockedBy, {
  briefBlockOf: () => props.briefBlockOf,
});

function clickSave(): void {
  // Required fields first: the handler marks them and puts the cursor into the first one.
  if (props.isIncomplete) {
    emit("save");
    return;
  }
  blocked.run(() => emit("save"));
}
</script>

<style scoped>
/* Sits in the details' footer slot below the scrolling content, so it is always in view. */
.save-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 12px 28px;
  border-top: 1px solid var(--line);
  background: var(--surface);
  box-shadow: 0 -8px 20px rgb(0 0 0 / 14%);
  animation: save-footer-in 0.18s ease-out;
}

.save-footer--auto {
  padding-block: 9px;
  color: var(--muted);
  font-size: var(--font-size-12-5);
  box-shadow: none;
}

.save-footer__status {
  flex: 1;
  min-width: 160px;
}

.save-footer__ok {
  color: var(--ok);
  font-size: var(--font-size-16);
}

.save-footer__spin {
  font-size: var(--font-size-16);
  animation: save-footer-spin 1.2s linear infinite;
}

@keyframes save-footer-spin {
  to {
    transform: rotate(360deg);
  }
}

.save-footer__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--warn);
}

.save-footer__text {
  flex: 1;
  min-width: 160px;
  display: grid;
}

.save-footer__text strong {
  color: var(--warn);
  font-size: var(--font-size-13);
}

.save-footer__text small {
  color: var(--muted);
  font-size: var(--font-size-12);
}

.save-footer__missing {
  margin: 0;
}

@keyframes save-footer-in {
  from {
    transform: translateY(100%);
    opacity: 0;
  }
}

@media (max-width: 820px) {
  .save-footer {
    padding-inline: max(16px, env(safe-area-inset-left, 0px));
    padding-bottom: calc(10px + env(safe-area-inset-bottom, 0px));
  }

  .save-footer .btn--primary {
    flex: 1;
    justify-content: center;
  }
}

@media (prefers-reduced-motion: reduce) {
  .save-footer,
  .save-footer__spin {
    animation: none;
  }
}
</style>
