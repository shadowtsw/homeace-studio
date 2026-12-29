import { defineStore } from "pinia";
import { ref, watch, type Ref } from "vue";

import { PREFERENCE_SCOPE, type Preference } from "@/constants/preferences";
import {
  fetchPreferences,
  importPreferences,
  savePreference,
  type HaUser,
  type UserPreferences,
} from "@/services/preferencesService";
import { useAuthStore } from "@/stores/authStore";
import { useSurroundingsStore } from "@/stores/surroundingsStore";
import { isSameValue, preferenceName, valuesToHandOver } from "@/utils/preferenceSync";

/** A change is sent shortly after the last one, so dragging a choice sends one request. */
const SAVE_DELAY_MS = 400;

type TrackedPreference = { preference: Preference; value: Ref<unknown> };

/**
 * Settings that follow a HA user (scope "user"). The browser keeps a copy, so HomeAce Studio starts
 * with the last values at once; the backend's values win when they arrive. Opened without HA
 * (locally, in the demo), there is no user and everything stays in the browser.
 */
export const usePreferencesStore = defineStore("preferences", () => {
  /** Undefined until the backend answered, null when it was not opened through HA. */
  const haUser = ref<HaUser | null | undefined>(undefined);
  /**
   * Only in HomeAce's own container: it was opened while HA could not confirm the login, so the
   * backend refused the question too. App.vue has it asked again (`loadAgain`).
   */
  const isUnanswered = ref(false);
  const surroundings = useSurroundingsStore();
  const auth = useAuthStore();
  const tracked = new Map<string, TrackedPreference>();
  /** What the backend has for the user; null until known. */
  let serverValues: UserPreferences | null = null;
  /** Changed here before the backend answered: a late answer must not put these back. */
  const changedMeanwhile = new Set<string>();
  let isLoadingAgain = false;
  const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();

  /** Called by usePreference for every preference; only scope "user" is synced. */
  function track({ preference, value }: { preference: Preference; value: Ref<unknown> }): void {
    if (preference.scope !== PREFERENCE_SCOPE.user) return;

    const name = preferenceName(preference);
    tracked.set(name, { preference, value });
    applyServerValue(name);
    watch(
      value,
      (next) => {
        if (!serverValues) changedMeanwhile.add(name);
        scheduleSave({ name, value: next });
      },
      { deep: true },
    );
  }

  function applyServerValue(name: string): void {
    const entry = tracked.get(name);
    if (!serverValues || !entry || !(name in serverValues)) return;

    const serverValue = serverValues[name];
    if (!isSameValue(entry.value.value, serverValue)) entry.value.value = serverValue;
  }

  function scheduleSave({ name, value }: { name: string; value: unknown }): void {
    // Nothing to do without a user, before the first answer, or for a value the backend has
    if (!haUser.value || !serverValues || isSameValue(serverValues[name], value)) return;

    clearTimeout(saveTimers.get(name));
    saveTimers.set(
      name,
      setTimeout(() => {
        saveTimers.delete(name);
        void save({ name, value });
      }, SAVE_DELAY_MS),
    );
  }

  async function save({ name, value }: { name: string; value: unknown }): Promise<void> {
    try {
      serverValues = await savePreference({ name, value });
    } catch (error) {
      console.error(`Saving the setting ${name} failed`, error);
    }
  }

  /** The browser's own values, for the first visit and for settings the backend does not know. */
  function keptInBrowser(exceptNames?: ReadonlySet<string>): UserPreferences {
    const kept = [...tracked].map(([name, { preference, value }]) => ({
      name,
      value: value.value,
      isStored: localStorage.getItem(preference.storageKey) !== null,
    }));

    return valuesToHandOver({ kept, exceptNames });
  }

  /** Who is there, and their settings; the first visit through HA hands over this browser's. */
  async function fetchUserValues(): Promise<UserPreferences | null> {
    const answer = await fetchPreferences();
    haUser.value = answer.user;
    surroundings.set(answer.surroundings);
    if (!answer.user) return null;

    return answer.values ?? (await importPreferences(keptInBrowser()));
  }

  /** The container knows who is logged in even while HA is away; elsewhere nobody is known then. */
  function userWithoutAnswer(): HaUser | null {
    return auth.mode === "session" ? { id: auth.userId, name: auth.userName } : null;
  }

  /** Once at start. On failure everything simply stays in this browser. */
  async function load(): Promise<void> {
    const kept = isUnanswered.value ? changedMeanwhile : new Set<string>();

    // Who is there, and what the backend keeps for them
    try {
      serverValues = await fetchUserValues();
    } catch (error) {
      console.error("Loading the settings per user failed", error);
      haUser.value = userWithoutAnswer();
      isUnanswered.value = auth.mode === "session";
      return;
    }
    isUnanswered.value = false;
    if (!serverValues) return;

    // The backend's values win; settings it does not know yet get this browser's value, and so do
    // those changed while a late answer was missing
    const known = new Set(Object.keys(serverValues).filter((name) => !kept.has(name)));
    for (const name of known) applyServerValue(name);
    for (const [name, value] of Object.entries(keptInBrowser(known))) void save({ name, value });
  }

  /** The late answer, once HA confirms the login again; one question at a time. */
  async function loadAgain(): Promise<void> {
    if (!isUnanswered.value || isLoadingAgain) return;

    isLoadingAgain = true;
    await load();
    isLoadingAgain = false;
  }

  return { haUser, isUnanswered, track, load, loadAgain };
});
