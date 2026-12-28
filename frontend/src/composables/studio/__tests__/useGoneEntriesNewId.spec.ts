// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, nextTick, watch } from "vue";
import { createI18n } from "vue-i18n";

import type { TemplateSettings } from "@/constants/templateHelpers";
import { DETAIL_KIND } from "@/constants/detailCache";
import de from "@/locales/de";
import type { HaList } from "@/services/api";
import { fetchEntities } from "@/services/editorService";
import { fetchEntityProperties } from "@/services/entitiesService";
import { fetchEntries } from "@/services/entriesService";
import { useDetailCacheStore } from "@/stores/detailCacheStore";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { EntityOption } from "@/types/editor";
import type { EntityProperties } from "@/types/entity";
import type { Entry } from "@/types/entry";

import { useGoneEntries } from "../useGoneEntries";

vi.mock("@/services/entriesService", () => ({ fetchEntries: vi.fn<typeof fetchEntries>() }));
vi.mock("@/services/editorService", () => ({ fetchEntities: vi.fn<typeof fetchEntities>() }));
vi.mock("@/services/entitiesService", () => ({
  fetchEntityProperties: vi.fn<typeof fetchEntityProperties>(),
}));

/** HA's registry ID and the entity ID it has now; without a registry ID: YAML without `id`. */
type Row = readonly [registryId: string | null, entityId: string];
const nameOf = (entityId: string) => entityId.split(".")[1]?.toUpperCase() ?? "";
/** A list as the backend sends it. The name is the registry's, else made of the entity ID. */
const listed = <T>(...rows: Row[]): HaList<T> =>
  rows.map(
    ([registryId, entityId]) =>
      ({
        entityId,
        name: registryId ? nameOf(`.${registryId}`) : nameOf(entityId),
        isInRegistry: registryId !== null,
        ...(registryId && { registryId }),
      }) as T,
  );

const A = "input_number.a";
const B = "input_number.b";
const C = "input_number.c";
const NEW = "input_number.new";
const LAMP = "light.lamp";
const NEW_LAMP = "light.new_lamp";

const texts = () => useToastStore().toasts.map(({ text }) => text);

const mounted: { unmount: () => void }[] = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

/** These are open in tabs, the last one shown. */
async function setUp(...open: string[]) {
  vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(["one", A], ["two", B]));
  vi.mocked(fetchEntities).mockResolvedValue(
    listed<EntityOption>(["one", A], ["two", B], ["lamp", LAMP]),
  );
  const store = useEntriesStore();
  const lookups = useLookupsStore();
  await Promise.all([store.load(), lookups.loadEntities()]);

  const closeDetail = vi.fn<() => void>();
  const Probe = defineComponent({
    setup() {
      useGoneEntries({ closeDetail });
      return () => null;
    },
  });
  const i18n = createI18n({ legacy: false, locale: "de", messages: { de } });
  mounted.push(mount(Probe, { global: { plugins: [i18n] } }));

  const studio = useStudioStore();
  const tabs = useDetailTabsStore();
  const [first, ...others] = open;
  if (first) studio.selectEntry(first);
  tabs.openMany(others);
  return { store, lookups, studio, closeDetail, ids: () => tabs.tabs.map((tab) => tab.entityId) };
}

/** An unsaved edit that says whose it is. */
function edit(entityId: string, state = entityId): void {
  useDraftsStore().keepTemplate({
    entityId,
    saved: { state: "" } as unknown as TemplateSettings,
    value: { state } as unknown as TemplateSettings,
  });
}
/** Entity ID → whose edits lie under it. */
const edits = () =>
  Object.fromEntries(
    Object.entries(useDraftsStore().templates).map(([entityId, { value }]) => [
      entityId,
      (value as unknown as { state: string }).state,
    ]),
  );

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  vi.mocked(fetchEntries).mockReset();
  vi.mocked(fetchEntities).mockReset();
});

