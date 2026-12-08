// Tests of scripts/check-demo-config.mjs, the rights guard of the demo app.
// Run: node --test scripts/check-demo-config.test.mjs
//
// They use a sample of the demo app's config.yaml, since the folder itself only comes with the Stable
// release commit; where the folder is there, it is checked as it stands too.

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";

import { checkDemoConfig, isAtLeast, MIN_DEMO_VERSION } from "./check-demo-config.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const FOLDER = join(ROOT, "homeace-studio-demo");
const read = (path) => readFileSync(join(ROOT, path), "utf8");

const SAMPLE = `name: HomeAce Studio Demo
version: "0.16.2"
homeassistant: "2025.8.0"
slug: homeace_studio_demo
description: Try HomeAce Studio on an invented home. It has no rights in Home Assistant.
url: https://github.com/shadowtsw/homeace-studio
arch:
  - amd64
  - aarch64
image: ghcr.io/shadowtsw/homeace-studio-{arch}
init: false
startup: application
boot: auto
environment:
  HOMEACE_DEMO: "true"
  HOMEACE_INGRESS_ONLY: "true"
  NODE_OPTIONS: "--max-old-space-size=256"
ingress: true
ingress_port: 8099
panel_icon: mdi:file-tree-outline
panel_title: HomeAce Demo
homeassistant_api: false
hassio_api: false
`;
const STABLE = 'name: HomeAce Studio\nversion: "0.16.2"\n';
const CHANGELOG = "# Changelog\n\n## 0.16.2\n\n- Something\n";
const FILES = ["config.yaml", "DOCS.md", "CHANGELOG.md", "icon.png", "logo.png"];

/** The check with the sample, changed by `change`. */
function check(
  change = (text) => text,
  { changelog = CHANGELOG, stable = STABLE, files = FILES } = {},
) {
  return checkDemoConfig({
    demoConfig: change(SAMPLE),
    stableConfig: stable,
    demoChangelog: changelog,
    stableChangelog: CHANGELOG,
    files,
  });
}

describe("check-demo-config", () => {
  it("accepts the sample", () => {
    assert.deepEqual(check(), []);
  });

  it("accepts the folder in the repository, where there is one", { skip: !existsSync(FOLDER) }, () => {
    assert.deepEqual(
      checkDemoConfig({
        demoConfig: read("homeace-studio-demo/config.yaml"),
        stableConfig: read("homeace-studio/config.yaml"),
        demoChangelog: read("homeace-studio-demo/CHANGELOG.md"),
        stableChangelog: read("homeace-studio/CHANGELOG.md"),
        files: readdirSync(FOLDER),
      }),
      [],
    );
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

  it("needs both flags and the heap limit in the environment, and nothing else there", () => {
    assert.notDeepEqual(
      check((text) => text.replace('  HOMEACE_INGRESS_ONLY: "true"\n', "")),
      [],
    );
    assert.notDeepEqual(
      check((text) => text.replace('HOMEACE_DEMO: "true"', 'HOMEACE_DEMO: "false"')),
      [],
    );
    assert.notDeepEqual(
      check((text) => text.replace('  NODE_OPTIONS: "--max-old-space-size=256"\n', "")),
      [],
    );
    assert.notDeepEqual(
      check((text) => text.replace("--max-old-space-size=256", "--max-old-space-size=8192")),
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

  it(`refuses a version below ${MIN_DEMO_VERSION}, even when the normal app has it`, () => {
    const old = (text) => text.replace(/^version: .*$/m, 'version: "0.16.1"');
    const problems = check(old, { stable: old(STABLE) });

    assert.ok(problems.some((problem) => problem.includes(`below ${MIN_DEMO_VERSION}`)));
  });

  it("refuses any other file in the folder", () => {
    for (const file of ["config.json", "config.yml", "build.yaml", "Dockerfile", "translations"]) {
      const problems = check(undefined, { files: [...FILES, file] });
      assert.ok(
        problems.some((problem) => problem.includes(`"${file}"`)),
        file,
      );
    }
  });
});

describe("isAtLeast", () => {
  it("compares the three numbers, not the text", () => {
    assert.equal(isAtLeast({ version: "0.16.2", minimum: "0.16.2" }), true);
    assert.equal(isAtLeast({ version: "0.16.10", minimum: "0.16.2" }), true);
    assert.equal(isAtLeast({ version: "0.17.0", minimum: "0.16.2" }), true);
    assert.equal(isAtLeast({ version: "1.0.0", minimum: "0.16.2" }), true);
    assert.equal(isAtLeast({ version: "0.16.1", minimum: "0.16.2" }), false);
    assert.equal(isAtLeast({ version: "0.9.9", minimum: "0.16.2" }), false);
  });

  it("refuses anything that is not a released version", () => {
    for (const version of [undefined, "", "0.16.2-preview.1", "v0.16.2", "0.16"]) {
      assert.equal(isAtLeast({ version, minimum: "0.16.2" }), false, String(version));
    }
  });
});
