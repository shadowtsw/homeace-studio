import { describe, expect, it } from "vitest";

import { unfinishedInFlow } from "@/core/blueprints/recipe/unfinished";
import type { BlockSection, Flow } from "@/types/editor";

import { blockTypes, CLASSIC_KINDS, newBlock } from "../blockTypes";
import { toDisplayFlow, type FlowTexts } from "../toDisplayFlow";

const texts = {
  labels: {},
  titles: {},
  choices: {},
  variants: {},
  behaviors: {},
  offset: { none: "", before: String, after: String },
  entity: "entity",
  locale: "en",
} as unknown as FlowTexts;

const LIST = { trigger: "triggers", condition: "conditions", action: "actions" } as const;

/** A block as "Hinzufügen" makes it, in a flow of its own. */
function freshFlow(section: BlockSection, kind: string) {
  const type = blockTypes({ section, catalog: null, titles: {} }).find(({ key }) => key === kind);
  if (!type) throw new Error(`no ${kind}`);
  const config = { [LIST[section]]: [newBlock({ section, type, catalog: null })] };
  const flow: Flow = {
    entityId: "automation.a",
    kind: "automation",
    config,
    entityNames: {},
    isEditable: true,
  };

  return { config, block: toDisplayFlow({ flow, catalog: null, texts })[LIST[section]][0] };
}

const kinds = (["trigger", "condition", "action"] as const).flatMap((section) =>
  CLASSIC_KINDS[section].map((kind) => [section, kind] as const),
);

describe("a step that cannot be saved yet shows what it lacks (0.17.2, Fund 73)", () => {
  // "Im Ablauf ist „Sonnenstand“ noch nicht ausgefüllt" has to lead to an orange field
  it.each(kinds)("new %s block: %s", (section, kind) => {
    const { config, block } = freshFlow(section, kind);
    const isUnfinished = unfinishedInFlow(config).length > 0;
    const isAsked = (block?.chips ?? []).some((chip) => chip.isMissing);

    expect(isAsked || !isUnfinished).toBe(true);
  });

  it("asks for one of several fields until any of them is there", () => {
    const shown = (step: Record<string, unknown>) =>
      toDisplayFlow({
        flow: {
          entityId: "automation.a",
          kind: "automation",
          config: { conditions: [step] },
          entityNames: {},
          isEditable: true,
        },
        catalog: null,
        texts,
      }).conditions[0]?.chips.filter((chip) => chip.isMissing).length;

    expect(shown({ condition: "time" })).toBe(1);
    expect(shown({ condition: "time", weekday: ["mon"] })).toBe(0);
    expect(shown({ condition: "numeric_state", entity_id: "sensor.a" })).toBe(1);
    expect(shown({ condition: "numeric_state", entity_id: "sensor.a", below: 3 })).toBe(0);
  });
});
