// Copied from core/blueprints/import/__tests__/cutTexts.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { checkBlueprint } from "../gate";
import { motionLight } from "../../__tests__/fixtures";

/**
 * Review 16.12., finding 13: names and descriptions lose everything between `<` and `>` (the
 * protection stays); the import preview says so with the first text as it was and as it is taken.
 */
describe("texts cut on import", () => {
  it("counts every name and description that lost a part and shows the first one", () => {
    const tree = motionLight();
    tree.blueprint.description = "Licht an, wenn Lux < 30 und Bewegung > 0";
    tree.blueprint.input.timing.name = "Timing <b>fast</b>";
    tree.blueprint.input.timing.input.wait.name = "<i>Wait</i>";

    const result = checkBlueprint({ tree });

    expect(result.isOk).toBe(true);
    if (!result.isOk) return;
    expect(result.text.description).toBe("Licht an, wenn Lux  0");
    expect(result.text.cut).toEqual({
      count: 3,
      before: "Licht an, wenn Lux < 30 und Bewegung > 0",
      after: "Licht an, wenn Lux  0",
    });
  });

  it("says nothing when no text lost a part; a lone < or > stays", () => {
    const tree = motionLight();
    tree.blueprint.description = "Lux < 30";
    tree.blueprint.input.light.name = "Light > 0";

    const result = checkBlueprint({ tree });

    expect(result.isOk && result.text.cut).toBe(undefined);
    expect(result.isOk && result.text.description).toBe("Lux < 30");
  });

  it("looks only at names and descriptions, not at values like a default", () => {
    const tree = motionLight();
    tree.blueprint.input.extra.default = [
      { action: "notify.notify", data: { message: "<b>x</b>" } },
    ];

    const result = checkBlueprint({ tree });

    expect(result.isOk && result.text.cut).toBe(undefined);
  });

  it("shows the texts in one line and cut to 120 characters", () => {
    const tree = motionLight();
    tree.blueprint.name = `<b>Bold</b>\nname ${"x".repeat(200)}`;

    const result = checkBlueprint({ tree });

    expect(result.isOk).toBe(true);
    if (!result.isOk) return;
    expect(result.text.cut?.before.startsWith("<b>Bold</b> name x")).toBe(true);
    expect([...(result.text.cut?.before ?? "")]).toHaveLength(120);
    expect(result.text.cut?.after.startsWith("Bold name x")).toBe(true);
  });
});
