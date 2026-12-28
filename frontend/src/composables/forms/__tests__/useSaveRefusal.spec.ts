// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { ApiError, type HaList } from "@/services/api";
import { fetchEntries } from "@/services/entriesService";
import { useEntriesStore } from "@/stores/entriesStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";
import { moveHeldIds } from "@/utils/heldIds";

import { useSaveRefusal } from "../useSaveRefusal";

vi.mock("@/services/entriesService", () => ({
  fetchEntries: vi.fn<() => Promise<HaList<Entry>>>(),
}));

const FLUR = "automation.flur";
const KUECHE = "automation.kueche";
const CHANGED = "Inzwischen geändert.";
const changedInHa = new ApiError("FLOW_CHANGED_IN_HA", 409);

/** The form that saves; unmounted by a click on another tab inside the same details. */
let form: ReturnType<typeof mount>;

const LISTED = { entityId: FLUR, registryId: "r1", name: "Licht im Flur" } as Entry;

function setUp(options?: Parameters<typeof useSaveRefusal>[0]) {
  useEntriesStore().entries = [LISTED];
  useMessagesStore().catalog = { FLOW_CHANGED_IN_HA: CHANGED };
  let refusal!: ReturnType<typeof useSaveRefusal>;
  form = mount(
    defineComponent({
      setup() {
        refusal = useSaveRefusal(options);
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  return refusal;
}

const toasts = () => useToastStore().toasts.map(({ text, detail }) => ({ text, detail }));
const LEFT = "„Licht im Flur“ ist nicht gespeichert, deine Änderungen daran bleiben.";

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(fetchEntries).mockReset().mockResolvedValue([LISTED]);
});

describe("useSaveRefusal", () => {
  it("the open entry: the reason alone, as ever", async () => {
    const refusal = setUp();
    useStudioStore().selectEntry(FLUR);
    const showHa = vi.fn<() => Promise<boolean>>();

    await refusal.tell({ error: new Error("no"), entityId: FLUR, fallback: "Ging nicht.", showHa });

    expect(toasts()).toEqual([{ text: "Ging nicht.", detail: undefined }]);
    expect(showHa).not.toHaveBeenCalled();
  });

  it("changed in HA: the save line of the open entry says it, no message", async () => {
    const refusal = setUp();
    useStudioStore().selectEntry(FLUR);

    await refusal.tell({ error: changedInHa, entityId: FLUR, showHa: async () => true });

    expect(toasts()).toEqual([]);
  });

  it("changed once more while the save line says so already: the message does (284 finding 6)", async () => {
    const refusal = setUp({ isNoted: () => true });
    useStudioStore().selectEntry(FLUR);
    const showHa = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);

    await refusal.tell({ error: changedInHa, entityId: FLUR, showHa });

    expect(showHa).toHaveBeenCalledTimes(1);
    expect(toasts()).toEqual([{ text: CHANGED, detail: undefined }]);
  });

  /** What a fresh list does when the page had not heard of it (`useGoneEntries`). */
  function handOn({ to }: { to: string }): void {
    vi.mocked(fetchEntries).mockImplementationOnce(async () => {
      moveHeldIds([
        { from: FLUR, to },
        { from: KUECHE, to: FLUR },
      ]);
      return [
        { ...LISTED, entityId: to },
        { entityId: FLUR, registryId: "r2", name: "Küche" } as Entry,
      ];
    });
  }

  it("another entry has its entity ID by now: names the one not saved, never shows the other's", async () => {
    const refusal = setUp();
    useStudioStore().selectEntry(FLUR);
    handOn({ to: "automation.flur_alt" });
    const showHa = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);

    await refusal.tell({ error: changedInHa, entityId: FLUR, showHa });

    expect(showHa).not.toHaveBeenCalled();
    expect(toasts()).toEqual([{ text: LEFT, detail: CHANGED }]);
  });

  it("the list did not come: what HA has there is another entry's all the same, never shown", async () => {
    const refusal = setUp();
    useStudioStore().selectEntry(FLUR);
    useMessagesStore().catalog = { ENTRY_HANDED_ON: "Gehört einem anderen. Nichts gespeichert." };
    const showHa = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);

    const error = new ApiError("ENTRY_HANDED_ON", 409);
    await refusal.tell({ error, entityId: FLUR, showHa });

    expect(fetchEntries).toHaveBeenCalledTimes(1);
    expect(showHa).not.toHaveBeenCalled();
    expect(toasts()).toEqual([
      { text: "Gehört einem anderen. Nichts gespeichert.", detail: undefined },
    ]);
  });

  it("gone by now: the list has said so and dropped the edits, no word that they stay", async () => {
    const refusal = setUp();
    const studio = useStudioStore();
    studio.selectEntry(FLUR);
    vi.mocked(fetchEntries).mockImplementationOnce(async () => {
      studio.selectEntry(null);
      return [{ entityId: FLUR, registryId: "r2", name: "Küche" } as Entry];
    });

    await refusal.tell({ error: changedInHa, entityId: FLUR, showHa: async () => true });

    expect(toasts()).toEqual([]);
  });

  it("a flow's refusal (`show`) names the entry the save was about, too", () => {
    const refusal = setUp();
    useStudioStore().selectEntry("automation.flur_alt");
    useEntriesStore().entries = [
      { ...LISTED, entityId: "automation.flur_alt" },
      { entityId: FLUR, registryId: "r2", name: "Küche" } as Entry,
    ];

    refusal.show({ ...LISTED, error: changedInHa });

    expect(toasts()).toEqual([{ text: LEFT, detail: CHANGED }]);
  });

  it("changed in HA and nothing in the save line to say it: the message does", async () => {
    const refusal = setUp();
    useStudioStore().selectEntry(FLUR);

    await refusal.tell({ error: changedInHa, entityId: FLUR, showHa: async () => false });
    expect(toasts()).toEqual([{ text: CHANGED, detail: undefined }]);
  });

  it.each([KUECHE, null])("another entry or none open meanwhile (%s): named", async (open) => {
    const refusal = setUp();
    useStudioStore().selectEntry(open);
    const showHa = vi.fn<() => Promise<boolean>>();

    await refusal.tell({ error: changedInHa, entityId: FLUR, showHa });

    expect(toasts()).toEqual([{ text: LEFT, detail: CHANGED }]);
    expect(showHa).not.toHaveBeenCalled();
  });

  // 278 Fund 4: "Eigenschaften" left for "Verlauf" in the same entry, no save line is there any more
  it.each([changedInHa, new ApiError("FLOW_CHANGED_IN_HA", 500)])(
    "the same entry, but its form was closed meanwhile: named, once",
    async (error) => {
      const refusal = setUp();
      useStudioStore().selectEntry(FLUR);
      form.unmount();
      const showHa = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);

      await refusal.tell({ error, entityId: FLUR, showHa });

      expect(toasts()).toEqual([{ text: LEFT, detail: CHANGED }]);
      expect(showHa).not.toHaveBeenCalled();
    },
  );

  it("the form closed while HA's version was read: named, once", async () => {
    const refusal = setUp();
    useStudioStore().selectEntry(FLUR);

    await refusal.tell({
      error: changedInHa,
      entityId: FLUR,
      showHa: async () => {
        form.unmount();
        return true;
      },
    });

    expect(toasts()).toEqual([{ text: LEFT, detail: CHANGED }]);
  });

  it("left while HA's version was read: named, too", async () => {
    const refusal = setUp();
    const studio = useStudioStore();
    studio.selectEntry(FLUR);

    await refusal.tell({
      error: changedInHa,
      entityId: FLUR,
      showHa: async () => {
        studio.selectEntry(KUECHE);
        return true;
      },
    });

    expect(toasts()).toEqual([{ text: LEFT, detail: CHANGED }]);
  });
});
