<template>
  <div>
    <!-- Open without a login on HOMEACE_NO_LOGIN_UNSAFE (owner 26.12.2026): stays, no button -->
    <p v-if="surroundings.isNoLoginUnsafe" class="top-strip top-strip--warn" data-no-login-note>
      <span class="mdi mdi-shield-alert-outline" />
      {{ t("app.noLoginUnsafe") }}
    </p>
    <!-- Only HomeAce's own container knows: HA does not install the app on an older HA -->
    <p v-if="outdatedHa" class="top-strip top-strip--warn" data-old-ha>
      <span class="mdi mdi-alert-outline" />
      {{ t("app.haTooOld", outdatedHa) }}
    </p>
    <!-- Another user logged in while this tab has unsaved work of the first one (owner 27.12.2026) -->
    <div
      v-if="auth.sessionState === 'otherUser'"
      class="top-strip top-strip--warn top-strip--wrap"
      role="alert"
      data-other-user
    >
      <span class="mdi mdi-account-switch-outline" />
      <span>{{ t("login.otherUser", { other: auth.otherUserName, own: auth.userName }) }}</span>
      <button class="btn" type="button" @click="relogin">{{ t("login.again") }}</button>
      <button class="btn" type="button" @click="auth.goOnAsOtherUser()">
        {{ t("login.discardAndReload") }}
      </button>
    </div>
    <!-- In the place of the strip below: trying again never helps (owner 30.12.2026, Fund 164) -->
    <p
      v-if="auth.sessionState === 'tokenRefused'"
      class="top-strip"
      role="alert"
      data-token-refused
    >
      <span class="mdi mdi-key-alert-outline" />
      {{ t("login.tokenRefused") }}
    </p>
    <!-- Refused requests without a login are no trouble with HA: the top bar or the strip above says it -->
    <div
      v-else-if="entriesStore.hasLoadError && !isLoggedOut"
      class="top-strip studio-view__error"
      role="alert"
    >
      <span class="mdi mdi-lan-disconnect" />
      {{ t("errors.loadFailed") }}
      <button class="btn" type="button" @click="entriesStore.load()">
        {{ t("errors.retry") }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useRelogin } from "@/composables/useRelogin";
import { useAuthStore } from "@/stores/authStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useSurroundingsStore } from "@/stores/surroundingsStore";

/**
 * The strips under the top bar, across the whole page: HomeAce runs without a login, HA is too old for
 * it, another user is logged in than the one whose unsaved work this is (all in the warning colour,
 * like "Abgemeldet" in the top bar), and HA refused HomeAce's token, or could not be read (with
 * "Erneut versuchen").
 */
const { t } = useI18n();
const auth = useAuthStore();
const relogin = useRelogin();
const entriesStore = useEntriesStore();
const surroundings = useSurroundingsStore();
const isLoggedOut = computed(() => ["loggedOut", "otherUser"].includes(auth.sessionState));
const outdatedHa = computed(() => surroundings.container?.outdatedHa ?? null);
</script>

<style scoped>
.top-strip {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 10px 16px;
  background: var(--err-soft);
  color: var(--err);
  font-weight: 600;
}

.top-strip--wrap {
  flex-wrap: wrap;
}

.top-strip--warn {
  background: var(--warn-soft);
  color: var(--warn);
}
</style>
