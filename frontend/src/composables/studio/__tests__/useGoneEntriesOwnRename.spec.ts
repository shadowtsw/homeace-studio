// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import { useEntryActions } from "@/composables/actions/useEntryActions";
import type { TemplateSettings } from "@/constants/templateHelpers";
import de from "@/locales/de";
import { ApiError, type HaList } from "@/services/api";
import { fetchEntities } from "@/services/editorService";
import { fetchEntries } from "@/services/entriesService";
import { deleteHelper } from "@/services/helpersService";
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

vi.mock("@/services/entriesService", () => ({ fetchEntries: vi.fn<typeof fetchEntries>() }));
vi.mock("@/services/helpersService", async (original) => ({
  ...(await original<typeof import("@/services/helpersService")>()),
  deleteHelper: vi.fn<typeof deleteHelper>(),
}));
vi.mock("@/services/renameService", async (original) => ({
  ...(await original<typeof import("@/services/renameService")>()),
  renameEntity: vi.fn<typeof renameEntity>(),
}));
vi.mock("@/services/editorService", async (original) => ({
  ...(await original<typeof import("@/services/editorService")>()),
  fetchEntities: vi.fn<typeof fetchEntities>(),
}));

const A = "input_number.a";
const B = "input_number.b";
const NEW = "input_number.new";
type Row = readonly [registryId: string, entityId: string];

const listed = <T>(...rows: Row[]): HaList<T> =>
  rows.map(
    ([registryId, entityId]) =>
      ({
        entityId,
        registryId,
        name: registryId.toUpperCase(),
        kind: "helper",
        isInRegistry: true,
      }) as T,
  );
/** What HA has from now on, in both lists. */
function haHas(...rows: Row[]): void {
  vi.mocked(fetchEntries).mockResolvedValue(listed<Entry>(...rows));
  vi.mocked(fetchEntities).mockResolvedValue(listed<EntityOption>(...rows));
}

const mounted: { unmount: () => void }[] = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

/** An unsaved edit that says whose it is. */
function edit(entityId: string, state: string): void {
  useDraftsStore().keepTemplate({
    entityId,
    saved: { state: "" } as unknown as TemplateSettings,
    value: { state } as unknown as TemplateSettings,
  });
}

/** ONE (shown) and TWO in tabs, both with unsaved edits. */
async function setUp() {
  haHas(["one", A], ["two", B]);
  await Promise.all([useEntriesStore().load(), useLookupsStore().loadEntities()]);
  let actions!: ReturnType<typeof useEntryActions>;
  const Probe = defineComponent({
    setup() {
      actions = useEntryActions();
      useGoneEntries({ closeDetail: () => undefined });
      return () => null;
    },
  });
  const i18n = createI18n({ legacy: false, locale: "de", messages: { de } });
  mounted.push(mount(Probe, { global: { plugins: [i18n] } }));

  useStudioStore().selectEntry(B);
  useDetailTabsStore().openMany([A]);
  edit(A, "one");
  edit(B, "two");
  return actions;
}

/** "Entity-ID ändern" of ONE in HomeAce, to NEW. */
async function renameOne(actions: ReturnType<typeof useEntryActions>): Promise<void> {
  const [one] = listed<Entry>(["one", A]);
  if (one) actions.startRenameId({ entry: one, preset: null });
  await actions.confirmRenameId({ newEntityId: NEW, withReferences: false });
  await flushPromises();
}

const edits = () =>
  Object.fromEntries(
    Object.entries(useDraftsStore().templates).map(([entityId, { value }]) => [
      entityId,
      (value as unknown as { state: string }).state,
    ]),
  );
const ids = () => useDetailTabsStore().tabs.map((tab) => tab.entityId);
const texts = () => useToastStore().toasts.map(({ text }) => text);

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("an entity ID given in HomeAce while HA hands the old one on (Fund 132)", () => {
  it("the rename worked: each keeps its edits and its tab", async () => {
    const actions = await setUp();
    vi.mocked(renameEntity).mockImplementation(async () => {
      haHas(["one", NEW], ["two", A]);
      return { entityId: NEW, updated: [], skipped: [] };
    });
    await renameOne(actions);

    expect(edits()).toEqual({ [NEW]: "one", [A]: "two" });
    expect(ids()).toEqual([A, NEW]);
    expect(useStudioStore().selectedEntityId).toBe(NEW);
    // Only the one HomeAce did not do is news
    expect(texts()).toContain(
      "„TWO“ hat in Home Assistant eine neue Entity-ID: „input_number.a“. Deine ungespeicherten Änderungen sind noch da.",
    );
    expect(texts().filter((text) => text.includes("„ONE“"))).toEqual([]);
  });

  it("edits typed until the list shows the new ID go along, too", async () => {
    const actions = await setUp();
    vi.mocked(renameEntity).mockImplementation(async () => {
      haHas(["one", NEW], ["two", B]);
      vi.mocked(fetchEntries).mockImplementationOnce(async () => {
        edit(A, "one, typed on");
        return listed<Entry>(["one", NEW], ["two", B]);
      });
      return { entityId: NEW, updated: [], skipped: [] };
    });
    await renameOne(actions);

    expect(edits()).toEqual({ [NEW]: "one, typed on", [B]: "two" });
  });

  it("the list does not come after the rename: the edits go along all the same", async () => {
    const actions = await setUp();
    vi.mocked(renameEntity).mockImplementation(async () => {
      vi.mocked(fetchEntries).mockRejectedValue(new Error("away"));
      vi.mocked(fetchEntities).mockRejectedValue(new Error("away"));
      return { entityId: NEW, updated: [], skipped: [] };
    });
    await renameOne(actions);

    expect(edits()).toEqual({ [NEW]: "one", [B]: "two" });
    expect(ids()).toEqual([B, NEW]);
    expect(useStudioStore().selectedEntityId).toBe(NEW);
  });

  it.each([
    ["to the wished ID", NEW],
    ["to yet another one", "input_number.else"],
  ])("the answer got lost, HA renamed %s: each keeps its own", async (_, now) => {
    const actions = await setUp();
    vi.mocked(renameEntity).mockImplementation(async () => {
      haHas(["one", now], ["two", A]);
      throw new Error("no answer");
    });
    await renameOne(actions);

    expect(edits()).toEqual({ [now]: "one", [A]: "two" });
    expect(ids()).toEqual([A, now]);
    expect(useStudioStore().selectedEntityId).toBe(now);
    expect(texts()).toContain(
      `Entity-ID ist jetzt „${now}“. Nicht alle Verweise ließen sich anpassen, bitte prüfen.`,
    );
  });

  it("deleted in HomeAce, and another entry has its ID in the next list: that one keeps its edits", async () => {
    const actions = await setUp();
    vi.mocked(deleteHelper).mockImplementation(async () => {
      haHas(["two", A]);
    });
    const [one] = listed<Entry>(["one", A]);
    actions.deletingEntry.value = one ?? null;
    await actions.confirmDelete();
    await flushPromises();

    expect(edits()).toEqual({ [A]: "two" });
    expect(ids()).toEqual([A]);
    expect(useStudioStore().selectedEntityId).toBe(A);
  });
});

