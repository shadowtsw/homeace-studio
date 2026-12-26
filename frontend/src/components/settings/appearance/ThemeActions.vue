<template>
  <div class="theme-actions">
    <span class="theme-actions__text">
      <b>{{ themeName(themeStore.theme) }}</b>
      <small>{{ hint }}</small>
    </span>
    <template v-if="isOwn">
      <button class="btn btn--sm" type="button" @click="editOwn">
        <span class="mdi mdi-palette-outline" />{{ t("settings.appearance.editor.editOwn") }}
      </button>
      <button class="btn btn--sm" type="button" @click="sharing.exportFile(themeStore.theme)">
        <span class="mdi mdi-download-outline" />{{ t("settings.appearance.export") }}
      </button>
      <button class="btn btn--sm" type="button" @click="sharing.copyText(themeStore.theme)">
        <span class="mdi mdi-content-copy" />{{ t("settings.appearance.copy") }}
      </button>
      <button class="btn btn--sm" type="button" @click="isConfirmingDelete = true">
        <span class="mdi mdi-delete-outline" />{{ t("settings.appearance.delete") }}
      </button>
    </template>
    <!-- Both make a new own theme: dimmed when all are used, a click says why (Fund 19) -->
    <template v-else>
      <MissingNote :labels="[]" :reason="fullBlocked.shown.value" data-blocked-reason />
      <button
        v-if="isHaTheme"
        class="btn btn--sm"
        :class="{ 'btn--dimmed': fullBlocked.isBlocked.value }"
        type="button"
        :aria-disabled="fullBlocked.isBlocked.value || undefined"
        :title="fullBlocked.reason.value ?? undefined"
        @click="fullBlocked.run(takeHaAsOwn)"
      >
        <span class="mdi mdi-palette-outline" />{{ t("settings.appearance.takeHaAsOwn") }}
      </button>
      <button
        v-else
        class="btn btn--sm"
        :class="{ 'btn--dimmed': fullBlocked.isBlocked.value }"
        type="button"
        :aria-disabled="fullBlocked.isBlocked.value || undefined"
        :title="fullBlocked.reason.value ?? undefined"
        @click="fullBlocked.run(editCopy)"
      >
        <span class="mdi mdi-content-duplicate" />{{ t("settings.appearance.editor.editCopy") }}
      </button>
    </template>
  </div>

  <!-- HA's own theme may read poorly here; a ready-made one that reads well is one click away -->
  <p v-if="isHaWeak" class="theme-actions__weak">
    <span class="mdi mdi-alert-outline" />
    <span>{{ t("settings.appearance.haWeak") }}</span>
    <button class="btn btn--sm" type="button" @click="themeStore.selectTheme(CONTRAST_THEME_ID)">
      {{ t("settings.appearance.haWeakAction") }}
    </button>
  </p>

  <ConfirmDialog
    v-if="isConfirmingDelete"
    :title="t('settings.appearance.deleteTitle', { name: themeName(themeStore.theme) })"
    :text="t('settings.appearance.deleteText')"
    :confirm-label="t('settings.appearance.delete')"
    :is-busy="isDeleting"
    @cancel="isConfirmingDelete = false"
    @confirm="deleteTheme"
  />
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import MissingNote from "@/components/common/MissingNote.vue";
import { useBlockedReason } from "@/composables/forms/useBlockedReason";
import { MAX_OWN_THEMES } from "@/core/themes/ownThemes";
import { useThemeTexts } from "@/composables/texts/useThemeTexts";
import { useThemeSharing } from "@/composables/useThemeSharing";
import { useMessagesStore } from "@/stores/messagesStore";
import { useOwnThemesStore } from "@/stores/ownThemesStore";
import { useThemeEditorStore } from "@/stores/themeEditorStore";
import { useThemeStore } from "@/stores/themeStore";
import { useToastStore } from "@/stores/toastStore";
import { STANDARD_THEME_ID } from "@/utils/themes/builtInThemes";
import { CONTRAST_LEVEL, contrastChecks } from "@/utils/themes/contrastChecks";

