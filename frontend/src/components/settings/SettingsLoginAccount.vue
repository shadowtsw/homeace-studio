<template>
  <SettingsRow
    :title="t('login.signedInAs', { name: auth.userName })"
    :hint="t('login.signedInHint')"
    data-login-account
  >
    <button class="btn" type="button" :disabled="isBusy" :aria-busy="isBusy" @click="askLogout">
      {{ t("login.logout") }}
    </button>
  </SettingsRow>
  <ConfirmDialog
    v-if="unsaved"
    :title="t('save.unsaved')"
    :text="unsaved.isHere ? t('login.logoutText') : t('login.logoutOtherTabText')"
    :confirm-label="t('login.logoutConfirm')"
    :is-busy="isBusy"
    @cancel="unsaved = null"
    @confirm="logout"
  >
    <p v-if="unsaved.isHere && unsaved.isInOtherTab" class="settings-login-account__more">
      {{ t("login.logoutOtherTabText") }}
    </p>
  </ConfirmDialog>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import { useUnsavedWork } from "@/composables/studio/useUnsavedWork";
import { askTabsForUnsavedWork } from "@/services/authTabs";
import { useAuthStore } from "@/stores/authStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";

import SettingsRow from "./SettingsRow.vue";

/**
 * HomeAce's own container: who is logged in, and the way out (decision 15.12.2026). Logging out
 * counts for every tab of this browser, so unsaved work in any of them is asked about first (owner
 * 27.12.2026).
 */
const { t } = useI18n();
const auth = useAuthStore();
const messages = useMessagesStore();
const toasts = useToastStore();
const { hasUnsavedWork } = useUnsavedWork();
/** Asking the other tabs, or logging out. */
const isBusy = ref(false);
/** "Ungespeicherte Änderungen", the app's usual question, with where they are. */
const unsaved = ref<{ isHere: boolean; isInOtherTab: boolean } | null>(null);

async function askLogout(): Promise<void> {
  isBusy.value = true;
  const isInOtherTab = await askTabsForUnsavedWork();
  isBusy.value = false;

  const isHere = hasUnsavedWork.value;
  if (isHere || isInOtherTab) unsaved.value = { isHere, isInOtherTab };
  else await logout();
}

/** Ends the login here and in HA; every tab then shows "Du bist abgemeldet." */
async function logout(): Promise<void> {
  isBusy.value = true;
  try {
    await auth.logout();
  } catch (error) {
    isBusy.value = false;
    unsaved.value = null;
    toasts.show({
      text: messages.textFor({ error, fallback: t("login.logoutFailed") }),
      tone: "error",
    });
  }
}
</script>

<style scoped>
.settings-login-account__more {
  margin: 0;
  color: var(--muted);
}
</style>
