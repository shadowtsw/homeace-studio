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
    });
    // One step of it stays one step that runs alongside the others
    expect(slotLockOf({ listPath: "actions.0.parallel", steps: steps.slice(0, 1) })).toBeNull();
  });

  it("locks steps that set a variable or keep an answer, counting them", () => {
    const steps = VARIABLES[0]?.then ?? [];
    expect(slotLockOf({ listPath: "actions.0.then", steps })).toEqual({
      lock: SLOT_LOCK.variables,
      count: 2,
    });
    expect(slotLockOf({ listPath: "actions.0.then", steps: steps.slice(1, 2) })).toEqual({
      lock: SLOT_LOCK.variables,
      count: 1,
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
