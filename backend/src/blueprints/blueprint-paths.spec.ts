import { slugOf } from "./blueprint-paths";

describe("slugOf", () => {
  it("drops the accents and keeps the letter", () => {
    expect(slugOf("Bewegungslicht Küche!")).toBe("bewegungslicht_kuche");
    expect(slugOf("Café Crème à la française")).toBe("cafe_creme_a_la_francaise");
  });

  it("joins everything else into one underscore", () => {
    expect(slugOf("  Licht -- Flur / Bad  ")).toBe("licht_flur_bad");
  });
});
