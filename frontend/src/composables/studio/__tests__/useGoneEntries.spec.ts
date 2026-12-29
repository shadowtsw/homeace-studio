// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, nextTick } from "vue";
import { createI18n } from "vue-i18n";

import { useRenameId } from "@/composables/actions/useRenameId";
import de from "@/locales/de";
import { fetchEntries } from "@/services/entriesService";
import { deleteHelper } from "@/services/helpersService";
import { renameEntity } from "@/services/renameService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";
import type { EntityOption } from "@/types/editor";
import type { TemplateSettings } from "@/constants/templateHelpers";

import { useGoneEntries } from "../useGoneEntries";

vi.mock("@/services/entriesService", () => ({ fetchEntries: vi.fn<() => Promise<Entry[]>>() }));
vi.mock("@/services/helpersService", () => ({ deleteHelper: vi.fn<() => Promise<void>>() }));
vi.mock("@/services/renameService", async (original) => ({
  ...(await original<typeof import("@/services/renameService")>()),
  renameEntity: vi.fn<typeof renameEntity>(),
}));

const HELPER = "input_boolean.gast";
const OTHER = "automation.flur";
const AS_LIGHT = "light.deko";
const SWITCH = "switch.deko";
const helper = { entityId: HELPER, name: "Gast", kind: "helper" } as Entry;
const other = { entityId: OTHER, name: "Flur", kind: "automation" } as Entry;
const asLight = {
  entityId: AS_LIGHT,
  name: "Deko",
  kind: "helper",
  switchAs: { switchId: SWITCH },
} as Entry;

/**
 * Unmounted after each test: a failed rename is module state (`useFailedRenames`), and a component
 * left over from another test would answer it with its own stores.
 */
const mounted: { unmount: () => void }[] = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

function setUp(entries: Entry[]) {
  const store = useEntriesStore();
  store.entries = entries;
  const lookups = useLookupsStore();
  lookups.entities = [{ entityId: "light.kitchen" } as EntityOption];
  const reload = vi.spyOn(lookups, "loadEntities").mockResolvedValue();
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
  return { store, studio: useStudioStore(), toasts: useToastStore(), closeDetail, reload };
}

const infoTexts = () =>
  useToastStore()
    .toasts.filter((toast) => toast.tone === "info")
    .map((toast) => toast.text);

