import "reflect-metadata";

import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";

import { CreateGroupDto, UpdateGroupDto } from "./group.dto";

/** Like the global ValidationPipe: unknown keys are stripped. */
async function check<T extends object>(type: new () => T, plain: object) {
  const dto = plainToInstance(type, plain);
  const errors = await validate(dto, { whitelist: true });

  return {
    dto,
    errors: errors.flatMap((error) => [
      error.property,
      ...(error.children ?? []).map((child) => child.property),
    ]),
  };
}

describe("group DTOs", () => {
  it("takes a group with known settings only and strips anything else", async () => {
    const { dto, errors } = await check(CreateGroupDto, {
      kind: "light",
      name: "Flur",
      settings: { members: ["light.eins"], hideMembers: true, entry_id: "x", group_type: "switch" },
      handler: "template",
    });

    expect(errors).toEqual([]);
    expect(dto.settings).toEqual({ members: ["light.eins"], hideMembers: true });
    expect(dto).not.toHaveProperty("handler");
  });

  it("refuses an unknown kind, 'yes' for true, members that are no IDs, too many members", async () => {
    const results = await Promise.all([
      check(CreateGroupDto, { kind: "template", name: "X", settings: {} }),
      check(UpdateGroupDto, { settings: { hideMembers: "yes" } }),
      check(UpdateGroupDto, { settings: { members: ["light.eins", "../entry/x"] } }),
      check(UpdateGroupDto, {
        settings: { members: Array.from({ length: 501 }, (_, i) => `light.l${i}`) },
      }),
      check(UpdateGroupDto, { settings: {}, showAgain: ["01jdxq2v3w4x5y6z7a8b9c0d1e"] }),
      check(UpdateGroupDto, {}),
    ]);

    expect(results.map(({ errors }) => errors)).toEqual([
      ["kind"],
      ["settings", "hideMembers"],
      ["settings", "members"],
      ["settings", "members"],
      ["showAgain"],
      ["settings"],
    ]);
  });

  it("keeps members HA stored by their registry ID", async () => {
    const { errors } = await check(UpdateGroupDto, {
      settings: { members: ["0123456789abcdef0123456789abcdef", "light.eins"] },
    });

    expect(errors).toEqual([]);
  });
});
