import { describe, expect, it } from "vitest";

import { FLOW_OP, opOf } from "../flowOps";

const CHOOSE = ["actions", 0, "choose"];

describe("opOf", () => {
  it("calls the options of „Auswählen“ options, not steps (review F7)", () => {
    expect(opOf({ type: "insert", listPath: CHOOSE, item: {} })).toBe(FLOW_OP.optionAdded);
    expect(opOf({ type: "move", listPath: CHOOSE, from: 0, to: 1 })).toBe(FLOW_OP.optionMoved);
    expect(opOf({ type: "duplicate", listPath: CHOOSE, index: 0 })).toBe(FLOW_OP.optionDuplicated);
    expect(opOf({ type: "remove", listPath: CHOOSE, index: 1 })).toBe(FLOW_OP.optionRemoved);
  });

  it("calls „+ Sonst“ and taking „Sonst“ out by that name", () => {
    for (const key of ["default", "else"]) {
      const path = ["actions", 0, key];
      expect(opOf({ type: "set", path, value: [] })).toBe(FLOW_OP.fallbackAdded);
      expect(opOf({ type: "set", path, value: undefined })).toBe(FLOW_OP.fallbackRemoved);
    }
    // Any other value is a value
    expect(opOf({ type: "set", path: ["actions", 0, "else"], value: [{}] })).toBe(FLOW_OP.value);
    expect(opOf({ type: "set", path: ["actions", 0, "x"], value: undefined })).toBe(FLOW_OP.value);
  });

  it("keeps „Schritt“ for blocks in any other list", () => {
    const list = ["actions"];
    expect(opOf({ type: "insert", listPath: list, item: {} })).toBe(FLOW_OP.added);
    expect(opOf({ type: "move", listPath: list, from: 0, to: 1 })).toBe(FLOW_OP.moved);
    expect(opOf({ type: "duplicate", listPath: list, index: 0 })).toBe(FLOW_OP.duplicated);
    expect(opOf({ type: "remove", listPath: list, index: 0 })).toBe(FLOW_OP.removed);
    expect(opOf({ type: "toggle", listPath: CHOOSE, index: 0 })).toBe(FLOW_OP.toggled);
    expect(opOf({ type: "set", path: ["actions", 0, "alias"], value: "x" })).toBe(FLOW_OP.value);
  });
});
