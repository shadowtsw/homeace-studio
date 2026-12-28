// @vitest-environment jsdom
import { shallowMount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { ref } from "vue";
import { createI18n } from "vue-i18n";

import BlueprintList from "@/components/blueprints/BlueprintList.vue";
import CheckupList from "@/components/checkup/CheckupList.vue";
import { CATEGORY_FILTER } from "@/constants/entries";
import de from "@/locales/de";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useStudioStore } from "@/stores/studioStore";

import StudioList from "../StudioList.vue";

function mountList() {
  return shallowMount(StudioList, {
    props: {
      data: { visibleEntries: ref([]), areaNav: ref([]), currentFolder: ref(null) } as never,
      actions: {} as never,
      create: {} as never,
      entryActions: {} as never,
      entityMove: {} as never,
      entityActions: {} as never,
      unsavedIds: new Set<string>(),
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

describe("StudioList: what is marked on the left is what the details show", () => {
  it("a card is unmarked while an empty tab stands in front of it, and marked again after", async () => {
    const studio = useStudioStore();
    studio.selectCategory(CATEGORY_FILTER.checkup);
    const wrapper = mountList();
    const isMarked = () => wrapper.findComponent(CheckupList).props("isCardShown");
    expect(isMarked()).toBe(true);

    studio.selectEntry("automation.flur");
    useDetailTabsStore().add();
    await wrapper.vm.$nextTick();
    expect(studio.selectedEntityId).toBeNull();
    expect(isMarked()).toBe(false);

    studio.selectEntry(null);
    await wrapper.vm.$nextTick();
    expect(isMarked()).toBe(true);
  });

  it("a blueprint the same way", async () => {
    const studio = useStudioStore();
    studio.selectCategory(CATEGORY_FILTER.blueprints);
    const wrapper = mountList();
    const isMarked = () => wrapper.findComponent(BlueprintList).props("isBlueprintShown");
    expect(isMarked()).toBe(true);

    studio.selectEntry("automation.flur");
    useDetailTabsStore().add();
    await wrapper.vm.$nextTick();
    expect(isMarked()).toBe(false);
  });
});
