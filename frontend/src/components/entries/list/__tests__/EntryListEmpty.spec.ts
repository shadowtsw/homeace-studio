// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import type { ListScope } from "@/constants/entries";
import de from "@/locales/de";

import EntryListEmpty from "../EntryListEmpty.vue";

const none: Record<ListScope, number> = {
  all: 0,
  automation: 0,
  script: 0,
  scene: 0,
  helper: 0,
  entities: 0,
};

function empty({
  place = "Arbeitszimmer",
  everywhereCounts = null,
  scopes = ["all"],
}: {
  place?: string | null;
  everywhereCounts?: Record<ListScope, number> | null;
  scopes?: ListScope[];
}) {
  const wrapper = mount(EntryListEmpty, {
    props: { scopes, counts: none, place, search: " xyz ", isRealCategory: true, everywhereCounts },
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });

  return {
    wrapper,
    first: () => wrapper.get(".entry-list-empty__first").text(),
    buttons: () => wrapper.findAll("button").map((button) => button.text()),
  };
}

describe("EntryListEmpty: a search without hits (0.16.3)", () => {
  it("names the search and the place, with „Suche löschen“", () => {
    const { first, buttons, wrapper } = empty({});

    expect(first()).toBe("Nichts gefunden für „xyz“ in „Arbeitszimmer“.");
    expect(buttons()).toEqual(["Suche löschen"]);

    void wrapper.get("button").trigger("click");
    expect(wrapper.emitted("clearSearch")).toHaveLength(1);
  });

  it("in „Alle Einträge“ without the place", () => {
    expect(empty({ place: null }).first()).toBe("Nichts gefunden für „xyz“.");
  });

  it("„Überall suchen (N)“ only when the same search finds something elsewhere, with these filters", () => {
    const elsewhere = { ...none, all: 3, scene: 3, entities: 2 };

    const { buttons, wrapper } = empty({ everywhereCounts: elsewhere });
    expect(buttons()).toEqual(["Suche löschen", "Überall suchen (3)"]);
    void wrapper.findAll("button").at(-1)!.trigger("click");
    expect(wrapper.emitted("searchEverywhere")).toHaveLength(1);

    expect(empty({ everywhereCounts: elsewhere, scopes: ["scene", "entities"] }).buttons()).toEqual(
      ["Suche löschen", "Überall suchen (5)"],
    );
    expect(empty({ everywhereCounts: elsewhere, scopes: ["automation"] }).buttons()).toEqual([
      "Suche löschen",
    ]);
  });
});