describe("useGoneEntries: a new entity ID given in Home Assistant (owner 22.12.)", () => {
  it("the open entry stays open, and its unsaved edits go along", async () => {
    const { store, studio, ids, closeDetail } = await setUp(B, A);
    edit(A);

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(["one", NEW], ["two", B]));
    await store.refresh();

    expect(ids()).toEqual([B, NEW]);
    expect(studio.selectedEntityId).toBe(NEW);
    expect(closeDetail).not.toHaveBeenCalled();
    expect([...useDraftsStore().unsavedIds]).toEqual([NEW]);
    expect(texts()).toEqual([
      "„ONE“ hat in Home Assistant eine neue Entity-ID: „input_number.new“. Deine ungespeicherten Änderungen sind noch da.",
    ]);
  });

  it("in a tab behind: it goes on in its place, the shown one stays", async () => {
    const { store, studio, ids } = await setUp(A, B);

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(["one", NEW], ["two", B]));
    await store.refresh();

    expect(ids()).toEqual([NEW, B]);
    expect(studio.selectedEntityId).toBe(B);
    expect(texts()).toEqual([
      "„ONE“ hat in Home Assistant eine neue Entity-ID: „input_number.new“.",
    ]);
  });

  it("neither open nor edited: no word", async () => {
    const { store } = await setUp(B);

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(["one", NEW], ["two", B]));
    await store.refresh();

    expect(texts()).toEqual([]);
  });

  it("one renamed, one deleted at once: each says what happened to it", async () => {
    const { store, ids } = await setUp(A, B);

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(["one", NEW]));
    await store.refresh();

    expect(ids()).toEqual([NEW]);
    expect(texts()).toEqual([
      "„ONE“ hat in Home Assistant eine neue Entity-ID: „input_number.new“.",
      "„TWO“ gibt es in Home Assistant nicht mehr.",
    ]);
  });

  it("a plain entity: its details hear it is gone, the list then says where it went", async () => {
    const { studio, ids, closeDetail } = await setUp(LAMP);
    vi.mocked(fetchEntities).mockResolvedValue(
      listed<EntityOption>(["one", A], ["two", B], ["lamp", NEW_LAMP]),
    );

    const detail = useEntityDetailStore();
    vi.mocked(fetchEntityProperties).mockResolvedValue({ entityId: LAMP } as EntityProperties);
    await detail.load(LAMP);
    detail.goneId = LAMP;
    await flushPromises();

    expect(ids()).toEqual([NEW_LAMP]);
    expect(studio.selectedEntityId).toBe(NEW_LAMP);
    // Its details stay, with what was typed in them
    expect(detail.current?.entityId).toBe(NEW_LAMP);
    expect(closeDetail).not.toHaveBeenCalled();
    expect(texts()).toEqual([
      "„LAMP“ hat in Home Assistant eine neue Entity-ID: „light.new_lamp“.",
    ]);
  });

  it("the lists of HA tell it all: also what no event told, and back to the old ID", async () => {
    const { store, ids } = await setUp(A);
    edit(A, "one");

    for (const entityId of [NEW, C, A]) {
      vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(["one", entityId], ["two", B]));
      await store.refresh();
      expect(ids()).toEqual([entityId]);
      expect(edits()).toEqual({ [entityId]: "one" });
    }
  });
});

