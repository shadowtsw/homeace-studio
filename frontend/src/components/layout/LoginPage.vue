<template>
  <div class="login-page">
    <AppTopBar :is-live="false" is-login-page />
    <main class="login-page__main">
      <section class="login-page__card" aria-labelledby="loginTitle">
        <h1 id="loginTitle" class="login-page__title">{{ t("login.title") }}</h1>
        <p class="login-page__text">{{ t("login.text") }}</p>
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
      </section>
    </main>
  </div>
</template>

<script setup lang="ts">
import { useEventListener } from "@vueuse/core";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import { useAuthStore } from "@/stores/authStore";
import { LOGIN_REASON_TONE } from "@/utils/auth/loginReason";

import AppTopBar from "./AppTopBar.vue";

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
.login-page {
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
  background: var(--bg);
}

.login-page__main {
  flex: 1;
  display: grid;
  place-items: center;
  padding: 24px 16px 96px;
}

.login-page__card {
  display: grid;
  gap: 12px;
  width: min(440px, 100%);
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow);
}

.login-page__title {
  margin: 0;
  font: 700 var(--font-size-22)/1.2 var(--font-display);
}

.login-page__text,
.login-page__small {
  margin: 0;
}

.login-page__small {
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
