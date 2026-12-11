// Copied from core/blueprints/__tests__/identity.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { IDENTITY_MAX_LENGTH, isOwnSourceUrl, ownSourceUrl } from "../identity";

describe("ownSourceUrl (the source link of an own blueprint)", () => {
  it("keeps an https link as it is", () => {
    expect(ownSourceUrl("https://github.com/anna/blueprints/blob/main/door.yaml")).toBe(
      "https://github.com/anna/blueprints/blob/main/door.yaml",
    );
  });

  it("drops user, password, query and fragment, like the link kept when getting one", () => {
    expect(ownSourceUrl(" https://anna:geheim@example.org/door.yaml?token=abc#top ")).toBe(
      "https://example.org/door.yaml",
    );
  });

  it("is empty for an empty field and refuses everything but https", () => {
    expect(ownSourceUrl("   ")).toBe("");
    for (const text of [
      "http://example.org/door.yaml",
      "ftp://example.org/x",
      "javascript:alert(1)",
      "example.org/door.yaml",
      "https://exa mple.org",
      `https://example.org/${"a".repeat(IDENTITY_MAX_LENGTH.sourceUrl)}`,
    ]) {
      expect(ownSourceUrl(text)).toBeNull();
    }
  });

  it("tells whether a recipe keeps its source in the stored form", () => {
    expect(isOwnSourceUrl({ sourceUrl: "" })).toBe(true);
    expect(isOwnSourceUrl({ sourceUrl: "https://example.org/a.yaml" })).toBe(true);
    expect(isOwnSourceUrl({ sourceUrl: "https://example.org/a.yaml?x=1" })).toBe(false);
    expect(isOwnSourceUrl({ sourceUrl: "http://example.org/a.yaml" })).toBe(false);
  });
});
