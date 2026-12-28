import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useEntriesStore } from "@/stores/entriesStore";
import type { Entry } from "@/types/entry";

import { adoptBlueprint, moveToVersion, saveBlueprintValues } from "../blueprintsService";
import { saveFlow } from "../editorService";
import { updateEntity, updateEntityDisplay } from "../entitiesService";
import { updateEntry } from "../entriesService";
import { saveGroup } from "../groupHelpersService";
import { saveHelperSettings } from "../helpersService";
import { saveScene } from "../scenesService";
import { saveTemplate } from "../templateHelpersService";

const HEADER = "x-homeace-registry-id";
const entityId = "light.a";
const base = {} as never;

/**
 * Every save of edits says with HA's own ID which entry the page means (0.18, Fund 132): asleep or
 * offline, it does not know that the entity ID is another entry's by now.
 */
describe("whose save it is", () => {
  const fetch = vi.fn<typeof globalThis.fetch>();

  beforeEach(() => {
    setActivePinia(createPinia());
    fetch.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ message: "OK", error: false, data: null }))),
    );
    vi.stubGlobal("fetch", fetch);
    fetch.mockClear();
    useEntriesStore().entries = [
      { entityId, registryId: "one" },
      { entityId: "light.yaml" },
    ] as Entry[];
  });

  afterEach(() => void vi.unstubAllGlobals());

  const sent = () => new Headers(fetch.mock.calls[0]?.[1]?.headers).get(HEADER);

  it.each<[string, () => Promise<unknown>]>([
    ["flow", () => saveFlow({ entityId, config: {}, base })],
    ["helper", () => saveHelperSettings({ entityId, settings: base, base })],
    ["group", () => saveGroup({ entityId, settings: base, showAgain: [], base })],
    ["template", () => saveTemplate({ entityId, settings: base, base })],
    ["scene", () => saveScene({ entityId, entities: {}, base })],
    ["blueprint values", () => saveBlueprintValues({ entityId, values: {} })],
    ["newer blueprint version", () => moveToVersion({ entityId, number: 2, values: {} })],
    [
      "onto a blueprint",
      () =>
        adoptBlueprint({
          entityId,
          target: { domain: "automation", path: "a.yaml" },
          values: {},
          allowDifferent: false,
        }),
    ],
    ["properties", () => updateEntry({ entityId, changes: { name: "A" } })],
    ["plain entity", () => updateEntity({ entityId, registryId: "one", changes: {} })],
    ["its display", () => updateEntityDisplay({ entityId, registryId: "one", changes: {} })],
  ])("%s", async (_, save) => {
    await save();

    expect(sent()).toBe("one");
  });

  it("says nothing for YAML without an id: HA has none for it", async () => {
    await saveFlow({ entityId: "light.yaml", config: {}, base });

    expect(sent()).toBeNull();
  });
});
