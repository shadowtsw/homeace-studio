// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, nextTick } from "vue";
import { createI18n } from "vue-i18n";

import { useRenameId } from "@/composables/actions/useRenameId";
import { CATEGORY_FILTER } from "@/constants/entries";
import type { TemplateSettings } from "@/constants/templateHelpers";
import de from "@/locales/de";
import { fetchEntries } from "@/services/entriesService";
import { renameEntity } from "@/services/renameService";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { useGoneEntries } from "../useGoneEntries";

vi.mock("@/services/entriesService", () => ({ fetchEntries: vi.fn<() => Promise<Entry[]>>() }));
vi.mock("@/services/helpersService", () => ({
  deleteHelper: vi.fn<() => Promise<void>>().mockResolvedValue(),
}));
vi.mock("@/services/renameService", async (original) => ({
  ...(await original<typeof import("@/services/renameService")>()),
  renameEntity: vi.fn<typeof renameEntity>(),
}));

const helper = (id: string, more: Partial<Entry> = {}) =>
  ({ entityId: `input_boolean.${id}`, name: id.toUpperCase(), kind: "helper", ...more }) as Entry;
const [A, B, C, D] = [helper("a"), helper("b"), helper("c"), helper("d")] as [
  Entry,
  Entry,
  Entry,
  Entry,
];
const ALL = [A, B, C, D];
const GONE_UNSAVED = "Deine ungespeicherten Änderungen daran sind verworfen.";

/** Unmounted after each test: a failed rename is module state (`useFailedRenames`). */
const mounted: { unmount: () => void }[] = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

/** These are open in tabs, the last one shown; the lists have all of them. */
function setUp(...open: Entry[]) {
  const store = useEntriesStore();
  store.entries = ALL;
  const lookups = useLookupsStore();
  lookups.entities = [{ entityId: "light.kitchen", name: "Küche" } as EntityOption];
  vi.spyOn(lookups, "loadEntities").mockResolvedValue();
  const closeDetail = vi.fn<() => void>();
  mounted.push(
    mount(
      defineComponent({
        setup() {
          useGoneEntries({ closeDetail });
          return () => null;
        },
      }),
      { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
    ),
  );

  const studio = useStudioStore();
  const tabs = useDetailTabsStore();
  const [first, ...others] = open;
  if (first) studio.selectEntry(first.entityId);
  tabs.openMany(others.map((entry) => entry.entityId));
  const names = () =>
    tabs.tabs.map((tab) => ALL.find((entry) => entry.entityId === tab.entityId)?.name ?? null);
  return { store, studio, tabs, names, closeDetail, lookups };
}

function edit({ entityId }: Entry): void {
  useDraftsStore().keepTemplate({
    entityId,
    saved: { state: "1" } as unknown as TemplateSettings,
    value: { state: "2" } as unknown as TemplateSettings,
  });
}

const infoTexts = () =>
  useToastStore()
    .toasts.filter((toast) => toast.tone === "info")
    .map((toast) => toast.text);

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  vi.mocked(fetchEntries).mockReset();
  vi.mocked(renameEntity).mockReset();
});

describe("useGoneEntries: entries open in tabs, gone in HA", () => {
  it("the one that is shown: its neighbour takes over, no word about the tab", () => {
    const { store, studio, names } = setUp(A, B);

    store.entries = [A, C, D];

    expect(names()).toEqual(["A"]);
    expect(studio.selectedEntityId).toBe(A.entityId);
    expect(infoTexts()).toEqual(["„B“ gibt es in Home Assistant nicht mehr."]);
  });

  it("one in the background: the message says its tab closed, the shown one stays", () => {
    const { store, studio, names, closeDetail } = setUp(A, B);

    store.entries = [B, C, D];

    expect(names()).toEqual(["B"]);
    expect(studio.selectedEntityId).toBe(B.entityId);
    expect(closeDetail).not.toHaveBeenCalled();
    expect(infoTexts()).toEqual([
      "„A“ gibt es in Home Assistant nicht mehr. Sein Tab ist geschlossen.",
    ]);
  });

  it("several at once are one message with the tabs counted, and the edits go", () => {
    const { store, names } = setUp(A, B, C, D);
    edit(B);

    store.entries = [A];

    expect(names()).toEqual(["A"]);
    expect(useDraftsStore().unsavedIds.has(B.entityId)).toBe(false);
    expect(infoTexts()).toEqual([
      `„B“, „C“, „D“ gibt es in Home Assistant nicht mehr. ${GONE_UNSAVED} 3 Tabs sind geschlossen.`,
    ]);
  });

  it("only open ones, or ones with edits, are worth a word", () => {
    const { store } = setUp(A);

    store.entries = [A];

    expect(infoTexts()).toEqual([]);
  });

  it("the last tab stays, empty", () => {
    const { store, studio, names, closeDetail } = setUp(A);

    store.entries = [B];

    expect(names()).toEqual([null]);
    expect(studio.selectedEntityId).toBeNull();
    expect(closeDetail).toHaveBeenCalledOnce();
  });

  it("a list that could not be loaded closes nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { store, names } = setUp(A, B);
    vi.mocked(fetchEntries).mockRejectedValue(new Error("away"));

    await store.load().catch(() => undefined);
    await nextTick();

    expect(names()).toEqual(["A", "B"]);
    expect(infoTexts()).toEqual([]);
  });

  it("a plain entity in the background closes too", async () => {
    const { tabs, lookups, studio } = setUp();
    await nextTick();
    studio.selectEntry("light.kitchen");
    tabs.openMany([A.entityId]);

    lookups.entities = [];
    await nextTick();

    expect(tabs.tabs.map((tab) => tab.entityId)).toEqual([A.entityId]);
    expect(infoTexts()).toEqual([
      "„Küche“ gibt es in Home Assistant nicht mehr. Sein Tab ist geschlossen.",
    ]);
  });
});

