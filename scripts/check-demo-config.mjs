// The rights guard of the demo app. Its whole promise, "no rights in Home Assistant", stands in
// homeace-studio-demo/config.yaml. A line copied over from the normal app (homeassistant_api, map, ports …)
// would quietly give the demo access to the user's home. So this check fails on:
// - any top-level key that is not on the allow list below (an unknown key is refused, not ignored),
// - homeassistant_api or hassio_api not set to false,
// - environment other than exactly HOMEACE_DEMO and HOMEACE_INGRESS_ONLY set to "true" and the heap limit
//   NODE_OPTIONS (a script filling the invented home then stops the demo, not the HA computer),
// - another slug, the Preview's image, or a version or changelog that differs from the normal app's
//   (node scripts/sync-demo-addon.mjs brings both over),
// - a version below MIN_DEMO_VERSION: older images of the normal app have no guard for the demo, and HA
//   would pull exactly that image (the folder only comes with the Stable release commit, docs/setup.md),
// - any file in the folder that is not on the file allow list: the Supervisor also reads config.json,
//   config.yml, build.yaml or a Dockerfile, which this check would not see.
// No folder on a branch: nothing to check (until the Stable release commit of 0.16.2 brings it).
//
// Usage (from the project root): node scripts/check-demo-config.mjs   → exit 1 on a problem
// Exported for its test: checkDemoConfig({ demoConfig, stableConfig, demoChangelog, stableChangelog,
// files }).

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** The only top-level keys the demo app may have. */
const ALLOWED_KEYS = new Set([
  "name",
  "version",
  "slug",
  "description",
  "url",
  "arch",
  "image",
  "init",
  "startup",
  "boot",
  "homeassistant",
  "environment",
  "ingress",
  "ingress_port",
  "panel_icon",
  "panel_title",
  "homeassistant_api",
  "hassio_api",
]);
/** Exactly these lines, each once. */
const REQUIRED_LINES = [
  "slug: homeace_studio_demo",
  "homeassistant_api: false",
  "hassio_api: false",
  "ingress: true",
  "image: ghcr.io/shadowtsw/homeace-studio-{arch}",
];
/** Exactly this environment, nothing more. */
const REQUIRED_ENVIRONMENT = [
  'HOMEACE_DEMO: "true"',
  'HOMEACE_INGRESS_ONLY: "true"',
  'NODE_OPTIONS: "--max-old-space-size=256"',
];
/** The first image of the normal app with the demo app's guard (ingress only, AI access off, limits). */
export const MIN_DEMO_VERSION = "0.16.2";
/** The only files the folder may hold. */
const ALLOWED_FILES = new Set(["config.yaml", "DOCS.md", "CHANGELOG.md", "icon.png", "logo.png"]);
const RELEASED_VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
const TOP_LEVEL_KEY = /^([A-Za-z0-9_]+):/;
const VERSION_LINE = /^version: *"([^"]+)"$/m;

/** Lines without comments, trailing spaces and blank lines. */
function meaningfulLines(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+#.*$/, "").trimEnd())
    .filter((line) => line.trim() !== "" && !line.trimStart().startsWith("#"));
}

/** The indented lines below a top-level key, trimmed. */
function blockOf({ lines, key }) {
  const start = lines.indexOf(`${key}:`);
  if (start < 0) return null;

  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => !/^\s/.test(line));
  return (end < 0 ? rest : rest.slice(0, end)).map((line) => line.trim());
}

/** Whether `version` (x.y.z) is at least `minimum` (x.y.z); false for anything else. */
export function isAtLeast({ version, minimum }) {
  const have = RELEASED_VERSION.exec(version ?? "");
  const need = RELEASED_VERSION.exec(minimum);
  if (!have || !need) return false;

  for (let part = 1; part <= 3; part++) {
    const difference = Number(have[part]) - Number(need[part]);
    if (difference !== 0) return difference > 0;
  }
  return true;
}

/** @returns {string[]} the problems; empty when the demo app keeps its promise. */
export function checkDemoConfig({ demoConfig, stableConfig, demoChangelog, stableChangelog, files }) {
  const problems = [];

  for (const file of files) {
    if (!ALLOWED_FILES.has(file)) problems.push(`file "${file}" is not allowed in the demo app's folder`);
  }
  const lines = meaningfulLines(demoConfig);

  // Only allowed keys, each once; anything that is neither a key nor indented below one is refused too
  const seen = new Set();
  for (const line of lines) {
    if (/^\s/.test(line)) continue;
    const key = TOP_LEVEL_KEY.exec(line)?.[1];
    if (!key) problems.push(`not a "key: value" line: "${line}"`);
    else if (!ALLOWED_KEYS.has(key)) problems.push(`key "${key}" is not allowed in the demo app`);
    else if (seen.has(key)) problems.push(`key "${key}" stands twice`);
    if (key) seen.add(key);
  }

  for (const required of REQUIRED_LINES) {
    if (!lines.includes(required)) problems.push(`the line "${required}" is missing`);
  }

  const environment = blockOf({ lines, key: "environment" });
  const sameEnvironment =
    environment !== null &&
    environment.length === REQUIRED_ENVIRONMENT.length &&
    REQUIRED_ENVIRONMENT.every((line) => environment.includes(line));
  if (!sameEnvironment) {
    problems.push(`environment must be exactly ${REQUIRED_ENVIRONMENT.join(" and ")}`);
  }

  const demoVersion = VERSION_LINE.exec(demoConfig)?.[1];
  const stableVersion = VERSION_LINE.exec(stableConfig)?.[1];
  if (!demoVersion || demoVersion !== stableVersion) {
    problems.push(
      `version "${demoVersion ?? ""}" must be the normal app's "${stableVersion ?? ""}" (node scripts/sync-demo-addon.mjs)`,
    );
  }
  if (!isAtLeast({ version: demoVersion, minimum: MIN_DEMO_VERSION })) {
    problems.push(
      `version "${demoVersion ?? ""}" is below ${MIN_DEMO_VERSION}: that image has no guard for the demo app`,
    );
  }
  if (demoChangelog !== stableChangelog) {
    problems.push("CHANGELOG.md must be the normal app's (node scripts/sync-demo-addon.mjs)");
  }

  return problems;
}

function main() {
  const root = resolve(import.meta.dirname, "..");
  const read = (path) => readFileSync(join(root, path), "utf8");
  const folder = join(root, "homeace-studio-demo");
  if (!existsSync(folder)) {
    console.log("No homeace-studio-demo/ on this branch: nothing to check.");
    return;
  }
  const problems = checkDemoConfig({
    files: readdirSync(folder),
    demoConfig: read("homeace-studio-demo/config.yaml"),
    stableConfig: read("homeace-studio/config.yaml"),
    demoChangelog: read("homeace-studio-demo/CHANGELOG.md"),
    stableChangelog: read("homeace-studio/CHANGELOG.md"),
  });

  if (problems.length) {
    console.error("homeace-studio-demo/ breaks the demo app's promise:");
    for (const problem of problems) console.error(`  ${problem}`);
    process.exit(1);
  }
  console.log(
    "Demo app: no rights in HA, flags and heap limit set, only its own files, version and changelog of the normal app.",
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