/** The ready-made theme a poorly readable HA theme is pointed to. */
const CONTRAST_THEME_ID = "contrast";

/**
 * What can be done with the chosen theme. Own ones: edit, share as a file or as text, delete.
 * "Wie mein HA": take HA's colours as a new own theme. Ready-made ones are only edited as a copy; they are not shared (owner's decision 2026-11-27):
 * everyone has them already, and a file holds only the seven colours, not Standard's exact values.
 */
const { t } = useI18n();
const themeStore = useThemeStore();
const ownThemes = useOwnThemesStore();
const messages = useMessagesStore();
const toasts = useToastStore();
const sharing = useThemeSharing();
const themeEditor = useThemeEditorStore();
const { themeName } = useThemeTexts();

/** "Als eigenes übernehmen" and "Kopie bearbeiten" when all own themes are used (Fund 19). */
const fullBlocked = useBlockedReason(() =>
  ownThemes.isFull ? t("settings.appearance.ownThemesFull", { count: MAX_OWN_THEMES }) : null,
);

const isConfirmingDelete = ref(false);
const isDeleting = ref(false);
const isOwn = computed(() => Boolean(themeStore.theme.ownName));
const isHaTheme = computed(() => Boolean(themeStore.theme.followsHa));
const hintKey = computed(() => {
  if (isOwn.value) return "settings.appearance.ownHint";
  if (isHaTheme.value) return "settings.appearance.haHint";

  return "settings.appearance.readyMadeHint";
});

/** HA's theme reads poorly here: text below the good contrast on the page or on surfaces. */
const isHaWeak = computed(() => {
  const colors = themeStore.theme.light ?? themeStore.theme.dark;
  if (!isHaTheme.value || !colors) return false;

  const textChecks = contrastChecks(colors).filter((check) => check.foreground === "text");
  return textChecks.some((check) => check.level !== CONTRAST_LEVEL.good);
});
const hint = computed(() => t(hintKey.value));

function editOwn(): void {
  void themeEditor.open({ kind: "edit", theme: themeStore.theme });
}

/** "Als Kopie bearbeiten": a ready-made theme is never changed itself. */
function editCopy(): void {
  const name = t("settings.appearance.editor.copyName", { name: themeName(themeStore.theme) });
  void themeEditor.open({ kind: "new", theme: themeStore.theme, name });
}

/** "Als eigenes Theme übernehmen": HA's colours as the start of a new own theme. */
function takeHaAsOwn(): void {
  const name = t("settings.appearance.haCopyName");
  void themeEditor.open({ kind: "new", theme: themeStore.theme, name });
}

async function deleteTheme(): Promise<void> {
  const name = themeName(themeStore.theme);
  isDeleting.value = true;
  try {
    await ownThemes.remove(themeStore.theme.id);
    // The deleted theme was on: Standard takes over
    themeStore.selectTheme(STANDARD_THEME_ID);
    toasts.show({ text: t("settings.appearance.deleted", { name }) });
  } catch (error) {
    toasts.show({
      text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
      tone: "error",
    });
  } finally {
    isDeleting.value = false;
    isConfirmingDelete.value = false;
  }
}
</script>

<style scoped>
.theme-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--sunken);
}

.theme-actions__text {
  display: grid;
  flex: 1 1 180px;
  min-width: 0;
}

.theme-actions__text b {
  overflow: hidden;
  font-size: var(--font-size-13);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.theme-actions__weak {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 8px 0 0;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--warn-soft);
  font-size: var(--font-size-12-5);
}

.theme-actions__weak .mdi {
  color: var(--warn);
}

.theme-actions__weak span:not(.mdi) {
  flex: 1 1 200px;
}

.theme-actions__text small {
  color: var(--muted);
  font-size: var(--font-size-12);
}
</style>
