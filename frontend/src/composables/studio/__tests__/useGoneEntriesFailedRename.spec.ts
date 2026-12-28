// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, nextTick } from "vue";
import { createI18n } from "vue-i18n";

import { useEntryActions } from "@/composables/actions/useEntryActions";
import type { TemplateSettings } from "@/constants/templateHelpers";
import de from "@/locales/de";
import { ApiError } from "@/services/api";
import { fetchEntities } from "@/services/editorService";
import { fetchEntries } from "@/services/entriesService";
import { renameEntity } from "@/services/renameService";
import { useDraftsStore } from "@/stores/draftsStore";
import { useEditorStore } from "@/stores/editorStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { EntityOption, Flow } from "@/types/editor";
import type { Entry } from "@/types/entry";

import { useGoneEntries } from "../useGoneEntries";

vi.mock("@/services/entriesService", () => ({ fetchEntries: vi.fn<() => Promise<Entry[]>>() }));
vi.mock("@/services/renameService", async (original) => ({
  ...(await original<typeof import("@/services/renameService")>()),
  renameEntity: vi.fn<typeof renameEntity>(),
}));
vi.mock("@/services/editorService", async (original) => ({
  ...(await original<typeof import("@/services/editorService")>()),
  fetchEntities: vi.fn<typeof fetchEntities>(),
}));

const OLD = "input_boolean.gast";
const NEW = "input_boolean.besuch";
/**
 * Every case twice: with HA's own ID the lists move edits and tabs by themselves, without it (YAML)
 * only the failed rename does. The real app nearly always has it (counter-review 286, finding 1).
 */
const KINDS = [
  { by: "by HA's own ID", registryId: "one" },
  { by: "by the entity ID", registryId: undefined },
];
type Kind = (typeof KINDS)[number];
let helper: Entry;
let renamed: Entry;
/** Another entry that has the new ID. */
let foreign: Entry;
function given({ registryId }: Kind): void {
  helper = { entityId: OLD, name: "Gast", kind: "helper", registryId } as Entry;
  renamed = { ...helper, entityId: NEW };
  foreign = { ...renamed, name: "Besuch", ...(registryId && { registryId: "two" }) };
}
const other = { entityId: "automation.flur", name: "Flur", kind: "automation" } as Entry;
const RENAMED_CHECK =
  "Entity-ID ist jetzt „input_boolean.besuch“. Nicht alle Verweise ließen sich anpassen, bitte prüfen.";
const on = (entityId: string) => ({
  action: "homeassistant.turn_on",
  target: { entity_id: entityId },
});

/** Unmounted after each test: the failed renames are module state, a left-over component would answer. */
const mounted: { unmount: () => void }[] = [];
afterEach(() => mounted.splice(0).forEach((wrapper) => wrapper.unmount()));

