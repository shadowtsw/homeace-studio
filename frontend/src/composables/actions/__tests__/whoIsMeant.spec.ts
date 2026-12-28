// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import EntityBulkLabelPicker from "@/components/labels/EntityBulkLabelPicker.vue";
import LabelPicker from "@/components/labels/LabelPicker.vue";
import BulkLabelPicker from "@/components/labels/BulkLabelPicker.vue";
import de from "@/locales/de";
import { useAreasStore } from "@/stores/areasStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import { useVersionsStore } from "@/stores/versionsStore";
import type { EntityOption } from "@/types/editor";
import type { EntityProperties } from "@/types/entity";
import type { Entry } from "@/types/entry";

import { useAreaActions } from "../useAreaActions";
import { useCategoryActions } from "../useCategoryActions";
import { useEntityActions } from "../useEntityActions";
import { useEntityBulkMove } from "../useEntityBulkMove";
import { useEntryActions } from "../useEntryActions";

const HEADER = "x-homeace-registry-id";
const ID = "script.flur";
const LAMP = "light.flur";
const plugins = [createI18n({ legacy: false, locale: "de", messages: { de } })];

const entryOf = (registryId: string, more: Partial<Entry> = {}) =>
  ({
    entityId: ID,
    registryId,
    name: `Flur ${registryId}`,
    kind: "script",
    labels: [],
    area: null,
    categoryPath: null,
    isInRegistry: true,
    ...more,
  }) as unknown as Entry;
const lampOf = (registryId: string) =>
  ({
    entityId: LAMP,
    registryId,
    name: `Lampe ${registryId}`,
    labelIds: [],
    categoryPath: null,
    isInRegistry: true,
  }) as unknown as EntityOption;

const fetch = vi.fn<typeof globalThis.fetch>();
const refused = () =>
  new Response(JSON.stringify({ message: "ENTRY_HANDED_ON_CHANGE", error: true, data: {} }), {
    status: 409,
  });
const done = (data: unknown) =>
  new Response(JSON.stringify({ message: "OK", error: false, data }), { status: 200 });
const refuse = () => fetch.mockImplementation(() => Promise.resolve(refused()));

/** The lists have the entry `registryId` under the entity ID, and the entity of that ID. */
function listed(registryId: string): void {
  useEntriesStore().entries = [entryOf(registryId)];
  useLookupsStore().entities = [lampOf(registryId)];
}

type Written = { path: string; header: string | null; body: Record<string, unknown> | null };

/** Every request that changes something, with who it says it means. */
const written = (): Written[] =>
  fetch.mock.calls
    .filter(([, init]) => (init?.method ?? "GET") !== "GET")
    // Asked before a rename, for the words of its toast
    .filter(([url]) => !String(url).includes("/running"))
    .map(([url, init]) => ({
      path: String(url),
      header: new Headers(init?.headers).get(HEADER),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
    }));

function all() {
  let result!: ReturnType<typeof use>;
  const use = () => ({
    entry: useEntryActions(),
    folder: useCategoryActions(),
    areas: useAreaActions(),
    entity: useEntityActions(),
    entityMove: useEntityBulkMove(),
  });
  mount(
    defineComponent({
      setup() {
        result = use();
        return () => null;
      },
    }),
    { global: { plugins } },
  );
  return result;
}

type Actions = ReturnType<typeof all>;
type Case = [string, (actions: Actions) => unknown, (actions: Actions) => unknown];

const picker = (component: typeof BulkLabelPicker | typeof EntityBulkLabelPicker, props: object) =>
  mount(component as typeof BulkLabelPicker, {
    props: { field: document.createElement("div"), ...props } as never,
    global: { plugins, stubs: { LabelPicker: true } },
  });
let open: ReturnType<typeof picker>;

const properties = { entityId: LAMP, registryId: "one", name: "Lampe one" } as EntityProperties;

/**
 * A dialog (a name field, a picker) was open when Home Assistant handed the entity ID on and the
 * list caught up: the click means the entry the dialog was opened for (0.18, Fund 132). Sent with
 * its own ID, the backend refuses it instead of changing the other one.
 */
