import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useEntriesStore } from "@/stores/entriesStore";
import type { Entry } from "@/types/entry";

import { adoptBlueprint, moveToVersion, saveBlueprintValues } from "../blueprintsService";
import { saveFlow } from "../editorService";
import { updateEntity, updateEntityDisplay } from "../entitiesService";
import {
  duplicateEntry,
  moveEntry,
  runEntryAction,
  updateEntry,
  updateEntryExtras,
} from "../entriesService";
import { deleteFlow } from "../flowsService";
import { saveGroup } from "../groupHelpersService";
import { deleteHelper, saveHelperSettings } from "../helpersService";
import { watchOtherEntry } from "../otherEntryWatch";
import { renameEntity } from "../renameService";
import { deleteScene, saveScene } from "../scenesService";
import { saveTemplate } from "../templateHelpersService";
import { keepRuns } from "../tracesService";
import { closeOpenVersion, nameVersion, restoreVersion } from "../versionsService";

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

  /** Everything else that changes an entry: deleting the other one would be the worst (Frage 8). */
  const actions: [string, (ref: { entityId: string; registryId?: string }) => Promise<unknown>][] =
    [
      ["delete an automation or script", (ref) => deleteFlow(ref)],
      ["delete a scene", (ref) => deleteScene(ref)],
      ["delete a helper", (ref) => deleteHelper(ref)],
      [
        "change the entity ID",
        (ref) => renameEntity({ ...ref, newEntityId: "light.b", withReferences: false }),
      ],
      ["move", (ref) => moveEntry({ ...ref, categoryPath: "Haus" })],
      ["duplicate", (ref) => duplicateEntry({ ...ref, name: "B" })],
      ["run", (ref) => runEntryAction({ ...ref, action: "run" })],
      ["favorite and note", (ref) => updateEntryExtras({ ...ref, extras: { isFavorite: true } })],
      ["name a version", (ref) => nameVersion({ ...ref, versionId: "v", name: "A" })],
      ["close the open version", (ref) => closeOpenVersion(ref)],
      ["restore a version", (ref) => restoreVersion({ ...ref, versionId: "v" })],
    ];

  it.each(actions)("%s: the one the list has", async (_, act) => {
    await act({ entityId });

    expect(sent()).toBe("one");
  });

  it.each(actions)(
    "%s: the one a dialog was opened for, whatever the list has by now",
    async (_, act) => {
      await act({ entityId, registryId: "asked" });

      expect(sent()).toBe("asked");
    },
  );

  it("how many runs HA keeps goes into the flow's config, too", async () => {
    await keepRuns({ entityId, count: 5 });

    expect(sent()).toBe("one");
  });

  it.each([
    ["ENTRY_HANDED_ON_DELETE", 1],
    ["ENTRY_HANDED_ON", 1],
    ["FLOW_CHANGED_IN_HA", 0],
  ])("%s: the page hears that its lists are old (%d)", async (message, times) => {
    const heard = vi.fn<() => void>();
    watchOtherEntry(heard);
    fetch.mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ message, error: true, data: {} }), { status: 409 }),
      ),
    );

    await expect(deleteHelper({ entityId })).rejects.toMatchObject({ messageId: message });

    expect(heard).toHaveBeenCalledTimes(times);
    watchOtherEntry(null);
  });

  it("says nothing for YAML without an id: HA has none for it", async () => {
    await saveFlow({ entityId: "light.yaml", config: {}, base });

    expect(sent()).toBeNull();
  });
});
