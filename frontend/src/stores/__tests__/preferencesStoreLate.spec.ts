// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, type Ref } from "vue";

import { usePreference } from "@/composables/usePreference";
import { PREFERENCES } from "@/constants/preferences";
import {
  fetchPreferences,
  savePreference,
  type PreferencesAnswer,
} from "@/services/preferencesService";

import { useAuthStore } from "../authStore";
import { usePreferencesStore } from "../preferencesStore";
import { useSurroundingsStore } from "../surroundingsStore";

vi.mock("@/services/preferencesService", () => ({
  fetchPreferences: vi.fn<() => Promise<PreferencesAnswer>>(),
  importPreferences: vi.fn<() => Promise<Record<string, unknown>>>(),
  savePreference: vi.fn<() => Promise<Record<string, unknown>>>(),
}));

const CONTAINER = { haUrl: "http://nas:8123", dataFolder: "/config", outdatedHa: null };
const ANSWER: PreferencesAnswer = {
  user: { id: "u1", name: "Tom" },
  values: { technicalDetails: false, listLabels: true },
  surroundings: { place: "container", noLoginUnsafe: false, container: CONTAINER },
};

const boolean = (name: "technicalDetails" | "listLabels"): Ref<boolean> =>
  usePreference<boolean>({ preference: PREFERENCES[name], defaultValue: false });

/** The page opened while HA was away: the first answer is a refusal. */
async function openWhileHaIsAway(mode: "session" | "app") {
  localStorage.clear();
  setActivePinia(createPinia());
  const auth = useAuthStore();
  auth.mode = mode;
  if (mode === "session") {
    auth.userId = "u1";
    auth.userName = "Tom";
  }
  const settings = { details: boolean("technicalDetails"), labels: boolean("listLabels") };
  vi.mocked(fetchPreferences).mockRejectedValueOnce(new Error("AUTH_HA_UNREACHABLE"));
  await usePreferencesStore().load();

  return settings;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(fetchPreferences).mockResolvedValue(ANSWER);
  vi.mocked(savePreference).mockResolvedValue({});
});

describe("the container, opened while Home Assistant was away", () => {
  it("still knows who is logged in, so nothing is kept for this browser only", async () => {
    await openWhileHaIsAway("session");

    expect(usePreferencesStore().haUser).toEqual({ id: "u1", name: "Tom" });
    expect(usePreferencesStore().isUnanswered).toBe(true);
  });

  it("learns where it runs with the late answer, and takes the user's settings", async () => {
    const { details, labels } = await openWhileHaIsAway("session");
    await usePreferencesStore().loadAgain();

    expect(useSurroundingsStore().container).toEqual(CONTAINER);
    expect(usePreferencesStore().isUnanswered).toBe(false);
    expect([details.value, labels.value]).toEqual([false, true]);
    expect(savePreference).not.toHaveBeenCalled();
  });

  it("keeps what was changed meanwhile, and saves it for the user", async () => {
    const { details, labels } = await openWhileHaIsAway("session");
    details.value = true;
    await nextTick();
    await usePreferencesStore().loadAgain();

    expect([details.value, labels.value]).toEqual([true, true]);
    expect(savePreference).toHaveBeenCalledTimes(1);
    expect(savePreference).toHaveBeenCalledWith({ name: "technicalDetails", value: true });
  });

  it("asks once at a time, and not any more once answered", async () => {
    await openWhileHaIsAway("session");
    const store = usePreferencesStore();
    await Promise.all([store.loadAgain(), store.loadAgain()]);
    await store.loadAgain();

    expect(fetchPreferences).toHaveBeenCalledTimes(2);
  });
});

describe("the app inside HA and the demo", () => {
  it("stay as they were after a failed start: nobody known, nothing asked again", async () => {
    await openWhileHaIsAway("app");
    await usePreferencesStore().loadAgain();

    expect(usePreferencesStore().haUser).toBeNull();
    expect(usePreferencesStore().isUnanswered).toBe(false);
    expect(fetchPreferences).toHaveBeenCalledTimes(1);
  });
});
