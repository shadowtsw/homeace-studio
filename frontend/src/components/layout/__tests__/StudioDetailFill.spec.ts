// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, expect, it, vi } from "vitest";
import { computed, ref } from "vue";
import { createI18n } from "vue-i18n";

import SaveFooter from "@/components/common/SaveFooter.vue";
import de from "@/locales/de";
import { useBlueprintFillStore, type BlueprintFill } from "@/stores/blueprintFillStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useStudioStore } from "@/stores/studioStore";

import StudioDetail from "../StudioDetail.vue";

const CREATED = "automation.made";
vi.mock("@/services/blueprintsService", () => ({
  createBlueprintFlow: vi.fn<() => Promise<{ entityId: string; isPlaced: boolean }>>(async () => ({
    entityId: CREATED,
    isPlaced: true,
  })),
}));

const FILL: BlueprintFill = {
  target: { domain: "automation", path: "demo/light.yaml" },
  recipe: { ingredients: [], sections: [], minVersion: null } as unknown as BlueprintFill["recipe"],
  blueprintName: "Licht bei Bewegung",
  name: "Licht im Flur",
  icon: "",
  categoryPath: "",
  areaId: null,
  labelIds: [],
  isOn: true,
  values: {},
  suggested: [],
  marked: null,
};

/** The detail column with the real page for filling in a blueprint. */
function mountDetail() {
  vi.spyOn(useEntriesStore(), "load").mockResolvedValue();
  vi.spyOn(useBlueprintsStore(), "load").mockResolvedValue();
  const studio = useStudioStore();
  return mount(StudioDetail, {
    props: {
      data: {
        selectedEntry: computed(() => null),
        selectedEntity: computed(() => null),
        allCategoryPaths: ref<string[]>([]),
      } as never,
      actions: { isBusy: ref(false) } as never,
      entryActions: { isBusy: ref(false) } as never,
      entityActions: {} as never,
      entityMove: {} as never,
      displayFlow: null,
      catalog: null,
      // As the page does it
      onSelect: (entityId: string) => studio.selectEntry(entityId),
    },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: {
        RecipeView: true,
        ConditionalDialog: true,
        NewerHaNote: true,
        FolderPathField: true,
        IconField: true,
        SelectField: true,
        EntryDetail: true,
      },
    },
  });
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

it("an automation made from a blueprint is the entry of the active tab", async () => {
  const studio = useStudioStore();
  const tabs = useDetailTabsStore();
  studio.selectEntry("light.kitchen");
  tabs.openMany(["light.hall"]);
  const wrapper = mountDetail();
  useBlueprintFillStore().fill = structuredClone(FILL);
  await flushPromises();

  wrapper.findComponent(SaveFooter).vm.$emit("save");
  await flushPromises();

  expect(useBlueprintFillStore().fill).toBeNull();
  expect(studio.selectedEntityId).toBe(CREATED);
  expect(tabs.tabs.map((tab) => tab.entityId)).toEqual(["light.kitchen", CREATED]);
  expect(tabs.active.entityId).toBe(CREATED);
});
