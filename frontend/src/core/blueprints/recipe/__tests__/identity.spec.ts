// Copied from core/blueprints/recipe/__tests__/identity.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { IDENTITY_MAX_LENGTH, isOwnSourceUrl, ownSourceUrl } from "../identity";

describe("ownSourceUrl (the source link of an own blueprint)", () => {
  it("keeps an http or https link as it is (one rule for every source link)", () => {
    expect(ownSourceUrl("https://github.com/anna/blueprints/blob/main/door.yaml")).toBe(
      "https://github.com/anna/blueprints/blob/main/door.yaml",
    );
    expect(ownSourceUrl("http://homeassistant.local:8123/local/door.yaml")).toBe(
      "http://homeassistant.local:8123/local/door.yaml",
    );
  });

  it("drops user, password, query and fragment, like the link kept when getting one", () => {
    expect(ownSourceUrl(" https://anna:geheim@example.org/door.yaml?token=abc#top ")).toBe(
      "https://example.org/door.yaml",
    );
    expect(ownSourceUrl("http://anna:geheim@example.org/door.yaml?token=abc")).toBe(
      "http://example.org/door.yaml",
    );
  });

  it("is empty for an empty field and refuses everything but http(s)", () => {
    expect(ownSourceUrl("   ")).toBe("");
    for (const text of [
      "ftp://example.org/x",
      "javascript:alert(1)",
      "example.org/door.yaml",
      "https://exa mple.org",
      `https://example.org/${"a".repeat(IDENTITY_MAX_LENGTH.sourceUrl)}`,
    ]) {
      expect(ownSourceUrl(text)).toBeNull();
    }
  });

  it("tells whether a sent recipe brings a source it may keep (cut, never dropped unsaid)", () => {
    expect(isOwnSourceUrl({})).toBe(true);
    expect(isOwnSourceUrl({ sourceUrl: "" })).toBe(true);
    expect(isOwnSourceUrl({ sourceUrl: "https://example.org/a.yaml" })).toBe(true);
    expect(isOwnSourceUrl({ sourceUrl: "https://example.org/a.yaml?x=1" })).toBe(true);
    expect(isOwnSourceUrl({ sourceUrl: "http://example.org/a.yaml" })).toBe(true);
    expect(isOwnSourceUrl({ sourceUrl: "ftp://example.org/a.yaml" })).toBe(false);
    expect(isOwnSourceUrl({ sourceUrl: 42 })).toBe(false);
  });
});
