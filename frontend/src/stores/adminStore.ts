import { defineStore } from "pinia";
import { ref } from "vue";

import { watchAdmin } from "@/services/adminWatch";
import { checkSession } from "@/services/session";

/** `refused`: no administrator. `waiting`: HA does not say right now who is one. */
export type AdminPageKind = "refused" | "waiting";

/** How often the page asks again while HA does not answer. */
export const ADMIN_RETRY_MS = 3_000;

/**
 * Inside HA HomeAce Studio opens for Home Assistant administrators only; the backend decides
 * (docs/architecture.md, "Administrators only"). Everywhere else the backend never refuses that way
 * and nothing of this shows.
 */
export const useAdminStore = defineStore("admin", () => {
  /** The page that stands in the studio's place; null: the studio. */
  const page = ref<AdminPageKind | null>(null);
  /** While working, HA does not say who is an administrator: the studio stays, unsaved work too. */
  const isWaiting = ref(false);

  /** HomeAce let this page in once: from then on "waiting" no longer takes the studio away. */
  let isIn = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let isAsking = false;

  /** Before the first request of the page (main.ts), so the session check's answer counts already. */
  function init(): void {
    watchAdmin({ onRefused, onWaiting, onAnswer });
  }

  /** Stays until the page is loaded again: the studio with what it showed is gone. */
  function onRefused(): void {
    page.value = "refused";
    isWaiting.value = false;
    stopAsking();
  }

  function onWaiting(): void {
    if (page.value === "refused") return;
    if (isIn) isWaiting.value = true;
    else page.value = "waiting";
    askAgain();
  }

  function onAnswer(): void {
    // An answer from before the refusal may still arrive after it
    if (page.value === "refused") return;
    isIn = true;
    page.value = null;
    isWaiting.value = false;
    stopAsking();
  }

  /**
   * Asks the backend every few seconds until HomeAce answers, whatever the answer is. Also when the
   * live stream ends inside HA: the browser does not tell the page why.
   */
  function askAgain(): void {
    if (isAsking || page.value === "refused") return;
    isAsking = true;
    retryTimer = setTimeout(ask, ADMIN_RETRY_MS);
  }

  function ask(): void {
    // The answer comes by adminWatch; still asking afterwards: nobody let the page in or sent it away
    void checkSession(null).finally(() => {
      if (isAsking) retryTimer = setTimeout(ask, ADMIN_RETRY_MS);
    });
  }

  function stopAsking(): void {
    isAsking = false;
    clearTimeout(retryTimer);
  }

  return { page, isWaiting, init, askAgain };
});
