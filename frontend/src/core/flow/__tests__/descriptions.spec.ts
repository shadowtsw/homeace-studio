// Copied from core/flow/__tests__/descriptions.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { DESCRIPTION_MAX_LENGTH, newDescriptionProblems } from "../descriptions";

const long = "x".repeat(DESCRIPTION_MAX_LENGTH + 1);

describe("newDescriptionProblems", () => {
  it("takes a short one-line description at any block", () => {
    const config = {
      alias: "Lichtschalter",
      triggers: [{ trigger: "state", alias: "Taste" }],
      actions: [
        // oxlint-disable-next-line unicorn/no-thenable
        { if: [{ condition: "trigger", id: "a", alias: "Taste 1" }], then: [{ alias: "Hell" }] },
      ],
    };

    expect(newDescriptionProblems({ config, before: {} })).toEqual([]);
  });

  it("refuses a new one that is too long, has a line break or is no text", () => {
    const config = {
      actions: [
        { alias: long },
        { alias: "zwei\nZeilen" },
        { choose: [{ conditions: [], sequence: [{ alias: ["Liste"] }] }] },
      ],
    };

    expect(newDescriptionProblems({ config, before: {} })).toEqual([
      { path: "actions.0", reason: "tooLong" },
      { path: "actions.1", reason: "lineBreak" },
      { path: "actions.2.choose.0.sequence.0", reason: "notText" },
    ]);
  });

  it("keeps one written in HA as it is, also where its block moved", () => {
    const before = { actions: [{ delay: 1 }, { alias: long }] };
    const config = { actions: [{ alias: long }, { delay: 1 }] };

    expect(newDescriptionProblems({ config, before })).toEqual([]);
  });

  it("leaves the flow's own name and the values of a step alone", () => {
    const config = {
      alias: long,
      actions: [{ action: "script.x", data: { alias: long }, variables: { alias: long } }],
    };

    expect(newDescriptionProblems({ config, before: {} })).toEqual([]);
  });

  // Review 16.12., finding 20: in 0.16 these saved, in 0.17 the server refused them
  it("keeps an alias nobody touched, also a number as HA has it", () => {
    // - alias: 2024
    //   delay: 1
    const before = {
      actions: [
        { alias: 2024, delay: 1 },
        { alias: long, delay: 2 },
      ],
    };
    const config = {
      actions: [{ alias: 2024, delay: 1 }, { alias: long, delay: 2 }, { delay: 3 }],
    };

    expect(newDescriptionProblems({ config, before })).toEqual([]);
  });

  it("takes a number as a new description, as HA makes it text", () => {
    expect(newDescriptionProblems({ config: { actions: [{ alias: 7 }] }, before: {} })).toEqual([]);
  });

  it("leaves an alias inside event_data or a trigger's options alone", () => {
    // - event: garage_open
    //   event_data:
    //     alias: <a long text of 101 characters>
    const config = {
      triggers: [{ trigger: "event.received", options: { alias: long } }],
      actions: [{ event: "garage_open", event_data: { alias: long } }],
    };

    expect(newDescriptionProblems({ config, before: {} })).toEqual([]);
  });

  it("still refuses a changed one that is too long", () => {
    const before = { actions: [{ alias: "kurz", delay: 1 }] };
    const config = { actions: [{ alias: long, delay: 1 }] };

    expect(newDescriptionProblems({ config, before })).toEqual([
      { path: "actions.0", reason: "tooLong" },
    ]);
  });
});
