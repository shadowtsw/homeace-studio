<template>
  <div class="settings-card">
    <SettingsRow
      :title="t('settings.version', { version: APP_VERSION })"
      :hint="t('settings.whatsNewHint')"
    >
      <button v-if="whatsNew.hasHighlights" class="btn" type="button" @click="emit('whatsNew')">
        {{ t("settings.whatsNewOpen") }}
      </button>
    </SettingsRow>
    <SettingsRow :title="t('settings.allChanges')" :hint="t('settings.allChangesHint')">
      <a class="btn" :href="RELEASES_URL" target="_blank" rel="noopener noreferrer">
        <span class="mdi mdi-open-in-new" />{{ t("settings.toolOpen") }}
      </a>
    </SettingsRow>
    <SettingsRow :title="t('settings.tutorial')" :hint="t('settings.tutorialHint')">
      <a class="btn" :href="TUTORIAL_URL" target="_blank" rel="noopener noreferrer">
        <span class="mdi mdi-open-in-new" />{{ t("settings.toolOpen") }}
      </a>
    </SettingsRow>
    <SettingsRow :title="t('settings.issues')" :hint="t('settings.issuesHint')">
      <a class="btn" :href="ISSUES_URL" target="_blank" rel="noopener noreferrer">
        <span class="mdi mdi-open-in-new" />{{ t("settings.toolOpen") }}
      </a>
    </SettingsRow>
    <!-- Only the Preview app: a prepared GitHub form, nothing is sent from the app -->
    <SettingsRow
      v-if="IS_PREVIEW"
      :title="t('settings.previewFeedback')"
      :hint="t('settings.previewFeedbackHint')"
    >
      <a class="btn" :href="PREVIEW_FEEDBACK_URL" target="_blank" rel="noopener noreferrer">
        <span class="mdi mdi-message-text-outline" />{{ t("settings.previewFeedbackOpen") }}
      </a>
    </SettingsRow>
    <!-- HomeAce's own container: who is logged in, and the way out (decision 15.12.2026) -->
    <SettingsRow
      v-if="auth.mode === 'session'"
      :title="t('login.signedInAs', { name: auth.userName })"
      :hint="t('login.signedInHint')"
      data-login-account
    >
      <button
        class="btn"
        type="button"
        :disabled="isLoggingOut"
        :aria-busy="isLoggingOut"
        @click="askLogout"
      >
        {{ t("login.logout") }}
      </button>
    </SettingsRow>
    <!-- The demo app works on an invented home, not on the HA of the user it sees -->
    <SettingsRow
      v-if="preferences.isDemoAddon"
      :title="t('settings.demoHome')"
      :hint="t('settings.demoHomeHint')"
    />
    <!-- Technical detail: which HA user the add-on sees; settings per user build on it. -->
    <SettingsRow
      v-else-if="settings.isTechnicalDetailsVisible && settingsWindow.detectedHaUser !== undefined"
      :title="t('settings.haUser')"
      :hint="haUserText"
    />
  </div>
  <ConfirmDialog
    v-if="isAskingLogout"
    :title="t('save.unsaved')"
    :text="t('login.logoutText')"
    :confirm-label="t('login.logoutConfirm')"
    :is-busy="isLoggingOut"
    @cancel="isAskingLogout = false"
    @confirm="logout"
  />
  <!-- The maker's signature: the same English words in every language, like a hand-written one -->
  <p class="settings-about__signature">
    crafted with
    <span class="mdi mdi-heart settings-about__heart" role="img" aria-label="love" />
    by
    <a :href="AUTHOR_URL" target="_blank" rel="noopener noreferrer">shadowtsw</a>
  </p>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import { useUnsavedWork } from "@/composables/studio/useUnsavedWork";
import { AUTHOR_URL, ISSUES_URL, TUTORIAL_URL } from "@/constants/settings";
import { RELEASES_URL } from "@/constants/whatsNew";
import { useAuthStore } from "@/stores/authStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { usePreferencesStore } from "@/stores/preferencesStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useSettingsWindowStore } from "@/stores/settingsWindowStore";
import { useToastStore } from "@/stores/toastStore";
import { useWhatsNewStore } from "@/stores/whatsNewStore";
import { isPreviewVersion, previewFeedbackUrl } from "@/utils/releaseChannel";

import SettingsRow from "./SettingsRow.vue";

/** Set at build time from the app version (vite.config.ts). */
const APP_VERSION = __APP_VERSION__;
const IS_PREVIEW = isPreviewVersion(APP_VERSION);
const PREVIEW_FEEDBACK_URL = previewFeedbackUrl(APP_VERSION);

const emit = defineEmits<{
  /** "Was ist neu" for the running version; the window closes for its popover. */
  whatsNew: [];
}>();

const { t } = useI18n();
const whatsNew = useWhatsNewStore();
const settings = useSettingsStore();
const settingsWindow = useSettingsWindowStore();
const preferences = usePreferencesStore();
const auth = useAuthStore();
const messages = useMessagesStore();
const toasts = useToastStore();
const { hasUnsavedWork } = useUnsavedWork();
/** "Ungespeicherte Änderungen" before logging out, the app's usual question. */
const isAskingLogout = ref(false);
const isLoggingOut = ref(false);

function askLogout(): void {
  if (hasUnsavedWork.value) isAskingLogout.value = true;
  else void logout();
}

/** Ends the login here and in HA; the page then shows "Du bist abgemeldet." */
async function logout(): Promise<void> {
  isLoggingOut.value = true;
  try {
    await auth.logout();
  } catch (error) {
    isLoggingOut.value = false;
    isAskingLogout.value = false;
    toasts.show({
      text: messages.textFor({ error, fallback: t("login.logoutFailed") }),
      tone: "error",
    });
  }
}

const haUserText = computed(() => {
  const user = settingsWindow.detectedHaUser;
  return user
    ? t("settings.haUserFound", { name: user.name, id: user.id })
    : t("settings.haUserMissing");
});
</script>

<style scoped>
.settings-about__signature {
  margin: 18px 0 4px;
  color: var(--faint);
  font-size: var(--font-size-12);
  text-align: center;
}

.settings-about__heart {
  color: var(--err);
}

.settings-about__signature a {
  color: inherit;
  text-decoration: underline dotted;
}

.settings-about__signature a:hover {
  color: var(--fg);
}
</style>