describe("useGoneEntries: an entity ID handed on, seen in one go (Fund 132)", () => {
  const HANDED_ON = [
    ["one", C],
    ["two", A],
  ] as const;

  it("both edited: each keeps its own edits and its tab", async () => {
    const { store, studio, ids } = await setUp(A, B);
    edit(A, "one");
    edit(B, "two");

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(...HANDED_ON));
    await store.refresh();

    expect(edits()).toEqual({ [C]: "one", [A]: "two" });
    expect(ids()).toEqual([C, A]);
    expect(studio.selectedEntityId).toBe(A);
    expect(texts()).toEqual([
      "„ONE“, „TWO“ haben in Home Assistant neue Entity-IDs. Deine ungespeicherten Änderungen sind noch da.",
    ]);
  });

  it.each([
    ["the one that had the ID", A, "one", C],
    ["the one that has it now", B, "two", A],
  ])("only %s edited", async (_, entityId, whose, now) => {
    const { store } = await setUp();
    edit(entityId, whose);

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(...HANDED_ON));
    await store.refresh();

    expect(edits()).toEqual({ [now]: whose });
  });

  it("two IDs swapped: nothing left the list, and still everything goes along", async () => {
    const { store, studio, ids } = await setUp(A, B);
    edit(A, "one");
    edit(B, "two");

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(["one", B], ["two", A]));
    await store.refresh();

    expect(edits()).toEqual({ [B]: "one", [A]: "two" });
    expect(ids()).toEqual([B, A]);
    expect(studio.selectedEntityId).toBe(A);
  });

  it("a chain: each goes one on", async () => {
    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>());
    const { store, ids } = await setUp();
    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(["one", A], ["two", B], ["three", C]));
    await store.refresh();
    useStudioStore().selectEntry(A);
    useDetailTabsStore().openMany([B, C]);
    for (const [entityId, whose] of [
      [A, "one"],
      [B, "two"],
      [C, "three"],
    ] as const)
      edit(entityId, whose);

    vi.mocked(fetchEntries).mockResolvedValue(
      listed<Entry>(["one", B], ["two", C], ["three", NEW]),
    );
    await store.refresh();

    expect(edits()).toEqual({ [B]: "one", [C]: "two", [NEW]: "three" });
    expect(ids()).toEqual([B, C, NEW]);
  });

  it("the old ID given to a new entry: the edits stay with theirs", async () => {
    const { store, studio, ids } = await setUp(A);
    edit(A, "one");

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(["fresh", A], ["one", NEW]));
    await store.refresh();

    expect(edits()).toEqual({ [NEW]: "one" });
    expect(ids()).toEqual([NEW]);
    expect(studio.selectedEntityId).toBe(NEW);
  });

  it("deleted, and another entry has its ID now: said, and never left at that one", async () => {
    const { store, ids, closeDetail } = await setUp(A);
    edit(A, "one");

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(["fresh", A], ["two", B]));
    await store.refresh();

    expect(edits()).toEqual({});
    expect(ids()).toEqual([null]);
    expect(closeDetail).toHaveBeenCalledOnce();
    expect(texts()).toEqual([
      "„ONE“ gibt es in Home Assistant nicht mehr. Deine ungespeicherten Änderungen daran sind verworfen.",
    ]);
  });

  it("deleted, and its neighbour took its ID: the page changes over to that one", async () => {
    const { store, studio, ids } = await setUp(A, B);
    useDetailTabsStore().activate(useDetailTabsStore().tabs[0]?.key ?? -1);
    edit(A, "one");
    edit(B, "two");
    const seen: (string | null)[] = [];
    watch(
      () => studio.selectedEntityId,
      (entityId) => seen.push(entityId),
    );

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(["two", A]));
    await store.refresh();
    await flushPromises();

    expect(edits()).toEqual({ [A]: "two" });
    expect(ids()).toEqual([A]);
    expect(studio.selectedEntityId).toBe(A);
    // Without a step between, nothing on the page would notice that this is another entry
    expect(seen).toEqual([B, A]);
  });

  it("without a registry ID (YAML without an id) the entity ID tells, as before", async () => {
    const YAML = "automation.yaml";
    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>());
    const { store, ids } = await setUp();
    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>([null, YAML], ["one", A]));
    await store.refresh();
    useStudioStore().selectEntry(YAML);
    edit(YAML, "yaml");
    await store.refresh();
    expect(edits()).toEqual({ [YAML]: "yaml" });

    // It got an id in YAML: still the same
    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(["yaml", YAML], ["one", A]));
    await store.refresh();
    expect(ids()).toEqual([YAML]);
    expect(edits()).toEqual({ [YAML]: "yaml" });
  });

  it("an entry known here under another ID took that of a YAML one: that one is gone", async () => {
    const YAML = "input_number.yaml";
    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>());
    const { store } = await setUp();
    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>([null, YAML], ["one", A]));
    await store.refresh();
    edit(YAML, "yaml");
    edit(A, "one");

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(["one", YAML]));
    await store.refresh();

    expect(edits()).toEqual({ [YAML]: "one" });
    expect(texts()).toContain(
      "„YAML“ gibt es in Home Assistant nicht mehr. Deine ungespeicherten Änderungen daran sind verworfen.",
    );
  });

  it("plain entities that swapped their IDs: the tabs follow", async () => {
    const OTHER = "light.other";
    const { lookups, ids } = await setUp();
    vi.mocked(fetchEntities).mockResolvedValue(
      listed<EntityOption>(["lamp", LAMP], ["other", OTHER]),
    );
    await lookups.loadEntities(true);
    useStudioStore().selectEntry(LAMP);
    useDetailTabsStore().openMany([OTHER]);

    vi.mocked(fetchEntities).mockResolvedValue(
      listed<EntityOption>(["lamp", OTHER], ["other", LAMP]),
    );
    await lookups.loadEntities(true);
    await nextTick();

    expect(ids()).toEqual([OTHER, LAMP]);
    expect(useStudioStore().selectedEntityId).toBe(LAMP);
  });

  it("the entity list, read later or older, never moves an entry's tab a second time", async () => {
    const { store, lookups, ids } = await setUp(A, B);
    edit(A, "one");
    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(...HANDED_ON));
    vi.mocked(fetchEntities).mockResolvedValue(
      listed<EntityOption>(["one", C], ["two", A], ["lamp", LAMP]),
    );
    await store.refresh();
    await lookups.loadEntities(true);
    await flushPromises();

    expect(ids()).toEqual([C, A]);
    expect(edits()).toEqual({ [C]: "one" });
  });

  it("an entry took the ID of a plain entity in a tab: that tab comes back under its new ID", async () => {
    const { store, studio, ids } = await setUp(LAMP, B);
    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(["one", A], ["two", LAMP]));
    vi.mocked(fetchEntities).mockResolvedValue(
      listed<EntityOption>(["one", A], ["two", LAMP], ["lamp", NEW_LAMP]),
    );
    await store.refresh();
    await flushPromises();

    expect(ids()).toEqual([LAMP, NEW_LAMP]);
    expect(studio.selectedEntityId).toBe(LAMP);
    expect(texts()).toEqual([
      "„TWO“ hat in Home Assistant eine neue Entity-ID: „light.lamp“.",
      "„LAMP“ hat in Home Assistant eine neue Entity-ID: „light.new_lamp“.",
    ]);
  });
});

