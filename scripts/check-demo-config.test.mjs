// Tests of scripts/check-demo-config.mjs, the rights guard of the demo app.
// Run: node --test scripts/check-demo-config.test.mjs

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";

import { checkDemoConfig } from "./check-demo-config.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const DEMO = read("homeace-studio-demo/config.yaml");
const STABLE = read("homeace-studio/config.yaml");
const CHANGELOG = read("homeace-studio/CHANGELOG.md");

/** The check with the repository's files, the demo config changed by `change`. */
function check(change = (text) => text, { changelog = CHANGELOG } = {}) {
  return checkDemoConfig({
    demoConfig: change(DEMO),
    stableConfig: STABLE,
    demoChangelog: changelog,
    stableChangelog: CHANGELOG,
  });
}

describe("check-demo-config", () => {
  it("accepts the demo app as it is in the repository", () => {
    assert.deepEqual(check(), []);
  });

  it("refuses the rights of the normal app", () => {
    for (const line of [
      "map:\n  - addon_config:rw",
      "ports:\n  8098/tcp: null",
      "host_network: true",
      "privileged:\n  - SYS_ADMIN",
      "auth_api: true",
      "devices:\n  - /dev/ttyUSB0",
    ]) {
      const problems = check((text) => `${text}${line}\n`);
      assert.ok(
        problems.some((problem) => problem.includes("is not allowed")),
        line,
      );
    }
  });

  it("refuses an API switched on, or the line missing", () => {
    assert.notDeepEqual(
      check((text) => text.replace("homeassistant_api: false", "homeassistant_api: true")),
      [],
    );
    assert.notDeepEqual(
      check((text) => text.replace("hassio_api: false\n", "")),
      [],
    );
  });

  it("refuses a key twice, even with a harmless first value", () => {
    const problems = check((text) => `${text}hassio_api: true\n`);
    assert.ok(problems.some((problem) => problem.includes("stands twice")));
  });

  it("needs both flags in the environment, and nothing else there", () => {
    assert.notDeepEqual(
      check((text) => text.replace('  HOMEACE_INGRESS_ONLY: "true"\n', "")),
      [],
    );
    assert.notDeepEqual(
      check((text) => text.replace('HOMEACE_DEMO: "true"', 'HOMEACE_DEMO: "false"')),
      [],
    );
    assert.notDeepEqual(
      check((text) =>
        text.replace('  HOMEACE_DEMO: "true"\n', '  HOMEACE_DEMO: "true"\n  HA_TOKEN: "x"\n'),
      ),
      [],
    );
  });

  it("refuses lines that are not plain keys", () => {
    assert.notDeepEqual(
      check((text) => `${text}"map": [addon_config:rw]\n`),
      [],
    );
    assert.notDeepEqual(
      check((text) => `${text}{ map: [addon_config:rw] }\n`),
      [],
    );
  });

  it("keeps the slug, the normal app's image, its version and its changelog", () => {
    assert.notDeepEqual(
      check((text) => text.replace("homeace_studio_demo", "homeace_studio")),
      [],
    );
    assert.notDeepEqual(
      check((text) => text.replace("homeace-studio-{arch}", "homeace-studio-preview-{arch}")),
      [],
    );
    assert.notDeepEqual(
      check((text) => text.replace(/^version: .*$/m, 'version: "9.9.9"')),
      [],
    );
    assert.notDeepEqual(check(undefined, { changelog: `${CHANGELOG}\nmore` }), []);
  });
});
