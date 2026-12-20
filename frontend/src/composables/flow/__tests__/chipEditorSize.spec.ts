import { describe, expect, it } from "vitest";

import { chipEditorSize } from "../useChipEditorSize";

const base = { isNarrow: false, isEntity: false, isStates: false, hasNote: false };

describe("chipEditorSize (0.17.1, Fund 50, Nachprüfung D1 and D6)", () => {
  it("a phone keeps a fixed height, never a width, for entity and values", () => {
    expect(chipEditorSize({ ...base, isNarrow: true, isEntity: true })).toEqual({
      height: "min(460px, 75vh)",
      maxHeight: "min(460px, 75vh)",
    });
    expect(chipEditorSize({ ...base, isNarrow: true, isStates: true })?.height).toBe(
      "min(380px, 75vh)",
    );
  });

  it("a line above the buttons gives the states 50 px more, on a phone too", () => {
    expect(chipEditorSize({ ...base, isNarrow: true, isStates: true, hasNote: true })?.height).toBe(
      "min(430px, 75vh)",
    );
    expect(chipEditorSize({ ...base, isStates: true, hasNote: true })?.height).toBe(
      "min(510px, calc(100vh - 24px))",
    );
  });

  it("a screen gives width and height", () => {
    expect(chipEditorSize({ ...base, isEntity: true })).toMatchObject({ width: "480px" });
    expect(chipEditorSize({ ...base, isStates: true })).toMatchObject({ width: "380px" });
  });

  it("other windows keep their own size", () => {
    expect(chipEditorSize(base)).toBeUndefined();
    expect(chipEditorSize({ ...base, isNarrow: true })).toBeUndefined();
  });
});
