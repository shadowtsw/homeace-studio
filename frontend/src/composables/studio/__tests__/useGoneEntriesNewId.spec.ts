// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, nextTick } from "vue";
import { createI18n } from "vue-i18n";

import type { TemplateSettings } from "@/constants/templateHelpers";
import de from "@/locales/de";
import type { HaList } from "@/services/api";
import { fetchEntities } from "@/services/editorService";
import { fetchEntries } from "@/services/entriesService";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";
import type { EntityIdMove } from "@/utils/drafts";

import { useGoneEntries } from "../useGoneEntries";

vi.mock("@/services/entriesService", () => ({ fetchEntries: vi.fn<typeof fetchEntries>() }));
vi.mock("@/services/editorService", () => ({ fetchEntities: vi.fn<typeof fetchEntities>() }));

const item = (entityId: string) =>
  ({ entityId, name: entityId.split(".")[1]?.toUpperCase(), isInRegistry: true }) as unknown;
/** A list as the backend sends it, with the new entity IDs it knows of. */
const listed = <T>(ids: string[], renamed: EntityIdMove[] = []): HaList<T> =>
  Object.assign(
    ids.map((id) => item(id) as T),
    renamed.length > 0 ? { renamed } : {},
  );

const A = "input_number.a";
const B = "input_number.b";
const NEW = "input_number.new";
const LAMP = "light.lamp";
const NEW_LAMP = "light.new_lamp";

const texts = () => useToastStore().toasts.map(({ text }) => text);

const mounted: { unmount: () => void }[] = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

/** These are open in tabs, the last one shown. */
async function setUp(...open: string[]) {
  vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>([A, B]));
  vi.mocked(fetchEntities).mockResolvedValue(listed<EntityOption>([A, B, LAMP]));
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

function edit(entityId: string): void {
  useDraftsStore().keepTemplate({
    entityId,
    saved: { state: "1" } as unknown as TemplateSettings,
    value: { state: "2" } as unknown as TemplateSettings,
  });
}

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

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>([NEW, B], [{ from: A, to: NEW }]));
    await store.refresh();

    expect(ids()).toEqual([B, NEW]);
    expect(studio.selectedEntityId).toBe(NEW);
    expect(closeDetail).not.toHaveBeenCalled();
    expect([...useDraftsStore().unsavedIds]).toEqual([NEW]);
    expect(texts()).toEqual([
      "„NEW“ hat in Home Assistant eine neue Entity-ID: „input_number.new“. Deine ungespeicherten Änderungen sind noch da.",
    ]);
  });

  it("in a tab behind: it goes on in its place, the shown one stays", async () => {
    const { store, studio, ids } = await setUp(A, B);

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>([NEW, B], [{ from: A, to: NEW }]));
    await store.refresh();

    expect(ids()).toEqual([NEW, B]);
    expect(studio.selectedEntityId).toBe(B);
    expect(texts()).toEqual([
      "„NEW“ hat in Home Assistant eine neue Entity-ID: „input_number.new“.",
    ]);
  });

  it("neither open nor edited: no word", async () => {
    const { store } = await setUp(B);

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>([NEW, B], [{ from: A, to: NEW }]));
    await store.refresh();

    expect(texts()).toEqual([]);
  });

  it("one renamed, one deleted at once: each says what happened to it", async () => {
    const { store, ids } = await setUp(A, B);

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>([NEW], [{ from: A, to: NEW }]));
    await store.refresh();

    expect(ids()).toEqual([NEW]);
    expect(texts()).toEqual([
      "„NEW“ hat in Home Assistant eine neue Entity-ID: „input_number.new“.",
      "„B“ gibt es in Home Assistant nicht mehr.",
    ]);
  });

  it("a plain entity: its details hear it is gone, the list then says where it went", async () => {
    const { studio, ids, closeDetail } = await setUp(LAMP);
    vi.mocked(fetchEntities).mockResolvedValue(
      listed<EntityOption>([A, B, NEW_LAMP], [{ from: LAMP, to: NEW_LAMP }]),
    );

    useEntityDetailStore().goneId = LAMP;
    await flushPromises();

    expect(ids()).toEqual([NEW_LAMP]);
    expect(studio.selectedEntityId).toBe(NEW_LAMP);
    expect(closeDetail).not.toHaveBeenCalled();
    expect(texts()).toEqual([
      "„NEW_LAMP“ hat in Home Assistant eine neue Entity-ID: „light.new_lamp“.",
    ]);
  });

  it("a new ID nothing here has leads nowhere: gone, as before", async () => {
    const { store, ids } = await setUp(A, B);

    vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>([B], [{ from: A, to: NEW }]));
    await store.refresh();
    await nextTick();

    expect(ids()).toEqual([B]);
    expect(texts()[0]).toContain("„A“ gibt es in Home Assistant nicht mehr.");
  });
});
