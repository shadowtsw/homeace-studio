// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { createArea, deleteArea, updateArea } from "@/services/areasService";
import { useAreasStore } from "@/stores/areasStore";
import { useEntryAreasStore } from "@/stores/entryAreasStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { Area } from "@/types/entry";

import { useAreaActions } from "../useAreaActions";

vi.mock("@/services/areasService", () => ({
  createArea: vi.fn<typeof createArea>(),
  deleteArea: vi.fn<typeof deleteArea>(),
  updateArea: vi.fn<typeof updateArea>(),
}));

const TAB = String.fromCharCode(9);
const odd: Area = { areaId: "flur", name: `Flur${TAB}oben`, icon: null };

function setUp(): ReturnType<typeof useAreaActions> {
  let actions!: ReturnType<typeof useAreaActions>;
  mount(
    defineComponent({
      setup() {
        actions = useAreaActions();
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  vi.spyOn(useLookupsStore(), "load").mockResolvedValue();
  vi.spyOn(useEntryAreasStore(), "load").mockResolvedValue();
  vi.mocked(updateArea).mockResolvedValue({ ...odd, icon: "mdi:stairs" });
  return actions;
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.mocked(updateArea).mockReset();
});

describe("useAreaActions: saving the area dialog", () => {
  it("sends the name only when it changed, so an old name from HA never blocks a new icon", async () => {
    const actions = setUp();
    useAreasStore().startEdit(odd);

    await actions.saveDraft({ name: odd.name, icon: "mdi:stairs" });
    await flushPromises();

    expect(updateArea).toHaveBeenCalledWith({ areaId: "flur", changes: { icon: "mdi:stairs" } });
  });

  it("sends a new name with the icon", async () => {
    const actions = setUp();
    useAreasStore().startEdit(odd);

    await actions.saveDraft({ name: "Flur oben", icon: null });
    await flushPromises();

    expect(updateArea).toHaveBeenCalledWith({
      areaId: "flur",
      changes: { name: "Flur oben", icon: null },
    });
  });

  it("a name HA keeps with a blank at its edge is not renamed by a new icon", async () => {
    const actions = setUp();
    useAreasStore().startEdit({ ...odd, name: "Flur " });

    await actions.saveDraft({ name: "Flur", icon: "mdi:stairs" });
    await flushPromises();

    expect(updateArea).toHaveBeenCalledWith({ areaId: "flur", changes: { icon: "mdi:stairs" } });
  });
});
