// Tests of scripts/release-plan.mjs: which branch builds which image, that main never builds, and that a
// published version is never built again. Run: node --test scripts/release-plan.test.mjs

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decide, lineOf } from "./release-plan.mjs";

const SHA = "a".repeat(40);
const OTHER = "b".repeat(40);
const missing = { state: "missing" };
const builtFrom = (revision) => ({ state: "found", revision });
const both = (image) => ({ amd64: image, aarch64: image });

/** decide() with a stable 0.15.7 on release/0.15 unless the case says otherwise. */
function run(overrides) {
  return decide({
    channel: "stable",
    version: "0.15.7",
    ref: "refs/heads/release/0.15",
    sha: SHA,
    images: both(missing),
    contains: () => true,
    ...overrides,
  });
}

describe("lineOf", () => {
  it("takes major and minor of a normal version", () => {
    assert.deepEqual(lineOf({ channel: "stable", version: "0.15.7" }), { line: "0.15" });
  });

  it("takes major and minor of a Preview version", () => {
    assert.deepEqual(lineOf({ channel: "preview", version: "0.16.0-preview.3" }), { line: "0.16" });
  });

  it("refuses a Preview version for the normal app and the other way round", () => {
    assert.ok("problem" in lineOf({ channel: "stable", version: "0.16.0-preview.1" }));
    assert.ok("problem" in lineOf({ channel: "preview", version: "0.16.0" }));
  });
});

describe("on the release branch of its line", () => {
  it("builds a new version", () => {
    assert.equal(run({}).action, "build");
  });

  it("builds a Preview version on the branch of its line", () => {
    const result = run({ channel: "preview", version: "0.16.0-preview.3", ref: "refs/heads/release/0.16" });
    assert.equal(result.action, "build");
  });

  it("builds a Preview version of the same line as the normal app, while both are the same", () => {
    assert.equal(run({ channel: "preview", version: "0.15.7-preview.1" }).action, "build");
  });

  it("skips when both images are built from this commit already", () => {
    assert.equal(run({ images: both(builtFrom(SHA)) }).action, "skip");
  });

  it("builds the missing architecture of this commit", () => {
    assert.equal(run({ images: { amd64: builtFrom(SHA), aarch64: missing } }).action, "build");
  });

  it("never builds a version again that is published from another commit", () => {
    const result = run({ images: { amd64: missing, aarch64: builtFrom(OTHER) } });
    assert.equal(result.action, "fail");
    assert.match(result.reason, /never built again/);
  });

  it("treats an image without the commit label as published from another commit", () => {
    assert.equal(run({ images: both(builtFrom("")) }).action, "fail");
  });
});

describe("on another release branch", () => {
  it("does not build a normal version of the older line on the newer branch", () => {
    const result = run({ version: "0.15.8", ref: "refs/heads/release/0.16" });
    assert.equal(result.action, "skip");
    assert.match(result.reason, /belongs to release\/0\.15/);
  });

  it("does not build on a branch named after a whole version, as before 2026-12-03", () => {
    assert.equal(run({ version: "0.15.6", ref: "refs/heads/release/0.15.6" }).action, "skip");
  });
});

describe("on main", () => {
  const onMain = (overrides) => run({ ref: "refs/heads/main", images: both(builtFrom(OTHER)), ...overrides });

  it("publishes images built on the release branch, at their commit", () => {
    assert.deepEqual(
      { ...onMain({}), reason: undefined },
      { action: "publish", reason: undefined, revision: OTHER },
    );
  });

  it("never builds: a missing image stops the workflow", () => {
    const result = onMain({ images: { amd64: builtFrom(OTHER), aarch64: missing } });
    assert.equal(result.action, "fail");
    assert.match(result.reason, /main never builds/);
  });

  it("stops when the images come from different commits", () => {
    assert.equal(onMain({ images: { amd64: builtFrom(OTHER), aarch64: builtFrom(SHA) } }).action, "fail");
  });

  it("stops when the images carry no commit label", () => {
    assert.equal(onMain({ images: both(builtFrom("")) }).action, "fail");
  });

  it("stops when main does not contain the commit the images were built from", () => {
    const result = onMain({ contains: () => false });
    assert.equal(result.action, "fail");
    assert.match(result.reason, /does not contain/);
  });
});

describe("elsewhere", () => {
  it("builds nothing on next or a feature branch, also when started by hand", () => {
    assert.equal(run({ ref: "refs/heads/next" }).action, "skip");
    assert.equal(run({ ref: "refs/heads/feat/zeitplaner" }).action, "skip");
  });

  it("stops when an image could not be read, instead of building over it", () => {
    const result = run({ images: { amd64: missing, aarch64: { state: "error", message: "unauthorized" } } });
    assert.equal(result.action, "fail");
    assert.match(result.reason, /could not be read/);
  });

  it("stops on a version in the wrong form", () => {
    assert.equal(run({ version: "0.15.7-preview.1" }).action, "fail");
  });
});
