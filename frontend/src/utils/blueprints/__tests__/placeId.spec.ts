import { describe, expect, it } from "vitest";

import * as placeId from "../placeId";

describe("placeId", () => {
  it("builds the ids of the two kinds and takes the key or path back out", () => {
    expect(placeId.ingredient("light")).toBe("in:light");
    expect(placeId.fixed("actions.0.data.brightness_pct")).toBe("fx:actions.0.data.brightness_pct");
    expect(placeId.keyOf("in:light")).toBe("light");
    expect(placeId.keyOf("fx:actions.0.data.brightness_pct")).toBe("actions.0.data.brightness_pct");
  });

  it("tells the kinds apart, and a key that looks like a prefix stays whole", () => {
    expect(placeId.isIngredient("in:light")).toBe(true);
    expect(placeId.isIngredient("fx:x")).toBe(false);
    expect(placeId.isFixed("fx:x")).toBe(true);
    expect(placeId.isFixed("in:fx:x")).toBe(false);
    expect(placeId.keyOf("in:fx:x")).toBe("fx:x");
  });
});