// Counter-review 286, findings 1 and 2: HA renames first, the references take seconds. The list has
// moved everything by then; the end of the request moved it a second time
describe("an entity ID given in HomeAce that a list shows before the request ends", () => {
  /** HA renames ONE, the live message comes, and the page has read its lists before the answer. */
  async function seenByLists(): Promise<void> {
    haHas(["one", NEW], ["two", B]);
    await Promise.all([useEntriesStore().refresh(), useLookupsStore().loadEntities(true)]);
  }
  const noAnswer = (): never => {
    vi.mocked(fetchEntries).mockRejectedValue(new Error("away"));
    vi.mocked(fetchEntities).mockRejectedValue(new Error("away"));
    throw new ApiError("NETWORK_ERROR", 0);
  };
  const failed = (): never => {
    throw new ApiError("INTERNAL_ERROR", 500);
  };
  const FAILURES = [
    ["no answer, and the lists do not come again", noAnswer],
    ["error 500, and the lists come again", failed],
  ] as const;

  it.each(FAILURES)("%s: the edits and the tab stay, nothing is called gone", async (_, fail) => {
    const actions = await setUp();
    useStudioStore().selectEntry(A);
    vi.mocked(renameEntity).mockImplementation(async () => {
      await seenByLists();
      return fail();
    });
    await renameOne(actions);

    expect(edits()).toEqual({ [NEW]: "one", [B]: "two" });
    expect(ids()).toEqual([B, NEW]);
    expect(useStudioStore().selectedEntityId).toBe(NEW);
    expect(texts()).toEqual([
      `Entity-ID ist jetzt „${NEW}“. Nicht alle Verweise ließen sich anpassen, bitte prüfen.`,
    ]);
    expect(actions.renamingId.value).toBeNull();
  });

  it.each(FAILURES)(
    "%s: edits nobody owns under the new ID go, ONE keeps its own",
    async (_, fail) => {
      const actions = await setUp();
      edit(NEW, "of an entry that is gone");
      vi.mocked(renameEntity).mockImplementation(async () => {
        await seenByLists();
        return fail();
      });
      await renameOne(actions);

      expect(edits()).toEqual({ [NEW]: "one", [B]: "two" });
      expect(ids()).toEqual([B, NEW]);
    },
  );

  it("the old ID was handed on before it failed: each keeps its own", async () => {
    const actions = await setUp();
    vi.mocked(renameEntity).mockImplementation(async () => {
      haHas(["one", NEW], ["two", A]);
      await useEntriesStore().refresh();
      return failed();
    });
    await renameOne(actions);

    expect(edits()).toEqual({ [NEW]: "one", [A]: "two" });
    expect(ids()).toEqual([A, NEW]);
  });

  it.each([true, false])(
    "a save on its way ends as saved (list before the answer: %s)",
    async (isSeen) => {
      const actions = await setUp();
      const sending = useDraftsStore().sendTemplate(A);
      vi.mocked(renameEntity).mockImplementation(async () => {
        haHas(["one", NEW], ["two", B]);
        if (isSeen) await seenByLists();
        return { entityId: NEW, updated: [], skipped: [] };
      });
      await renameOne(actions);
      expect(sending.entityId()).toBe(NEW);
      sending.saved({ state: "one" } as unknown as TemplateSettings);

      expect(edits()).toEqual({ [B]: "two" });
    },
  );

  it("the list comes only long after a rename that worked: the edits stay", async () => {
    const actions = await setUp();
    vi.mocked(renameEntity).mockImplementation(async () => {
      vi.mocked(fetchEntries).mockRejectedValue(new Error("away"));
      vi.mocked(fetchEntities).mockRejectedValue(new Error("away"));
      return { entityId: NEW, updated: [], skipped: [] };
    });
    await renameOne(actions);
    haHas(["one", NEW], ["two", B]);
    await Promise.all([useEntriesStore().refresh(), useLookupsStore().loadEntities(true)]);
    await flushPromises();

    expect(edits()).toEqual({ [NEW]: "one", [B]: "two" });
    expect(ids()).toEqual([B, NEW]);
    expect(texts().filter((text) => text.includes("nicht mehr"))).toEqual([]);
  });
});
