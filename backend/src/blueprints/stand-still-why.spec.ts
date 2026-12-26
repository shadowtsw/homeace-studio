import { emptyRecipe, type Recipe } from "../core/blueprints/recipe/recipe";
import type { BlueprintListRow } from "./blueprints.model";
import type { StandStill } from "./stand-still";
import { withStandStill } from "./stand-still-rows";
import { whyStill } from "./stand-still-why";

const DOMAIN = "automation" as const;
const motion = {
  key: "motion",
  name: "Motion",
  description: "",
  selector: { kind: "entity", options: {} },
  field: "thing" as const,
  role: "required" as const,
  section: null,
};
const recipe = (conditions: object[] = []): Recipe => ({
  ...emptyRecipe(DOMAIN),
  ingredients: [motion],
  flow: { triggers: [], conditions, actions: [] },
});
const stored = (input: object) => ({ use_blueprint: { path: "x.yaml", input } });
const FILLED = stored({ motion: "binary_sensor.hall" });
const checks = (answer: string | null | Error) => ({
  refusalOf: jest.fn(() =>
    answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer),
  ),
});

describe("why a flow stands still although its blueprint file is there (0.17.2, Fund 74)", () => {
  it("the blueprint itself is not finished: that comes before a missing value", async () => {
    const still = {
      domain: DOMAIN,
      stored: stored({}),
      recipe: recipe([{ condition: "template" }]),
    };
    await expect(whyStill(still, checks(null))).resolves.toEqual({
      reason: "unfinished",
      step: { section: "condition", kind: "template" },
    });
  });

  it("a required value is missing: only then the flow is asked for one", async () => {
    const still = { domain: DOMAIN, stored: stored({}), recipe: recipe() };
    await expect(whyStill(still, checks(null))).resolves.toEqual({ reason: "needsInput" });
  });

  it("HA refuses what the blueprint makes with its values: in HA's words", async () => {
    const still = { domain: DOMAIN, stored: FILLED, recipe: recipe() };
    await expect(whyStill(still, checks("actions: no"))).resolves.toEqual({
      reason: "refused",
      detail: "actions: no",
    });
  });

  it("nothing found, HA silent, or no recipe to read: it says that it does not know", async () => {
    const still = { domain: DOMAIN, stored: FILLED, recipe: recipe() };
    const unknown = { reason: "unknown" };
    await expect(whyStill(still, checks(null))).resolves.toEqual(unknown);
    await expect(whyStill(still, checks(new Error("gone")))).resolves.toEqual(unknown);
    await expect(whyStill({ ...still, recipe: null }, checks(null))).resolves.toEqual(unknown);
  });
});

describe("the list names those standing still among the users (0.17.2, Fund 74)", () => {
  const row = { domain: DOMAIN, path: "x.yaml", name: "X", users: ["automation.a"] };
  const still = (entityId: string, more: Partial<StandStill> = {}): StandStill => ({
    entityId,
    domain: DOMAIN,
    path: "x.yaml",
    blueprintName: "X",
    reason: "unfinished",
    ...more,
  });

  it("each once, and a missing file as a row of its own", () => {
    const gone = still("automation.c", { path: "gone.yaml", reason: "missing" });
    const rows = withStandStill(
      [row as BlueprintListRow],
      [still("automation.a"), still("automation.b"), gone],
    );
    expect(rows.map(({ path, users, isMissing }) => [path, users, isMissing ?? false])).toEqual([
      ["x.yaml", ["automation.a", "automation.b"], false],
      ["gone.yaml", ["automation.c"], true],
    ]);
  });
});
