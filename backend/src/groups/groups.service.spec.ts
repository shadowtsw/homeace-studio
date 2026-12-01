import type { HaConnectionService } from "../ha/ha-connection.service";
import { HA_COMMAND } from "../ha/ha.constants";
import type { HaState } from "../ha/ha.types";
import { GroupsService } from "./groups.service";

const KNOWN: HaState = {
  entity_id: "light.known",
  state: "on",
  attributes: { entity_id: ["light.a"] },
};

function setup(answer: () => Promise<unknown>) {
  const call = jest.fn(answer);
  const service = new GroupsService({ call } as unknown as HaConnectionService);

  return { service, call };
}

describe("GroupsService", () => {
  it("finds a group by its members, without asking HA", async () => {
    const { service, call } = setup(() => Promise.resolve({}));
    const sources = {
      states: [KNOWN],
      registry: [{ entity_id: "light.known", platform: "group" }],
    };

    expect(await service.containing({ entityId: "light.a", sources })).toEqual(["light.known"]);
    expect(await service.containing({ entityId: "light.b", sources })).toEqual([]);
    expect(call).not.toHaveBeenCalled();
  });

  it("asks HA about groups it shows no members of, and takes only those from its answer", async () => {
    const { service, call } = setup(() =>
      Promise.resolve({ group: ["light.off", "light.hue_room", "group.old", "light.known"] }),
    );
    const sources = {
      states: [KNOWN],
      registry: [
        { entity_id: "light.known", platform: "group" },
        { entity_id: "light.off", platform: "group" },
        { entity_id: "light.hue_room", platform: "hue" },
      ],
    };

    expect(await service.containing({ entityId: "light.a", sources })).toEqual([
      "light.known",
      "light.off",
    ]);
    expect(call).toHaveBeenCalledWith({
      type: HA_COMMAND.searchRelated,
      payload: { item_type: "entity", item_id: "light.a" },
    });
  });

  it("goes on with what it knows when HA cannot tell", async () => {
    const sources = {
      states: [KNOWN],
      registry: [
        { entity_id: "light.known", platform: "group" },
        { entity_id: "light.off", platform: "group" },
      ],
    };
    const refusing = setup(() => Promise.reject(new Error("Unknown command")));
    const silent = setup(() => Promise.resolve({}));

    for (const { service } of [refusing, silent]) {
      expect(await service.containing({ entityId: "light.a", sources })).toEqual(["light.known"]);
    }
  });
});
