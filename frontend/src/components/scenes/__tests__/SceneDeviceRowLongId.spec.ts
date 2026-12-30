import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Fund 184: jsdom lays nothing out, so the rule itself is read
describe("SceneDeviceRow: a long entity ID on a phone", () => {
  it("breaks inside the name column instead of running under „Ausprobieren“", () => {
    const source = readFileSync(join(__dirname, "..", "SceneDeviceRow.vue"), "utf8");
    const rule = /\n\.scene-row__name \{[^}]*\}/.exec(source)?.[0] ?? "";

    expect(rule).toContain("overflow-wrap: anywhere;");
  });
});
