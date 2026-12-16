// Copied from core/blueprints/recipe/__tests__/placeSteps.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import { makeSlot } from "../ownEdit";
import { emptyRecipe, type Recipe } from "../recipe";
import { SLOT_LOCK, slotLockOf } from "../placeSteps";

/**
 * A place for own steps must not change what the flow does (review 16.12., finding 7): it is one
 * `sequence`, so steps of a `parallel` would run one after another, and a variable set inside it
 * would hold only there.
 */

const recipeOf = (actions: unknown[]): Recipe => ({ ...emptyRecipe(), flow: { actions } });

// - parallel:
//     - action: light.turn_on
//       target: { entity_id: light.kitchen }
//     - action: media_player.play_media
//       target: { entity_id: media_player.kitchen }
//       data: { media_content_id: radio, media_content_type: music }
const PARALLEL = [
  {
    parallel: [
      { action: "light.turn_on", target: { entity_id: "light.kitchen" } },
      {
        action: "media_player.play_media",
        target: { entity_id: "media_player.kitchen" },
        data: { media_content_id: "radio", media_content_type: "music" },
      },
    ],
  },
];

// - if: [{ condition: state, entity_id: sun.sun, state: below_horizon }]
//   then:
//     - variables: { brightness: 40 }
//     - action: weather.get_forecasts
//       target: { entity_id: weather.home }
//       data: { type: daily }
//       response_variable: forecast
//     - action: script.turn_on
//       target: { entity_id: script.say }
//       data: { variables: { text: "{{ forecast }}" } }
// - action: light.turn_on
//   data: { brightness_pct: "{{ brightness }}" }
const VARIABLES = [
  {
    if: [{ condition: "state", entity_id: "sun.sun", state: "below_horizon" }],
    // oxlint-disable-next-line unicorn/no-thenable
    then: [
      { variables: { brightness: 40 } },
      {
        action: "weather.get_forecasts",
        target: { entity_id: "weather.home" },
        data: { type: "daily" },
        response_variable: "forecast",
      },
      {
        action: "script.turn_on",
        target: { entity_id: "script.say" },
        data: { variables: { text: "{{ forecast }}" } },
      },
    ],
  },
  { action: "light.turn_on", data: { brightness_pct: "{{ brightness }}" } },
];

describe("slotLockOf", () => {
  it("locks several steps of a parallel, which would run one after another in a place", () => {
    const steps = PARALLEL[0]?.parallel ?? [];
    expect(slotLockOf({ listPath: "actions.0.parallel", steps })).toEqual({
      lock: SLOT_LOCK.parallel,
      count: 2,
      isInner: false,
    });
    // One step of it stays one step that runs alongside the others
    expect(slotLockOf({ listPath: "actions.0.parallel", steps: steps.slice(0, 1) })).toBeNull();
  });

  it("locks steps that set a variable or keep an answer, counting them", () => {
    const steps = VARIABLES[0]?.then ?? [];
    expect(slotLockOf({ listPath: "actions.0.then", steps })).toEqual({
      lock: SLOT_LOCK.variables,
      count: 2,
      isInner: false,
    });
    expect(slotLockOf({ listPath: "actions.0.then", steps: steps.slice(1, 2) })).toEqual({
      lock: SLOT_LOCK.variables,
      count: 1,
      isInner: false,
    });
  });

  it("leaves a script's own variables under data alone", () => {
    const steps = VARIABLES[0]?.then?.slice(2) ?? [];
    expect(slotLockOf({ listPath: "actions.0.then", steps })).toBeNull();
  });
});

