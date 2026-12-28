import { ENTITY_REGISTRY_EVENT, RecentRenames, RENAMES_MAX, renameIn } from "./recent-renames";
import type { HaConnectionService } from "./ha-connection.service";
import type { HaEventHandler, HaSubscribeOptions } from "./ha-connection.types";
import type { HaEntityRegistryEntry } from "./ha.types";

function setUp() {
  let handler: HaEventHandler = () => undefined;
  const ha = {
    subscribe: (options: HaSubscribeOptions) => (handler = options.handler),
  } as unknown as HaConnectionService;
  const renames = new RecentRenames(ha);
  renames.onModuleInit();
  const send = (data: Record<string, unknown>) =>
    handler({ event_type: ENTITY_REGISTRY_EVENT, data });

  return {
    rename: (from: string, to: string) =>
      send({ action: "update", entity_id: to, old_entity_id: from, changes: { entity_id: from } }),
    create: (entity_id: string) => send({ action: "create", entity_id }),
    remove: (entity_id: string) => send({ action: "remove", entity_id }),
    /** The renames a list with these entities carries. */
    among: (...ids: string[]) =>
      renames.among({
        registry: ids.map((entity_id) => ({ entity_id }) as HaEntityRegistryEntry),
        states: [],
      }),
  };
}

describe("RecentRenames", () => {
  it("tells the new ID as soon as the list has it without the old one", () => {
    const { rename, among } = setUp();
    rename("light.a", "light.b");

    expect(among("light.b", "light.x")).toEqual([{ from: "light.a", to: "light.b" }]);
    // A list from before the rename, and one where the renamed entity is gone as well
    expect(among("light.a")).toEqual([]);
    expect(among("light.x")).toEqual([]);
  });

  it("renamed twice: the first ID leads to the last one; back again: nothing is left of it", () => {
    const { rename, among } = setUp();
    rename("light.a", "light.b");
    rename("light.b", "light.c");
    expect(among("light.c")).toEqual([
      { from: "light.a", to: "light.c" },
      { from: "light.b", to: "light.c" },
    ]);

    rename("light.c", "light.a");
    expect(among("light.a")).toEqual([
      { from: "light.b", to: "light.a" },
      { from: "light.c", to: "light.a" },
    ]);
  });

  it("an ID that another entity got since then leads nowhere", () => {
    const { rename, create, remove, among } = setUp();
    rename("light.a", "light.b");
    // A new entity takes the old ID and goes again
    create("light.a");
    remove("light.a");
    expect(among("light.b")).toEqual([]);

    rename("light.c", "light.d");
    // The renamed one is deleted, and another one gets its ID
    remove("light.d");
    create("light.d");
    expect(among("light.d")).toEqual([]);
  });

  it("keeps the latest ones only", () => {
    const { rename, among } = setUp();
    for (let index = 0; index <= RENAMES_MAX; index++) rename(`light.a${index}`, `light.b${index}`);

    expect(among("light.b0")).toEqual([]);
    expect(among(`light.b${RENAMES_MAX}`)).toHaveLength(1);
  });

  it.each([
    { event_type: ENTITY_REGISTRY_EVENT, data: { action: "update", entity_id: "light.a" } },
    { event_type: ENTITY_REGISTRY_EVENT, data: { entity_id: "light.a", old_entity_id: "<b>" } },
    { event_type: ENTITY_REGISTRY_EVENT, data: { entity_id: 7, old_entity_id: "light.a" } },
    { event_type: "state_changed", data: { entity_id: "light.a", old_entity_id: "light.b" } },
  ])("no rename: %j", (event) => {
    expect(renameIn(event)).toBeNull();
  });
});