describe.each([
  ["tabs on", true],
  ["tabs off (0.18)", false],
])("useGoneEntries: the open entry leaves the list (Fund 11.12., 0.17.0), %s", (_name, isOn) => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useSettingsStore().isTabsEnabled = isOn;
    vi.mocked(fetchEntries).mockReset();
    vi.mocked(deleteHelper).mockReset();
  });

  it("deleted in HA: the details close, it says so, the entity list reloads", () => {
    const { store, studio, closeDetail, reload } = setUp([helper, other]);
    studio.selectEntry(HELPER);

    store.entries = [other];

    expect(studio.selectedEntityId).toBeNull();
    expect(closeDetail).toHaveBeenCalledOnce();
    expect(infoTexts()).toEqual(["„Gast“ gibt es in Home Assistant nicht mehr."]);
    expect(reload).toHaveBeenCalledWith(true);
  });

  it("deleted in HA with unsaved edits: they are dropped, and the message says so", () => {
    const { store, studio } = setUp([helper, other]);
    const drafts = useDraftsStore();
    drafts.keepTemplate({
      entityId: HELPER,
      saved: { state: "1" } as unknown as TemplateSettings,
      value: { state: "2" } as unknown as TemplateSettings,
    });
    studio.selectEntry(HELPER);

    store.entries = [other];

    expect(drafts.unsavedIds.has(HELPER)).toBe(false);
    expect(infoTexts()).toEqual([
      "„Gast“ gibt es in Home Assistant nicht mehr. Deine ungespeicherten Änderungen daran sind verworfen.",
    ]);
  });

  it("another entry gone in HA, nothing unsaved: the open one stays, no message", () => {
    const { store, studio, closeDetail, reload } = setUp([helper, other]);
    studio.selectEntry(OTHER);

    store.entries = [other];

    expect(studio.selectedEntityId).toBe(OTHER);
    expect(closeDetail).not.toHaveBeenCalled();
    expect(infoTexts()).toEqual([]);
    expect(reload).toHaveBeenCalledWith(true);
  });

  it("deleted here: the details close without the HA message", async () => {
    const { store, studio, closeDetail } = setUp([helper, other]);
    vi.mocked(fetchEntries).mockResolvedValue([other]);
    studio.selectEntry(HELPER);

    await store.deleteEntry(helper);

    expect(studio.selectedEntityId).toBeNull();
    expect(closeDetail).toHaveBeenCalledOnce();
    expect(infoTexts()).toEqual([]);
  });

  it("deleted here, the list answered late: still no HA message when it arrives", async () => {
    const { store, studio } = setUp([helper, other]);
    // The reload after deleting is overtaken by an older answer that still has the helper
    vi.mocked(fetchEntries).mockResolvedValue([helper, other]);
    studio.selectEntry(HELPER);

    await store.deleteEntry(helper);
    store.entries = [other];

    expect(studio.selectedEntityId).toBeNull();
    expect(infoTexts()).toEqual([]);
  });

  it("a delete HA refused leaves no mark: gone in HA later, it says so", async () => {
    const { store, studio } = setUp([helper, other]);
    vi.mocked(deleteHelper).mockRejectedValue(new Error("refused"));
    studio.selectEntry(HELPER);

    await expect(store.deleteEntry(helper)).rejects.toThrow("refused");
    store.entries = [other];

    expect(infoTexts()).toHaveLength(1);
  });

  it("„Schalter als …“ deleted here: its switch opens in place, the details stay", async () => {
    const { store, studio, closeDetail } = setUp([asLight, other]);
    vi.mocked(fetchEntries).mockResolvedValue([other]);
    studio.selectEntry(AS_LIGHT);

    await store.deleteEntry(asLight);

    expect(studio.selectedEntityId).toBe(SWITCH);
    expect(closeDetail).not.toHaveBeenCalled();
  });

  it("a new entity ID: the old one leaves quietly, the caller opens the new one", async () => {
    const { store, studio, closeDetail } = setUp([helper, other]);
    studio.selectEntry(HELPER);
    const renamed = { ...helper, entityId: "input_boolean.besuch" };

    await store.removing({
      entityId: HELPER,
      removal: { reason: "rename" },
      work: async () => {
        store.entries = [renamed, other];
      },
    });

    expect(studio.selectedEntityId).toBe(HELPER);
    expect(closeDetail).not.toHaveBeenCalled();
    expect(infoTexts()).toEqual([]);
  });

  it("a new entity ID in a big home: both lists drop the old ID before HA answers, the details stay (lab 23.12.)", async () => {
    const { store, studio, closeDetail } = setUp([helper, other]);
    const lookups = useLookupsStore();
    lookups.entities = [{ entityId: HELPER, name: "Gast" } as EntityOption];
    await nextTick();
    studio.selectEntry(HELPER);
    const renamed = { ...helper, entityId: "input_boolean.besuch" };
    vi.mocked(fetchEntries).mockResolvedValue([renamed, other]);
    vi.mocked(renameEntity).mockImplementation(async () => {
      // A live update is quicker than the answer: the list, then the entity list, lose the old ID
      store.entries = [renamed, other];
      lookups.entities = [{ entityId: renamed.entityId, name: "Gast" } as EntityOption];
      await nextTick();
      return { entityId: renamed.entityId, updated: [], skipped: [] };
    });

    await useRenameId().renameId({
      target: helper,
      newEntityId: renamed.entityId,
      withReferences: true,
    });

    expect(closeDetail).not.toHaveBeenCalled();
    expect(infoTexts()).toEqual([]);
    expect(studio.selectedEntityId).toBe(renamed.entityId);
  });
});

