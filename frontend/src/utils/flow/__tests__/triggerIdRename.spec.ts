import { describe, expect, it } from "vitest";

import type { FlowChange } from "@/types/editor";

import { askedAfter, renamedSteps, triggerIdRenameOf } from "../triggerIdRename";

const rename = { from: "an", to: "Flur an", isShared: false };
const setId = (path: (string | number)[], value: unknown): FlowChange => ({
  type: "set",
  path,
  value,
});

describe("what an 'Ausgelöst durch' asks for after a trigger's new ID", () => {
  it("is the new ID, in the form it had, or both while another trigger keeps the old one", () => {
    expect(askedAfter({ value: "an", rename })).toBe("Flur an");
    expect(askedAfter({ value: ["x", "an"], rename })).toEqual(["x", "Flur an"]);
    expect(askedAfter({ value: "an", rename: { ...rename, isShared: true } })).toEqual([
      "an",
      "Flur an",
    ]);
    expect(askedAfter({ value: 0, rename: { ...rename, from: "0" } })).toBe("Flur an");
  });

  it("stays as it is for another ID", () => {
    const value = ["x"];
    expect(askedAfter({ value, rename })).toBe(value);
  });

  it("goes into steps at any depth, and into nothing else that says the same", () => {
    const steps = [
      { condition: "trigger", id: "an" },
      { choose: [{ conditions: [{ condition: "trigger", id: ["an", "x"] }], sequence: [] }] },
      { condition: "state", entity_id: "light.a", state: "an", id: "an" },
      { condition: "trigger" },
    ];

    expect(renamedSteps(steps, rename)).toEqual([
      { condition: "trigger", id: "Flur an" },
      { choose: [{ conditions: [{ condition: "trigger", id: ["Flur an", "x"] }], sequence: [] }] },
      { condition: "state", entity_id: "light.a", state: "an", id: "an" },
      { condition: "trigger" },
    ]);
  });
});

describe("the rename a change of the flow makes", () => {
  const config = {
    triggers: [
      { trigger: "time", at: "07:00:00", id: "an" },
      {
        triggers: [
          { trigger: "time", at: "08:00:00" },
          { trigger: "sun", id: "an" },
        ],
      },
    ],
    actions: [{ id: "an" }],
  };

  it("is the old ID, or the number a trigger had, inside a list of triggers too", () => {
    expect(triggerIdRenameOf({ config, change: setId(["triggers", 0, "id"], "x") })).toEqual({
      from: "an",
      to: "x",
      isShared: true,
    });
    const inList = setId(["triggers", 1, "triggers", 0, "id"], "x");
    expect(triggerIdRenameOf({ config, change: inList })).toEqual({
      from: "1",
      to: "x",
      isShared: false,
    });
  });

  it("is none for an ID taken away, kept, unreadable, or for anything else", () => {
    const unreadable = { triggers: [{ trigger: "sun", id: ["an"] }] };
    expect(
      triggerIdRenameOf({ config, change: setId(["triggers", 0, "id"], undefined) }),
    ).toBeNull();
    expect(triggerIdRenameOf({ config, change: setId(["triggers", 0, "id"], "an") })).toBeNull();
    expect(triggerIdRenameOf({ config, change: setId(["triggers", 0, "at"], "x") })).toBeNull();
    expect(triggerIdRenameOf({ config, change: setId(["actions", 0, "id"], "x") })).toBeNull();
    expect(
      triggerIdRenameOf({ config: unreadable, change: setId(["triggers", 0, "id"], "x") }),
    ).toBeNull();
    expect(
      triggerIdRenameOf({ config, change: { type: "remove", listPath: ["triggers"], index: 0 } }),
    ).toBeNull();
  });
});
