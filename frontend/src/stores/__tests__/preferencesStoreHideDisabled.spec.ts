// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PREFERENCES } from "@/constants/preferences";
import { usePreference } from "@/composables/usePreference";
import {
  fetchPreferences,
  importPreferences,
  savePreference,
  type PreferencesAnswer,
} from "@/services/preferencesService";

import { usePreferencesStore } from "../preferencesStore";

vi.mock("@/services/preferencesService", () => ({
  fetchPreferences: vi.fn<() => Promise<PreferencesAnswer>>(),
  importPreferences: vi.fn<(values: Record<string, unknown>) => Promise<Record<string, unknown>>>(),
  savePreference: vi.fn<() => Promise<Record<string, unknown>>>(),
}));

const USER = { id: "u1", name: "Tom" };
const NAME = "hideDisabledEntities";

/** The setting the way the studio store keeps it, after the browser stored a value for it. */
function openWith({ storedInBrowser }: { storedInBrowser: boolean | null }) {
  localStorage.clear();
  if (storedInBrowser !== null) {
    localStorage.setItem(PREFERENCES.hideDisabledEntities.storageKey, String(storedInBrowser));
  }
  setActivePinia(createPinia());

  return usePreference<boolean>({
    preference: PREFERENCES.hideDisabledEntities,
    defaultValue: false,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(importPreferences).mockImplementation((values) => Promise.resolve(values));
  vi.mocked(savePreference).mockResolvedValue({});
});

describe("'Deaktivierte ausblenden' moves from the device to the user", () => {
  it("the first visit through HA hands over what this browser stored", async () => {
    vi.mocked(fetchPreferences).mockResolvedValue({ user: USER, values: null, surroundings: null });
    const hidden = openWith({ storedInBrowser: true });

    await usePreferencesStore().load();

    expect(importPreferences).toHaveBeenCalledWith(expect.objectContaining({ [NAME]: true }));
    expect(hidden.value).toBe(true);
  });

  it("a device that never touched the switch hands over its stored default (owner decision, Fund 2)", async () => {
    vi.mocked(fetchPreferences).mockResolvedValue({ user: USER, values: null, surroundings: null });
    openWith({ storedInBrowser: null });

    await usePreferencesStore().load();

    expect(importPreferences).toHaveBeenCalledWith(expect.objectContaining({ [NAME]: false }));
  });

  it("a user who already has the setting on the server wins over this browser", async () => {
    vi.mocked(fetchPreferences).mockResolvedValue({
      user: USER,
      values: { [NAME]: false },
      surroundings: null,
    });
    const hidden = openWith({ storedInBrowser: true });

    await usePreferencesStore().load();

    expect(hidden.value).toBe(false);
    expect(savePreference).not.toHaveBeenCalled();
  });

  it("a user whose server does not know it yet gets this browser's value", async () => {
    vi.mocked(fetchPreferences).mockResolvedValue({
      user: USER,
      values: { locale: "de" },
      surroundings: null,
    });
    const hidden = openWith({ storedInBrowser: true });

    await usePreferencesStore().load();

    expect(savePreference).toHaveBeenCalledWith({ name: NAME, value: true });
    expect(hidden.value).toBe(true);
  });

  it("without a HA user everything stays in the browser", async () => {
    vi.mocked(fetchPreferences).mockResolvedValue({ user: null, values: null, surroundings: null });
    const hidden = openWith({ storedInBrowser: true });

    await usePreferencesStore().load();

    expect(importPreferences).not.toHaveBeenCalled();
    expect(savePreference).not.toHaveBeenCalled();
    expect(hidden.value).toBe(true);
  });
});