describe("a dialog opened before the entity ID was handed on", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.stubGlobal("fetch", fetch);
    fetch.mockReset();
    refuse();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    listed("one");
  });

  it.each<Case>([
    ["löschen", (a) => a.entry.askDelete(entryOf("one")), (a) => a.entry.confirmDelete()],
    ["deaktivieren", (a) => a.entry.askDisable(entryOf("one")), (a) => a.entry.confirmDisable()],
    [
      "Entity-ID ändern",
      (a) => a.entry.startRenameId({ entry: entryOf("one"), preset: null }),
      (a) => a.entry.confirmRenameId({ newEntityId: "script.neu", withReferences: true }),
    ],
    [
      "Entity-ID ändern, opened with the name alone",
      (a) => a.entry.startRenameId({ entry: { entityId: ID, name: "Flur" }, preset: null }),
      (a) => a.entry.confirmRenameId({ newEntityId: "script.neu", withReferences: true }),
    ],
    [
      "name field in the list",
      () => useStudioStore().startRename({ entityId: ID, place: "list" }),
      (a) => a.entry.renameInPlace({ entityId: ID, name: "Neu" }),
    ],
    [
      "verschieben, ticked rows",
      (a) => a.folder.startMoveMany([ID]),
      (a) => a.folder.moveEntries({ entityIds: [ID], categoryPath: "Haus" }),
    ],
    [
      "verschieben, a plain entity",
      (a) => a.folder.startMoveEntity(lampOf("one")),
      (a) => a.folder.moveEntity({ entityId: LAMP, categoryPath: "Haus" }),
    ],
    [
      "Bereich, ticked rows",
      () => useAreasStore().startSetArea([ID]),
      (a) => a.areas.setOwnArea({ entityIds: [ID], areaId: "buero" }),
    ],
    [
      "Labels, ticked rows",
      () => (open = picker(BulkLabelPicker, { entityIds: [ID] })),
      () => open.findComponent(LabelPicker).vm.$emit("toggle", "wichtig"),
    ],
    [
      "deaktivieren, a plain entity",
      (a) => a.entity.askDisable({ entityId: LAMP, name: "Lampe" }),
      (a) => a.entity.confirmDisable(),
    ],
    [
      "area of its device",
      (a) => a.entity.askDeviceArea(properties),
      (a) => a.entity.confirmDeviceArea("buero"),
    ],
    [
      "Schalter als …",
      (a) => a.entity.askSwitchAs({ entityId: LAMP, name: "Lampe", categoryPath: null }),
      (a) => a.entity.confirmSwitchAs({ kind: "light", invert: false }),
    ],
    [
      "Version wiederherstellen",
      () => useVersionsStore().load(ID),
      () =>
        useVersionsStore()
          .restore("v1")
          .catch(() => null),
    ],
    [
      "Version benennen",
      () => useVersionsStore().load(ID),
      () =>
        useVersionsStore()
          .name({ versionId: "v1", name: "Gut" })
          .catch(() => null),
    ],
  ])("%s", async (_, openIt, confirm) => {
    const actions = all();
    await openIt(actions);
    listed("two");

    await confirm(actions);
    await flushPromises();

    expect(written()).toHaveLength(1);
    expect(written()[0]?.header).toBe("one");
  });

  it.each<Case>([
    [
      "Bereich",
      (a) => a.entity.openBulkArea([LAMP]),
      (a) => a.entity.confirmBulkArea({ areaId: "buero", useDeviceArea: false }),
    ],
    [
      "Weitere …",
      (a) => a.entity.openBulkMore([LAMP]),
      (a) => a.entity.confirmBulkMore({ isHidden: true }),
    ],
    [
      "Labels",
      (a) => (open = picker(EntityBulkLabelPicker, { entityIds: [LAMP], entityActions: a.entity })),
      () => open.findComponent(LabelPicker).vm.$emit("toggle", "wichtig"),
    ],
    [
      "verschieben",
      (a) => a.entityMove.start([LAMP]),
      (a) => a.entityMove.move({ entityIds: [LAMP], categoryPath: "Haus" }),
    ],
  ])("%s, several plain entities in one request", async (_, openIt, confirm) => {
    const actions = all();
    await openIt(actions);
    listed("two");

    await confirm(actions);
    await flushPromises();

    expect(written()).toHaveLength(1);
    expect(written()[0]?.body).toMatchObject({ entityIds: [LAMP], registryIds: ["one"] });
  });

  const undo = () =>
    useToastStore()
      .toasts.find((toast) => toast.undo)
      ?.undo?.();

  it.each<[string, (actions: Actions) => unknown]>([
    ["renaming", (a) => a.entry.rename({ entry: entryOf("one"), name: "Neu" })],
    ["moving", (a) => a.folder.moveEntry({ entityId: ID, categoryPath: "Haus" })],
    ["moving ticked rows", (a) => a.folder.moveEntries({ entityIds: [ID], categoryPath: "Haus" })],
    ["moving a plain entity", (a) => a.folder.moveEntity({ entityId: LAMP, categoryPath: "Haus" })],
    ["giving an area", (a) => a.areas.setOwnArea({ entityIds: [ID], areaId: "buero" })],
  ])("„Rückgängig“ after %s", async (_, act) => {
    fetch.mockImplementation((_url, init) =>
      Promise.resolve(done(init?.method ? entryOf("one") : [entryOf("one")])),
    );
    const actions = all();
    vi.spyOn(useLookupsStore(), "loadEntities").mockResolvedValue();
    await act(actions);
    fetch.mockClear();
    refuse();
    listed("two");

    undo();
    await flushPromises();

    expect(written()).toHaveLength(1);
    expect(written()[0]?.header).toBe("one");
  });

  it("without a dialog, a plain entity's star and note mean the one the lists have", async () => {
    const actions = all();

    await actions.entity.toggleFavorite({ entityId: LAMP, name: "Lampe" });
    await actions.entity.saveNote({ entityId: LAMP, note: "Birne" });
    expect(written().map(({ header }) => header)).toEqual(["one", "one"]);

    // Its details are open and still show the other one
    fetch.mockClear();
    useEntityDetailStore().current = { ...properties, registryId: "shown" };
    await actions.entity.toggleFavorite({ entityId: LAMP, name: "Lampe" });
    expect(written()[0]?.header).toBe("shown");
  });

  it("labels: one refused never stops the rest, and the toast counts", async () => {
    const other = "script.bad";
    useEntriesStore().entries = [entryOf("one"), entryOf("bad", { entityId: other })];
    fetch.mockImplementation((url) =>
      Promise.resolve(String(url).includes(other) ? done(entryOf("bad")) : refused()),
    );
    const bulk = picker(BulkLabelPicker, { entityIds: [ID, other] });

    bulk.findComponent(LabelPicker).vm.$emit("toggle", "wichtig");
    await flushPromises();

    expect(written()).toHaveLength(2);
    expect(useToastStore().toasts.map(({ text, tone }) => ({ text, tone }))).toEqual([
      { text: `Für 1 von 2 gespeichert. ${de.errors.actionFailed}`, tone: "error" },
    ]);
  });
});