// Counter-review 286, finding 4: only the open details are read again while "Entitäten" is not shown
describe("useGoneEntries: the ID of an open plain entity is another one's by now", () => {
  /** What HA answers for the lamp's old ID: the other lamp has it. */
  const properties = (registryId: string) => ({ entityId: LAMP, registryId }) as EntityProperties;

  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => undefined));

  /** The lamp is open; then HA hands its ID on, and only the details hear it. */
  async function handOn(lists: Row[], { isListLoaded = true } = {}) {
    if (!isListLoaded) vi.mocked(fetchEntities).mockRejectedValueOnce(new Error("away"));
    const made = await setUp(B, LAMP);
    vi.mocked(fetchEntityProperties).mockResolvedValue(properties("lamp"));
    const detail = useEntityDetailStore();
    await detail.load(LAMP);
    vi.mocked(fetchEntityProperties).mockResolvedValue(properties("other"));
    vi.mocked(fetchEntities).mockResolvedValue(
      listed<EntityOption>(["one", A], ["two", B], ...lists),
    );
    await detail.refresh();
    await flushPromises();
    return { ...made, detail };
  }

  it.each([true, false])(
    "the tab and what is typed go along (entity list known before: %s)",
    async (isListLoaded) => {
      const { ids, studio, detail } = await handOn([["lamp", NEW_LAMP], ["other", LAMP]], { isListLoaded }); // prettier-ignore

      expect(ids()).toEqual([B, NEW_LAMP]);
      expect(studio.selectedEntityId).toBe(NEW_LAMP);
      // The forms ask by HA's own ID: with the lamp's they keep what is typed
      expect(detail.current).toMatchObject({ entityId: NEW_LAMP, registryId: "lamp" });
      expect(texts()).toEqual([
        "„LAMP“ hat in Home Assistant eine neue Entity-ID: „light.new_lamp“.",
      ]);
    },
  );

  it("deleted, and the other one has its ID: the tab closes and it says so", async () => {
    const { ids, detail } = await handOn([["other", LAMP]]);

    expect(ids()).toEqual([B]);
    expect(detail.current).toBeNull();
    expect(texts()).toEqual(["„LAMP“ gibt es in Home Assistant nicht mehr."]);
  });

  it("deleted, and the neighbour in the next tab has its ID: that tab stays", async () => {
    const OTHER = "light.other";
    const { lookups, studio, ids } = await setUp();
    vi.mocked(fetchEntities).mockResolvedValue(
      listed<EntityOption>(["lamp", LAMP], ["other", OTHER]),
    );
    await lookups.loadEntities(true);
    studio.selectEntry(OTHER);
    useDetailTabsStore().openMany([LAMP]);
    vi.mocked(fetchEntityProperties).mockResolvedValue(properties("lamp"));
    const detail = useEntityDetailStore();
    await detail.load(LAMP);
    vi.mocked(fetchEntityProperties).mockResolvedValue(properties("other"));
    vi.mocked(fetchEntities).mockResolvedValue(listed<EntityOption>(["other", LAMP]));
    await detail.refresh();
    await flushPromises();
    await detail.load(studio.selectedEntityId);
    await flushPromises();

    expect(ids()).toEqual([LAMP]);
    expect(studio.selectedEntityId).toBe(LAMP);
    expect(detail.current?.registryId).toBe("other");
  });

  it("the entity list does not come: nothing closes and nothing typed goes, the next answer tells", async () => {
    const { ids } = await setUp(B, LAMP);
    vi.mocked(fetchEntityProperties).mockResolvedValue(properties("lamp"));
    const detail = useEntityDetailStore();
    await detail.load(LAMP);
    vi.mocked(fetchEntityProperties).mockResolvedValue(properties("other"));
    vi.mocked(fetchEntities).mockRejectedValue(new Error("away"));
    await detail.refresh();
    await flushPromises();
    expect(ids()).toEqual([B, LAMP]);
    expect(detail.current?.registryId).toBe("lamp");
    expect(texts()).toEqual([]);

    vi.mocked(fetchEntities).mockResolvedValue(
      listed<EntityOption>(["one", A], ["two", B], ["lamp", NEW_LAMP], ["other", LAMP]),
    );
    await detail.refresh();
    await flushPromises();
    expect(ids()).toEqual([B, NEW_LAMP]);
  });
});

