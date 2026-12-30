// Assembles the local add-on folder the HA Supervisor builds from.
//
// The Supervisor's build context is the add-on folder itself, so it must contain the sources:
//   <out>/config.yaml, Dockerfile, DOCS.md, .dockerignore   (from homeace-studio/)
//   <out>/frontend/, <out>/backend/                         (sources, without node_modules/dist/.env)
//
// Usage (from the project root, Node 22+):
//   node scripts/build-addon.mjs                         → dist-addon/homeace_studio
//   node scripts/build-addon.mjs --to \\homeassistant.local\addons
//                                                        → <share>/homeace_studio (e.g. Samba share)
//   node scripts/build-addon.mjs --channel preview       → dist-addon/homeace_studio_preview
//   node scripts/build-addon.mjs --channel demo          → dist-addon/homeace_studio_demo
//   node scripts/build-addon.mjs --dryrun-check          → test build with the dry run's trace counter-check
//                                                          (Probelauf Paket 3; never for releases)
//
// The Preview channel (homeace-studio-preview/) holds only what differs from the normal app: config.yaml,
// DOCS.md, CHANGELOG.md, the icons and its own copy of translations/ (HA reads it from the store folder). Everything else, the Dockerfile included, comes from
// homeace-studio/, so both channels build the same app from the same sources. The demo app
// (homeace-studio-demo/) works the same way; its config.yaml has no rights in HA (check-demo-config.mjs).

import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";

const CHANNELS = {
  stable: { slug: "homeace_studio", folder: "homeace-studio" },
  preview: { slug: "homeace_studio_preview", folder: "homeace-studio-preview" },
  demo: { slug: "homeace_studio_demo", folder: "homeace-studio-demo" },
};
const PROJECT_ROOT = resolve(import.meta.dirname, "..");
const ADDON_SOURCE = join(PROJECT_ROOT, CHANNELS.stable.folder);
const SOURCE_PARTS = ["frontend", "backend"];
/** Never copied: installed packages, build output, local secrets and caches. */
const SKIPPED_NAMES = new Set([
  "node_modules",
  "dist",
  "coverage",
  ".env",
  ".eslintcache",
  ".vscode",
]);

/** Names the Samba app of HA hides by default (`veto_files`: `icon?`), so they never arrive on the share. */
const HIDDEN_BY_SAMBA = /^icon.$/i;

/** The value after `--name` on the command line; `undefined` when the flag is missing. */
function flagValue(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;

  return process.argv[index + 1] ?? "";
}

const channelName = flagValue("--channel") ?? "stable";
const channel = CHANNELS[channelName];

if (!channel) {
  console.error(
    `Unknown channel "${channelName}", use: ${Object.keys(CHANNELS).join(", ")}`,
  );
  process.exit(1);
}

if (!existsSync(join(PROJECT_ROOT, channel.folder))) {
  console.error(
    `No ${channel.folder}/ on this branch (the demo app's folder exists since 0.16.2)`,
  );
  process.exit(1);
}

const targetParent = flagValue("--to") ?? join(PROJECT_ROOT, "dist-addon");

if (!targetParent) {
  console.error(
    "Missing folder after --to, e.g. --to \\\\homeassistant.local\\addons",
  );
  process.exit(1);
}

const target = join(targetParent, channel.slug);
const keep = (path) => !SKIPPED_NAMES.has(basename(path));

/** Every path below `folder` that the Samba share would swallow. */
function hiddenPaths(folder) {
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => keep(entry.name))
    .flatMap((entry) => {
      const path = join(folder, entry.name);
      if (HIDDEN_BY_SAMBA.test(entry.name)) return [path];

      return entry.isDirectory() ? hiddenPaths(path) : [];
    });
}

const hidden = [
  ADDON_SOURCE,
  ...SOURCE_PARTS.map((part) => join(PROJECT_ROOT, part)),
].flatMap(hiddenPaths);

if (hidden.length > 0) {
  console.error(
    `Samba hides these names, rename them (docs/setup.md):\n${hidden.join("\n")}`,
  );
  process.exit(1);
}

// Start clean, so files deleted in the repo do not linger in the add-on folder.
if (existsSync(target)) {
  rmSync(target, { recursive: true, force: true });
}

cpSync(ADDON_SOURCE, target, { recursive: true });

// The Preview's and the demo's own files replace the normal app's ones of the same name.
if (channel !== CHANNELS.stable) {
  cpSync(join(PROJECT_ROOT, channel.folder), target, { recursive: true });
}

// The demo app has no options in HA, so no names for them either.
if (channel === CHANNELS.demo) {
  rmSync(join(target, "translations"), { recursive: true, force: true });
}

for (const part of SOURCE_PARTS) {
  cpSync(join(PROJECT_ROOT, part), join(target, part), {
    recursive: true,
    filter: keep,
  });
}

// Released versions name a ready-made image; a local app must build from these sources instead.
const configPath = join(target, "config.yaml");
const config = readFileSync(configPath, "utf8");
writeFileSync(configPath, config.replace(/^image:.*\r?\n/m, ""));

// Test builds only: switch the dry run's trace counter-check on in the copied sources. The repo keeps
// it off (a test checks that), so the release workflow can never build it in.
if (process.argv.includes("--dryrun-check")) {
  const switchPath = join(
    target,
    "backend",
    "src",
    "dryrun",
    "dryrun-check.switch.ts",
  );
  const switchSource = readFileSync(switchPath, "utf8");
  const off = "export const DRYRUN_CHECK = false;";
  if (!switchSource.includes(off)) {
    console.error(`${switchPath}: the line "${off}" is missing`);
    process.exit(1);
  }
  writeFileSync(
    switchPath,
    switchSource.replace(off, "export const DRYRUN_CHECK = true;"),
  );
  // The guard test (switch off) belongs to the repo; in this copy the switch is on on purpose.
  rmSync(switchPath.replace(/\.ts$/, ".spec.ts"), { force: true });
  console.log("Trace counter-check of the dry run: ON (test build only)");
}

console.log(`Add-on folder ready: ${target}`);
console.log(
  "In HA: Settings → Apps → App store → ⋮ → Check for updates → Local apps.",
);
