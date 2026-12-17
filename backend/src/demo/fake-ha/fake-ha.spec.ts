import { HaCommandError } from "../../ha/ha-command.error";
import { HA_COMMAND, HA_REST_PATH } from "../../ha/ha.constants";
import type { HaCategory, HaDevice, HaEntityRegistryEntry, HaState } from "../../ha/ha.types";
import { collectDeviceRefs } from "../../editor/device-blocks";
import { createDemoHome } from "../demo-home";
import { FakeHa } from "./fake-ha";

function registry(fake: FakeHa): HaEntityRegistryEntry[] {
  return fake.call({ type: HA_COMMAND.entityRegistryList }) as HaEntityRegistryEntry[];
}

function categories(fake: FakeHa, scope: string): HaCategory[] {
  return fake.call({ type: HA_COMMAND.categoryRegistryList, payload: { scope } }) as HaCategory[];
}

describe("FakeHa (demo mode)", () => {
  it("keeps a history of its two remotes that send values (Fund 18), oldest first", () => {
    const fake = new FakeHa(createDemoHome());
    const end = Date.now();
    const answer = fake.call({
      type: HA_COMMAND.historyDuringPeriod,
      payload: {
        start_time: new Date(end - 10 * 24 * 3_600_000).toISOString(),
        end_time: new Date(end + 60_000).toISOString(),
        entity_ids: ["event.living_room_dimmer_action", "light.living_room"],
      },
    }) as Record<string, { s: string; a: Record<string, unknown>; lu: number }[]>;

    const rows = answer["event.living_room_dimmer_action"] ?? [];
    expect(Object.keys(answer)).toEqual(["event.living_room_dimmer_action"]);
    expect(rows.length).toBeGreaterThan(20);
    expect(rows.map((row) => row.lu)).toEqual([...rows.map((row) => row.lu)].sort((a, b) => a - b));
    expect(new Set(rows.map((row) => row.a.button))).toEqual(new Set(["on", "off", "up", "down"]));
    expect(rows[0]?.a.device_class).toBe("button");
    expect(Array.isArray(rows[0]?.a.event_types)).toBe(true);
  });

  it("has every device and entity the device blocks of the demo flows name", () => {
    const fake = new FakeHa(createDemoHome());
    const devices = fake.call({ type: HA_COMMAND.deviceRegistryList }) as HaDevice[];
    const entries = registry(fake);
    const known = new Set([
      ...entries.map((entry) => entry.entity_id),
      ...entries.map((entry) => entry.id),
    ]);
    const flows = [
      "automation.floor_lamp_follows_the_ceiling_light",
      "script.confirmable_notification",
    ];
    const configs = flows.map((entityId) => {
      const type = entityId.startsWith("script")
        ? HA_COMMAND.scriptConfig
        : HA_COMMAND.automationConfig;
      return (fake.call({ type, payload: { entity_id: entityId } }) as { config: unknown }).config;
    });
    const refs = collectDeviceRefs(configs);

    expect(refs.deviceIds).toHaveLength(3);
    expect(refs.deviceIds.filter((id) => !devices.some((device) => device.id === id))).toEqual([]);
    expect(refs.entityRefs.filter((ref) => !known.has(ref))).toEqual([]);
  });

  it("keeps one category list per scope with nested names", () => {
    const fake = new FakeHa(createDemoHome());
    const automationNames = categories(fake, "automation").map((category) => category.name);

    expect(automationNames).toEqual(expect.arrayContaining(["House/Terrace", "Energy/Solar"]));
    expect(categories(fake, "script").map((category) => category.name)).toContain("Routines");

    const terrace = registry(fake).find(
      (entry) => entry.entity_id === "automation.terrace_light_on_motion",
    );
    const terraceId = categories(fake, "automation").find((c) => c.name === "House/Terrace");
    expect(terrace?.categories.automation).toBe(terraceId?.category_id);
  });

  it("refuses a duplicate category name in the same scope, like HA", () => {
    const fake = new FakeHa(createDemoHome());

    expect(() =>
      fake.call({
        type: HA_COMMAND.categoryRegistryCreate,
        payload: { scope: "automation", name: "Security" },
      }),
    ).toThrow(HaCommandError);
    expect(
      fake.call({
        type: HA_COMMAND.categoryRegistryCreate,
        payload: { scope: "scene", name: "Garden" },
      }),
    ).toMatchObject({ name: "Garden" });
  });

  it("registers the entity of a newly saved automation and fires an event", async () => {
    const fake = new FakeHa(createDemoHome());
    const handler = jest.fn();
    fake.subscribe({ eventType: "entity_registry_updated", handler });

    fake.restPost({
      path: HA_REST_PATH.automationConfig + "1800000000000",
      body: {
        id: "1800000000000",
        alias: "Hallway light",
        triggers: [],
        actions: [],
      },
    });

    const created = registry(fake).find((entry) => entry.unique_id === "1800000000000");
    expect(created?.entity_id).toBe("automation.hallway_light");
    expect(fake.restGet(HA_REST_PATH.automationConfig + "1800000000000")).toMatchObject({
      alias: "Hallway light",
    });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(handler).toHaveBeenCalled();
  });

  it("switches states through services and creates and deletes helpers", () => {
    const fake = new FakeHa(createDemoHome());
    const stateOf = (entityId: string): string | undefined =>
      (fake.call({ type: HA_COMMAND.getStates }) as HaState[]).find((s) => s.entity_id === entityId)
        ?.state;

    fake.call({
      type: HA_COMMAND.callService,
      payload: {
        domain: "input_boolean",
        service: "turn_on",
        target: { entity_id: "input_boolean.guest_mode" },
      },
    });
    expect(stateOf("input_boolean.guest_mode")).toBe("on");

    const created = fake.call({ type: "counter/create", payload: { name: "Coffee cups" } }) as {
      id: string;
    };
    expect(stateOf("counter.coffee_cups")).toBeDefined();

    fake.call({ type: "counter/delete", payload: { counter_id: created.id } });
    expect(stateOf("counter.coffee_cups")).toBeUndefined();
  });

  it("gives a new entity the name a deleted one with the same key was given, once, like HA", () => {
    const fake = new FakeHa(createDemoHome());
    const path = HA_REST_PATH.scriptConfig + "evening_mood_kopie";
    const saveScript = (): HaEntityRegistryEntry | undefined => {
      fake.restPost({ path, body: { alias: "Evening mood (Kopie)", sequence: [] } });
      return registry(fake).find((entry) => entry.unique_id === "evening_mood_kopie");
    };
    const friendlyName = (entityId: string): unknown =>
      (fake.call({ type: HA_COMMAND.getStates }) as HaState[]).find(
        (state) => state.entity_id === entityId,
      )?.attributes.friendly_name;

    const first = saveScript();
    fake.call({
      type: HA_COMMAND.entityRegistryUpdate,
      payload: { entity_id: first?.entity_id, name: "Evening bright" },
    });
    fake.restDelete(path);
    const again = saveScript();

    expect(again).toMatchObject({ name: "Evening bright", original_name: "Evening mood (Kopie)" });
    expect(friendlyName(again?.entity_id ?? "")).toBe("Evening bright");

    // Taken back once: deleted without a name of its own, the next one starts without one
    fake.call({
      type: HA_COMMAND.entityRegistryUpdate,
      payload: { entity_id: again?.entity_id, name: null },
    });
    fake.restDelete(path);
    expect(saveScript()?.name).toBeNull();
  });
});