// Fund 7 of the counter-review of Session 154: the marks held "gone" back while the lists dropped the
// old ID; when the request failed after that, the details stayed on an ID no list has. What became
// of the unsaved edits then: `useGoneEntriesFailedRename.spec.ts`
// With HA's own ID the lists move everything by themselves, before the request has failed
describe.each([
  { by: "by HA's own ID", registryId: "one" },
  { by: "by the entity ID", registryId: undefined },
])("useGoneEntries: a new entity ID whose request fails ($by)", ({ registryId }) => {
  const helper = { entityId: HELPER, name: "Gast", kind: "helper", registryId } as Entry;

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(fetchEntries).mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  const rename = () =>
    useRenameId().renameId({
      target: helper,
      newEntityId: "input_boolean.besuch",
      withReferences: true,
    });

  it("after HA renamed already: the details follow to the new ID, nothing says „gibt es nicht mehr“", async () => {
    const { store, studio, closeDetail } = setUp([helper, other]);
    const lookups = useLookupsStore();
    lookups.entities = [{ entityId: HELPER, name: "Gast", registryId } as EntityOption];
    await nextTick();
    studio.selectEntry(HELPER);
    vi.mocked(renameEntity).mockImplementation(async () => {
      // HA renamed, a live update dropped the old ID from both lists, then the answer got lost
      store.entries = [{ ...helper, entityId: "input_boolean.besuch" }, other];
      lookups.entities = [{ ...lookups.entities[0], entityId: "input_boolean.besuch" } as never];
      await nextTick();
      throw new Error("no answer");
    });
    // The list cannot be read again either: what the live update showed decides
    vi.mocked(fetchEntries).mockRejectedValue(new Error("away"));

    await rename();

    expect(studio.selectedEntityId).toBe("input_boolean.besuch");
    expect(closeDetail).not.toHaveBeenCalled();
    expect(infoTexts()).toEqual([]);
  });

  it("before HA renamed: the entry is still in the list, its details stay", async () => {
    const { studio, closeDetail } = setUp([helper, other]);
    studio.selectEntry(HELPER);
    vi.mocked(renameEntity).mockRejectedValue(new Error("refused"));
    vi.mocked(fetchEntries).mockResolvedValue([helper, other]);

    await expect(rename()).rejects.toThrow("refused");
    await nextTick();

    expect(studio.selectedEntityId).toBe(HELPER);
    expect(closeDetail).not.toHaveBeenCalled();
    expect(infoTexts()).toEqual([]);
  });
});

describe("useGoneEntries: an open plain entity HA answers as gone (owner 11.12.)", () => {
  const PLAIN = "sensor.keller";

  beforeEach(() => setActivePinia(createPinia()));

  it("closes the details with the same message, by its name", async () => {
    const { studio, closeDetail, reload } = setUp([other]);
    useLookupsStore().entities = [{ entityId: PLAIN, name: "Keller" } as EntityOption];
    studio.selectEntry(PLAIN);

    useEntityDetailStore().goneId = PLAIN;
    // Once the list was asked where it is
    await flushPromises();

    expect(studio.selectedEntityId).toBeNull();
    expect(closeDetail).toHaveBeenCalledOnce();
    expect(infoTexts()).toEqual(["„Keller“ gibt es in Home Assistant nicht mehr."]);
    expect(reload).toHaveBeenCalledWith(true);
  });

  it("not while HomeAce gives it a new entity ID", async () => {
    const { store, studio, closeDetail } = setUp([other]);
    studio.selectEntry(PLAIN);

    await store.removing({
      entityId: PLAIN,
      removal: { reason: "rename" },
      work: async () => {
        useEntityDetailStore().goneId = PLAIN;
        await Promise.resolve();
      },
    });

    expect(studio.selectedEntityId).toBe(PLAIN);
    expect(closeDetail).not.toHaveBeenCalled();
    expect(infoTexts()).toEqual([]);
  });

  it("closes when the entity list is reloaded without it, before its details hear (lab 11.12.)", async () => {
    const { studio, closeDetail } = setUp([other]);
    const lookups = useLookupsStore();
    lookups.entities = [{ entityId: PLAIN, name: "Keller" } as EntityOption];
    await nextTick();
    studio.selectEntry(PLAIN);

    lookups.entities = [];
    await nextTick();

    expect(studio.selectedEntityId).toBeNull();
    expect(closeDetail).toHaveBeenCalledOnce();
    expect(infoTexts()).toEqual(["„Keller“ gibt es in Home Assistant nicht mehr."]);
  });

  it("a plain entity turned off (disabled) is not gone", async () => {
    const { studio, closeDetail } = setUp([other]);
    const lookups = useLookupsStore();
    const keller = { entityId: PLAIN, name: "Keller" } as EntityOption;
    lookups.entities = [keller];
    await nextTick();
    studio.selectEntry(PLAIN);

    lookups.entities = [];
    lookups.disabledEntities = [{ ...keller, isDisabled: true }];
    await nextTick();

    expect(studio.selectedEntityId).toBe(PLAIN);
    expect(closeDetail).not.toHaveBeenCalled();
  });

  it("an entry missing from the entity list first is left to the entry list", async () => {
    const { studio, closeDetail } = setUp([helper, other]);
    const lookups = useLookupsStore();
    lookups.entities = [{ entityId: HELPER, name: "Gast" } as EntityOption];
    await nextTick();
    studio.selectEntry(HELPER);

    lookups.entities = [];
    await nextTick();

    expect(studio.selectedEntityId).toBe(HELPER);
    expect(closeDetail).not.toHaveBeenCalled();
  });
});
