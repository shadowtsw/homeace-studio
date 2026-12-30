// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { computed, defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import type { FormField } from "@/core/blueprints/form/formModel";
import type { Ingredient } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";

import { useValueTiles } from "../useValueTiles";

const fields: Record<string, Partial<FormField>> = {
  wrong: { state: "wrong", problems: [{ code: "outOfRange" }] },
  badDuration: { state: "wrong", problems: [{ code: "notADuration" }] },
  missing: { state: "missing", problems: [] },
  fine: { state: "ok", problems: [] },
} as Record<string, Partial<FormField>>;

function setup(ingredient: Ingredient | null = null) {
  let tiles!: ReturnType<typeof useValueTiles>;
  const Host = defineComponent({
    setup() {
      tiles = useValueTiles({
        values: computed(() => ({ fine: 3, changed: 1, days: [] })),
        saved: computed(() => ({ fine: 3 })),
        fieldOf: (key) => (fields[key] ?? null) as FormField | null,
        ingredientOf: () => ingredient,
      });
      return () => null;
    },
  });
  mount(Host, {
    global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] },
  });
  return tiles;
}

describe("useValueTiles", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("marks wrong and missing tiles, and only missing places are open", () => {
    const tiles = setup();
    expect(tiles.toneOf("wrong")).toBe("wrong");
    expect(tiles.toneOf("missing")).toBe("missing");
    expect(tiles.toneOf("fine")).toBeNull();
    expect(tiles.isOpenPlace("missing")).toBe(true);
    expect(tiles.isOpenPlace("wrong")).toBe(false);
  });

  it("names the problem of a wrong value as a warning", () => {
    const note = setup().noteOf("wrong");
    expect(note?.isWarning).toBe(true);
    expect(note?.text).not.toBe("");
  });

  it("says in one sentence that a duration HA cannot read is none", () => {
    expect(setup().noteOf("badDuration")).toEqual({
      text: "keine Dauer, die Home Assistant liest, zum Beispiel 0:05:00",
      isWarning: true,
      icon: "mdi-alert-outline",
    });
  });

  it("counts stored, changed and unfinished values as the entry's own", () => {
    const tiles = setup();
    expect(["fine", "changed", "wrong", "missing", "other"].filter(tiles.isMine)).toEqual([
      "fine",
      "changed",
      "wrong",
      "missing",
    ]);
  });
});

describe("useValueTiles: a choice with nothing ticked on purpose (Fund 187 N7)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it('says "keine" at its place in the flow, like the tile', () => {
    const days = {
      key: "days",
      name: "Tage",
      selector: { kind: "select", options: { multiple: true, options: ["mon"] } },
      field: "select",
      default: ["mon"],
    } as unknown as Ingredient;

    expect(setup(days).placeText("days")).toBe("keine");
  });
});
