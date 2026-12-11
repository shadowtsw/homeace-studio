import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";

import { fetchScene, type SceneView } from "@/services/scenesService";
import { useLoadOrderStore } from "@/stores/loadOrderStore";

import { useSceneDraft } from "../useSceneDraft";

/** Each answer waits until the test lets it through, like HA taking a moment. */
const answers: ((view: SceneView) => void)[] = [];

vi.mock("@/services/scenesService", () => ({
  fetchScene: vi.fn<(entityId: string) => Promise<SceneView>>(
    () => new Promise((resolve) => answers.push(resolve)),
  ),
}));

const sceneWith = (state: string): SceneView => ({
  entityId: "scene.abend",
  isEditable: true,
  devices: [
    { entityId: "light.flur", name: "Flur", domain: "light", values: { state }, current: null },
  ],
  temperatureUnit: "°C",
});

beforeEach(() => {
  setActivePinia(createPinia());
  answers.length = 0;
  vi.mocked(fetchScene).mockClear();
});

describe("useSceneDraft: back to a scene while it saves (0.16.3, Session 27)", () => {
  it("asks again when the load answered the values from before the save", async () => {
    const scope = effectScope();
    const scene = scope.run(() => useSceneDraft({ sceneId: () => "scene.abend" }))!;
    const order = useLoadOrderStore();

    // The scene saves "off"; the user came back to it, its load is asked while the save runs
    let endSave!: (view: SceneView) => void;
    const saving = order.save({
      entityId: "scene.abend",
      send: () => new Promise<SceneView>((resolve) => (endSave = resolve)),
    });
    const loading = scene.load();
    endSave(sceneWith("off"));
    await saving;

    // HA's values from before the save arrive late; the load asks again and shows "off"
    answers[0]?.(sceneWith("on"));
    await flushPromises();
    answers[1]?.(sceneWith("off"));
    await loading;

    expect(scene.saved.value).toEqual({ "light.flur": { state: "off" } });
    expect(scene.entities()).toEqual({ "light.flur": { state: "off" } });
    expect(fetchScene).toHaveBeenCalledTimes(2);
    scope.stop();
  });

  it("asks once when no save of the scene runs", async () => {
    const scope = effectScope();
    const scene = scope.run(() => useSceneDraft({ sceneId: () => "scene.abend" }))!;

    const loading = scene.load();
    answers[0]?.(sceneWith("on"));
    await loading;

    expect(fetchScene).toHaveBeenCalledTimes(1);
    expect(scene.entities()).toEqual({ "light.flur": { state: "on" } });
    scope.stop();
  });
});
