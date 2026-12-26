// Decides whether the tutorial site workflow (.github/workflows/pages.yml) films and publishes, and
// which version. Its first job runs this with contents: read only.
//
//   node scripts/pages-version.mjs     (in GitHub Actions; writes publish= and version= to GITHUB_OUTPUT)
//
// Two ways in:
// - workflow_run of "Build app images" (the name is the key in pages.yml): only a successful run of a
//   push to main of this very repository goes on; any other run was no release and ends quietly with
//   "nothing to do". Such a run is a release: it starts only when homeace-studio/config.yaml changes,
//   scripts/release-plan.mjs lets it succeed on main only for a Stable version whose images exist, and
//   its publish job creates the GitHub release (or keeps it, for a version that stays the same). The
//   version comes from config.yaml of the run's commit. Before 0.17.0 there is no site: quiet. From
//   0.17.0 on its release must exist, neither a draft nor a pre-release, or the run is red: a green run
//   means a published site (Session 83 review, finding 1).
// - workflow_dispatch (the way out by hand): the version typed in; a wrong one is an error, since a
//   person is waiting for the site.
// Both: a Stable version X.Y.Z from 0.17.0 on (the site starts with 0.17.0, owner 2026-12-15).

import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const UPSTREAM_WORKFLOW = "Build app images";
const FIRST = [0, 17, 0];
const SHA = /^[0-9a-f]{40}$/;
const REPOSITORY = /^[\w.-]+\/[\w.-]+$/;

/** A Stable version X.Y.Z without a leading "v"; anything else is null. */
function plainVersion(text) {
  const version = String(text ?? "")
    .trim()
    .replace(/^v/, "");
  return /^\d+\.\d+\.\d+$/.test(version) ? version : null;
}

/** Whether a version X.Y.Z has a site: 0.17.0 or later. */
function hasSite(version) {
  const parts = version.split(".").map(Number);
  const index = parts.findIndex((part, i) => part !== FIRST[i]);
  return index === -1 || parts[index] > FIRST[index];
}

/** A Stable version from 0.17.0 on, without a leading "v"; anything else is null. */
export function stableVersion(text) {
  const version = plainVersion(text);
  return version && hasSite(version) ? version : null;
}

/** The `version:` of an add-on config.yaml, quoted or not; null when there is none. */
export function versionOfConfig(text) {
  const match = /^version:\s*["']?([^"'\s#]+)["']?\s*(#.*)?$/m.exec(String(text ?? ""));
  return match ? match[1] : null;
}

/**
 * Whether this run may go on, before anything is fetched: `{ go: true, version }` for a run by hand,
 * `{ go: true, headSha }` for a workflow_run, else `{ go: false, reason, isError }`.
 */
export function checkRun({ eventName, event, repository, input }) {
  if (eventName === "workflow_dispatch") {
    const version = stableVersion(input);
    if (!version) {
      return {
        go: false,
        isError: true,
        reason: `Not a Stable version from 0.17.0 on: "${input}"`,
      };
    }
    return { go: true, version };
  }
  if (eventName !== "workflow_run") {
    return { go: false, isError: false, reason: `Not started by hand or by a build: ${eventName}` };
  }
  const run = event?.workflow_run ?? {};
  const checks = [
    [run.name === UPSTREAM_WORKFLOW, `not a run of "${UPSTREAM_WORKFLOW}": ${run.name}`],
    [run.conclusion === "success", `the build did not succeed: ${run.conclusion}`],
    [run.event === "push", `the build was not started by a push: ${run.event}`],
    [run.head_branch === "main", `the build did not run on main: ${run.head_branch}`],
    [
      REPOSITORY.test(repository ?? "") && run.head_repository?.full_name === repository,
      `the build ran for another repository: ${run.head_repository?.full_name}`,
    ],
    [SHA.test(run.head_sha ?? ""), `no commit in the event: ${run.head_sha}`],
  ];
  const failed = checks.find(([isOk]) => !isOk);
  if (failed) return { go: false, isError: false, reason: failed[1] };
  return { go: true, headSha: run.head_sha };
}

/**
 * The verdict on the GitHub release of a version: `release` is what `gh release view --json
 * tagName,isDraft,isPrerelease` answered, or null when there is none.
 */
export function checkRelease(version, release) {
  if (!release) return { go: false, reason: `no GitHub release v${version}` };
  if (release.tagName !== `v${version}`) {
    return { go: false, reason: `the release is ${release.tagName}, not v${version}` };
  }
  if (release.isDraft) return { go: false, reason: `v${version} is a draft` };
  if (release.isPrerelease) return { go: false, reason: `v${version} is a pre-release` };
  return { go: true };
}

/** `gh` with the job's token; a missing release is null, any other failure an error. */
function ghRelease(repository, version) {
  try {
    const json = execFileSync(
      "gh",
      [
        "release",
        "view",
        `v${version}`,
        "--repo",
        repository,
        "--json",
        "tagName,isDraft,isPrerelease",
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    return JSON.parse(json);
  } catch (error) {
    if (/release not found/i.test(String(error.stderr ?? ""))) return null;
    throw new Error(`gh release view v${version}: ${String(error.stderr ?? error.message).trim()}`);
  }
}

function ghConfig(repository, sha) {
  return execFileSync(
    "gh",
    [
      "api",
      "-H",
      "Accept: application/vnd.github.raw+json",
      `repos/${repository}/contents/homeace-studio/config.yaml?ref=${sha}`,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
}

/** The whole decision with its two look-ups; `lookUp` is replaced in tests. */
export function decide({ eventName, event, repository, input }, lookUp) {
  const run = checkRun({ eventName, event, repository, input });
  if (!run.go) return run;
  let version = run.version;
  if (!version) {
    // From here on it was a release (see the top): only a version before the site ends quietly.
    const configVersion = versionOfConfig(lookUp.config(repository, run.headSha));
    version = plainVersion(configVersion);
    if (!version) {
      return {
        go: false,
        isError: true,
        reason: `the build succeeded on main, but the app's version is no Stable one: ${configVersion}`,
      };
    }
    if (!hasSite(version)) {
      return { go: false, isError: false, reason: `the site starts with 0.17.0, not ${version}` };
    }
  }
  const release = checkRelease(version, lookUp.release(repository, version));
  if (!release.go) return { ...release, isError: true };
  return { go: true, version };
}

function main() {
  const { GITHUB_EVENT_NAME, GITHUB_EVENT_PATH, GITHUB_REPOSITORY, GITHUB_OUTPUT } = process.env;
  const event = GITHUB_EVENT_PATH ? JSON.parse(readFileSync(GITHUB_EVENT_PATH, "utf8")) : {};
  const verdict = decide(
    {
      eventName: GITHUB_EVENT_NAME,
      event,
      repository: GITHUB_REPOSITORY,
      input: process.env.INPUT_VERSION,
    },
    { config: ghConfig, release: ghRelease },
  );
  const output = verdict.go ? `publish=true\nversion=${verdict.version}\n` : "publish=false\n";
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, output);
  if (verdict.go) {
    console.log(`Filming and publishing the tutorial site for ${verdict.version}.`);
  } else if (verdict.isError) {
    console.log(`::error::${verdict.reason}. Nothing was published (docs/setup.md → Releases).`);
    process.exitCode = 1;
  } else {
    console.log(`::notice::Nothing to do: ${verdict.reason}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
