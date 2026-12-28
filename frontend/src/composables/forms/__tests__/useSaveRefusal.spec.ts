// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { ApiError } from "@/services/api";
import { useEntriesStore } from "@/stores/entriesStore";
import { useMessagesStore } from "@/stores/messagesStore";
import { useStudioStore } from "@/stores/studioStore";
import { useToastStore } from "@/stores/toastStore";
import type { Entry } from "@/types/entry";

import { useSaveRefusal } from "../useSaveRefusal";

const FLUR = "automation.flur";
const KUECHE = "automation.kueche";
const CHANGED = "Inzwischen geändert.";
const changedInHa = new ApiError("FLOW_CHANGED_IN_HA", 409);

/** The form that saves; unmounted by a click on another tab inside the same details. */
let form: ReturnType<typeof mount>;

function setUp() {
  useEntriesStore().entries = [{ entityId: FLUR, name: "Licht im Flur" } as Entry];
  useMessagesStore().catalog = { FLOW_CHANGED_IN_HA: CHANGED };
  let refusal!: ReturnType<typeof useSaveRefusal>;
  form = mount(
    defineComponent({
      setup() {
        refusal = useSaveRefusal();
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  return refusal;
}

const toasts = () => useToastStore().toasts.map(({ text, detail }) => ({ text, detail }));
const LEFT = "„Licht im Flur“ ist nicht gespeichert, deine Änderungen daran bleiben.";

beforeEach(() => setActivePinia(createPinia()));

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
