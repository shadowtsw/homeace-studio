// Copied from core/labels/__tests__/limits.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { canAddLabel, LABELS_MAX, labelsFit } from "../limits";

describe("labelsFit", () => {
  it("takes up to 50 labels for anything", () => {
    expect(labelsFit({ next: LABELS_MAX, current: 0 })).toBe(true);
    expect(labelsFit({ next: LABELS_MAX, current: LABELS_MAX })).toBe(true);
  });

  it("refuses the 51st label, also for something new", () => {
    expect(labelsFit({ next: 51, current: 50 })).toBe(false);
    expect(labelsFit({ next: 51, current: 0 })).toBe(false);
  });

  it("lets an entry with more labels from HA lose some, but never grow", () => {
    expect(labelsFit({ next: 59, current: 60 })).toBe(true);
    expect(labelsFit({ next: 60, current: 60 })).toBe(true);
    expect(labelsFit({ next: 61, current: 60 })).toBe(false);
  });
});

describe("canAddLabel", () => {
  it("is true below the limit and false from it on", () => {
    expect(canAddLabel(49)).toBe(true);
    expect(canAddLabel(50)).toBe(false);
    expect(canAddLabel(60)).toBe(false);
  });
});
