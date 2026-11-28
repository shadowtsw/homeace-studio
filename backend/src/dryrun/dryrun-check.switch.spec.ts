import { readFileSync } from "node:fs";
import { join } from "node:path";

import { DRYRUN_CHECK } from "./dryrun-check.switch";

describe("the counter-check switch", () => {
  it("is off in the repo, so no release can have it", () => {
    expect(DRYRUN_CHECK).toBe(false);
  });

  it("keeps the exact line build-addon.mjs --dryrun-check replaces", () => {
    const source = readFileSync(join(__dirname, "dryrun-check.switch.ts"), "utf8");

    expect(source).toContain("export const DRYRUN_CHECK = false;");
  });
});
