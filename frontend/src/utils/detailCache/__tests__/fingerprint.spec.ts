import { describe, expect, it } from "vitest";

import { fingerprintOf } from "../fingerprint";

const print = (value: unknown): string => fingerprintOf(value).print;

describe("fingerprintOf", () => {
  it("does not mind the order of the keys, at any depth", () => {
    const first = { alias: "Flur", actions: [{ target: { a: 1, b: 2 } }] };
    const second = { actions: [{ target: { b: 2, a: 1 } }], alias: "Flur" };

    expect(print(first)).toBe(print(second));
  });

  it("minds the order of a list", () => {
    expect(print(["a", "b"])).not.toBe(print(["b", "a"]));
  });

  it.each([
    ["another number", { at: 1 }, { at: 1.5 }],
    ["a number and a text", { at: 1 }, { at: "1" }],
    ["null and a missing key", { at: null }, {}],
    ["umlauts", { name: "Tür" }, { name: "Tur" }],
    ["two umlauts", { name: "Tür" }, { name: "Tör" }],
    ["a letter far back", { text: `${"x".repeat(5000)}a` }, { text: `${"x".repeat(5000)}b` }],
    ["a value one level deeper", { a: { b: 1 } }, { a: 1, b: 1 }],
  ])("tells %s apart", (_name, first, second) => {
    expect(print(first)).not.toBe(print(second));
  });

  it("counts a key set to undefined as missing, like JSON does", () => {
    expect(print({ a: 1, b: undefined })).toBe(print({ a: 1 }));
  });

  it("says how large the answer is", () => {
    expect(fingerprintOf({ a: "bc" }).size).toBe('{"a":"bc"}'.length);
  });

  it("tells ten thousand similar answers apart", () => {
    const prints = new Set(
      Array.from({ length: 10_000 }, (_, index) => print({ brightness: index })),
    );

    expect(prints.size).toBe(10_000);
  });
});
