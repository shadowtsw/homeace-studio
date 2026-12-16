// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { defineComponent } from "vue";
import { createI18n } from "vue-i18n";

import { emptyRecipe, type Recipe } from "@/core/blueprints/recipe/recipe";
import de from "@/locales/de";
import type { ChoiceOption, ConfigPath, DisplayBlock } from "@/types/editor";

import { SLOT_ACTION, useSlotStepOptions } from "../useSlotStepOptions";

/**
 * "Zum Platz für eigene Schritte machen" for steps that would run differently in a place (review
 * 16.12., finding 7): the line stays, grey with the reason.
 */

function optionsOf(actions: unknown[], listPath: ConfigPath, index: number): ChoiceOption[] {
  const recipe: Recipe = { ...emptyRecipe(), flow: { actions } };
  const block = {
    id: [...listPath, index].join("."),
    section: "action",
    position: { listPath, index, count: 0 },
  } as unknown as DisplayBlock;
  let result: ChoiceOption[] = [];
  mount(
    defineComponent({
      setup() {
        result = useSlotStepOptions({ recipe: () => recipe }).stepOptions(block);
        return () => null;
      },
    }),
    { global: { plugins: [createI18n({ legacy: false, locale: "de", messages: { de } })] } },
  );
  return result;
}

const light = { action: "light.turn_on", target: { entity_id: "light.kitchen" } };
const radio = { action: "media_player.media_play", target: { entity_id: "media_player.kitchen" } };

describe("useSlotStepOptions", () => {
  it("offers both lines for plain steps of a branch", () => {
    // oxlint-disable-next-line unicorn/no-thenable
    const options = optionsOf([{ if: [], then: [light, radio] }], ["actions", 0, "then"], 0);
    expect(options.map((item) => [item.value, item.isDisabled ?? false])).toEqual([
      [SLOT_ACTION.one, false],
      [SLOT_ACTION.all, false],
    ]);
  });

  it("greys „Alle“ in „Gleichzeitig“ with the reason, one step still goes", () => {
    const options = optionsOf([{ parallel: [light, radio] }], ["actions", 0, "parallel"], 1);
    expect(options[0]?.isDisabled).toBeFalsy();
    expect(options[1]).toMatchObject({ value: SLOT_ACTION.all, isDisabled: true });
    expect(options[1]?.sub).toBe(
      "Geht hier nicht: Die Schritte laufen gleichzeitig. In einem Platz liefen sie nacheinander.",
    );
  });

  it("greys a step that sets a variable, and „Alle“ counting such steps", () => {
    const answer = { action: "weather.get_forecasts", response_variable: "forecast" };
    const steps = [{ variables: { brightness: 40 } }, answer, light];
    // oxlint-disable-next-line unicorn/no-thenable
    const flow = [{ if: [], then: steps }];

    const first = optionsOf(flow, ["actions", 0, "then"], 0);
    expect(first[0]).toMatchObject({ value: SLOT_ACTION.one, isDisabled: true });
    expect(first[0]?.sub).toBe(
      "Geht hier nicht: Dieser Schritt setzt eine Variable. In einem Platz gälte sie nur dort, nicht für die Schritte danach.",
    );
    expect(first[1]?.sub).toContain("2 Schritte davon setzen Variablen.");

    expect(optionsOf(flow, ["actions", 0, "then"], 2)[0]?.isDisabled).toBeFalsy();
  });
});

describe("useSlotStepOptions: steps inside (finding 7 v2)", () => {
  it("greys a step whose inner step sets a variable and says it is inside", () => {
    // oxlint-disable-next-line unicorn/no-thenable
    const inner = { if: [], then: [{ variables: { brightness: 40 } }] };
    const options = optionsOf([inner, light], ["actions"], 0);

    expect(options[0]).toMatchObject({ value: SLOT_ACTION.one, isDisabled: true });
    expect(options[0]?.sub).toBe(
      "Geht hier nicht: Ein Schritt darin setzt eine Variable. In einem Platz gälte sie nur dort, nicht für die Schritte danach.",
    );
    expect(optionsOf([inner, light], ["actions"], 1)[0]?.isDisabled).toBeFalsy();
  });

  it("greys „Alle“ of a sequence inside a parallel's branch only for the variable", () => {
    const flow = [{ parallel: [{ sequence: [light, radio] }, light] }];
    const options = optionsOf(flow, ["actions", 0, "parallel", 0, "sequence"], 0);

    expect(options.map((item) => item.isDisabled ?? false)).toEqual([false, false]);
  });
});
