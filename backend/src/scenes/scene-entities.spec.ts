import { BadRequestException } from "@nestjs/common";

import { MESSAGE_ID } from "../messages/message-ids";
import { checkedSceneBase, checkedSceneEntities } from "./scene-entities";
import { SCENE_MAX_DEVICES } from "./scenes.constants";

/** The message the checker refuses with, or null when it takes the value. */
function refusal(raw: unknown): unknown {
  try {
    checkedSceneEntities(raw);
    return null;
  } catch (error) {
    expect(error).toBeInstanceOf(BadRequestException);
    return (error as BadRequestException).getResponse();
  }
}

const INVALID = { message: MESSAGE_ID.sceneValuesInvalid };

describe("checkedSceneEntities", () => {
  it("takes what the editor sends: states with any attributes", () => {
    const entities = {
      "light.kitchen": { state: "on", brightness: 120, rgb_color: [255, 0, 0] },
      "switch.wallbox": { state: "off" },
      "input_number.target": { state: 21.5 },
      "light.yaml_on": { state: true },
      "sensor.1st_floor": { state: null },
      "climate.bathroom": { temperature: 22, hvac_modes: ["heat", "off"], extra: { a: 1 } },
    };

    expect(checkedSceneEntities(entities)).toEqual(entities);
  });

  it("builds a fresh object: a later change to the request does not reach it", () => {
    const value = { state: "on", rgb_color: [255, 0, 0] };
    const checked = checkedSceneEntities({ "light.kitchen": value });

    value.rgb_color[0] = 1;

    expect(checked["light.kitchen"]).not.toBe(value);
    expect(checked["light.kitchen"].rgb_color).toEqual([255, 0, 0]);
  });

  it("takes as many devices as a scene may have and refuses one more, naming the limit", () => {
    const devices = (count: number) =>
      Object.fromEntries(Array.from({ length: count }, (_, i) => [`light.l${i}`, { state: "on" }]));

    expect(refusal(devices(SCENE_MAX_DEVICES))).toBeNull();
    expect(refusal(devices(SCENE_MAX_DEVICES + 1))).toEqual({
      message: MESSAGE_ID.sceneTooManyDevices,
      params: { max: SCENE_MAX_DEVICES },
    });
  });

  it("refuses keys HA could not have, without repeating them", () => {
    for (const key of ["light_kitchen", "Light.kitchen", "__proto__", "light.x/../y", ""]) {
      expect(refusal(JSON.parse(`{"${key}": {"state": "on"}}`))).toEqual(INVALID);
    }
  });

  it("refuses values that are no object and states that are no plain value", () => {
    expect(refusal({ "light.kitchen": "on" })).toEqual(INVALID);
    expect(refusal({ "light.kitchen": ["on"] })).toEqual(INVALID);
    expect(refusal({ "light.kitchen": null })).toEqual(INVALID);
    expect(refusal({ "light.kitchen": { state: { nested: "on" } } })).toEqual(INVALID);
    expect(refusal({ "light.kitchen": { state: ["on"] } })).toEqual(INVALID);
    expect(refusal({ "light.kitchen": { state: Number.NaN } })).toEqual(INVALID);
  });

  it("refuses anything that is no plain object at all", () => {
    for (const raw of [null, "x", 3, ["light.kitchen"]]) expect(refusal(raw)).toEqual(INVALID);
  });
});

describe("checkedSceneBase", () => {
  /** The message the base check refuses with, or null when it takes the value. */
  function baseRefusal(raw: unknown): unknown {
    try {
      checkedSceneBase(raw);
      return null;
    } catch (error) {
      return (error as BadRequestException).getResponse();
    }
  }

  it("takes HA's scene with more devices than HomeAce saves, so it can be saved smaller", () => {
    const big = Object.fromEntries(
      Array.from({ length: SCENE_MAX_DEVICES + 14 }, (_, i) => [`light.l${i}`, { state: "on" }]),
    );

    expect(checkedSceneBase(big)).toEqual(big);
    expect(checkedSceneBase(big)).not.toBe(big);
  });

  it("refuses keys and values HA could not have, like the scene itself", () => {
    expect(baseRefusal({ light_kitchen: { state: "on" } })).toEqual(INVALID);
    expect(baseRefusal({ "light.kitchen": { state: { nested: "on" } } })).toEqual(INVALID);
    expect(baseRefusal(["light.kitchen"])).toEqual(INVALID);
  });
});
