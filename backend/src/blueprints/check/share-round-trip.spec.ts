import { readFileSync } from "node:fs";
import { join } from "node:path";

import { PRIVATE_KIND } from "../../core/blueprints/recipe/privateBit";
import { privateBitsIn } from "../../core/blueprints/recipe/privateBits";
import { blueprintTree, type Recipe } from "../../core/blueprints/recipe/recipe";
import { sharedFileName, sharedText } from "../../core/blueprints/recipe/share";
import { DEMO_BLUEPRINTS } from "../../demo/demo-blueprints";
import { checkBlueprintText, isSameTree } from "./blueprint-check";

/**
 * Sharing an own blueprint (0.17): the text that goes out must come in again through the check of
 * "Blueprint holen" (A5) as the same blueprint. Owner 11.12.: the round trip is tested, not assumed.
 */
function recipeOf(text: string): Recipe {
  const checked = checkBlueprintText(text);
  if (!checked.isOk) throw new Error(JSON.stringify(checked.problems));
  return checked.recipe;
}

function expectRoundTrip(recipe: Recipe): void {
  const text = sharedText(recipe);
  const back = checkBlueprintText(text);
  if (!back.isOk) throw new Error(JSON.stringify(back.problems));

  expect(isSameTree(blueprintTree(back.recipe), blueprintTree(recipe))).toBe(true);
  // The check writes the same text again: nothing changes on the second way round
  expect(back.yaml).toBe(text);
}

const FIXTURES = ["motion-light.yaml", "cover-visible.yaml", "share-contacts.yaml"].map((file) =>
  readFileSync(join(__dirname, "__fixtures__", file), "utf8"),
);

describe("sharing an own blueprint: the round trip through the check of Blueprint holen", () => {
  it.each(DEMO_BLUEPRINTS.map((item) => [item.path, item.yaml]))(
    "comes back the same: %s",
    (_path, yaml) => {
      expectRoundTrip(recipeOf(yaml));
    },
  );

  it.each(FIXTURES.map((text, index) => [index, text]))(
    "comes back the same: fixture %s",
    (_i, text) => {
      expectRoundTrip(recipeOf(text));
    },
  );

  it("keeps the author the owner typed, as plain text", () => {
    const recipe = { ...recipeOf(DEMO_BLUEPRINTS[0].yaml), author: "Sabine" };
    expectRoundTrip(recipe);
    expect(sharedText(recipe)).toContain("author: Sabine");
  });

  it("carries no HomeAce mark, no folder and no version", () => {
    const own = DEMO_BLUEPRINTS.filter((item) => item.path.startsWith("homeace/"));
    expect(own.length).toBeGreaterThanOrEqual(2);
    for (const item of own) {
      const text = sharedText(recipeOf(item.yaml));
      expect(text).not.toMatch(/homeace/i);
      expect(text).not.toMatch(/_v\d+\.yaml|Version \d/);
    }
  });

  it("the demo's Door left open brings the three things the share page lists", () => {
    const door = DEMO_BLUEPRINTS.find((item) => item.path === "homeace/door_left_open.yaml");
    const { bits } = privateBitsIn(recipeOf(door?.yaml ?? ""));
    expect(bits.map((bit) => bit.kind)).toEqual([
      PRIVATE_KIND.secret,
      PRIVATE_KIND.entity,
      PRIVATE_KIND.phone,
      PRIVATE_KIND.url,
    ]);
    const evening = DEMO_BLUEPRINTS.find((item) => item.path === "homeace/evening_light.yaml");
    expect(privateBitsIn(recipeOf(evening?.yaml ?? "")).bits).toEqual([]);
  });

  it("names contacts, a notify service, a scene step and entity IDs anywhere (review 16.12.)", () => {
    const { bits } = privateBitsIn(recipeOf(FIXTURES[2] ?? ""));
    expect(bits.map((bit) => [bit.kind, bit.value])).toEqual([
      [PRIVATE_KIND.notify, "notify.smtp_mail"],
      [PRIVATE_KIND.contact, "max.mustermann@example.de"],
      [PRIVATE_KIND.contact, "anna@mueller-family.de"],
      [PRIVATE_KIND.contact, "123456789"],
      [PRIVATE_KIND.notify, "notify.telegram_max"],
      [PRIVATE_KIND.entity, "scene.evening_living_room"],
      [PRIVATE_KIND.entity, "script.good_night"],
      [PRIVATE_KIND.entity, "input_select.radio_station"],
      [PRIVATE_KIND.contact, "tom@example.org"],
      [PRIVATE_KIND.contact, "+49 170 1234567"],
    ]);
  });

  it("names the file without its folder", () => {
    expect(sharedFileName("homeace/door_left_open.yaml")).toBe("door_left_open.yaml");
    expect(sharedFileName("homeace/../x")).toBe("blueprint.yaml");
    expect(sharedFileName("")).toBe("blueprint.yaml");
  });
});
