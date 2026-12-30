<template>
  <header class="app-top-bar">
    <div class="app-top-bar__brand">
      <span class="app-top-bar__mark"><span class="mdi mdi-file-tree-outline" /></span>
      <span class="app-top-bar__name">HomeAce Studio</span>
      <DemoNote v-if="surroundings.isDemoAddon" />
      <PreviewNote v-if="IS_PREVIEW" />
      <span v-if="!isNameOnly" class="app-top-bar__tagline">{{ t("app.tagline") }}</span>
    </div>

    <!-- HomeAce's own container: the login ended or HA cannot confirm it (decision 15.12.2026) -->
    <span
      v-if="authState"
      class="app-top-bar__status app-top-bar__status--warn"
      :title="authState === 'waiting' ? t('login.waitingNote') : undefined"
      :data-auth-state="authState"
    >
      <span class="app-top-bar__led" />
      <span class="app-top-bar__status-text">
        {{ t(authState === "waiting" ? "login.state.waiting" : "login.state.loggedOut") }}
      </span>
      <button
        v-if="authState === 'loggedOut'"
        class="btn btn--sm app-top-bar__relogin"
        type="button"
        @click="relogin"
      >
        {{ t("login.again") }}
      </button>
    </span>
    <span
      v-else-if="!isNameOnly"
      class="app-top-bar__status"
      :class="`app-top-bar__status--${status}`"
      :title="skippedNote"
      :data-live-skipped="skippedNote ? '' : undefined"
    >
      <span class="app-top-bar__led" />
      <span class="app-top-bar__status-text">{{ statusText }}</span>
    </span>

    <div class="app-top-bar__menus">
      <WhatsNewMenu v-if="!isNameOnly" />
      <LanguageMenu />
      <button
        v-if="!isNameOnly"
        class="icon-btn"
        type="button"
        :aria-label="t('settings.open')"
        :title="t('settings.open')"
        @click="settingsWindow.open()"
      >
        <span class="mdi mdi-cog-outline" />
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useRelogin } from "@/composables/useRelogin";
import { useAdminStore } from "@/stores/adminStore";
import { useAuthStore } from "@/stores/authStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useSurroundingsStore } from "@/stores/surroundingsStore";
import { useSettingsWindowStore } from "@/stores/settingsWindowStore";
import { isPreviewVersion } from "@/utils/releaseChannel";

import DemoNote from "./DemoNote.vue";
import LanguageMenu from "./LanguageMenu.vue";
import PreviewNote from "./PreviewNote.vue";
import WhatsNewMenu from "./WhatsNewMenu.vue";

type ConnectionStatus = "loading" | "connected" | "failed";

/** The Preview app shows its mark next to the name (set at build time, vite.config.ts). */
const IS_PREVIEW = isPreviewVersion(__APP_VERSION__);

const props = defineProps<{
  /** The live event stream is open, so changes in HA show up on their own. */
  isLive: boolean;
  /** An event of HA was too large and skipped: not "Live" any more, the tooltip says why. */
  hasSkippedMessage?: boolean;
  /** A page in the studio's place (EntryPage): only the name and the language (decision 15.12.2026). */
  isNameOnly?: boolean;
}>();

const { t } = useI18n();
const auth = useAuthStore();
const admin = useAdminStore();
const relogin = useRelogin();

/**
 * Takes the place of the connection status while the container's login is not usable. With another
 * user logged in ("otherUser") the button stands in the strip below (TopStrips). Inside HA it is
 * "waiting" while HA does not say who is an administrator. A refused HA_TOKEN is no trouble with the
 * login: the connection status stays, and the strip below says why.
 */
const authState = computed(() => {
  if (props.isNameOnly) return null;
  if (admin.isWaiting) return "waiting";

  const isUsable = auth.sessionState === "ok" || auth.sessionState === "tokenRefused";
  return auth.mode === "session" && !isUsable ? auth.sessionState : null;
});
const settingsWindow = useSettingsWindowStore();
const entriesStore = useEntriesStore();
/** The demo app shows its mark next to the name (GET /api/preferences). */
const surroundings = useSurroundingsStore();

/** How the connection to HA stands, as loading the entries shows it. */
const status = computed((): ConnectionStatus => {
  if (entriesStore.hasLoadError || auth.sessionState === "tokenRefused") return "failed";
  if (entriesStore.isLoading) return "loading";

  return "connected";
});

/** Says why it is "Verbunden" and not "Live" after a skipped event (until the page reloads). */
const skippedNote = computed(() =>
  status.value === "connected" && props.hasSkippedMessage ? t("connection.skipped") : undefined,
);

const statusText = computed(() => {
  const entryCount = entriesStore.entries.length;

  if (status.value === "connected" && props.isLive && !props.hasSkippedMessage) {
    return t("connection.live", { count: entryCount }, entryCount);
  }

  if (status.value === "connected")
    return t("connection.connected", { count: entryCount }, entryCount);
  if (status.value === "failed") return t("connection.failed");

  return t("connection.loading");
});
</script>

<style scoped>
.app-top-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-block: 10px;
  padding-left: max(16px, env(safe-area-inset-left, 0px));
  padding-right: max(16px, env(safe-area-inset-right, 0px));
  padding-top: calc(10px + env(safe-area-inset-top, 0px));
  background: var(--surface);
  border-bottom: 1px solid var(--line);
}

.app-top-bar__brand {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.app-top-bar__mark {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--fg);
  color: var(--bg);
  font-size: var(--font-size-18);
}

.app-top-bar__name {
  /* May shorten ("HomeAce St…") before anything else is pushed out of the bar. */
  overflow: hidden;
  min-width: 0;
  font: 700 var(--font-size-19)/1 var(--font-display);
  letter-spacing: -0.01em;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.app-top-bar__tagline {
  overflow: hidden;
  color: var(--muted);
  font-size: var(--font-size-13);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.app-top-bar__status {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  height: 28px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--muted);
  font-size: var(--font-size-12-5);
  white-space: nowrap;
}

.app-top-bar__menus {
  position: relative;
  display: flex;
  align-items: center;
  gap: 2px;
}

.app-top-bar__led {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--faint);
}

.app-top-bar__status--connected .app-top-bar__led {
  background: var(--ok);
  box-shadow: 0 0 0 3px var(--ok-soft);
}

.app-top-bar__status--failed .app-top-bar__led {
  background: var(--err);
  box-shadow: 0 0 0 3px var(--err-soft);
}

.app-top-bar__status--warn {
  border-color: var(--warn);
  background: var(--warn-soft);
  color: var(--warn);
  font-weight: 600;
}

.app-top-bar__status--warn .app-top-bar__led {
  background: var(--warn);
}

.app-top-bar__status--warn:has(.app-top-bar__relogin) {
  padding-right: 3px;
}

.app-top-bar__relogin {
  height: 22px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: var(--font-size-12);
}

@media (max-width: 820px) {
  .app-top-bar__tagline,
  .app-top-bar__status-text {
    display: none;
  }
}

/* Narrow phones: the logo stays, the name gives way, so nothing sticks out on the right (the bar
   needs about 400 px with "Was ist neu", the language and the gear). */
@media (max-width: 420px) {
  .app-top-bar {
    gap: 8px;
  }

  .app-top-bar__name {
    display: none;
  }
}
</style>
