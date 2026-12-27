import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guard for the rule "Drop areas light up from drag start" (docs/ui/layout.md): every place a drag can
 * land has one look. Fitting places are only finely dashed, the one under the pointer gets frame, tint
 * and shadow. The three numbers live once in styles/dropTarget.css; each place writes its own rules
 * with its own colour but must use them, and must not bring back the old forms (a thick dashed frame,
 * a dashed frame turning solid with a soft fill).
 */
const COMPONENTS = join(__dirname, "..", "..", "components");

const PLACES = [
  "categories/CategoryTreeRow.vue",
  "categories/CategoryTreeSpecial.vue",
  "areas/AreaNavNode.vue",
  "flow/FlowViewSection.vue",
  "flow/FlowBlockBranches.vue",
  "blueprints/recipe/SlotLane.vue",
  "blueprints/recipe/RecipeCard.vue",
  "scenes/SceneEditorView.vue",
  "helpers/groups/GroupMembers.vue",
  "common/timeline/AnchorTimeline.vue",
  "blueprints/BlueprintImport.vue",
  "layout/detailTabs/OpenTabItem.vue",
  "layout/detailTabs/OpenTabsRow.vue",
  "entries/detail/EntryDetailEmpty.vue",
];

const SHARED_NUMBERS = [
  "var(--drop-fit-share)",
  "var(--drop-here-tint)",
  "var(--drop-here-shadow)",
];
const OLD_FORMS = [
  "outline: 2px dashed",
  "outline: 1.5px dashed var(--accent)",
  "outline-style: solid",
];

describe("every drop place uses the shared look", () => {
  it.each(PLACES)("%s uses the three shared numbers", (place) => {
    const source = readFileSync(join(COMPONENTS, place), "utf8");
    for (const number of SHARED_NUMBERS) expect(source).toContain(number);
  });

  it.each(PLACES)("%s has none of the old forms", (place) => {
    const source = readFileSync(join(COMPONENTS, place), "utf8");
    for (const form of OLD_FORMS) expect(source).not.toContain(form);
  });

  it("styles/dropTarget.css defines the three numbers", () => {
    const css = readFileSync(join(__dirname, "..", "dropTarget.css"), "utf8");
    for (const name of ["--drop-fit-share", "--drop-here-tint", "--drop-here-shadow"]) {
      expect(css).toContain(`${name}:`);
    }
  });
});