describe("useGoneEntries: deleted here", () => {
  it("one in the background closes without a word of its own", async () => {
    const { store, studio, names } = setUp(A, B);
    vi.mocked(fetchEntries).mockResolvedValue([B, C, D]);

    await store.deleteEntry(A);

    expect(names()).toEqual(["B"]);
    expect(studio.selectedEntityId).toBe(B.entityId);
    expect(infoTexts()).toEqual([]);
  });

  it("„Schalter als …“: its switch opens in the same tab", async () => {
    const asLight = {
      entityId: "light.deko",
      name: "Deko",
      kind: "helper",
      switchAs: { switchId: "switch.deko" },
    } as Entry;
    const { store, studio, tabs } = setUp(A);
    store.entries = [...ALL, asLight];
    tabs.openMany([asLight.entityId]);
    const { key } = tabs.active;
    vi.mocked(fetchEntries).mockResolvedValue(ALL);

    await store.deleteEntry(asLight);

    expect(studio.selectedEntityId).toBe("switch.deko");
    expect(tabs.tabs).toHaveLength(2);
    expect(tabs.active.key).toBe(key);
  });

  it("opened from a card of the check-up: the card is back", async () => {
    const { store, studio, tabs, names } = setUp(A);
    tabs.add();
    studio.selectCategory(CATEGORY_FILTER.checkup);
    studio.selectEntry(null);
    studio.selectEntry(B.entityId);
    vi.mocked(fetchEntries).mockResolvedValue([A, C, D]);

    await store.deleteEntry(B);
    await nextTick();

    expect(names()).toEqual(["A"]);
    expect(studio.selectedEntityId).toBeNull();
    expect(tabs.isTabPlace).toBe(false);
  });
});

describe.each([
  { by: "by HA's own ID", registryId: "one" },
  { by: "by the entity ID", registryId: undefined },
])("useGoneEntries: a new entity ID ($by)", ({ registryId }) => {
  const NEW = "input_boolean.neu";
  const renamed = { ...A, entityId: NEW, registryId };
  beforeEach(() => void Object.assign(A, { registryId }));
  afterEach(() => void delete A.registryId);

  const rename = () =>
    useRenameId().renameId({ target: A, newEntityId: NEW, withReferences: true });

  it("in the background: the tab goes on with it, in its place, and nothing else opens", async () => {
    const { studio, tabs } = setUp(A, B);
    vi.mocked(fetchEntries).mockResolvedValue([renamed, B, C, D]);
    vi.mocked(renameEntity).mockResolvedValue({ entityId: NEW, updated: [], skipped: [] });

    await rename();

    expect(tabs.tabs.map((tab) => tab.entityId)).toEqual([NEW, B.entityId]);
    expect(studio.selectedEntityId).toBe(B.entityId);
    expect(infoTexts()).toEqual([]);
  });

  it("the open one keeps its view and its way back", async () => {
    const { studio, tabs } = setUp(B);
    tabs.jump({ from: { entityId: B.entityId, name: "B", tab: "settings" }, to: A.entityId });
    tabs.remember({ entityId: A.entityId, view: "dependencies" });
    vi.mocked(fetchEntries).mockResolvedValue([renamed, B, C, D]);
    vi.mocked(renameEntity).mockResolvedValue({ entityId: NEW, updated: [], skipped: [] });

    await rename();

    expect(studio.selectedEntityId).toBe(NEW);
    expect(tabs.tabs).toHaveLength(1);
    expect(tabs.takeMemory(NEW)?.view).toBe("dependencies");
    expect(tabs.active.trail).toHaveLength(1);
  });

  it("the request failed but HA had renamed: the tab in the background goes on too", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { store, studio, tabs } = setUp(A, B);
    vi.mocked(renameEntity).mockImplementation(async () => {
      store.entries = [renamed, B, C, D];
      await nextTick();
      throw new Error("no answer");
    });
    vi.mocked(fetchEntries).mockRejectedValue(new Error("away"));

    await rename().catch(() => undefined);

    expect(tabs.tabs.map((tab) => tab.entityId)).toEqual([NEW, B.entityId]);
    expect(studio.selectedEntityId).toBe(B.entityId);
    expect(infoTexts()).toEqual([]);
  });

  it("renamed in HA: only HA's own ID tells that it is not gone", () => {
    const { store, tabs } = setUp(A, B);

    store.entries = [renamed, B, C, D];

    expect(tabs.tabs.map((tab) => tab.entityId)).toEqual([
      ...(registryId ? [NEW] : []),
      B.entityId,
    ]);
    expect(infoTexts()).toEqual([
      registryId
        ? "„A“ hat in Home Assistant eine neue Entity-ID: „input_boolean.neu“."
        : "„A“ gibt es in Home Assistant nicht mehr. Sein Tab ist geschlossen.",
    ]);
  });
});
