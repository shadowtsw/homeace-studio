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
    expect(wrapper.emitted("searchEverywhere")).toEqual([[null]]);

    expect(empty({ everywhereCounts: elsewhere, scopes: ["scene", "entities"] }).buttons()).toEqual(
      ["Suche löschen", "Überall suchen (5)"],
    );
  });
});

describe("EntryListEmpty: „Überall suchen“ names what it brings from other filters (0.16.4)", () => {
  it("only entities elsewhere: „Überall suchen: 3 Entitäten“, and the entities are added", () => {
    const { buttons, wrapper } = empty({ everywhereCounts: { ...none, entities: 3 } });

    expect(buttons()).toEqual(["Suche löschen", "Überall suchen: 3 Entitäten"]);
    void wrapper.findAll("button").at(-1)!.trigger("click");
    expect(wrapper.emitted("searchEverywhere")).toEqual([[["all", "entities"]]]);
  });

  it("only other kinds elsewhere: one or more other entries, and the filter goes to „Alle“", () => {
    const one = empty({ everywhereCounts: { ...none, all: 1, automation: 1 }, scopes: ["scene"] });
    expect(one.buttons()).toEqual(["Suche löschen", "Überall suchen: 1 anderer Eintrag"]);
    void one.wrapper.findAll("button").at(-1)!.trigger("click");
    expect(one.wrapper.emitted("searchEverywhere")).toEqual([[["all"]]]);

    const two = empty({ everywhereCounts: { ...none, all: 2, script: 2 }, scopes: ["scene"] });
    expect(two.buttons()).toEqual(["Suche löschen", "Überall suchen: 2 andere Einträge"]);
  });

  it("other kinds and entities: both named, both shown", () => {
    const elsewhere = { ...none, all: 3, scene: 3, entities: 2 };
    const { buttons, wrapper } = empty({ everywhereCounts: elsewhere, scopes: ["automation"] });

    expect(buttons()).toEqual([
      "Suche löschen",
      "Überall suchen: 3 andere Einträge und 2 Entitäten",
    ]);
    void wrapper.findAll("button").at(-1)!.trigger("click");
    expect(wrapper.emitted("searchEverywhere")).toEqual([[["all", "entities"]]]);
  });

  it("nothing elsewhere either: no button", () => {
    expect(empty({ everywhereCounts: none, scopes: ["scene"] }).buttons()).toEqual([
      "Suche löschen",
    ]);
  });
});
