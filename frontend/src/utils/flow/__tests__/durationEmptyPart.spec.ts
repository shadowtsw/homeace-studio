import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FIELD_KIND } from "@/core/blueprints/import/blueprintFormat";
import { inputRef } from "@/core/blueprints/import/tree";
import { PLACE_MODE } from "@/core/blueprints/recipe/ownEdit";
import { emptyRecipe, INGREDIENT_ROLE, type Recipe } from "@/core/blueprints/recipe/recipe";
import { useOwnBlueprintStore } from "@/stores/ownBlueprintStore";
import type { BlockChip, DisplayBlock, Flow } from "@/types/editor";
import { withMissingFields } from "@/utils/blueprints/missingFields";
import { recipeDisplayFlow } from "@/utils/blueprints/recipeFlow";

import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

vi.mock("@/stores/blueprintsStore", () => ({
  useBlueprintsStore: () => ({ load: () => Promise.resolve(), read: () => Promise.resolve() }),
}));

/**
 * Fund 89 (0.17.3): in a hand-written blueprint an ingredient is only a part of a duration
 * (`delay: {hours: 0, minutes: !input wait}`). Made fixed without a value, the chip of the
 * duration showed the empty part raw, "null min", next to the orange field that asks for it.
 * The empty part reads as a value not set yet: left out, the orange field stands for it.
 */

const texts = {
  yes: "ja",
  no: "nein",
  days: "d",
  hours: "h",
  minutes: "min",
  seconds: "s",
  locale: "de",
  percent: (value: string) => `${value} %`,
  offset: { none: "Kein Versatz", before: (d: string) => d, after: (d: string) => d },
  behaviors: {},
  titles: {},
  labels: { delay: "Dauer" },
  choices: {},
  variants: {},
  anyState: "beliebiger Zustand",
  entity: "Entität",
} as unknown as FlowTexts;

const shown = (chips: BlockChip[]): string[] =>
  chips.map(({ label, text }) => (label ? `${label}: ${text}` : text));

function delayBlock(delay: unknown, missingPaths: string[] = []): DisplayBlock {
  const flow: Flow = {
    entityId: "automation.test",
    kind: "automation",
    config: { actions: [{ delay }] },
    entityNames: {},
    isEditable: true,
  };
  const [block] = toDisplayFlow({ flow, catalog: null, texts, missingPaths }).actions;
  if (!block) throw new Error("no block");
  return block;
}

describe("a duration with an empty part (Fund 89)", () => {
  it("an own blueprint waits for the part: left out, the rest stays", () => {
    const block = delayBlock({ hours: 1, minutes: null }, ["actions.0.delay.minutes"]);

    expect(shown(block.chips)).toEqual(["1 h"]);
  });

  it("with only zeros left there is no chip of the duration (the asking field stands alone)", () => {
    const block = delayBlock({ hours: 0, minutes: null }, ["actions.0.delay.minutes"]);

    expect(shown(block.chips)).toEqual([]);
  });

  it("an empty part HA has like that never reads „null“", () => {
    expect(shown(delayBlock({ hours: 1, minutes: null }).chips)).toEqual(["1 h – min"]);
    expect(shown(delayBlock({ minutes: "" }).chips).join(" ")).not.toContain("null");
  });

  it("a duration without an empty part reads as before", () => {
    expect(shown(delayBlock({ hours: 1, minutes: 5 }, ["actions.0.delay.minutes"]).chips)).toEqual([
      "1 h 5 min",
    ]);
  });
});

describe("the hand-written blueprint of click case 133 (Fund 89)", () => {
  beforeEach(() => setActivePinia(createPinia()));

  const saved: Recipe = {
    ...emptyRecipe("automation"),
    name: "Hall",
    ingredients: [
      {
        key: "wait",
        name: "Wartezeit Minuten",
        description: "",
        selector: { kind: "number", options: {} },
        field: FIELD_KIND.number,
        role: INGREDIENT_ROLE.required,
        section: null,
      },
    ],
    flow: {
      triggers: [],
      conditions: [],
      actions: [{ delay: { hours: 0, minutes: inputRef("wait") } }],
    },
  };

  it("made fixed without a value: only the orange field, no „null min“", () => {
    const own = useOwnBlueprintStore();
    const draft = own.draftFor({ domain: "automation", path: "homeace/hall.yaml" }, saved);
    own.setMode(draft, { key: "wait" }, PLACE_MODE.fixed);
    const { recipe, missing: missingPaths } = draft;
    const flow = withMissingFields(
      recipeDisplayFlow({ recipe, entityNames: {}, catalog: null, texts, missingPaths }),
      draft,
    );
    const chips = flow.actions[0]?.chips ?? [];

    expect(shown(chips)).toEqual(["Wartezeit Minuten"]);
    expect(chips[0]?.isMissing).toBe(true);
  });
});