describe("useGoneEntries: what the details remember (docs/features/detail-cache.md)", () => {
  const known = (entityId: string): unknown =>
    useDetailCacheStore().open(DETAIL_KIND.dependencies, entityId);
  function remember(...entityIds: string[]): void {
    const cache = useDetailCacheStore();
    for (const entityId of entityIds)
      cache.answered(cache.ask(DETAIL_KIND.dependencies, entityId), { entityId });
  }

  it("two entries swapped their IDs: neither gets what the other one had (U61, Fund 132)", async () => {
    const { store } = await setUp(A);
    remember(A, B);
    expect(known(A)).not.toBeNull();

    store.entries = listed<Entry>(["one", B], ["two", A]);

    expect(known(A)).toBeNull();
    expect(known(B)).toBeNull();
  });

  it("an answer on its way to the old ID is not kept for the one that has it now", async () => {
    const { store } = await setUp(A);
    const cache = useDetailCacheStore();
    const request = cache.ask(DETAIL_KIND.dependencies, A);
    store.entries = listed<Entry>(["one", NEW], ["two", A]);
    cache.answered(request, { entityId: A });

    expect(known(A)).toBeNull();
  });

  it("gone, and a plain entity with a new ID: nothing of them stays", async () => {
    const { store, lookups } = await setUp(B);
    remember(A, LAMP);
    store.entries = listed<Entry>(["two", B]);
    lookups.entities = listed<EntityOption>(["two", B], ["lamp", NEW_LAMP]);
    await flushPromises();

    expect(useDetailCacheStore().size()).toBe(0);
  });

  it("the open entry gets a new ID while HA has not answered: it goes on waiting for it", async () => {
    const { store } = await setUp(A);
    remember(A);
    known(A);
    store.entries = listed<Entry>(["one", NEW], ["two", B]);

    const cache = useDetailCacheStore();
    expect(cache.waitingFor(DETAIL_KIND.dependencies, NEW)).not.toBeNull();
    expect(cache.waitingFor(DETAIL_KIND.dependencies, A)).toBeNull();
  });
});
