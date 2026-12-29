// Tests of scripts/container-image.mjs: which tags the image for people's own containers gets, and that it is put
// together from the two app images. Run: node --test scripts/container-image.test.mjs

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { containerTags, createArgs, digestOf, versionIn } from "./container-image.mjs";

describe("containerTags", () => {
  it("gives a Stable version its number, its line and latest", () => {
    const tags = containerTags({ channel: "stable", version: "0.18.1", newest: "0.18.1" });
    assert.deepEqual(tags, ["0.18.1", "0.18", "latest"]);
  });

  it("gives a Preview version its number only, never latest", () => {
    const version = "0.18.0-preview.2";
    assert.deepEqual(containerTags({ channel: "preview", version, newest: version }), [version]);
  });

  it("gives versions before the login no name at all", () => {
    for (const version of ["0.17.3", "0.17.99", "0.9.0"]) {
      assert.deepEqual(containerTags({ channel: "stable", version, newest: version }), []);
    }
    const preview = "0.17.4-preview.1";
    assert.deepEqual(containerTags({ channel: "preview", version: preview, newest: preview }), []);
  });

  it("goes on after 0.18, also with 1.0", () => {
    assert.deepEqual(containerTags({ channel: "stable", version: "1.0.0", newest: "1.0.0" }), [
      "1.0.0",
      "1.0",
      "latest",
    ]);
  });

  it("never moves latest or the line back when an old run is started again", () => {
    const tags = containerTags({ channel: "stable", version: "0.18.0", newest: "0.18.1" });
    assert.deepEqual(tags, ["0.18.0"]);
  });

  it("refuses a Preview version for Stable and the other way round", () => {
    const preview = "0.18.0-preview.1";
    assert.throws(() => containerTags({ channel: "stable", version: preview, newest: preview }));
    assert.throws(() => containerTags({ channel: "preview", version: "0.18.0", newest: "0.18.0" }));
  });
});

describe("versionIn", () => {
  it("reads the version line of a config.yaml", () => {
    assert.equal(versionIn('name: HomeAce Studio\nversion: "0.18.1"\nslug: x\n'), "0.18.1");
  });

  it("stops when it cannot read it, so latest never stays behind without a word", () => {
    for (const config of ["", "version: 0.18.1\n", 'version: ""\n', 'min_version: "0.18.1"\n']) {
      assert.throws(() => versionIn(config), /no line version/);
    }
  });
});

describe("createArgs", () => {
  const args = (channel, version, tags) =>
    createArgs({
      channel,
      version,
      tags,
      owner: "someone",
      registry: "ghcr.io",
      source: "https://github.com/someone/homeace-studio",
    });

  it("takes both architectures of exactly this version", () => {
    const list = args("stable", "0.18.0", ["0.18.0", "latest"]);
    assert.deepEqual(list.slice(-2), [
      "ghcr.io/someone/homeace-studio-amd64:0.18.0",
      "ghcr.io/someone/homeace-studio-aarch64:0.18.0",
    ]);
    assert.deepEqual(
      list.filter((_, index) => list[index - 1] === "--tag"),
      ["ghcr.io/someone/homeace-studio:0.18.0", "ghcr.io/someone/homeace-studio:latest"],
    );
  });

  it("keeps the Preview under its own name", () => {
    const list = args("preview", "0.18.0-preview.1", ["0.18.0-preview.1"]);
    const images = list.filter((part) => part.startsWith("ghcr.io/"));
    assert.ok(images.length === 3);
    assert.ok(images.every((image) => image.startsWith("ghcr.io/someone/homeace-studio-preview")));
  });
});

describe("digestOf", () => {
  const digest = `sha256:${"a".repeat(64)}`;

  it("reads the descriptor imagetools writes", () => {
    const metadata = { "containerimage.descriptor": { digest, size: 856 }, "image.name": "ghcr.io/o/n" };
    assert.equal(digestOf(metadata), digest);
  });

  it("stops when there is none, so nothing is attested by mistake", () => {
    assert.throws(() => digestOf({}), /no digest/);
    assert.throws(() => digestOf({ "containerimage.descriptor": { digest: "latest" } }), /no digest/);
  });
});
