import { struckFrom } from "./struck-values";

describe("struckFrom", () => {
  it.each([
    // HA quotes nothing here
    ["Value 9999 for number.x is outside valid range 0 - 100", "9999"],
    ["Value 9999.0 for number.x is outside valid range 0 - 100", "9999"],
    ["int got invalid input 'Zebra (7)' when rendering", "Zebra (7)"],
    ["Invalid URL: https://host/?key=Zebra&x=1", "Zebra"],
    ["The value a.b*c\\d is wrong", "a.b*c\\d"],
    ["Straße is no number", "Straße"],
    ["got  1234  twice: 1234", "  1234 "],
  ])("leaves the value out: %s", (text, value) => {
    const shown = struckFrom({ text, values: [value] });

    expect(shown).toContain("…");
    expect(shown).not.toContain(value.trim());
  });

  it("leaves the rest of the text as it is", () => {
    const text = "Value 9999 for number.x is outside valid range 0 - 100";
    expect(struckFrom({ text, values: ["9999", "12345"] })).toBe(
      "Value … for number.x is outside valid range 0 - 100",
    );
  });

  it("does not take the text apart for a very short or an empty value", () => {
    const text = "Value 1 cannot be processed as a number in range 0 - 11";
    expect(struckFrom({ text, values: ["", " ", "1", "a", "11", "in"] })).toBe(text);
  });

  it("leaves longer words and numbers alone that only contain the value", () => {
    const text = "sensor.x_1234 and 12345 and Häuser";
    expect(struckFrom({ text, values: ["1234", "user", "äus"] })).toBe(text);
  });

  it("keeps HA's words for no value", () => {
    const text = "state is unavailable or unknown";
    expect(struckFrom({ text, values: ["unavailable", "unknown"] })).toBe(text);
  });

  it("leaves out a value that is part of another one, and the other one as a whole", () => {
    expect(struckFrom({ text: "Zebra 7351, Zebra", values: ["Zebra", "Zebra 7351"] })).toBe("…, …");
  });
});
