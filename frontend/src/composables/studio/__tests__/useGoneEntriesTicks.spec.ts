// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import { useAreaActions } from "@/composables/actions/useAreaActions";
import { useCategoryActions } from "@/composables/actions/useCategoryActions";
import { useEntityBulkMove } from "@/composables/actions/useEntityBulkMove";
import de from "@/locales/de";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import type { EntityOption } from "@/types/editor";

import { useGoneEntries } from "../useGoneEntries";

/** HA's own ID → the entity ID it has right now. The names never change here. */
type Home = Record<string, string>;
const A = "script.a";
const B = "script.b";
const C = "script.c";
const NEW = "script.new";
const LAMP = "light.lamp";
const DESK = "light.desk";
const NEW_LAMP = "light.new_lamp";

let home: Home = {};
/** What Home Assistant was asked to change, with who the page said it means. */
let changed: { entityId: string; registryId: string }[] = [];

const rows = () =>
  Object.entries(home).map(([registryId, entityId]) => ({
    entityId,
    registryId,
    name: registryId.toUpperCase(),
    kind: "script",
    labels: [],
    labelIds: [],
    area: null,
    categoryPath: null,
    isInRegistry: true,
  }));
const answer = (data: unknown) =>
  new Response(JSON.stringify({ message: "OK", error: false, data }), { status: 200 });
const refused = () =>
  new Response(JSON.stringify({ message: "ENTRY_HANDED_ON_MOVE", error: true, data: {} }), {
    status: 409,
  });

/** The backend: refuses whoever is another one under the entity ID by now (`same-entry`). */
function backend(url: string, init?: RequestInit): Response {
  if ((init?.method ?? "GET") === "GET") {
    const isPlain = url.includes("entities");
    return answer(rows().filter(({ entityId }) => entityId.startsWith("light.") === isPlain));
  }
  if (url.includes("entities")) {
    const { entityIds, registryIds } = JSON.parse(String(init?.body)) as {
      entityIds: string[];
      registryIds: string[];
    };
    return answer(
      entityIds.map((entityId, index) => {
        const isIt = home[registryIds[index] ?? ""] === entityId;
        if (isIt) changed.push({ entityId, registryId: registryIds[index] ?? "" });
        return { entityId, status: isIt ? "moved" : "handedOn" };
      }),
    );
  }
  const entityId = decodeURIComponent(url.split("/").find((part) => /script\./.test(part)) ?? "");
  const registryId = new Headers(init?.headers).get("x-homeace-registry-id") ?? "";
  if (home[registryId] !== entityId) return refused();
  changed.push({ entityId, registryId });
  return answer(rows().find((row) => row.registryId === registryId));
}

const mounted: { unmount: () => void }[] = [];
afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount());
  vi.unstubAllGlobals();
});

