// Tests of scripts/pages-version.mjs, the decision of the tutorial site workflow (pages.yml).
// Run: node --test scripts/pages-version.test.mjs

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { decide, stableVersion, versionOfConfig } from "./pages-version.mjs";

const REPO = "shadowtsw/homeace-studio";
const SHA = "8db5595b15b33a5d536ed1c7d5eb8a596943c24c";

/** A completed run of "Build app images" as GitHub sends it; `change` alters single fields. */
function buildRun(change = {}) {
  return {
    workflow_run: {
      name: "Build app images",
      conclusion: "success",
      event: "push",
      head_branch: "main",
      head_sha: SHA,
      head_repository: { full_name: REPO },
      ...change,
    },
  };
}

/** Look-ups as GitHub would answer: the config of the commit and the release of a version. */
function lookUp({ configVersion = "0.17.0", release = "stable" } = {}) {
  const asked = [];
  return {
    asked,
    config: (repository, sha) => {
      asked.push(`config ${repository} ${sha}`);
      return `name: HomeAce Studio\nversion: "${configVersion}"\nslug: homeace_studio\n`;
    },
    release: (repository, version) => {
      asked.push(`release ${repository} ${version}`);
      if (release === "none") return null;
      return {
        tagName: `v${version}`,
        isDraft: release === "draft",
        isPrerelease: release === "pre-release",
      };
    },
  };
}

const afterBuild = (event, answers) =>
  decide({ eventName: "workflow_run", event, repository: REPO }, lookUp(answers));

describe("after a run of Build app images", () => {
  it("publishes a Stable release, with the version of the run's commit", () => {
    const answers = lookUp();
    const verdict = decide(
      { eventName: "workflow_run", event: buildRun(), repository: REPO },
      answers,
    );
    assert.deepEqual(verdict, { go: true, version: "0.17.0" });
    assert.deepEqual(answers.asked, [`config ${REPO} ${SHA}`, `release ${REPO} 0.17.0`]);
  });

  it("does nothing, quietly, for a version that is no Stable one (a Preview tag)", () => {
    const verdict = afterBuild(buildRun(), { configVersion: "0.17.0-preview.3" });
    assert.equal(verdict.go, false);
    assert.equal(verdict.isError, false);
    assert.match(verdict.reason, /no Stable one from 0\.17\.0 on: 0\.17\.0-preview\.3/);
  });

  it("does nothing for a version before the site existed", () => {
    assert.equal(afterBuild(buildRun(), { configVersion: "0.16.4" }).go, false);
  });

  it("does nothing for a draft, a pre-release or a missing release", () => {
    for (const [release, reason] of [
      ["draft", /draft/],
      ["pre-release", /pre-release/],
      ["none", /no GitHub release v0\.17\.0/],
    ]) {
      const verdict = afterBuild(buildRun(), { release });
      assert.equal(verdict.go, false, release);
      assert.equal(verdict.isError, false, release);
      assert.match(verdict.reason, reason);
    }
  });

  it("asks nothing when the run itself does not count", () => {
    const cases = [
      [{ conclusion: "failure" }, /did not succeed/],
      [{ conclusion: "cancelled" }, /did not succeed/],
      [{ event: "pull_request" }, /not started by a push/],
      [{ event: "workflow_dispatch" }, /not started by a push/],
      [{ head_branch: "release/0.17" }, /did not run on main/],
      [{ head_repository: { full_name: "someone/homeace-studio" } }, /another repository/],
      [{ head_repository: null }, /another repository/],
      [{ name: "Build preview images" }, /not a run of/],
      [{ head_sha: "main" }, /no commit/],
    ];
    for (const [change, reason] of cases) {
      const answers = lookUp();
      const verdict = decide(
        { eventName: "workflow_run", event: buildRun(change), repository: REPO },
        answers,
      );
      assert.equal(verdict.go, false, JSON.stringify(change));
      assert.equal(verdict.isError, false, JSON.stringify(change));
      assert.match(verdict.reason, reason);
      assert.deepEqual(answers.asked, [], JSON.stringify(change));
    }
  });

  it("does nothing for any other event, a release included", () => {
    const verdict = decide({ eventName: "release", event: {}, repository: REPO }, lookUp());
    assert.equal(verdict.go, false);
    assert.equal(verdict.isError, false);
  });
});

describe("by hand", () => {
  const byHand = (input, answers) =>
    decide({ eventName: "workflow_dispatch", event: {}, repository: REPO, input }, lookUp(answers));

  it("publishes the Stable version typed in, with or without a v", () => {
    assert.deepEqual(byHand("0.17.0"), { go: true, version: "0.17.0" });
    assert.deepEqual(byHand(" v0.17.1 "), { go: true, version: "0.17.1" });
  });

  it("fails loudly for a wrong version or one without a Stable release", () => {
    for (const [input, answers] of [
      ["0.17.0-preview.3", {}],
      ["0.16.4", {}],
      ["0.17.0; rm -rf /", {}],
      ["", {}],
      ["0.17.0", { release: "none" }],
      ["0.17.0", { release: "pre-release" }],
    ]) {
      const verdict = byHand(input, answers);
      assert.equal(verdict.go, false, input);
      assert.equal(verdict.isError, true, input);
    }
  });
});

describe("stableVersion", () => {
  it("takes X.Y.Z from 0.17.0 on", () => {
    assert.equal(stableVersion("0.17.0"), "0.17.0");
    assert.equal(stableVersion("0.18.2"), "0.18.2");
    assert.equal(stableVersion("1.0.0"), "1.0.0");
    assert.equal(stableVersion("0.16.9"), null);
    assert.equal(stableVersion("0.17"), null);
    assert.equal(stableVersion("0.17.0.1"), null);
    assert.equal(stableVersion(undefined), null);
  });
});

describe("versionOfConfig", () => {
  it("reads the version quoted, unquoted or with a comment", () => {
    assert.equal(versionOfConfig('name: x\nversion: "0.17.0"\n'), "0.17.0");
    assert.equal(versionOfConfig("version: 0.17.0 # Stable\n"), "0.17.0");
    assert.equal(versionOfConfig("  version: 0.17.0\n"), null);
    assert.equal(versionOfConfig("name: x\n"), null);
  });
});
