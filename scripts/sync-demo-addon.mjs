// Brings the demo app (homeace-studio-demo/) up to the normal app: the same version in config.yaml and
// the same CHANGELOG.md. The demo runs the normal app's image, so it has no version or notes of its own.
// Run it in every release commit of the normal app, after raising its version and writing its notes;
// scripts/check-demo-config.mjs fails when they differ.
//
// Usage (from the project root): node scripts/sync-demo-addon.mjs

import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const PROJECT_ROOT = resolve(import.meta.dirname, "..");
const STABLE = join(PROJECT_ROOT, "homeace-studio");
const DEMO = join(PROJECT_ROOT, "homeace-studio-demo");
const VERSION_LINE = /^version: *"[^"]+"$/m;

if (!existsSync(DEMO)) {
  console.error(
    "No homeace-studio-demo/ here: it comes with the Stable release commit of 0.16.2 " +
      "(git checkout fix/0.16.2-demo-ordner -- homeace-studio-demo, docs/setup.md).",
  );
  process.exit(1);
}

const stableConfig = readFileSync(join(STABLE, "config.yaml"), "utf8");
const versionLine = VERSION_LINE.exec(stableConfig)?.[0];
if (!versionLine) {
  console.error("homeace-studio/config.yaml: no version line");
  process.exit(1);
}

const demoConfigPath = join(DEMO, "config.yaml");
const demoConfig = readFileSync(demoConfigPath, "utf8");
if (!VERSION_LINE.test(demoConfig)) {
  console.error("homeace-studio-demo/config.yaml: no version line");
  process.exit(1);
}

writeFileSync(demoConfigPath, demoConfig.replace(VERSION_LINE, versionLine));
copyFileSync(join(STABLE, "CHANGELOG.md"), join(DEMO, "CHANGELOG.md"));
console.log(`Demo app: ${versionLine}, changelog copied from the normal app.`);
