// Copied from core/helpers/__tests__/switchAs.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { canInvert, isSwitchAsKind, SWITCH_AS_KINDS } from "../switchAs";

describe("switchAs", () => {
  it("knows the six kinds in the order of the dialog's tiles", () => {
    expect(SWITCH_AS_KINDS).toEqual(["light", "cover", "fan", "lock", "siren", "valve"]);
  });

  it("takes only those kinds, whatever comes in", () => {
    expect(isSwitchAsKind("cover")).toBe(true);
    expect(isSwitchAsKind("switch")).toBe(false);
    expect(isSwitchAsKind(undefined)).toBe(false);
    expect(isSwitchAsKind(3)).toBe(false);
  });

  it("inverts covers, locks and valves only", () => {
    const invertible = SWITCH_AS_KINDS.filter((kind) => canInvert(kind));

    expect(invertible).toEqual(["cover", "lock", "valve"]);
  });
});
