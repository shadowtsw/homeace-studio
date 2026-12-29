// Puts the two published app images of a version (amd64, aarch64) under one name for people who run HomeAce in
// their own container (docs/setup.md → Releases, "Container image"): ghcr.io/<owner>/homeace-studio for Stable,
// ghcr.io/<owner>/homeace-studio-preview for the Preview. Nothing is built: Docker picks the image of the
// computer's architecture, and what the images carry (their build provenance) comes along.
//
// Tags: a Stable version gets its full number, its line and "latest" (0.18.1, 0.18, latest); a Preview version
// only its full number (0.18.0-preview.1), never "latest". A run started again for a version that main has left
// behind writes the full number only, so "latest" never goes back.
// Versions before 0.18.0 have no login of their own, so they get no such name.
//
// Usage (from the project root, in a workflow): node scripts/container-image.mjs --channel stable|preview
//   --version 0.18.0 [--newest 0.18.0] [--owner …] [--registry ghcr.io] [--dry-run]
// --newest is the version main shows now; without it the script asks origin/main. Writes image and digest to
// GITHUB_OUTPUT (both empty when the version gets no name). --dry-run shows the result and pushes nothing.

import { spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { lineOf } from "./release-plan.mjs";

const PROJECT_ROOT = resolve(import.meta.dirname, "..");
const ARCHES = ["amd64", "aarch64"];
const NAMES = { stable: "homeace-studio", preview: "homeace-studio-preview" };
const VERSION_LINE = /^version: *"([^"]+)"/m;
const DIGEST = /^sha256:[0-9a-f]{64}$/;
/** The first line whose image asks for a login in a container of its own. */
const FIRST_LINE = [0, 18];

const DESCRIPTIONS = {
  stable: "A clearer UI for Home Assistant automations, scripts, scenes and helpers",
  preview: "HomeAce Studio Preview: the next release before it is announced",
};

/**
 * The tags of a version under the common name; none for a version without a login of its own.
 * @param {object} input
 * @param {"stable" | "preview"} input.channel
 * @param {string} input.version the version to publish
 * @param {string} input.newest the version main shows now
 * @returns {string[]}
 */
export function containerTags({ channel, version, newest }) {
  const parsed = lineOf({ channel, version });
  if ("problem" in parsed) throw new Error(parsed.problem);

  const [major, minor] = parsed.line.split(".").map(Number);
  const hasLogin = major > FIRST_LINE[0] || (major === FIRST_LINE[0] && minor >= FIRST_LINE[1]);
  if (!hasLogin) return [];
  if (channel === "preview" || version !== newest) return [version];

  return [version, parsed.line, "latest"];
}

/** The arguments of `docker` that write the common entry from the images of both architectures. */
export function createArgs({ channel, version, tags, owner, registry, source, extra = [] }) {
  const name = `${registry}/${owner}/${NAMES[channel]}`;
  const notes = {
    "org.opencontainers.image.source": source,
    "org.opencontainers.image.version": version,
    "org.opencontainers.image.description": DESCRIPTIONS[channel],
    "org.opencontainers.image.licenses": "MIT",
  };

  return [
    ...["buildx", "imagetools", "create", ...extra],
    ...tags.flatMap((tag) => ["--tag", `${name}:${tag}`]),
    ...Object.entries(notes).flatMap(([key, value]) => ["--annotation", `index:${key}=${value}`]),
    ...ARCHES.map((arch) => `${name}-${arch}:${version}`),
  ];
}

/**
 * The digest of the new entry in what `imagetools create --metadata-file` wrote: unlike `buildx build` it puts it
 * into a descriptor.
 */
export function digestOf(metadata) {
  const digest = metadata["containerimage.descriptor"]?.digest ?? "";
  if (!DIGEST.test(digest)) throw new Error("docker wrote no digest for the container image");
  return digest;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: PROJECT_ROOT, encoding: "utf8", ...options });
  if (result.status !== 0) {
    throw new Error(`${command} ${args[0]} failed: ${result.stderr || result.error?.message || ""}`);
  }
  return result.stdout ?? "";
}

/** The version in a config.yaml. Without one "latest" would silently stay where it is, so that is an error. */
export function versionIn(config) {
  const version = VERSION_LINE.exec(config)?.[1];
  if (!version) throw new Error('config.yaml on main has no line version: "…"');
  return version;
}

/** The version origin/main shows now for this channel. */
function newestOnMain(channel) {
  // Never with --depth: run in a full clone that would cut its history off
  run("git", ["fetch", "--quiet", "origin", "main"]);
  const config = run("git", ["show", `FETCH_HEAD:${NAMES[channel]}/config.yaml`]);
  return versionIn(config);
}

function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  if (fallback) return fallback;
  console.error(`missing --${name}`);
  process.exit(1);
}

function setOutput({ image, digest }) {
  if (!process.env.GITHUB_OUTPUT) return;
  appendFileSync(process.env.GITHUB_OUTPUT, `image=${image}\ndigest=${digest}\n`);
}

function main() {
  const channel = option("channel");
  if (!(channel in NAMES)) {
    console.error(`--channel must be ${Object.keys(NAMES).join(" or ")}`);
    process.exit(1);
  }
  const version = option("version");
  const owner = option("owner", process.env.GITHUB_REPOSITORY_OWNER);
  const registry = option("registry", "ghcr.io");
  const hasNewest = process.argv.includes("--newest");
  const newest = hasNewest ? option("newest") : newestOnMain(channel);
  const isDryRun = process.argv.includes("--dry-run");

  const tags = containerTags({ channel, version, newest });
  if (tags.length === 0) {
    console.log(`${version} has no login of its own: no container image.`);
    setOutput({ image: "", digest: "" });
    return;
  }

  const source = `https://github.com/${owner}/homeace-studio`;
  const image = `${registry}/${owner}/${NAMES[channel]}`;
  const common = { channel, version, tags, owner, registry, source };
  if (isDryRun) {
    console.log(run("docker", createArgs({ ...common, extra: ["--dry-run"] })));
    console.log(`Would write ${image} with ${tags.join(", ")}; nothing was pushed.`);
    return;
  }

  const folder = mkdtempSync(join(tmpdir(), "homeace-image-"));
  try {
    const file = join(folder, "result.json");
    run("docker", createArgs({ ...common, extra: ["--metadata-file", file] }), { stdio: "inherit" });
    const digest = digestOf(JSON.parse(readFileSync(file, "utf8")));
    console.log(`${image}: ${tags.join(", ")} → ${digest}`);
    setOutput({ image, digest });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) main();
