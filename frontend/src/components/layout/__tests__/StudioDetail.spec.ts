// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { computed, defineComponent, h, ref } from "vue";
import { createI18n } from "vue-i18n";

import { CATEGORY_FILTER } from "@/constants/entries";
import de from "@/locales/de";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useDetailTrailStore } from "@/stores/detailTrailStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStudioStore } from "@/stores/studioStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";

import StudioDetail from "../StudioDetail.vue";

const GROUP = "light.group_a";
const MEMBER = "light.kitchen";

/** A stand-in for a detail that shows its "← …" and can go back. */
const stub = (name: string) =>
  defineComponent({
    name,
    props: { backLabel: { type: String, default: null } },
    emits: ["back"],
    setup:
      (props, { emit }) =>
      () =>
        h("button", { class: name, onClick: () => emit("back") }, props.backLabel ?? ""),
  });

/** What the page derives: the group is an entry, its member a plain entity. */
function setUp() {
  const studio = useStudioStore();
  const group = { entityId: GROUP, name: "Gruppe A", isGroupHelper: true } as unknown as Entry;
  const member = { entityId: MEMBER, name: "Küche" } as unknown as EntityOption;
  const data = {
    selectedEntry: computed(() => (studio.selectedEntityId === GROUP ? group : null)),
    selectedEntity: computed(() => (studio.selectedEntityId === MEMBER ? member : null)),
    allCategoryPaths: ref<string[]>([]),
  };
  const wrapper = mount(StudioDetail, {
    props: {
      data: data as never,
      actions: { isBusy: ref(false) } as never,
      entryActions: { isBusy: ref(false) } as never,
      entityActions: {} as never,
      entityMove: {} as never,
      displayFlow: null,
      catalog: null,
    },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: {
        CheckupCardView: stub("checkup-card-view"),
        EntityDetail: stub("entity-detail"),
        EntryDetail: stub("entry-detail"),
        NewGroupView: stub("new-group-view"),
      },
    },
  });

  return { wrapper, studio };
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

describe("StudioDetail: a link to a plain entity from the check-up (review T1)", () => {
  it("opens the member with a way back to the group, then to the card", async () => {
    const { wrapper, studio } = setUp();
    studio.selectCategory(CATEGORY_FILTER.checkup);
    studio.selectEntry(GROUP);
    await wrapper.vm.$nextTick();
    const cardTitle = wrapper.find(".entry-detail").text();
    expect(cardTitle).not.toBe("");

    // A member's name in the group's settings
    useDetailTrailStore().jump({
      from: { entityId: GROUP, name: "Gruppe A", tab: "settings" },
      to: MEMBER,
    });
    await wrapper.vm.$nextTick();
    expect(wrapper.find(".checkup-card-view").exists()).toBe(false);
    expect(wrapper.find(".entity-detail").text()).toBe("Gruppe A");

    // "← Gruppe A", then "← <card>"
    await wrapper.find(".entity-detail").trigger("click");
    expect(studio.selectedEntityId).toBe(GROUP);
    expect(wrapper.find(".entry-detail").text()).toBe(cardTitle);
    await wrapper.find(".entry-detail").trigger("click");
    expect(studio.selectedEntityId).toBeNull();
    expect(wrapper.find(".checkup-card-view").exists()).toBe(true);
  });

  it("a plain entity opened from a card leads back to the card", async () => {
    const { wrapper, studio } = setUp();
    studio.selectCategory(CATEGORY_FILTER.checkup);
    studio.selectEntry(MEMBER);
    await wrapper.vm.$nextTick();

    expect(wrapper.find(".entity-detail").text()).not.toBe("");
    await wrapper.find(".entity-detail").trigger("click");
    expect(wrapper.find(".checkup-card-view").exists()).toBe(true);
  });
});

describe("StudioDetail: several open tabs, the check-up shown", () => {
  it("only the tab opened from the card has the way back to it", async () => {
    const { wrapper, studio } = setUp();
    const tabs = useDetailTabsStore();
    useSettingsStore().isTabsEnabled = true;
    studio.selectEntry(GROUP);
    tabs.add();
    studio.selectCategory(CATEGORY_FILTER.checkup);
    studio.selectEntry(MEMBER);
    await wrapper.vm.$nextTick();
    expect(wrapper.find(".entity-detail").text()).not.toBe("");

    tabs.activate(tabs.tabs[0]?.key ?? -1);
    await wrapper.vm.$nextTick();
    expect(wrapper.find(".entry-detail").text()).toBe("");

    tabs.activate(tabs.tabs[1]?.key ?? -1);
    await wrapper.vm.$nextTick();
    await wrapper.find(".entity-detail").trigger("click");
    expect(wrapper.find(".checkup-card-view").exists()).toBe(true);
  });
});

describe("StudioDetail: the folder link of an entity (Fund 107)", () => {
  it("passes showFolder of an open entity on, like the entry's", async () => {
    const { wrapper, studio } = setUp();
    studio.selectEntry(MEMBER);
    await wrapper.vm.$nextTick();

    wrapper.findComponent({ name: "entity-detail" }).vm.$emit("showFolder", "Haus/Küche");
    expect(wrapper.emitted("showFolder")).toEqual([["Haus/Küche"]]);
  });
});
