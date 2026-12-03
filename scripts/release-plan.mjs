// Decides what an image workflow does, from the version in config.yaml, the branch it runs on and the images
// that are published already (docs/setup.md → Releases):
// - Images are built only on the release branch of their own line: 0.15.7 and 0.15.7-preview.1 on
//   release/0.15, 0.16.0-preview.3 on release/0.16. A version of another line is not built there.
// - main never builds. It publishes what a release branch built, when both images of the version exist, come
//   from the same commit and main contains that commit: "latest", the tag v<version> at that commit and, for
//   the normal app, the GitHub release.
// - A published version is never built again: when an image of the version exists from another commit, the
//   workflow stops.
//
// Usage (from the project root, in a workflow): node scripts/release-plan.mjs --channel stable|preview
// Reads GITHUB_REF, GITHUB_SHA and GITHUB_REPOSITORY_OWNER, asks ghcr.io for both images of the version and
// writes action (build | skip | publish), version and revision to GITHUB_OUTPUT. Exit 1 when the workflow has
// to stop. Run it outside a workflow with --ref, --sha and --owner to see what it would decide.

import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const PROJECT_ROOT = resolve(import.meta.dirname, "..");
const ARCHES = ["amd64", "aarch64"];
const VERSION_LINE = /^version: *"([^"]+)"/m;
const REVISION_LABEL = "org.opencontainers.image.revision";

/** Folder, image name and the form of the version, per app. */
const CHANNELS = {
  stable: { folder: "homeace-studio", image: "homeace-studio", version: /^(\d+)\.(\d+)\.\d+$/ },
  preview: {
    folder: "homeace-studio-preview",
    image: "homeace-studio-preview",
    version: /^(\d+)\.(\d+)\.\d+-preview\.\d+$/,
  },
};

const RELEASE_BRANCH = /^refs\/heads\/release\/(.+)$/;

/**
 * The line of a version: "0.15" for 0.15.7 and for 0.15.7-preview.1.
 * @returns {{ line: string } | { problem: string }}
 */
export function lineOf({ channel, version }) {
  const match = CHANNELS[channel].version.exec(version);
  if (!match) return { problem: `"${version}" is no ${channel} version` };
  return { line: `${match[1]}.${match[2]}` };
}

/**
 * What to do with the version on this branch.
 * @param {object} input
 * @param {"stable" | "preview"} input.channel
 * @param {string} input.version from config.yaml
 * @param {string} input.ref the branch the workflow runs on, e.g. refs/heads/release/0.15
 * @param {string} input.sha the commit the workflow runs on
 * @param {Record<string, { state: "missing" } | { state: "found", revision: string } | { state: "error", message: string }>} input.images
 *   the published image of the version, per architecture
 * @param {(revision: string) => boolean} input.contains whether the commit the workflow runs on contains a commit
 * @returns {{ action: "build" | "skip" | "publish" | "fail", reason: string, revision?: string }}
 */
export function decide({ channel, version, ref, sha, images, contains }) {
  const parsed = lineOf({ channel, version });
  if ("problem" in parsed) return { action: "fail", reason: parsed.problem };
  const { line } = parsed;

  const states = ARCHES.map((arch) => ({ arch, ...images[arch] }));
  const broken = states.find((image) => image.state === "error");
  if (broken) {
    return { action: "fail", reason: `the ${broken.arch} image ${version} could not be read: ${broken.message}` };
  }

  const branch = RELEASE_BRANCH.exec(ref)?.[1];
  if (branch !== undefined) {
    if (branch !== line) {
      return {
        action: "skip",
        reason: `${version} belongs to release/${line}; nothing is built on release/${branch}`,
      };
    }
    const other = states.find((image) => image.state === "found" && image.revision !== sha);
    if (other) {
      return {
        action: "fail",
        reason:
          `the ${other.arch} image ${version} is published already from ${other.revision || "an unknown commit"}. ` +
          "A published version is never built again: raise the version",
      };
    }
    if (states.every((image) => image.state === "found")) {
      return { action: "skip", reason: `both images ${version} are built from ${sha} already` };
    }
    return { action: "build", reason: `${version} is built on release/${line} from ${sha}` };
  }

  if (ref === "refs/heads/main") {
    const missing = states.find((image) => image.state === "missing");
    if (missing) {
      return {
        action: "fail",
        reason:
          `main never builds, and the ${missing.arch} image ${version} is missing. ` +
          `Push the release commit to release/${line} first and check its images`,
      };
    }
    const revisions = [...new Set(states.map((image) => image.revision))];
    if (revisions.length > 1 || !revisions[0]) {
      return {
        action: "fail",
        reason: `the images ${version} do not come from one known commit (${revisions.join(", ") || "no label"})`,
      };
    }
    const [revision] = revisions;
    if (!contains(revision)) {
      return {
        action: "fail",
        reason: `main does not contain ${revision}, the commit the images ${version} were built from`,
      };
    }
    return { action: "publish", reason: `${version} is published from ${revision}`, revision };
  }

  return {
    action: "skip",
    reason: `images are built only on release/${line} and published only on main, not on ${ref}`,
  };
}

/** The published image, read from the registry without logging in (the packages are public). */
function publishedImage(image) {
  const result = spawnSync(
    "docker",
    ["buildx", "imagetools", "inspect", image, "--format", "{{ json .Image }}"],
    { encoding: "utf8" },
  );
  if (result.status === 0) {
    const labels = JSON.parse(result.stdout)?.config?.Labels ?? {};
    return { state: "found", revision: labels[REVISION_LABEL] ?? "" };
  }
  const message = `${result.stderr ?? ""}${result.error?.message ?? ""}`.trim();
  if (/not found|manifest unknown/i.test(message)) return { state: "missing" };
  return { state: "error", message: message || `docker exited with ${result.status}` };
}

/** Whether `sha` contains `revision` (needs the whole history: actions/checkout with fetch-depth 0). */
function gitContains(sha, revision) {
  const result = spawnSync("git", ["merge-base", "--is-ancestor", revision, sha], { cwd: PROJECT_ROOT });
  if (result.status === 0) return true;
  if (result.status === 1) return false;
  throw new Error(`git merge-base failed for ${revision}: ${result.stderr}`);
}

function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  if (fallback) return fallback;
  console.error(`missing --${name}`);
  process.exit(1);
}

function main() {
  const channel = option("channel");
  if (!(channel in CHANNELS)) {
    console.error(`--channel must be ${Object.keys(CHANNELS).join(" or ")}`);
    process.exit(1);
  }
  const ref = option("ref", process.env.GITHUB_REF);
  const sha = option("sha", process.env.GITHUB_SHA);
  const owner = option("owner", process.env.GITHUB_REPOSITORY_OWNER);

  const { folder, image } = CHANNELS[channel];
  const config = readFileSync(join(PROJECT_ROOT, folder, "config.yaml"), "utf8");
  const version = VERSION_LINE.exec(config)?.[1] ?? "";

  const images = Object.fromEntries(
    ARCHES.map((arch) => [arch, publishedImage(`ghcr.io/${owner}/${image}-${arch}:${version}`)]),
  );
  const result = decide({ channel, version, ref, sha, images, contains: (revision) => gitContains(sha, revision) });

  for (const arch of ARCHES) {
    const found = images[arch];
    console.log(`${image}-${arch}:${version}: ${found.state}${found.revision ? ` (${found.revision})` : ""}`);
  }
  console.log(`${result.action}: ${result.reason}`);

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `action=${result.action}\nversion=${version}\nrevision=${result.revision ?? ""}\n`,
    );
  }
  if (result.action === "fail") process.exit(1);
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) main();
