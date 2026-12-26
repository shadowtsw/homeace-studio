// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import { useLayoutStore } from "@/stores/layoutStore";
import type { FillRow } from "@/utils/blueprints/fillCandidates";

import FillGroupedRows from "../FillGroupedRows.vue";
import FillLooseRows from "../FillLooseRows.vue";

const row = (id: string, folder: string | null, areaId = "hall"): FillRow => ({
  id,
  name: id,
  areaId,
  folder,
  isDevice: false,
});
const MANY = [
  ...Array.from({ length: 10 }, (_, index) => row(`h${index}`, "House")),
  ...Array.from({ length: 6 }, (_, index) => row(`z${index}`, "Zeta", "bath")),
];
const names: Record<string, string> = { hall: "Flur", bath: "Bad" };

function setup(props: Record<string, unknown> = {}) {
  useLayoutStore().navMode = "folders";

  return mount(FillGroupedRows, {
    props: {
      rows: MANY,
      scope: { kind: "all" },
      isChosen: () => false,
      blockedOf: () => ({}),
      areaName: (id: string | null) => (id ? (names[id] ?? id) : null),
      limit: 12,
      search: "",
      resetKey: "a",
      ...props,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
}

describe("FillGroupedRows (0.17.1, Nachprüfung D2, D3 and the search)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("in a group by folder the area stands in the row", () => {
    expect(setup().find("[data-fill-candidate]").text()).toContain("Flur");
  });

  it("a head of a cut group names the whole count", () => {
    const heads = setup().findAll(".list-group-head__count");

    expect(heads.map((head) => head.text())).toEqual(["10", "6"]);
    // 12 shown of 16: the second group is cut to 2 rows but says 6
    expect(setup().findAll("[data-fill-candidate]")).toHaveLength(12);
  });

  it("a click on a head during a search folds it, a new text opens it, clearing brings back the state before", async () => {
    const wrapper = setup({ search: "h" });
    const head = wrapper.find("[data-fill-group]");
    await head.trigger("click");
    expect(wrapper.findAll("[data-fill-candidate]")).toHaveLength(2);
    await wrapper.setProps({ search: "ha" });
    expect(wrapper.findAll("[data-fill-candidate]")).toHaveLength(12);
    await wrapper.find("[data-fill-group]").trigger("click");
    await wrapper.setProps({ search: "" });
    await nextTick();
    expect(wrapper.findAll("[data-fill-candidate]")).toHaveLength(12);
  });
});

describe("FillLooseRows (0.17.1, Nachprüfung D7)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("has the head of the other groups, with arrow and count, and folds", async () => {
    const wrapper = mount(FillLooseRows, {
      props: {
        rows: [row("a", null, ""), row("b", null, "")],
        isChosen: () => false,
        blockedOf: () => ({}),
        limit: 150,
        search: "",
        resetKey: "a",
      },
      global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
    });

    expect(wrapper.find(".list-group-head__count").text()).toBe("2");
    expect(wrapper.findAll("[data-fill-candidate]")).toHaveLength(2);
    await wrapper.find(".list-group-head").trigger("click");
    expect(wrapper.findAll("[data-fill-candidate]")).toHaveLength(0);
  });
});