async function setUp(start: Home) {
  home = start;
  const entries = useEntriesStore();
  const lookups = useLookupsStore();
  await Promise.all([entries.load(), lookups.loadEntities()]);

  let actions: {
    folder: ReturnType<typeof useCategoryActions>;
    areas: ReturnType<typeof useAreaActions>;
    entities: ReturnType<typeof useEntityBulkMove>;
  } | null = null;
  const Probe = defineComponent({
    setup() {
      useGoneEntries({ closeDetail: () => undefined });
      actions = {
        folder: useCategoryActions(),
        areas: useAreaActions(),
        entities: useEntityBulkMove(),
      };
      return () => null;
    },
  });
  const i18n = createI18n({ legacy: false, locale: "de", messages: { de } });
  mounted.push(mount(Probe, { global: { plugins: [i18n] } }));
  const studio = useStudioStore();
  return {
    entries,
    lookups,
    studio,
    ...actions!,
    ticked: () => [...studio.checkedIds],
    tickedEntities: () => [...studio.checkedEntityIds],
  };
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  changed = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof globalThis.fetch>((url, init) => Promise.resolve(backend(String(url), init))),
  );
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("ticks go along with their entry (0.18, Fund 135)", () => {
  it("an entity ID handed on: the tick is at the one that was ticked, never at the other", async () => {
    const { entries, studio, ticked } = await setUp({ a: A, b: B, c: C });
    studio.setChecked({ entityIds: [A, C], isChecked: true });

    home = { a: NEW, b: A, c: C };
    await entries.refresh();

    expect(new Set(ticked())).toEqual(new Set([NEW, C]));
  });

  it("two that swapped their IDs: both were ticked, both still are", async () => {
    const { entries, studio, ticked } = await setUp({ a: A, b: B, c: C });
    studio.setChecked({ entityIds: [A, B], isChecked: true });

    home = { a: B, b: A, c: C };
    await entries.refresh();
    expect(new Set(ticked())).toEqual(new Set([A, B]));

    studio.setChecked({ entityIds: [B], isChecked: false });
    home = { a: A, b: B, c: C };
    await entries.refresh();
    expect(ticked()).toEqual([B]);
  });

  it("one that is gone is no longer ticked, nor counted, also when another one has its ID", async () => {
    const { entries, studio, ticked } = await setUp({ a: A, b: B, c: C });
    studio.setChecked({ entityIds: [A, B, C], isChecked: true });

    home = { b: A, c: C };
    await entries.refresh();
    expect(new Set(ticked())).toEqual(new Set([A, C]));

    home = { c: C };
    await entries.refresh();
    expect(ticked()).toEqual([C]);
    expect(studio.checkedIds.size).toBe(1);
  });

  it("nothing changed for the ticked ones: the set stays the same one", async () => {
    const { entries, studio } = await setUp({ a: A, b: B, c: C });
    studio.setChecked({ entityIds: [C], isChecked: true });
    const before = studio.checkedIds;

    home = { a: NEW, c: C };
    await entries.refresh();

    expect(studio.checkedIds).toBe(before);
  });

  it("a folder: the first try is refused, the second click moves the ticked one", async () => {
    const { folder, studio, ticked } = await setUp({ a: A, b: B, c: C });
    studio.setChecked({ entityIds: [A, C], isChecked: true });
    // Handed on in HA; this page has not heard of it
    home = { a: NEW, b: A, c: C };

    await folder.moveEntries({ entityIds: ticked(), categoryPath: "Haus" });
    expect(changed).toEqual([{ entityId: C, registryId: "c" }]);
    expect(ticked()).toEqual([NEW]);

    await folder.moveEntries({ entityIds: ticked(), categoryPath: "Haus" });
    expect(changed).toEqual([
      { entityId: C, registryId: "c" },
      { entityId: NEW, registryId: "a" },
    ]);
    expect(ticked()).toEqual([]);
  });

  it("an area: the same", async () => {
    const { areas, entries, studio, ticked } = await setUp({ a: A, b: B, c: C });
    studio.setChecked({ entityIds: [A, C], isChecked: true });
    home = { a: NEW, b: A, c: C };

    await areas.setOwnArea({ entityIds: ticked(), areaId: "buero" });
    // The refusal reads the list again (`useLiveUpdates`)
    await entries.refresh();
    expect(ticked()).toEqual([NEW]);

    await areas.setOwnArea({ entityIds: ticked(), areaId: "buero" });
    expect(changed.map(({ registryId }) => registryId)).toEqual(["c", "a"]);
  });
});

describe("ticks go along with their plain entity", () => {
  it("handed on: at the ticked one; gone: no longer ticked", async () => {
    const { lookups, studio, tickedEntities } = await setUp({ lamp: LAMP, desk: DESK });
    studio.setEntityChecked({ entityIds: [LAMP, DESK], isChecked: true });

    home = { lamp: NEW_LAMP, other: LAMP };
    await lookups.loadEntities(true);
    await flushPromises();

    expect(tickedEntities()).toEqual([NEW_LAMP]);
  });

  it("a folder: the first try is refused, the second click moves the ticked one", async () => {
    const { entities, studio, tickedEntities } = await setUp({ lamp: LAMP, desk: DESK });
    studio.setEntityChecked({ entityIds: [LAMP, DESK], isChecked: true });
    home = { lamp: NEW_LAMP, desk: DESK, other: LAMP };

    await entities.move({ entityIds: tickedEntities(), categoryPath: "Haus" });
    await flushPromises();
    expect(changed).toEqual([{ entityId: DESK, registryId: "desk" }]);
    expect(tickedEntities()).toEqual([NEW_LAMP]);

    await entities.move({ entityIds: tickedEntities(), categoryPath: "Haus" });
    expect(changed.at(-1)).toEqual({ entityId: NEW_LAMP, registryId: "lamp" });
  });

  it("disabled ones too: enabled meanwhile, it stays ticked", async () => {
    const { lookups, studio, tickedEntities } = await setUp({ lamp: LAMP, desk: DESK });
    lookups.disabledEntities = lookups.entities.filter(({ entityId }) => entityId === DESK);
    lookups.entities = lookups.entities.filter(({ entityId }) => entityId !== DESK);
    await flushPromises();
    studio.setEntityChecked({ entityIds: [DESK], isChecked: true });

    lookups.entities = [...lookups.entities, ...lookups.disabledEntities] as EntityOption[];
    lookups.disabledEntities = [];
    await flushPromises();

    expect(tickedEntities()).toEqual([DESK]);
  });
});
