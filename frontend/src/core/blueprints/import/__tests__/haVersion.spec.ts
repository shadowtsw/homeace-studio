// Copied from core/blueprints/import/__tests__/haVersion.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { compareHaVersions, needsNewerHa } from "../haVersion";

describe("compareHaVersions (0.17.0, Fund 27)", () => {
  it("orders by year, month and patch", () => {
    expect(compareHaVersions("2026.4.0", "2025.8.0")).toBe(1);
    expect(compareHaVersions("2025.8.0", "2026.4.0")).toBe(-1);
    expect(compareHaVersions("2026.4.0", "2026.12.2")).toBe(-1);
    expect(compareHaVersions("2026.12.2", "2026.12.10")).toBe(-1);
    expect(compareHaVersions("2026.4", "2026.4.0")).toBe(0);
    expect(compareHaVersions(" 2026.4.0 ", "2026.4.0")).toBe(0);
  });

  it("puts a pre-release before its release, a dev build before a beta", () => {
    expect(compareHaVersions("2026.1.0b2", "2026.1.0")).toBe(-1);
    expect(compareHaVersions("2026.1.0b2", "2026.1.0b10")).toBe(-1);
    expect(compareHaVersions("2026.1.0rc1", "2026.1.0b3")).toBe(1);
    expect(compareHaVersions("2026.1.0.dev20251201", "2026.1.0b0")).toBe(-1);
    expect(compareHaVersions("2026.1.0b2", "2025.12.4")).toBe(1);
  });

  it("cannot read what is no HA version", () => {
    for (const text of [
      "",
      "latest",
      "2026",
      "26.4.0",
      "2026.4.0.1",
      "2026.4.0-beta",
      "v2026.4.0",
    ]) {
      expect(compareHaVersions(text, "2026.4.0")).toBeNull();
    }
  });
});

describe("needsNewerHa", () => {
  const needs = (minVersion: string, haVersion: string | null) =>
    needsNewerHa({ minVersion, haVersion });

  it("says so only when the blueprint names a newer one", () => {
    expect(needs("2026.4.0", "2025.8.0")).toBe(true);
    expect(needs("2026.4.0", "2026.12.2")).toBe(false);
    expect(needs("2026.4.0", "2026.4.0")).toBe(false);
    // A beta of the named release is not that release yet
    expect(needs("2026.1.0", "2026.1.0b2")).toBe(true);
    expect(needs("2026.1.0b2", "2026.1.0")).toBe(false);
  });

  it("keeps quiet when a version is missing or unreadable", () => {
    expect(needs("", "2025.8.0")).toBe(false);
    expect(needs("2026.4.0", null)).toBe(false);
    expect(needs("2026.4.0", "")).toBe(false);
    expect(needs("nonsense", "2025.8.0")).toBe(false);
    expect(needs("2026.4.0", "dev")).toBe(false);
  });
});
