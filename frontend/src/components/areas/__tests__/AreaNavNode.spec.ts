// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import { useMovingHint } from "@/composables/entryList/useMovingHint";
import de from "@/locales/de";
import { useLookupsStore } from "@/stores/lookupsStore";
import { MOVE_KIND, useMoveProgressStore } from "@/stores/moveProgressStore";
import type { Area } from "@/types/entry";

import AreaNavNode from "../AreaNavNode.vue";

const plugins = [createI18n({ legacy: false, locale: "de", messages: { de } })];

function mountNode(areaId: string | null) {
  return mount(AreaNavNode, {
    props: {
      areaId,
      name: "Büro",
      count: 7,
      iconClass: "mdi-map-marker",
      isActive: false,
      hasActions: false,
    },
    global: { plugins },
  });
}

beforeEach(() => setActivePinia(createPinia()));

describe("an area waits like a folder while entries get it (0.17.1, Fund 48)", () => {
  it("shows a spinner and done / total instead of the count, then the count again", async () => {
    const wrapper = mountNode("buero");
    expect(wrapper.get(".area-node__count").text()).toBe("7");

    const moves = useMoveProgressStore();
    const run = moves.start({ target: "buero", ids: ["a", "b", "c"], kind: MOVE_KIND.area });
    moves.step(run, 1);
    await wrapper.vm.$nextTick();
    expect(wrapper.get(".move-progress").text()).toBe("1 / 3");
    expect(wrapper.get(".move-progress").attributes("title")).toBe("1 von 3 verschoben");
    expect(wrapper.find(".area-node__count:not(.move-progress)").exists()).toBe(false);

    moves.finish(run);
    await wrapper.vm.$nextTick();
    expect(wrapper.find(".move-progress").exists()).toBe(false);
    expect(wrapper.get(".area-node__count").text()).toBe("7");
  });

  it('a run into a folder of the same name is not this area\'s, and "Ohne Bereich" counts too', async () => {
    const wrapper = mountNode("buero");
    const none = mountNode(null);
    const moves = useMoveProgressStore();
    moves.start({ target: "buero", ids: ["a"] });
    moves.start({ target: null, ids: ["b", "c"], kind: MOVE_KIND.area });
    await wrapper.vm.$nextTick();

    expect(wrapper.find(".move-progress").exists()).toBe(false);
    expect(none.get(".move-progress").text()).toBe("0 / 2");
  });

  it("a row on its way says why in the words of an area", () => {
    useLookupsStore().areas = [{ areaId: "buero", name: "Büro" }] as unknown as Area[];
    const moves = useMoveProgressStore();
    moves.start({ target: "buero", ids: ["a"], kind: MOVE_KIND.area });
    moves.start({ target: null, ids: ["b"], kind: MOVE_KIND.area });
    moves.start({ target: "Haus", ids: ["c"] });
    let hintOf!: ReturnType<typeof useMovingHint>;
    mount(
      {
        setup() {
          hintOf = useMovingHint();
          return () => null;
        },
      },
      { global: { plugins } },
    );

    expect(hintOf("a")).toBe("Bekommt gerade den Bereich „Büro“. Gleich wieder frei.");
    expect(hintOf("b")).toBe("Verliert gerade den eigenen Bereich. Gleich wieder frei.");
    expect(hintOf("c")).toBe("Wird gerade nach „Haus“ verschoben. Gleich wieder frei.");
    expect(hintOf("d")).toBeNull();
  });
});
