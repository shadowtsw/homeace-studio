import type { HaState } from "../ha/ha.types";
import { groupHelpersOf, groupsWithoutMembers } from "./group-members";

const state = (entityId: string, members?: unknown): HaState => ({
  entity_id: entityId,
  state: members === undefined ? "unavailable" : "on",
  attributes: members === undefined ? {} : { entity_id: members },
});
const entry = (entityId: string, platform: string) => ({ entity_id: entityId, platform });

describe("groupHelpersOf", () => {
  it("knows group helpers by their integration, whatever they are called", () => {
    const helpers = groupHelpersOf({
      states: [
        state("light.living_room", ["light.sofa", "light.shelf"]),
        state("sensor.sum", ["input_number.a", "sensor.b"]),
      ],
      registry: [entry("light.living_room", "group"), entry("sensor.sum", "group")],
    });

    expect(helpers).toEqual([
      { entityId: "light.living_room", memberIds: ["light.sofa", "light.shelf"] },
      { entityId: "sensor.sum", memberIds: ["input_number.a", "sensor.b"] },
    ]);
  });

  it("knows groups from YAML without a registry entry by their members", () => {
    const helpers = groupHelpersOf({
      states: [state("light.from_yaml", ["light.sofa"])],
      registry: [],
    });

    expect(helpers).toEqual([{ entityId: "light.from_yaml", memberIds: ["light.sofa"] }]);
  });

  it("takes nothing else for a group helper", () => {
    const helpers = groupHelpersOf({
      states: [
        // A template may set any attribute; an integration moves its own members along
        state("sensor.template", ["light.sofa"]),
        state("light.hue_room", ["light.sofa"]),
        // Known by their name
        state("scene.evening", ["light.sofa"]),
        state("group.all", ["light.sofa"]),
        // HA groups no such entities
        state("climate.from_yaml", ["light.sofa"]),
        state("light.single", "light.sofa"),
      ],
      registry: [entry("sensor.template", "template"), entry("light.hue_room", "hue")],
    });

    expect(helpers).toEqual([]);
  });

  it("leaves out the group itself and whatever is no entity ID", () => {
    const helpers = groupHelpersOf({
      states: [state("light.a", ["light.a", 5, "light.b", null])],
      registry: [entry("light.a", "group")],
    });

    expect(helpers).toEqual([{ entityId: "light.a", memberIds: ["light.b"] }]);
  });
});

describe("groupsWithoutMembers", () => {
  it("names the groups HA shows no members of: unavailable or disabled", () => {
    const groups = groupsWithoutMembers({
      states: [state("light.known", ["light.a"]), state("light.unavailable")],
      registry: [
        entry("light.known", "group"),
        entry("light.unavailable", "group"),
        entry("light.disabled", "group"),
        entry("light.lamp", "hue"),
      ],
    });

    expect(groups).toEqual(["light.unavailable", "light.disabled"]);
  });
});
