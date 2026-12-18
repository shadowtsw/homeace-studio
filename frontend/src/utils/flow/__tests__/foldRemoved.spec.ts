import { describe, expect, it } from "vitest";

import { remapFoldedAfter } from "../foldRemoved";

describe("remapFoldedAfter", () => {
  it("lets go of the folded blocks under a key that is taken out (review F4)", () => {
    const ids = new Set(["actions.0", "actions.0.else.0", "actions.0.else.0.then.1", "actions.1"]);
    const next = remapFoldedAfter({
      ids,
      change: { type: "set", path: ["actions", 0, "else"], value: undefined },
    });

    expect([...next]).toEqual(["actions.0", "actions.1"]);
  });

  it("does not take a longer name for the same one (else vs else2)", () => {
    const next = remapFoldedAfter({
      ids: new Set(["actions.0.else2.0"]),
      change: { type: "set", path: ["actions", 0, "else"], value: undefined },
    });

    expect([...next]).toEqual(["actions.0.else2.0"]);
  });

  it("leaves a `set` to a value, and every other change, to remapFolded", () => {
    const ids = new Set(["actions.0.else.0", "actions.1"]);

    expect([
      ...remapFoldedAfter({
        ids,
        change: { type: "set", path: ["actions", 0, "else"], value: [] },
      }),
    ]).toEqual(["actions.0.else.0", "actions.1"]);
    expect([
      ...remapFoldedAfter({ ids, change: { type: "remove", listPath: ["actions"], index: 0 } }),
    ]).toEqual(["actions.0"]);
  });
});
