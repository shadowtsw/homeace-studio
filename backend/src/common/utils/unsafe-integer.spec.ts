import { hasUnsafeInteger } from "./unsafe-integer";

describe("hasUnsafeInteger", () => {
  it("finds a number JSON has rounded, however deep", () => {
    expect(hasUnsafeInteger(JSON.parse('{"a":[{"b":123456789012345678}]}'))).toBe(true);
    expect(hasUnsafeInteger(JSON.parse("-9007199254740993"))).toBe(true);
  });

  it("leaves text, safe numbers and fractions alone", () => {
    const config = { id: "123456789012345678", chat: -1001234567890, temp: 21.5, none: null };

    expect(hasUnsafeInteger(config)).toBe(false);
  });
});
