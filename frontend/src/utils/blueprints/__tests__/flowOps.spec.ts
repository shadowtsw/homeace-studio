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

  it("keeps „Schritt“ for blocks in any other list", () => {
    const list = ["actions"];
    expect(opOf({ type: "insert", listPath: list, item: {} })).toBe(FLOW_OP.added);
    expect(opOf({ type: "move", listPath: list, from: 0, to: 1 })).toBe(FLOW_OP.moved);
    expect(opOf({ type: "duplicate", listPath: list, index: 0 })).toBe(FLOW_OP.duplicated);
    expect(opOf({ type: "remove", listPath: list, index: 0 })).toBe(FLOW_OP.removed);
    expect(opOf({ type: "toggle", listPath: CHOOSE, index: 0 })).toBe(FLOW_OP.toggled);
    expect(opOf({ type: "set", path: ["actions", 0, "default"], value: [] })).toBe(FLOW_OP.value);
  });
});
