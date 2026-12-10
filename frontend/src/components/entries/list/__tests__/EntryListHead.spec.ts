// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick } from "vue";
import { createI18n } from "vue-i18n";

import type { ListScope } from "@/constants/entries";
import de from "@/locales/de";
import { useStudioStore } from "@/stores/studioStore";

import EntryListHead from "../EntryListHead.vue";

// The tabs ask whether the device has a mouse (hint about Strg+Klick)
window.matchMedia = () => ({ matches: true }) as MediaQueryList;

const counts: Record<ListScope, number> = {
  all: 5,
  automation: 3,
  script: 0,
  scene: 1,
  helper: 1,
  entities: 7,
};

function head({ disabledEntityCount = 0, groupMisfitCount = 0 } = {}) {
  const wrapper = mount(EntryListHead, {
    props: {
      title: { crumb: "", name: "Flur", subtitle: "" },
      isRealCategory: true,
      scopeCounts: counts,
      scopeTotals: {},
      disabledEntityCount,
      groupMisfitCount,
      isHidingGroupMisfits: true,
    },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  const row = () => wrapper.find(".entry-list-head__filters");

  return {
    wrapper,
    row,
    parts: () =>
      wrapper
        .findAll(".entry-list-head__filters > *")
        // The "·" before a button has no space in the DOM; the button's padding keeps it apart
        .map((part) => part.text().replace(/\s+/g, " ").replace(/ ?· ?/g, " · ")),
  };
}

describe("EntryListHead: the row under the tabs (0.16.3)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("no row while nothing narrows the list", () => {
    expect(head().row().exists()).toBe(false);
  });

  it("a search alone brings the row: „Suchergebnisse für „…“ · Suche löschen“ first", async () => {
    const studio = useStudioStore();
    studio.search = "  flur ";
    const { parts, row, wrapper } = head({ disabledEntityCount: 2 });

    expect(parts()).toEqual([
      "Suchergebnisse für „flur“ · Suche löschen",
      "2 deaktiviert ausblenden",
    ]);

    await wrapper.get(".entry-list-head__clear").trigger("click");
    expect(studio.search).toBe("");
    await nextTick();
    expect(parts()).toEqual(["2 deaktiviert ausblenden"]);
    expect(row().exists()).toBe(true);
  });

  it("the group switch only with misfits, after the disabled one", () => {
    expect(head({ disabledEntityCount: 2, groupMisfitCount: 4 }).parts()).toEqual([
      "2 deaktiviert ausblenden",
      "4 passen nicht in die Gruppe ausblenden",
    ]);
    expect(head({ groupMisfitCount: 1 }).parts()).toEqual([
      "1 passt nicht in die Gruppe ausblenden",
    ]);
  });
});
