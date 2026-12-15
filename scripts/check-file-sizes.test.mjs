// Tests of scripts/check-file-sizes.mjs, the size guard of the source files.
// Run: node --test scripts/check-file-sizes.test.mjs
//
// They build a small project folder in the temp directory, so each rule is tested apart from the real
// sources; the real folder is checked too, as it stands.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, it } from "node:test";

import { compare, exemptionOf, LIMITS, measure } from "./check-file-sizes.mjs";

const lines = (count) => "x\n".repeat(count);
const folders = [];

/** A project folder with the given files (path → text). */
function project(files) {
  const root = mkdtempSync(join(tmpdir(), "file-sizes-"));
  folders.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

describe("measure", () => {
  it("counts a .vue file up to the first <style and the style block for itself", () => {
    const root = project({
      "frontend/src/A.vue": `<template>\n</template>\n<script setup lang="ts">\n</script>\n<style scoped>\n.a {}\n.b {}\n</style>\n`,
    });
    assert.deepEqual(measure(root), { "frontend/src/A.vue": 4, "frontend/src/A.vue#style": 4 });
  });

  it("counts a whole .ts file and a .vue file without style", () => {
    const root = project({
      "backend/src/a.ts": lines(7),
      "frontend/src/B.vue": lines(3),
      "core/x/y.ts": lines(2),
    });
    assert.deepEqual(measure(root), {
      "backend/src/a.ts": 7,
      "core/x/y.ts": 2,
      "frontend/src/B.vue": 3,
    });
  });

  it("skips tests, copies of core/, locales, demo data and constant tables", () => {
    const root = project({
      "frontend/src/__tests__/a.ts": lines(900),
      "backend/src/a.spec.ts": lines(900),
      "frontend/src/core/a.ts": lines(900),
      "backend/src/core/a.ts": lines(900),
      "frontend/src/locales/de.ts": lines(900),
      "backend/src/demo/demo-home.ts": lines(900),
      "frontend/src/constants/whatsNew.ts": lines(900),
      "backend/src/real.ts": lines(5),
    });
    assert.deepEqual(measure(root), { "backend/src/real.ts": 5 });
  });

  it("names a reason for every exemption", () => {
    assert.equal(exemptionOf("frontend/src/locales/de.ts").reason, "locales");
    assert.equal(exemptionOf("frontend/src/stores/x.ts"), undefined);
  });
});

describe("compare", () => {
  const over = LIMITS.ts + 50;

  it("passes a file under the limit that is not listed", () => {
    const result = compare({ "backend/src/a.ts": LIMITS.ts }, {});
    assert.deepEqual(result.errors, []);
  });

  it("fails a new file over the limit", () => {
    const result = compare({ "backend/src/a.ts": over }, {});
    assert.equal(result.errors.length, 1);
    assert.match(result.errors[0], /new file over the limit: split it: backend\/src\/a\.ts/);
  });

  it("fails a listed file that grew and names old and new size", () => {
    const result = compare({ "backend/src/a.ts": over + 1 }, { "backend/src/a.ts": over });
    assert.equal(result.errors.length, 1);
    assert.match(result.errors[0], new RegExp(`was ${over}, now ${over + 1}`));
    assert.equal(result.lowered["backend/src/a.ts"], over);
  });

  it("only notes a listed file that shrank, and --update lowers its entry", () => {
    const result = compare({ "backend/src/a.ts": over - 10 }, { "backend/src/a.ts": over });
    assert.deepEqual(result.errors, []);
    assert.equal(result.notes.length, 1);
    assert.equal(result.lowered["backend/src/a.ts"], over - 10);
  });

  it("keeps a listed file of the same size as it is", () => {
    const result = compare({ "backend/src/a.ts": over }, { "backend/src/a.ts": over });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.notes, []);
    assert.equal(result.lowered["backend/src/a.ts"], over);
  });

  it("asks to remove the entry of a file that fell under the limit or is gone", () => {
    const result = compare({ "backend/src/a.ts": LIMITS.ts }, { "backend/src/a.ts": over, "backend/src/b.ts": over });
    assert.deepEqual(result.errors, []);
    assert.equal(result.notes.length, 2);
    assert.deepEqual(result.lowered, {});
  });

  it("never raises an entry and never adds one", () => {
    const result = compare(
      { "backend/src/a.ts": over + 100, "backend/src/new.ts": over },
      { "backend/src/a.ts": over },
    );
    assert.equal(result.lowered["backend/src/a.ts"], over);
    assert.equal("backend/src/new.ts" in result.lowered, false);
  });

  it("uses the right limit per kind, style blocks included", () => {
    const result = compare(
      { "frontend/src/A.vue": LIMITS.vue + 1, "frontend/src/A.vue#style": LIMITS.style + 1, "frontend/src/B.vue": LIMITS.vue },
      {},
    );
    assert.equal(result.errors.length, 2);
  });
});

describe("the real project", () => {
  it("passes against its list", async () => {
    const { readFileSync } = await import("node:fs");
    const root = resolve(import.meta.dirname, "..");
    const baseline = JSON.parse(readFileSync(join(root, "scripts", "file-sizes-baseline.json"), "utf8")).files;
    assert.deepEqual(compare(measure(root), baseline).errors, []);
  });
});
