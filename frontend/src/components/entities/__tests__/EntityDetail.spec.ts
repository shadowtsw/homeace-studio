// @vitest-environment jsdom
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { Dependencies } from "@/services/dependenciesService";
import { fetchEntityProperties } from "@/services/entitiesService";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useEntityDetailStore } from "@/stores/entityDetailStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStudioStore } from "@/stores/studioStore";
import type { EntityOption } from "@/types/editor";
import type { EntityProperties } from "@/types/entity";

import EntityDetail from "../EntityDetail.vue";

vi.mock("@/services/entitiesService", () => ({
  fetchEntityProperties: vi.fn<(entityId: string) => Promise<EntityProperties>>((entityId) =>
    Promise.resolve({ entityId, displayName: entityId } as EntityProperties),
  ),
}));
vi.mock("@/services/dependenciesService", () => ({
  fetchDependencies: vi.fn<(entityId: string) => Promise<Dependencies>>((entityId) =>
    Promise.resolve({ entityId, uses: [], usedBy: [] }),
  ),
}));
vi.mock("@/composables/texts/useCurrentStateText", () => ({
  useCurrentStateText: () => () => "",
}));

const entityOf = (entityId: string): EntityOption =>
  ({
    entityId,
    name: entityId,
    domain: entityId.split(".")[0],
    state: "on",
    categoryPath: null,
    areaName: null,
    isHidden: false,
    isDisabled: false,
  }) as unknown as EntityOption;

function mountDetail(entityId: string) {
  return mount(EntityDetail, {
    props: {
      entity: entityOf(entityId),
      isTechnicalDetailsVisible: false,
      allCategoryPaths: [],
      entityActions: { isBusy: ref(false) } as never,
      entityMove: {} as never,
      entryActions: {} as never,
    },
    global: {
      plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })],
      stubs: {
        AppIcon: true,
        DependencyView: true,
        EntityProperties: true,
        EntryDetailTabs: true,
      },
    },
  });
}

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  vi.mocked(fetchEntityProperties).mockClear();
});

describe("EntityDetail: leaving the details (review R1)", () => {
  it("live updates no longer read an entity whose details were left", async () => {
    const wrapper = mountDetail("light.kitchen");
    await flushPromises();
    const detail = useEntityDetailStore();
    expect(detail.current?.entityId).toBe("light.kitchen");

    wrapper.unmount();
    // What useLiveUpdates does on every message
    if (detail.current) await detail.refresh();
    await detail.refresh();

    expect(detail.current).toBeNull();
    expect(fetchEntityProperties).toHaveBeenCalledTimes(1);
  });

  it("switching to another entity keeps reading the open one", async () => {
    const wrapper = mountDetail("light.kitchen");
    await flushPromises();

    await wrapper.setProps({ entity: entityOf("light.hall") });
    await flushPromises();

    expect(useEntityDetailStore().current?.entityId).toBe("light.hall");
  });
});

describe("EntityDetail: the folder link under the title (Fund 107)", () => {
  it("stands after the title, also without a folder, and sends showFolder", async () => {
    const wrapper = mountDetail("light.kitchen");
    await flushPromises();
    const title = wrapper.find("h1");
    const link = wrapper.find("[data-folder-link]");
    expect(link.exists()).toBe(true);
    expect(title.element.compareDocumentPosition(link.element)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(link.text()).toBe(de.detail.noFolder);

    await link.trigger("click");
    expect(wrapper.emitted("showFolder")).toEqual([[null]]);
  });

  it("names the folder of an entity that has one", async () => {
    const wrapper = mountDetail("light.kitchen");
    await wrapper.setProps({
      entity: { ...entityOf("light.kitchen"), categoryPath: "Haus/Küche" },
    });
    await wrapper.find("[data-folder-link]").trigger("click");
    expect(wrapper.find("[data-folder-link]").text()).toBe("Haus / Küche");
    expect(wrapper.emitted("showFolder")).toEqual([["Haus/Küche"]]);
  });
});

describe("EntityDetail: same name twice (0.17.3)", () => {
  const named = (entityId: string, name: string): EntityOption => ({ ...entityOf(entityId), name });
  const idLine = (entityId: string) => mountDetail(entityId).find(".entity-detail__entity-id");

  it("shows the ID under the title without technical details, only for a double name", () => {
    useLookupsStore().entities = [
      named("sensor.mitte_temperatur", "Thermostat Mitte Temperatur"),
      named("sensor.mitte_temperatur_2", "Thermostat Mitte Temperatur"),
      named("sensor.mitte_batterie", "Thermostat Mitte Batterie"),
    ];

    expect(idLine("sensor.mitte_temperatur_2").text()).toBe("sensor.mitte_temperatur_2");
    expect(idLine("sensor.mitte_batterie").exists()).toBe(false);
  });
});

describe("EntityDetail: the tab inside it, with several entities open", () => {
  it("each comes back on its own; a new one keeps the tab that is shown", async () => {
    const studio = useStudioStore();
    const tabs = useDetailTabsStore();
    useSettingsStore().isTabsEnabled = true;
    studio.selectEntry("light.kitchen");
    tabs.openMany(["light.hall"]);
    studio.selectEntry("light.kitchen");

    const wrapper = mountDetail("light.kitchen");
    const bar = () => wrapper.findComponent({ name: "EntryDetailTabs" });
    const go = async (entityId: string) => {
      studio.selectEntry(entityId);
      await wrapper.setProps({ entity: entityOf(entityId) });
    };
    bar().vm.$emit("select", "dependencies");
    await go("light.hall");
    expect(bar().props("activeTab")).toBe("dependencies");
    bar().vm.$emit("select", "properties");

    await go("light.kitchen");
    expect(bar().props("activeTab")).toBe("dependencies");
    await go("light.hall");
    expect(bar().props("activeTab")).toBe("properties");
    await go("light.new");
    expect(bar().props("activeTab")).toBe("properties");
  });
});
