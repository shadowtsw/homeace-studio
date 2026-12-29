// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchPreferences } from "@/services/preferencesService";

import { usePreferencesStore } from "../preferencesStore";
import { useSurroundingsStore } from "../surroundingsStore";

vi.mock("@/services/preferencesService", () => ({ fetchPreferences: vi.fn<() => unknown>() }));

/** Starts the UI with what the backend says about its place. */
async function startAt(surroundings: unknown) {
  vi.mocked(fetchPreferences).mockResolvedValue({ user: null, values: null, surroundings });
  await usePreferencesStore().load();

  return useSurroundingsStore();
}

describe("surroundingsStore", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("learns the place at start, along with the settings", async () => {
    const container = { haUrl: "http://nas:8123", dataFolder: "/config", outdatedHa: null };
    const store = await startAt({ place: "container", noLoginUnsafe: false, container });

    expect(store.place).toBe("container");
    expect(store.container).toEqual(container);
    expect(store.isDemoAddon).toBe(false);
  });

  it.each([
    { place: "app", isDemoAddon: false },
    { place: "demoApp", isDemoAddon: true },
    { place: "demo", isDemoAddon: false },
  ])("knows no container in the place $place", async ({ place, isDemoAddon }) => {
    const store = await startAt({ place, noLoginUnsafe: false, container: null });

    expect(store.container).toBeNull();
    expect(store.isDemoAddon).toBe(isDemoAddon);
  });

  it("behaves like the app when the backend does not answer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(fetchPreferences).mockRejectedValue(new Error("offline"));
    await usePreferencesStore().load();

    expect(useSurroundingsStore()).toMatchObject({ place: null, container: null });
  });
});
