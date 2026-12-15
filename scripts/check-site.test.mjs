// Tests of scripts/check-site.mjs, the two checks of the tutorial site.
// Run: node --test scripts/check-site.test.mjs

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkSite, clipsInScript, clipsOnPage, italicsOf } from "./check-site.mjs";

describe("clipsOnPage", () => {
  it("finds every clip by its name, whatever comes before it", () => {
    const page = '<Clip name="a-light" />\ntext\n<Clip label="x" name="b-dark" />';
    assert.deepEqual(clipsOnPage(page), ["a-light", "b-dark"]);
  });
});

describe("clipsInScript", () => {
  it("reads only the names of the CLIPS list", () => {
    const source = [
      'const OTHER = [{\n    name: "not-a-clip",\n}];',
      "const CLIPS = [",
      "  {",
      '    name: "one",',
      '    view: { name: "nested" },',
      "  },",
      "  {",
      '    name: "two",',
      "  },",
      "];",
      'const LATER = [{\n    name: "after",\n}];',
    ].join("\n");
    assert.deepEqual(clipsInScript(source), ["one", "two"]);
  });
});

describe("italicsOf", () => {
  it("takes italics, also across a line break, but not bold", () => {
    const page = "Click *Save to HA* and **Next:** then *Make it\nan ingredient*.";
    assert.deepEqual(italicsOf(page), ["Save to HA", "Make it an ingredient"]);
  });

  it("leaves out code, HTML and front matter", () => {
    const page = '---\ntitle: *x*\n---\n`*code*`\n```\n*block*\n```\n<Clip label="*y*" />\n*Use*';
    assert.deepEqual(italicsOf(page), ["Use"]);
  });

  it("does not read a lone star or a list bullet as italics", () => {
    assert.deepEqual(italicsOf("* item one\n* item two\n2 * 3 = 6"), []);
  });
});

describe("checkSite", () => {
  const appTexts = 'save: "Save to HA", use: "Use",';

  it("is quiet when clips and texts match", () => {
    const pages = [{ path: "p.md", markdown: '<Clip name="a" />\n*Use* then *Save to HA*' }];
    assert.deepEqual(checkSite({ pages, scriptClips: ["a"], appTexts }), []);
  });

  it("names a clip without a script, an unused script and a word the app does not have", () => {
    const pages = [{ path: "p.md", markdown: '<Clip name="a" />\n*Save now*' }];
    const problems = checkSite({ pages, scriptClips: ["b"], appTexts });
    assert.equal(problems.length, 3);
    assert.match(problems[0], /clip "a" has no script/);
    assert.match(problems[1], /\*Save now\* is no text of the app/);
    assert.match(problems[2], /clip "b" is on no page/);
  });
});
