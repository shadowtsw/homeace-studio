// Copied from core/blueprints/import/__tests__/gate.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import {
  GATE_PROBLEM,
  MAX_BLUEPRINT_BYTES,
  MAX_TEXT_LENGTH,
  MAX_TREE_DEPTH,
  type GateResult,
} from "../blueprintFormat";
import { checkBlueprint } from "../gate";
import { motionLight } from "../../__tests__/fixtures";

const codes = (result: GateResult) => (result.isOk ? [] : result.problems.map((p) => p.code));

describe("checkBlueprint", () => {
  it("takes a good blueprint and hands back a fresh tree", () => {
    const tree = motionLight();
    const result = checkBlueprint({ tree, byteLength: 2000 });

    expect(result.isOk).toBe(true);
    if (!result.isOk) return;
    expect(result.text).toEqual({
      name: "Motion light",
      description: "Turns a light on when motion is seen.",
      author: "Someone",
    });
    expect(result.blueprint.body.triggers).toEqual(tree.triggers);
    expect(result.blueprint.body.triggers).not.toBe(tree.triggers);

    // Changing what the gate gave back never reaches the input
    (result.blueprint.body.triggers as { to: string }[])[0]!.to = "off";
    expect(tree.triggers[0]!.to).toBe("on");
  });

  it("refuses a file over 1 MB before it looks at the tree", () => {
    const result = checkBlueprint({ tree: motionLight(), byteLength: MAX_BLUEPRINT_BYTES + 1 });
    expect(codes(result)).toEqual([GATE_PROBLEM.tooLarge]);
  });

  it("refuses what is no blueprint", () => {
    for (const tree of [null, "text", [], {}, { blueprint: "x" }]) {
      expect(codes(checkBlueprint({ tree }))).toEqual([GATE_PROBLEM.notBlueprint]);
    }
  });

  it("takes only automation and script blueprints", () => {
    const tree = motionLight();
    tree.blueprint.domain = "template";
    expect(codes(checkBlueprint({ tree }))).toEqual([GATE_PROBLEM.unsupportedDomain]);
  });

  it("refuses keys outside the allow-list, in the header and at the top", () => {
    const tree = { ...motionLight(), sequence: [] } as Record<string, unknown>;
    (tree.blueprint as Record<string, unknown>).homepage = "https://example.com";

    const result = checkBlueprint({ tree });
    expect(result.isOk).toBe(false);
    if (result.isOk) return;
    expect(result.problems).toEqual(
      expect.arrayContaining([
        { code: GATE_PROBLEM.unknownKey, path: "blueprint.homepage", params: { key: "homepage" } },
        { code: GATE_PROBLEM.unknownKey, path: "sequence", params: { key: "sequence" } },
      ]),
    );
  });

  it("refuses keys like __proto__", () => {
    const tree = motionLight() as Record<string, unknown>;
    tree.actions = JSON.parse('[{ "__proto__": { "isAdmin": true } }]');
    expect(codes(checkBlueprint({ tree }))).toContain(GATE_PROBLEM.forbiddenKey);
  });

  it("refuses texts and keys with half a character pair, which HA could not write again", () => {
    // Sent as the escape "\ud800", in every field: HA's YAML writer fails on saving
    const lone = "Light \ud800";
    const inName = motionLight();
    inName.blueprint.name = lone;
    const inValue = motionLight() as Record<string, unknown>;
    inValue.actions = [{ action: "light.turn_on", data: { message: lone } }];
    const inKey = motionLight() as Record<string, unknown>;
    inKey.actions = [{ action: "light.turn_on", data: { [lone]: 1 } }];
    const trailing = motionLight();
    trailing.blueprint.description = "\udc00 end";

    for (const tree of [inName, inValue, inKey, trailing]) {
      expect(codes(checkBlueprint({ tree }))).toContain(GATE_PROBLEM.unreadable);
    }
    // A whole pair is a character like any other
    const pair = motionLight();
    pair.blueprint.name = "Light 💡";
    expect(checkBlueprint({ tree: pair }).isOk).toBe(true);
  });

  it("refuses an !input with other keys or without a name", () => {
    const mixed = motionLight() as Record<string, unknown>;
    mixed.actions = [{ delay: { "!input": "wait", extra: 1 } }];
    expect(codes(checkBlueprint({ tree: mixed }))).toEqual([GATE_PROBLEM.badInputTag]);

    const noName = motionLight() as Record<string, unknown>;
    noName.actions = [{ delay: { "!input": 5 } }];
    expect(codes(checkBlueprint({ tree: noName }))).toEqual([GATE_PROBLEM.badInputTag]);
  });

  it("refuses input names HA or a path cannot hold", () => {
    const tree = motionLight();
    const input = tree.blueprint.input as Record<string, unknown>;
    input["bad name"] = { name: "Bad" };
    expect(codes(checkBlueprint({ tree }))).toEqual([GATE_PROBLEM.badInputName]);
  });

  it("refuses an input defined twice", () => {
    const tree = motionLight();
    const input = tree.blueprint.input as Record<string, unknown>;
    input.more = { name: "More", input: { wait: { name: "Wait again" } } };
    expect(codes(checkBlueprint({ tree }))).toEqual([GATE_PROBLEM.duplicateInput]);
  });

  it("refuses an !input that names no input", () => {
    const tree = motionLight() as Record<string, unknown>;
    tree.actions = [{ delay: { "!input": "ghost" } }];
    const result = checkBlueprint({ tree });
    expect(result.isOk).toBe(false);
    if (result.isOk) return;
    expect(result.problems).toEqual([
      { code: GATE_PROBLEM.undefinedInput, path: "", params: { input: "ghost" } },
    ]);
  });

  it("refuses a selector with two kinds", () => {
    const tree = motionLight();
    tree.blueprint.input.motion.selector = { entity: {}, device: {} } as never;
    expect(codes(checkBlueprint({ tree }))).toEqual([GATE_PROBLEM.badSelector]);
  });

  it("takes an input without anything (HA allows `motion:`)", () => {
    const tree = motionLight();
    (tree.blueprint.input as Record<string, unknown>).note = null;
    expect(checkBlueprint({ tree }).isOk).toBe(true);
  });

  it("refuses a name that is no text", () => {
    const tree = motionLight() as { blueprint: Record<string, unknown> };
    tree.blueprint.name = 5;
    expect(codes(checkBlueprint({ tree }))).toEqual([GATE_PROBLEM.wrongType]);
  });

  it("refuses anything that is not plain JSON", () => {
    for (const odd of [new Date(0), new Map(), Number.POSITIVE_INFINITY, () => 1]) {
      const tree = motionLight() as Record<string, unknown>;
      tree.actions = [{ data: { value: odd } }];
      expect(codes(checkBlueprint({ tree }))).toContain(GATE_PROBLEM.wrongType);
    }
  });

  it("stops at its limits: depth and text length", () => {
    let deep: unknown = "end";
    for (let level = 0; level <= MAX_TREE_DEPTH; level += 1) deep = [deep];
    const tooDeep = motionLight() as Record<string, unknown>;
    tooDeep.actions = [{ data: { value: deep } }];
    expect(codes(checkBlueprint({ tree: tooDeep }))).toContain(GATE_PROBLEM.limit);

    const tooLong = motionLight() as Record<string, unknown>;
    tooLong.actions = [{ data: { value: "x".repeat(MAX_TEXT_LENGTH + 1) } }];
    expect(codes(checkBlueprint({ tree: tooLong }))).toContain(GATE_PROBLEM.limit);
  });

  it("shows name and description as plain text, and keeps only http(s) links", () => {
    const tree = motionLight();
    const invisible = String.fromCodePoint(0x202e);
    tree.blueprint.name = `<b>Motion</b> light${invisible}`;
    tree.blueprint.description = "<script>alert(1)</script>Line one\nLine two";
    tree.blueprint.source_url = "javascript:alert(1)";

    const result = checkBlueprint({ tree });
    expect(result.isOk).toBe(true);
    if (!result.isOk) return;
    expect(result.text.name).toBe("Motion light");
    expect(result.text.description).toBe("alert(1)Line one\nLine two");
    expect(result.blueprint.sourceUrl).toBe("");
  });
});
