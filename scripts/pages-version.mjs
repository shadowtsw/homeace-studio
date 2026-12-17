// Decides whether the tutorial site workflow (.github/workflows/pages.yml) films and publishes, and
// which version. Its first job runs this with contents: read only.
//
//   node scripts/pages-version.mjs     (in GitHub Actions; writes publish= and version= to GITHUB_OUTPUT)
//
// Two ways in:
// - workflow_run of "Build app images" (the name is the key in pages.yml): only a successful run of a
//   push to main of this very repository. A successful run there need not have published anything
//   (its publish job is skipped when there is nothing to do), so the version comes from
//   homeace-studio/config.yaml of the run's commit, and its GitHub release must exist, as neither a
//   draft nor a pre-release. Anything else ends quietly with "nothing to do".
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

/** A Stable version from 0.17.0 on, without a leading "v"; anything else is null. */
export function stableVersion(text) {
  const version = String(text ?? "")
    .trim()
    .replace(/^v/, "");
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) return null;
  const parts = match.slice(1).map(Number);
  const index = parts.findIndex((part, i) => part !== FIRST[i]);
  return index === -1 || parts[index] > FIRST[index] ? version : null;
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
    const configVersion = versionOfConfig(lookUp.config(repository, run.headSha));
    version = stableVersion(configVersion);
    if (!version) {
      return {
        go: false,
        isError: false,
        reason: `the app's version is no Stable one from 0.17.0 on: ${configVersion}`,
      };
    }
  }
  const release = checkRelease(version, lookUp.release(repository, version));
  if (!release.go) return { ...release, isError: eventName === "workflow_dispatch" };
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
    console.log(`::error::${verdict.reason}`);
    process.exitCode = 1;
  } else {
    console.log(`::notice::Nothing to do: ${verdict.reason}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
