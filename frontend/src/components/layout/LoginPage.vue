<template>
  <EntryPage class="login-page" :title="t('login.title')" :text="t('login.text')">
    <p
      v-if="auth.reason"
      class="login-page__why"
      :class="{ 'login-page__why--warn': tone === 'warn' }"
      role="status"
      :data-login-reason="auth.reason"
    >
      <span
        class="mdi"
        :class="tone === 'warn' ? 'mdi-alert-outline' : 'mdi-information-outline'"
      />
      <span>{{ t(`login.reason.${auth.reason}`) }}</span>
    </p>
    <div class="login-page__buttons">
      <button
        v-if="auth.isLoginWindow && auth.reason"
        class="btn"
        type="button"
        @click="auth.closeLoginWindow()"
      >
        {{ t("login.closeWindow") }}
      </button>
      <button
        class="btn btn--primary login-page__go"
        type="button"
        :disabled="isGoing"
        :aria-busy="isGoing"
        @click="go"
      >
        {{ t("login.go") }}
      </button>
    </div>
    <p class="login-page__small">
      {{ auth.isLoginWindow && auth.reason ? t("login.workStays") : t("login.how") }}
    </p>
  </EntryPage>
</template>

<script setup lang="ts">
import { useEventListener } from "@vueuse/core";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import { useAuthStore } from "@/stores/authStore";
import { LOGIN_REASON_TONE } from "@/utils/auth/loginReason";

import EntryPage from "./EntryPage.vue";

/**
 * The page HomeAce shows in its own container before anybody is logged in (decision 15.12.2026,
 * package 3 point 1): instead of the three columns, the bar with only the name and the language, one
 * card with the button to HA's own login page. Never inside HA. In the window "Neu anmelden" opened
 * it also offers to close that window when the login did not work.
 */
const { t } = useI18n();
const auth = useAuthStore();
/** HA's page loads in this tab; the button waits for it. */
const isGoing = ref(false);

const tone = computed(() => (auth.reason ? LOGIN_REASON_TONE[auth.reason] : null));

async function go(): Promise<void> {
  isGoing.value = true;
  // A refused start stays here with its reason, and the button is free again
  isGoing.value = await auth.login();
}

// "Zurück" from HA's page may bring this page back as it was left (the browser's page cache)
useEventListener(window, "pageshow", (event: PageTransitionEvent) => {
  if (event.persisted) isGoing.value = false;
});
</script>

<style scoped>
.login-page__small {
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
}

.login-page__why {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  color: var(--muted);
  font-size: var(--font-size-12-5);
  font-weight: 600;
  line-height: 1.45;
}

.login-page__why .mdi {
  margin-top: 1px;
}

.login-page__why--warn {
  color: var(--warn);
}

.login-page__buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.login-page__go {
  height: 36px;
  padding: 0 14px;
}
</style>
