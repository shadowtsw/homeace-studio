// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createI18n } from "vue-i18n";

import { CATEGORY_FILTER } from "@/constants/entries";
import de from "@/locales/de";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import DetailFoldRail from "../DetailFoldRail.vue";

const rail = () =>
  mount(DetailFoldRail, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });

describe("DetailFoldRail: what is open behind the folded details", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it("names the active tab, an entry or a plain entity", async () => {
    useEntriesStore().entries = [
      { entityId: "script.gong", name: "Gong", kind: "script" } as Entry,
    ];
    useLookupsStore().entities = [{ entityId: "light.flur", name: "Flur Licht" } as EntityOption];
    useStudioStore().selectEntry("script.gong");
    const detailTabs = useDetailTabsStore();
    detailTabs.openMany(["light.flur"]);
    const wrapper = rail();
    expect(wrapper.text()).toBe("Flur Licht");

    detailTabs.activate(detailTabs.tabs[0]?.key ?? -1);
    await nextTick();
    expect(wrapper.text()).toBe("Gong");
  });

  it("names the card of the check-up, but not behind an empty tab", async () => {
    const studio = useStudioStore();
    const detailTabs = useDetailTabsStore();
    studio.selectCategory(CATEGORY_FILTER.checkup);
    studio.selectEntry(null);
    const wrapper = rail();
    const card = wrapper.text();
    expect(card).not.toBe("");

    detailTabs.add();
    await nextTick();
    expect(wrapper.text()).not.toBe(card);
  });
});
