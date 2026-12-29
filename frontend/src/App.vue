<template>
  <!-- Only in HomeAce's own container, never in the app inside HA (docs/features/docker-login.md) -->
  <LoginPage v-if="!auth.canUseApi" />
  <!-- Only in the app inside HA (docs/architecture.md, "Administrators only") -->
  <AdminPage v-else-if="admin.page" :page="admin.page" />
  <template v-else>
    <RouterView />
    <DragGhost />
  </template>
</template>

<script setup lang="ts">
import { computed, watch, watchEffect } from "vue";
import { useI18n } from "vue-i18n";

import DragGhost from "@/components/common/DragGhost.vue";
import AdminPage from "@/components/layout/AdminPage.vue";
import LoginPage from "@/components/layout/LoginPage.vue";
import { watchRequests } from "@/services/requestWatch";
import { useAdminStore } from "@/stores/adminStore";
import { useAuthStore } from "@/stores/authStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { usePreferencesStore } from "@/stores/preferencesStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useThemeStore } from "@/stores/themeStore";
import { useToastStore } from "@/stores/toastStore";

const settings = useSettingsStore();
const messages = useMessagesStore();
const auth = useAuthStore();
const admin = useAdminStore();
/** Requests of the studio may go out: on a page in its place the backend would refuse them. */
const canUseApi = computed(() => auth.canUseApi && admin.page === null);
const toasts = useToastStore();
const { locale, t } = useI18n();

// The theme's colours are set before the app's first picture, from this browser's copy
useThemeStore();

// Settings that follow the HA user: the backend's values replace the browser's copy. On the login
// page there is no user yet, and the backend would refuse.
const preferences = usePreferencesStore();
watch(
  canUseApi,
  (isAllowed) => {
    if (isAllowed) void preferences.load();
  },
  { immediate: true },
);

// Opened in the container while HA was away: the backend refused both questions. Asked again as soon
// as HA confirms the login; the page learns then where it runs, without a reload.
watch(
  () => preferences.isUnanswered && auth.sessionState === "ok",
  (isAskable) => {
    if (!isAskable) return;

    void preferences.loadAgain();
    void messages.load(settings.locale);
  },
);

// Long waits (decision 28.11.2026): say once that HA is slow; after the limit say there was no
// answer and offer a reload, which shows the real state. Unsaved work still asks before leaving.
watchRequests({
  onSlow: () => toasts.show({ text: t("common.busy.slow"), tone: "info" }),
  onGiveUp: () =>
    toasts.show({
      text: t("common.busy.noAnswer"),
      tone: "error",
      action: { label: t("common.busy.reload"), run: () => window.location.reload() },
    }),
});

// The chosen language lives in the settings store; i18n, <html lang> and the backend's
// message catalog (texts for error IDs) follow it.
watchEffect(() => {
  locale.value = settings.locale;
  document.documentElement.lang = settings.locale;
  if (canUseApi.value) void messages.load(settings.locale);
});

// HomeAce's own container: another user logged in, and this tab went on as that one. Said after the
// language is set.
if (auth.hasSwitchedUser) {
  toasts.show({ text: t("login.switched", { name: auth.userName }), tone: "info" });
}
</script>