describe("makeSlot refuses what slotLockOf locks", () => {
  it("does not make the steps of a parallel one place", () => {
    const change = makeSlot(recipeOf(PARALLEL), {
      listPath: "actions.0.parallel",
      from: 0,
      count: 2,
      name: "Küche",
      keepSteps: true,
    });
    expect(change).toEqual({ isOk: false, problem: SLOT_LOCK.parallel });
  });

  it("does not make a step that sets a variable a place", () => {
    const change = makeSlot(recipeOf(VARIABLES), {
      listPath: "actions.0.then",
      from: 0,
      count: 1,
      name: "Abends",
    });
    expect(change).toEqual({ isOk: false, problem: SLOT_LOCK.variables });
  });

  it("still makes the step of a script call a place", () => {
    const change = makeSlot(recipeOf(VARIABLES), {
      listPath: "actions.0.then",
      from: 2,
      count: 1,
      name: "Ansage",
    });
    expect(change.isOk).toBe(true);
  });
});

/** Finding 7 v2 (owner 16.12.): steps inside the chosen ones count too, "lieber einmal zu viel grau". */
describe("slotLockOf looks inside the steps", () => {
  const light = { action: "light.turn_on", target: { entity_id: "light.kitchen" } };
  const radio = {
    action: "media_player.media_play",
    target: { entity_id: "media_player.kitchen" },
  };

  it("finds a variable set in if/then inside the step", () => {
    // - if: [{ condition: state, entity_id: sun.sun, state: below_horizon }]
    //   then:
    //     - variables: { brightness: 40 }
    // oxlint-disable-next-line unicorn/no-thenable
    const step = { if: [], then: [{ variables: { brightness: 40 } }] };

    expect(slotLockOf({ listPath: "actions", steps: [step, light] })).toEqual({
      lock: SLOT_LOCK.variables,
      count: 1,
      isInner: true,
    });
    // The step sets one itself and one inside: not only inside
    const both = { ...step, response_variable: "answer" };
    expect(slotLockOf({ listPath: "actions", steps: [both] })?.isInner).toBe(false);
  });

  it.each([
    ["choose", { choose: [{ conditions: [], sequence: [{ variables: { a: 1 } }] }] }],
    ["choose default", { choose: [], default: [{ variables: { a: 1 } }] }],
    ["else", { if: [], else: [{ action: "x.y", response_variable: "r" }] }],
    ["repeat", { repeat: { count: 2, sequence: [{ variables: { a: 1 } }] } }],
    ["sequence in parallel", { parallel: [{ sequence: [light, { variables: { a: 1 } }] }] }],
    [
      "deep",
      // oxlint-disable-next-line unicorn/no-thenable
      { sequence: [{ if: [], then: [{ choose: [], default: [{ variables: { a: 1 } }] }] }] },
    ],
  ])("finds one in %s", (_name, step) => {
    expect(slotLockOf({ listPath: "actions", steps: [step] })).toMatchObject({
      lock: SLOT_LOCK.variables,
      isInner: true,
    });
  });

  it("leaves variables in data of a step inside alone", () => {
    // oxlint-disable-next-line unicorn/no-thenable
    const step = { if: [], then: [{ action: "script.turn_on", data: { variables: { a: 1 } } }] };
    expect(slotLockOf({ listPath: "actions", steps: [step] })).toBeNull();
  });

  it("locks the branches of a parallel inside a sequence; a parallel inside a step stays", () => {
    // - sequence:
    //     - action: light.turn_on
    //     - parallel: [light, radio]
    const step = { sequence: [light, { parallel: [light, radio] }] };

    expect(
      slotLockOf({ listPath: "actions.0.sequence.1.parallel", steps: [light, radio] }),
    ).toEqual({ lock: SLOT_LOCK.parallel, count: 2, isInner: false });
    // In a place the parallel inside still runs its branches together
    expect(slotLockOf({ listPath: "actions", steps: [step] })).toBeNull();
  });

  it("counts a tree deeper than any real flow as setting a variable", () => {
    let step: unknown = light;
    for (let level = 0; level < 70; level += 1) step = { sequence: [step] };

    expect(slotLockOf({ listPath: "actions", steps: [step] })?.lock).toBe(SLOT_LOCK.variables);
  });
});
