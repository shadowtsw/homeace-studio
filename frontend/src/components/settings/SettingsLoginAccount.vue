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
    :text="unsaved[0]"
    :confirm-label="t('login.logoutConfirm')"
    :is-busy="isBusy"
    @cancel="cancel"
    @confirm="logout"
  >
    <p v-if="unsaved[1]" class="settings-login-account__more">{{ unsaved[1] }}</p>
  </ConfirmDialog>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";

import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import { useUnsavedWork } from "@/composables/studio/useUnsavedWork";
import { askTabsForUnsavedWork } from "@/services/authTabs";
import type { SessionUser } from "@/services/session";
import { useAuthStore } from "@/stores/authStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";

import SettingsRow from "./SettingsRow.vue";

/**
 * HomeAce's own container: who is logged in, and the way out (decision 15.12.2026). Logging out
 * counts for every tab of this browser, so unsaved work in any of them is asked about first (owner
 * 27.12.2026).
 */
const { t, locale } = useI18n();
const auth = useAuthStore();
const messages = useMessagesStore();
const toasts = useToastStore();
const { hasUnsavedWork } = useUnsavedWork();
/** Asking the other tabs, or logging out. */
const isBusy = ref(false);
/** "Ungespeicherte Änderungen", the app's usual question: one sentence for this tab, one for others. */
const unsaved = ref<[string, string?] | null>(null);

async function askLogout(): Promise<void> {
  isBusy.value = true;
  // Closing the tab right after the click logs out too, unless there is work to ask about first
  let isWorkElsewhere = false;
  const stop = auth.logoutWhenClosed(() => !hasUnsavedWork.value && !isWorkElsewhere);
  const owners = await askTabsForUnsavedWork(() => (isWorkElsewhere = true));
  stop();
  isBusy.value = false;
  if (auth.isLeaving) return;

  const here = hasUnsavedWork.value ? t("login.logoutText") : null;
  const elsewhere = owners.length > 0 ? otherTabsText(owners) : null;
  const first = here ?? elsewhere;
  if (first) unsaved.value = here && elsewhere ? [here, elsewhere] : [first];
  else await logout();
}

/**
 * Whose work it is matters once a tab still holds another user's (owner 27.12.2026): then everybody
 * is named, the user of this page too when they have some.
 */
function otherTabsText(owners: SessionUser[]): string {
  const others = owners.filter(({ userId, userName }) => userId !== auth.userId && userName !== "");
  if (others.length === 0) return t("login.logoutOtherTabText");

  const names = [...new Set(owners.map(({ userName }) => userName).filter(Boolean))];
  return t("login.logoutOtherUserText", {
    name: new Intl.ListFormat(locale.value, { type: "conjunction" }).format(names),
  });
}

/** Escape and a click beside come here too: once logging out runs, they must not look like a way back. */
function cancel(): void {
  if (!isBusy.value) unsaved.value = null;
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
