<template>
  <button
    class="demo-note__mark"
    type="button"
    :aria-label="t('app.demoAbout')"
    :title="t('app.demoAbout')"
    @click="openNote"
  >
    {{ t("app.demo") }}
    <span v-if="isUnread" class="demo-note__dot" />
  </button>

  <Teleport to="body">
    <DialogFrame v-if="isOpen" :title="t('demoNote.title')" @close="isOpen = false">
      <div class="demo-note__text">
        <p v-for="paragraph in PARAGRAPHS" :key="paragraph">
          {{ t(`demoNote.${paragraph}`) }}
        </p>
      </div>
      <template #buttons>
        <button class="btn" type="button" @click="isOpen = false">{{ t("common.close") }}</button>
        <a
          v-if="page && realPage"
          class="btn btn--primary"
          :href="realPage"
          target="_blank"
          rel="noopener"
          @click="openRealPage"
        >
          <span class="mdi mdi-open-in-new" />{{ t("demoNote.realOpen") }}
        </a>
      </template>
    </DialogFrame>
    <ConfirmDialog
      v-if="isAsking"
      :title="t('save.unsaved')"
      :text="t('detail.ha.leaveText')"
      :confirm-label="t('detail.ha.leaveConfirm')"
      :is-busy="false"
      @cancel="isAsking = false"
      @confirm="leave"
    />
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import DialogFrame from "@/components/common/DialogFrame.vue";
import { useHaPageLink } from "@/composables/useHaPageLink";
import { usePreference } from "@/composables/usePreference";
import { PREFERENCES } from "@/constants/preferences";
import { realAddonPage } from "@/utils/haPage";

/** The text's edition. Raise it when the text changes, so the dot shows again where it was read. */
const NOTE_EDITION = "0.16.2";
const PARAGRAPHS = ["home", "safe", "shared", "real"] as const;

/**
 * The "DEMO" mark in the top bar of the demo app, as a button like the Preview's: it opens a note on
 * the invented home, that nothing reaches HA, and the way to the real app. A dot shows until the
 * note was opened once on this device. It never opens by itself.
 */
const { t } = useI18n();
const readEdition = usePreference({ preference: PREFERENCES.demoNoteRead, defaultValue: "" });
const isOpen = ref(false);
const isUnread = computed(() => readEdition.value !== NOTE_EDITION);

/** HA's page of the real app; it shares the repository's ID with the demo app's own page. */
const realPage = ref<string | null>(null);
const { page, isAsking, open, leave } = useHaPageLink(realPage);
realPage.value = page ? realAddonPage(page.location.pathname) : null;

function openNote(): void {
  isOpen.value = true;
  readEdition.value = NOTE_EDITION;
}

function openRealPage(event: MouseEvent): void {
  open(event);
  if (event.defaultPrevented) isOpen.value = false;
}
</script>

<style scoped>
/* Like the Preview mark; only hover and focus tell it is a button (the bar has no room to spare). */
.demo-note__mark {
  position: relative;
  flex: none;
  padding: 2px 8px;
  border: 0;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font: inherit;
  font-size: var(--font-size-11);
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;
}

.demo-note__mark:hover {
  box-shadow: 0 0 0 1px var(--accent);
}

.demo-note__dot {
  position: absolute;
  top: -3px;
  right: -3px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 0 0 2px var(--surface);
}

.demo-note__text p {
  margin: 0 0 10px;
  line-height: 1.5;
}
</style>