function setUp(entries: Entry[]) {
  const store = useEntriesStore();
  store.entries = entries;
  const closeDetail = vi.fn<() => void>();
  let actions!: ReturnType<typeof useEntryActions>;
  mounted.push(
    mount(
      defineComponent({
        setup() {
          actions = useEntryActions();
          useGoneEntries({ closeDetail });
          return () => null;
        },
      }),
      { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
    ),
  );
  return { store, studio: useStudioStore(), actions, closeDetail };
}

/** Unsaved settings of the helper, as its details keep them. */
function editHelper() {
  const drafts = useDraftsStore();
  drafts.keepTemplate({
    entityId: OLD,
    saved: { state: "1" } as unknown as TemplateSettings,
    value: { state: "2" } as unknown as TemplateSettings,
  });
  return drafts;
}

/** "Flur" open in the editor with a step that switches the helper on, not saved. */
function editOtherFlow() {
  const editor = useEditorStore();
  editor.flow = {
    entityId: other.entityId,
    kind: "automation",
    config: { id: "1", alias: "Flur", triggers: [], actions: [] },
    entityNames: {},
    isEditable: true,
  } as Flow;
  editor.applyChange({ type: "set", path: ["actions", 0], value: on(OLD) });
  return editor;
}

async function confirm(
  actions: ReturnType<typeof useEntryActions>,
  {
    withReferences = true,
    target = helper as Pick<Entry, "entityId" | "name">,
    newEntityId = NEW,
  } = {},
) {
  actions.startRenameId({ entry: target, preset: null });
  await actions.confirmRenameId({ newEntityId, withReferences });
  await nextTick();
}

const toastsOf = (tone: string) =>
  useToastStore()
    .toasts.filter((toast) => toast.tone === tone)
    .map((toast) => toast.text);

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(fetchEntries).mockReset();
  vi.mocked(fetchEntities).mockReset().mockResolvedValue([]);
  vi.mocked(renameEntity).mockReset().mockRejectedValue(new Error("no answer"));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

// Counter-review of Session 163, Fund 3 (owner 23.12.): the request failed after HA had renamed,
// the unsaved edits were dropped and the toast said "gibt es in Home Assistant nicht mehr"
describe.each(KINDS)(
  "„Entity-ID ändern“ fails after Home Assistant renamed: nothing unsaved is lost ($by)",
  (kind) => {
    beforeEach(() => given(kind));

    it("the list read again has the new ID: the edits go along, the new ID opens, it says so", async () => {
      const { studio, actions, closeDetail } = setUp([helper, other]);
      const drafts = editHelper();
      studio.selectEntry(OLD);
      vi.mocked(fetchEntries).mockResolvedValue([renamed, other]);

      await confirm(actions);

      expect(drafts.unsavedIds.has(NEW)).toBe(true);
      expect(drafts.unsavedIds.has(OLD)).toBe(false);
      expect(studio.selectedEntityId).toBe(NEW);
      expect(closeDetail).not.toHaveBeenCalled();
      // "Bitte noch einmal versuchen" would be wrong: only the result is said
      expect(toastsOf("error")).toEqual([RENAMED_CHECK]);
      expect(toastsOf("info")).toEqual([]);
      expect(actions.renamingId.value).toBeNull();
    });

    it("a live update had the new ID before the request failed, and the list cannot be read again", async () => {
      const { store, studio, actions } = setUp([helper, other]);
      const drafts = editHelper();
      studio.selectEntry(OLD);
      vi.mocked(renameEntity).mockImplementation(async () => {
        store.entries = [renamed, other];
        await nextTick();
        throw new Error("no answer");
      });
      vi.mocked(fetchEntries).mockRejectedValue(new Error("away"));

      await confirm(actions);

      expect(drafts.unsavedIds.has(NEW)).toBe(true);
      expect(studio.selectedEntityId).toBe(NEW);
      expect(toastsOf("error")).toEqual([RENAMED_CHECK]);
      expect(toastsOf("info")).toEqual([]);
      expect(actions.renamingId.value).toBeNull();
    });

    it("the list still has the old ID: nothing moves; a later reload with the new ID carries over", async () => {
      const { store, studio, actions } = setUp([helper, other]);
      const drafts = editHelper();
      studio.selectEntry(OLD);
      // The answer is older than the rename (or HA renames only now)
      vi.mocked(fetchEntries).mockResolvedValue([helper, other]);

      await confirm(actions);

      expect(drafts.unsavedIds.has(OLD)).toBe(true);
      expect(studio.selectedEntityId).toBe(OLD);
      expect(toastsOf("error")).toEqual([de.errors.actionFailed]);
      expect(actions.renamingId.value).not.toBeNull();

      store.entries = [renamed, other];

      expect(drafts.unsavedIds.has(NEW)).toBe(true);
      expect(drafts.unsavedIds.has(OLD)).toBe(false);
      expect(studio.selectedEntityId).toBe(NEW);
      expect(toastsOf("error")).toEqual([de.errors.actionFailed, RENAMED_CHECK]);
      expect(toastsOf("info")).toEqual([]);
      // The dialog on the old ID has nothing left to change
      expect(actions.renamingId.value).toBeNull();
    });

    it("with „Verweise“ other entries' unsaved edits name the new ID, like after a rename that worked", async () => {
      const { actions } = setUp([helper, other]);
      const editor = editOtherFlow();
      vi.mocked(fetchEntries).mockResolvedValue([renamed, other]);

      await confirm(actions);

      expect(editor.isDirty).toBe(true);
      expect(editor.editedFlow?.config.actions).toEqual([on(NEW)]);
    });

    it("without „Verweise“ other entries' unsaved edits stay as they are", async () => {
      const { actions } = setUp([helper, other]);
      const editor = editOtherFlow();
      vi.mocked(fetchEntries).mockResolvedValue([renamed, other]);

      await confirm(actions, { withReferences: false });

      expect(editor.editedFlow?.config.actions).toEqual([on(OLD)]);
      expect(toastsOf("error")).toContain(RENAMED_CHECK);
    });

    it("neither ID is in the list: gone in Home Assistant, and it says that the edits are dropped", async () => {
      const { studio, actions, closeDetail } = setUp([helper, other]);
      const drafts = editHelper();
      studio.selectEntry(OLD);
      vi.mocked(fetchEntries).mockResolvedValue([other]);

      await confirm(actions);

      expect(drafts.unsavedIds.size).toBe(0);
      expect(studio.selectedEntityId).toBeNull();
      expect(closeDetail).toHaveBeenCalledOnce();
      expect(toastsOf("info")).toEqual([
        "„Gast“ gibt es in Home Assistant nicht mehr. Deine ungespeicherten Änderungen daran sind verworfen.",
      ]);
      expect(toastsOf("error")).toEqual([de.errors.actionFailed]);
    });

    it("the new ID belonged to another entry before: never taken for the renamed one", async () => {
      const { store, studio, actions } = setUp([helper, foreign, other]);
      const drafts = editHelper();
      studio.selectEntry(OLD);
      vi.mocked(fetchEntries).mockResolvedValue([helper, foreign, other]);

      await confirm(actions);
      // Much later the helper is deleted in Home Assistant; "Besuch" is still the other entry
      store.entries = [foreign, other];

      expect(drafts.unsavedIds.has(NEW)).toBe(false);
      expect(studio.selectedEntityId).toBeNull();
      expect(toastsOf("error")).toEqual([de.errors.actionFailed]);
      expect(toastsOf("info")).toHaveLength(1);
    });

    it("a new try that works leaves nothing of the failed one behind", async () => {
      const { store, studio, actions } = setUp([helper, other]);
      studio.selectEntry(OLD);
      vi.mocked(fetchEntries).mockResolvedValue([helper, other]);
      await confirm(actions);

      vi.mocked(renameEntity).mockResolvedValue({ entityId: NEW, updated: [], skipped: [] });
      vi.mocked(fetchEntries).mockResolvedValue([renamed, other]);
      await actions.confirmRenameId({ newEntityId: NEW, withReferences: true });
      store.entries = [renamed, other];
      await nextTick();

      expect(studio.selectedEntityId).toBe(NEW);
      expect(toastsOf("error")).toEqual([de.errors.actionFailed]);
      expect(toastsOf("success")).toEqual(["Entity-ID ist jetzt input_boolean.besuch"]);
    });
  },
);

// Counter-review of Session 195, Fund 1: a refusal was kept as "outcome open", and a foreign entry
// that got the refused ID later was taken for the renamed one
describe.each(KINDS)(
  "„Entity-ID ändern“ is refused before Home Assistant is asked: nothing is kept ($by)",
  (kind) => {
    beforeEach(() => given(kind));

    it.each([
      ["ENTRY_ID_TAKEN", 409],
      ["ENTRY_ID_CIRCLE", 409],
      ["ENTRY_ID_INVALID", 400],
    ])(
      "%s: the list is not read again, and the new ID seen later is another entry's",
      async (id, status) => {
        const { store, studio, actions } = setUp([helper, other]);
        const drafts = editHelper();
        studio.selectEntry(OLD);
        vi.mocked(renameEntity).mockRejectedValue(new ApiError(id, status));

        await confirm(actions);

        expect(fetchEntries).not.toHaveBeenCalled();
        expect(drafts.unsavedIds.has(OLD)).toBe(true);
        expect(actions.renamingId.value).not.toBeNull();

        // Much later the helper is deleted in Home Assistant, and another entry has that ID
        store.entries = [foreign, other];

        expect(drafts.unsavedIds.size).toBe(0);
        expect(studio.selectedEntityId).toBeNull();
        expect(toastsOf("error")).toEqual([de.errors.actionFailed]);
        expect(toastsOf("info")).toEqual([
          "„Gast“ gibt es in Home Assistant nicht mehr. Deine ungespeicherten Änderungen daran sind verworfen.",
        ]);
      },
    );

    it("another answer with the same status is no such refusal: it is kept, and HA may have renamed", async () => {
      const { store, studio, actions } = setUp([helper, other]);
      const drafts = editHelper();
      studio.selectEntry(OLD);
      vi.mocked(renameEntity).mockRejectedValue(new ApiError("CONFLICT", 409));
      vi.mocked(fetchEntries).mockResolvedValue([helper, other]);

      await confirm(actions);
      store.entries = [renamed, other];

      expect(drafts.unsavedIds.has(NEW)).toBe(true);
      expect(studio.selectedEntityId).toBe(NEW);
      expect(toastsOf("info")).toEqual([]);
    });
  },
);

// Counter-review of Session 195, Fund 2: a new try with another ID forgot the first one. When HA
// had done the first, the entry lived under that ID and the app said "gibt es nicht mehr"
describe.each(KINDS)(
  "„Entity-ID ändern“ tried again after a failure: the earlier try is not forgotten ($by)",
  (kind) => {
    beforeEach(() => given(kind));

    const THIRD = "input_boolean.gaeste";
    const notFound = () => new ApiError("ENTRY_NOT_FOUND", 404);

    /** The first try: HA renames, the answer gets lost, and the list cannot be read again. */
    async function failFirst() {
      const made = setUp([helper, other]);
      const drafts = editHelper();
      made.studio.selectEntry(OLD);
      vi.mocked(fetchEntries).mockRejectedValue(new Error("unreachable"));
      await confirm(made.actions);

      expect(made.studio.selectedEntityId).toBe(OLD);
      expect(toastsOf("error")).toEqual([de.errors.actionFailed]);
      return { ...made, drafts };
    }

    it("another new ID, HA had done the first: the edits go to the first new ID, not „gibt es nicht mehr“", async () => {
      const { studio, actions, drafts, closeDetail } = await failFirst();

      // The old ID is gone in HA by now: the second try hears 404, and the list shows where it is
      vi.mocked(renameEntity).mockRejectedValue(notFound());
      vi.mocked(fetchEntries).mockResolvedValue([renamed, other]);
      await confirm(actions, { newEntityId: THIRD });

      expect(drafts.unsavedIds.has(NEW)).toBe(true);
      expect(drafts.unsavedIds.has(OLD)).toBe(false);
      expect(studio.selectedEntityId).toBe(NEW);
      expect(closeDetail).not.toHaveBeenCalled();
      expect(toastsOf("info")).toEqual([]);
      // The second try says nothing of its own: the entry has an ID, and the sentence names it
      expect(toastsOf("error")).toEqual([de.errors.actionFailed, RENAMED_CHECK]);
      expect(actions.renamingId.value).toBeNull();
    });

    it("another new ID that HA takes: the entry has that one, and nothing is left of the first", async () => {
      const { store, studio, actions, drafts } = await failFirst();
      const third = { ...helper, entityId: THIRD };

      vi.mocked(renameEntity).mockResolvedValue({ entityId: THIRD, updated: [], skipped: [] });
      vi.mocked(fetchEntries).mockResolvedValue([third, other]);
      await confirm(actions, { newEntityId: THIRD });
      // Later another entry gets the ID of the first try: no question is open any more
      store.entries = [third, foreign, other];

      expect(drafts.unsavedIds.has(THIRD)).toBe(true);
      expect(studio.selectedEntityId).toBe(THIRD);
      expect(toastsOf("error")).toEqual([de.errors.actionFailed]);
      expect(toastsOf("success")).toEqual(["Entity-ID ist jetzt input_boolean.gaeste"]);
    });

    it("a refused second try leaves the first one kept: its new ID seen later still carries over", async () => {
      const { store, studio, actions, drafts } = await failFirst();

      vi.mocked(renameEntity).mockRejectedValue(new ApiError("ENTRY_ID_TAKEN", 409));
      await confirm(actions, { newEntityId: THIRD });
      // Refused: the dialog stays, nothing moved
      expect(actions.renamingId.value).not.toBeNull();
      expect(studio.selectedEntityId).toBe(OLD);

      store.entries = [renamed, other];

      expect(drafts.unsavedIds.has(NEW)).toBe(true);
      expect(studio.selectedEntityId).toBe(NEW);
      expect(toastsOf("info")).toEqual([]);
      // Both tries said the same error sentence: the toasts show the same words once
      expect(toastsOf("error")).toEqual([de.errors.actionFailed, RENAMED_CHECK]);
    });

    it("while the new try has no answer the lists judge nothing: it works, and only that is said", async () => {
      const { store, studio, actions, drafts } = await failFirst();
      let answer!: (result: Awaited<ReturnType<typeof renameEntity>>) => void;
      vi.mocked(renameEntity).mockReturnValue(new Promise((resolve) => (answer = resolve)));
      vi.mocked(fetchEntries).mockResolvedValue([renamed, other]);

      actions.startRenameId({ entry: helper, preset: null });
      const running = actions.confirmRenameId({ newEntityId: NEW, withReferences: true });
      // A live update has the new ID before the answer: that is the new try at work
      store.entries = [renamed, other];
      expect(toastsOf("error")).toEqual([de.errors.actionFailed]);

      answer({ entityId: NEW, updated: [], skipped: [] });
      await running;
      await nextTick();

      expect(drafts.unsavedIds.has(NEW)).toBe(true);
      expect(studio.selectedEntityId).toBe(NEW);
      expect(toastsOf("error")).toEqual([de.errors.actionFailed]);
      expect(toastsOf("success")).toEqual(["Entity-ID ist jetzt input_boolean.besuch"]);
    });
  },
);

describe.each(KINDS)(
  "„Entity-ID ändern“ of a plain entity fails after Home Assistant renamed ($by)",
  (kind) => {
    beforeEach(() => given(kind));

    const PLAIN = "sensor.keller";
    const PLAIN_NEW = "sensor.keller_neu";
    const keller = { ...kind, entityId: PLAIN, name: "Keller" } as unknown as EntityOption;
    const kellerRenamed = { ...keller, entityId: PLAIN_NEW };
    const PLAIN_RENAMED_CHECK =
      "Entity-ID ist jetzt „sensor.keller_neu“. Nicht alle Verweise ließen sich anpassen, bitte prüfen.";

    /** The plain entity open in "Entitäten", and its rename failing. */
    async function renameOpenPlain() {
      const made = setUp([other]);
      useLookupsStore().entities = [keller];
      await nextTick();
      made.studio.selectEntry(PLAIN);

      made.actions.startRenameId({ entry: keller, preset: null });
      await made.actions.confirmRenameId({ newEntityId: PLAIN_NEW, withReferences: true });
      await nextTick();
      return made;
    }

    it("the entity list read again has the new ID: its details open there, it says so", async () => {
      vi.mocked(fetchEntities).mockResolvedValue([kellerRenamed]);

      const { studio, closeDetail } = await renameOpenPlain();

      expect(studio.selectedEntityId).toBe(PLAIN_NEW);
      expect(closeDetail).not.toHaveBeenCalled();
      expect(toastsOf("info")).toEqual([]);
      expect(toastsOf("error")).toEqual([PLAIN_RENAMED_CHECK]);
    });

    it("its details hear „gone“ before the entity list has the new ID: they wait for the list", async () => {
      // The entity list read again is older than the rename
      vi.mocked(fetchEntities).mockResolvedValue([keller]);
      const { studio, closeDetail } = await renameOpenPlain();
      expect(studio.selectedEntityId).toBe(PLAIN);

      vi.mocked(fetchEntities).mockResolvedValue([kellerRenamed]);
      useEntityDetailStore().goneId = PLAIN;
      await flushPromises();

      expect(studio.selectedEntityId).toBe(PLAIN_NEW);
      expect(closeDetail).not.toHaveBeenCalled();
      expect(toastsOf("info")).toEqual([]);
      expect(toastsOf("error")).toEqual([de.errors.actionFailed, PLAIN_RENAMED_CHECK]);
    });
  },
);
