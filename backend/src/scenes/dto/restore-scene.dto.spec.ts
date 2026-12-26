import "reflect-metadata";

import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { RestoreSceneDto } from "./restore-scene.dto";

/** Like the global ValidationPipe: the names of the fields that are refused. */
async function refused(plain: object): Promise<string[]> {
  const errors = await validate(plainToInstance(RestoreSceneDto, plain), { whitelist: true });
  return errors.map((error) => error.property);
}

describe("RestoreSceneDto", () => {
  it("takes no list (all devices) and HA's longest entity ID", async () => {
    expect(await refused({})).toEqual([]);
    expect(await refused({ entityIds: [`light.${"a".repeat(249)}`] })).toEqual([]);
  });

  it("refuses an ID longer than HA allows", async () => {
    expect(await refused({ entityIds: [`light.${"a".repeat(250)}`] })).toEqual(["entityIds"]);
  });

  it("refuses more devices than a scene may have", async () => {
    const ids = Array.from({ length: 201 }, (_, index) => `light.l${index}`);
    expect(await refused({ entityIds: ids })).toEqual(["entityIds"]);
  });
});
