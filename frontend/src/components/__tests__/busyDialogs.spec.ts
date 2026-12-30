import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** These check the running action themselves before they close. */
const OWN_GUARD = ["AiPlanDialog.vue", "BatteryNotifyDialog.vue", "CleanupDialog.vue"];

/**
 * Fund 124: a dialog that greys "Abbrechen" while its action runs must tell `DialogFrame`, or Escape
 * and a click beside still close it.
 */
describe("Dialogs with a running action", () => {
  it("tell the frame that they are busy", () => {
    const open = readdirSync(ROOT, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".vue"))
      .filter((file) => !OWN_GUARD.some((name) => file.endsWith(name)))
      .filter((file) => {
        const source = readFileSync(join(ROOT, file), "utf8");
        const frame = /<DialogFrame\b(?:"[^"]*"|[^>"])*>/.exec(source)?.[0];
        return !!frame && source.includes(':disabled="isBusy') && !frame.includes(":is-busy=");
      });

    expect(open).toEqual([]);
  });
});
