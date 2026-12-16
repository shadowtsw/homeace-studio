// Copied from core/blueprints/import/__tests__/sourceUrl.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { checkBlueprint } from "../gate";
import { blueprintTree, recipeFromBlueprint } from "../../recipe/recipe";
import { SOURCE_URL_MAX_LENGTH, storedSourceUrl } from "../sourceUrl";
import { motionLight } from "../../__tests__/fixtures";

describe("storedSourceUrl (the one rule for a kept source link)", () => {
  it("keeps a plain http(s) link", () => {
    expect(storedSourceUrl("https://github.com/anna/bp/blob/main/door.yaml")).toBe(
      "https://github.com/anna/bp/blob/main/door.yaml",
    );
    expect(storedSourceUrl("http://homeassistant.local:8123/local/x.yaml")).toBe(
      "http://homeassistant.local:8123/local/x.yaml",
    );
  });

  it("drops user, password, query and fragment, so no token is kept", () => {
    expect(storedSourceUrl(" https://me:secret@example.com/a.yaml?token=ghp_abc#top ")).toBe(
      "https://example.com/a.yaml",
    );
    expect(storedSourceUrl("https://example.com/a.yaml?")).toBe("https://example.com/a.yaml");
  });

  it("keeps nothing else", () => {
    for (const link of [
      "",
      "   ",
      "javascript:alert(1)",
      "file:///config/secrets.yaml",
      "ftp://example.com/a.yaml",
      "example.com/a.yaml",
      "https://exa mple.com/a.yaml",
      `https://example.com/${"a".repeat(SOURCE_URL_MAX_LENGTH)}`,
    ]) {
      expect(storedSourceUrl(link)).toBeNull();
    }
  });
});

describe("the source_url a text brings along", () => {
  it("is cut by the gate, so the YAML HomeAce writes for HA holds no token", () => {
    const tree = motionLight();
    tree.blueprint.source_url = "https://anna:pw@example.com/door.yaml?token=ghp_abc#top";

    const result = checkBlueprint({ tree });
    if (!result.isOk) throw new Error(JSON.stringify(result.problems));
    expect(result.blueprint.sourceUrl).toBe("https://example.com/door.yaml");

    const written = blueprintTree(recipeFromBlueprint(result.blueprint));
    expect(written.blueprint).toMatchObject({ source_url: "https://example.com/door.yaml" });
    expect(JSON.stringify(written)).not.toContain("ghp_abc");
  });

  it("is dropped when it is too long, never cut into another link", () => {
    const tree = motionLight();
    tree.blueprint.source_url = `https://example.com/${"a".repeat(SOURCE_URL_MAX_LENGTH)}`;

    const result = checkBlueprint({ tree });
    expect(result.isOk && result.blueprint.sourceUrl).toBe("");
  });
});
