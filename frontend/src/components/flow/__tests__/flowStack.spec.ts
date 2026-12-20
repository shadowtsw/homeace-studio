import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "..", "..");
const read = (path: string): string => readFileSync(join(SRC, path), "utf8");

/** Where blocks of a flow stand one below the other (jsdom draws nothing, so the code is read). */
const LISTS = [
  ["components/flow/FlowViewSection.vue", "flow-view__blocks"],
  ["components/flow/FlowBlockSlot.vue", "flow-block flow-block--slot flow-block--lane"],
  ["components/flow/FlowBlock.vue", "flow-block"],
  ["components/flow/FlowBlockBranches.vue", "flow-block__branch"],
  ["components/flow/FlowBlockBranches.vue", "flow-branches__list"],
  ["components/blueprints/recipe/SlotLane.vue", "slot-lane"],
  ["components/blueprints/recipe/SlotLane.vue", "slot-lane__blocks"],
] as const;

describe("the lists of a flow (0.17.1, Fund 49)", () => {
  it("never grow wider than their column: a long formula or word stays inside", () => {
    expect(read("styles/base.css")).toMatch(
      /\.flow-stack\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)[^}]*\}/,
    );
  });

  it.each(LISTS)("%s: %s is such a list", (file, name) => {
    expect(read(file)).toContain(`class="${name} flow-stack"`);
  });
});
