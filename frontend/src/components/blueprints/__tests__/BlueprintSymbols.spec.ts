// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { createI18n } from "vue-i18n";

import de from "@/locales/de";
import type { BlueprintListRow } from "@/services/blueprintsService";
import { useBlueprintsStore } from "@/stores/blueprintsStore";

import BlueprintHeadSymbol from "../BlueprintHeadSymbol.vue";
import BlueprintList from "../BlueprintList.vue";

const rowOf = (fields: Partial<BlueprintListRow>): BlueprintListRow =>
  ({
    domain: "automation",
    path: "homeace/bewegungslicht.yaml",
    name: "Bewegungslicht",
    error: null,
    users: [],
    ...fields,
  }) as BlueprintListRow;

const USABLE = rowOf({});
const SCRIPT = rowOf({ domain: "script", path: "homeace/gong.yaml", name: "Gong" });
const BROKEN = rowOf({ path: "kaputt.yaml", name: "Kaputt", error: "invalid" });
const MISSING = rowOf({ path: "weg.yaml", name: "Weg", isMissing: true });

const plugins = () => [createI18n({ legacy: false, locale: "de", messages: { de } })];

describe("the blueprint colour on the symbols of blueprints (0.17.3)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("a row of the list: green like the colour of a kind, one HA cannot load stays red", () => {
    const blueprints = useBlueprintsStore();
    blueprints.allRows = [USABLE, BROKEN, MISSING];
    blueprints.hasLoaded = true;
    const wrapper = mount(BlueprintList, {
      props: { isBlueprintShown: false },
      global: { plugins: plugins() },
    });
    const iconOf = (row: BlueprintListRow) =>
      wrapper.get(`[data-blueprint="automation:${row.path}"] .blueprint-list__icon`).classes();

    expect(iconOf(USABLE)).toContain("kind-blueprint");
    for (const row of [BROKEN, MISSING]) {
      expect(iconOf(row)).toContain("blueprint-list__icon--broken");
      expect(iconOf(row)).not.toContain("kind-blueprint");
    }
  });

  it("the head of its details: the same tile as an entry's, what it makes, green", () => {
    for (const [row, icon] of [
      [USABLE, "mdi-robot-outline"],
      [SCRIPT, "mdi-script-text-outline"],
    ] as const) {
      const symbol = mount(BlueprintHeadSymbol, { props: { row }, global: { plugins: plugins() } });

      expect(symbol.classes()).toEqual(
        expect.arrayContaining(["head-symbol", "blueprint-head-symbol", "kind-blueprint"]),
      );
      expect(symbol.classes()).not.toContain("head-symbol--plain");
      expect(symbol.get(".mdi").classes()).toContain(icon);
    }
  });

  it("the head of one HA cannot load: red with the sign from the list, not green", () => {
    for (const [row, icon] of [
      [BROKEN, "mdi-alert-circle-outline"],
      [MISSING, "mdi-link-variant-off"],
    ] as const) {
      const symbol = mount(BlueprintHeadSymbol, { props: { row }, global: { plugins: plugins() } });

      expect(symbol.classes()).toContain("blueprint-head-symbol--broken");
      expect(symbol.classes()).not.toContain("kind-blueprint");
      expect(symbol.get(".mdi").classes()).toContain(icon);
    }
  });
});
