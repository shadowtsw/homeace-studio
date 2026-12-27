import type { HaCallOptions, HaConnectionService } from "../ha/ha-connection.service";
import { LookupsController } from "./lookups.controller";

describe("LookupsController", () => {
  it("maps areas and labels to camelCase and sorts them by name", async () => {
    const call = jest.fn(({ type }: HaCallOptions) =>
      Promise.resolve(
        type === "config/area_registry/list"
          ? [
              { area_id: "terrasse", name: "Terrasse", icon: null },
              { area_id: "bad", name: "bad", icon: "mdi:shower" },
            ]
          : [{ label_id: "licht", name: "Licht", icon: null, color: "amber" }],
      ),
    );
    const controller = new LookupsController({ call } as unknown as HaConnectionService);

    await expect(controller.areas()).resolves.toEqual([
      { areaId: "bad", name: "bad", icon: "mdi:shower" },
      { areaId: "terrasse", name: "Terrasse", icon: null },
    ]);
    await expect(controller.labels()).resolves.toEqual([
      { labelId: "licht", name: "Licht", icon: null, color: "amber" },
    ]);
  });

  it("lists icon pack resources, and none when HA has no dashboards set up", async () => {
    const resources = [
      { id: "1", type: "module", url: "/local/community/custom-brand-icons/custom-brand-icons.js" },
      { id: "2", type: "module", url: "/local/community/lovelace-mushroom/mushroom.js" },
    ];
    const working = new LookupsController({
      call: jest.fn(() => Promise.resolve(resources)),
    } as unknown as HaConnectionService);
    const refusing = new LookupsController({
      call: jest.fn(() => Promise.reject(new Error("unknown command"))),
    } as unknown as HaConnectionService);

    await expect(working.iconPackResources()).resolves.toEqual([
      "/local/community/custom-brand-icons/custom-brand-icons.js",
    ]);
    await expect(refusing.iconPackResources()).resolves.toEqual([]);
  });

  it("names the tags, and has none when HA has no tags at all", async () => {
    const tags = [
      { id: "t2", name: "Schreibtisch", device_id: "secret", last_scanned: "2026-12-01" },
      { id: "t1", name: "bad" },
      { id: "t3" },
    ];
    const working = new LookupsController({
      call: jest.fn(() => Promise.resolve(tags)),
    } as unknown as HaConnectionService);
    const refusing = new LookupsController({
      call: jest.fn(() => Promise.reject(new Error("unknown command"))),
    } as unknown as HaConnectionService);

    // By name; nothing but ID and name leaves the backend
    await expect(working.tags()).resolves.toEqual([
      { tagId: "t1", name: "bad" },
      { tagId: "t2", name: "Schreibtisch" },
      { tagId: "t3", name: "t3" },
    ]);
    await expect(refusing.tags()).resolves.toEqual([]);
  });

  describe("the attributes of entities", () => {
    const answer = {
      a: {
        "climate.bad": { s: "heat", a: { hvac_action: "heating", fan_mode: "auto" } },
        "light.flur": { s: "off" },
      },
    };
    const setup = () => {
      const snapshot = jest.fn(() => Promise.resolve(answer));
      const ha = { snapshot } as unknown as HaConnectionService;

      return { snapshot, controller: new LookupsController(ha) };
    };

    it("are named for each entity, asked for in one go", async () => {
      const { snapshot, controller } = setup();

      await expect(controller.attributes("climate.bad,light.flur")).resolves.toEqual({
        "climate.bad": ["hvac_action", "fan_mode"],
        "light.flur": [],
      });
      expect(snapshot).toHaveBeenCalledWith({
        type: "subscribe_entities",
        payload: { entity_ids: ["climate.bad", "light.flur"] },
      });
    });

    it("leave out what is no entity ID, which HA would refuse altogether", async () => {
      const { snapshot, controller } = setup();

      await controller.attributes("climate.bad, kaputt,../x,light.flur");
      expect(snapshot).toHaveBeenCalledWith({
        type: "subscribe_entities",
        payload: { entity_ids: ["climate.bad", "light.flur"] },
      });
    });

    it("do not ask for every entity there is when none is named", async () => {
      const { snapshot, controller } = setup();

      await expect(controller.attributes()).resolves.toEqual({});
      await expect(controller.attributes("kaputt")).resolves.toEqual({});
      expect(snapshot).not.toHaveBeenCalled();
    });

    it("are asked for of a few entities, however many a block has", async () => {
      const { snapshot, controller } = setup();
      const ids = Array.from({ length: 80 }, (_, index) => `sensor.batterie_${index}`);

      await controller.attributes(ids.join(","));
      expect(snapshot).toHaveBeenCalledWith({
        type: "subscribe_entities",
        payload: { entity_ids: ids.slice(0, 20) },
      });
    });
  });

  it("lists floors in HA's order: by level, floors without one last", async () => {
    const call = jest.fn(() =>
      Promise.resolve([
        { floor_id: "attic", name: "Attic", icon: null, level: null },
        { floor_id: "og", name: "Obergeschoss", icon: "mdi:home-floor-1", level: 1 },
        { floor_id: "eg", name: "Erdgeschoss", icon: null, level: 0 },
      ]),
    );
    const controller = new LookupsController({ call } as unknown as HaConnectionService);

    await expect(controller.floors()).resolves.toEqual([
      { floorId: "eg", name: "Erdgeschoss", icon: null },
      { floorId: "og", name: "Obergeschoss", icon: "mdi:home-floor-1" },
      { floorId: "attic", name: "Attic", icon: null },
    ]);
    expect(call).toHaveBeenCalledWith({ type: "config/floor_registry/list" });
  });

  it("lists entities with name, domain, state, select options, device and area", async () => {
    const answers: Record<string, unknown> = {
      get_states: [
        {
          entity_id: "input_select.modus",
          state: "Tag",
          attributes: { friendly_name: "Modus", options: ["Tag", "Nacht"] },
        },
        { entity_id: "light.flur", state: "on", attributes: { options: [1, 2] } },
      ],
      "config/entity_registry/list": [
        {
          entity_id: "light.flur",
          unique_id: "x",
          name: null,
          original_name: null,
          icon: null,
          platform: "hue",
          config_entry_id: null,
          categories: {},
          labels: [],
          area_id: null,
          device_id: "d1",
          disabled_by: null,
          hidden_by: null,
        },
      ],
      "config/device_registry/list": [
        { id: "d1", name: "Deckenlampe", name_by_user: null, area_id: "flur" },
      ],
      "config/area_registry/list": [{ area_id: "flur", name: "Flur", icon: null }],
      "config/label_registry/list": [],
      "config/category_registry/list": [],
    };
    const call = jest.fn(({ type }: HaCallOptions) => Promise.resolve(answers[type]));
    const controller = new LookupsController({ call } as unknown as HaConnectionService);

    const entities = (await controller.entities()).items;

    expect(entities.map((entity) => entity.entityId)).toEqual(["light.flur", "input_select.modus"]);
    expect(entities[0]).toMatchObject({
      domain: "light",
      state: "on",
      options: null,
      deviceName: "Deckenlampe",
      areaName: "Flur",
    });
    expect(entities[1]).toMatchObject({ name: "Modus", options: ["Tag", "Nacht"], deviceId: null });
  });

  describe("event values of an event entity (0.17.0, Fund 18)", () => {
    const history = {
      "event.dimmer": [
        {
          s: "2026-12-14T10:00:00Z",
          a: { event_type: "press", button: "up", friendly_name: "D" },
          lu: 1,
        },
        { s: "2026-12-14T10:00:01Z", a: { event_type: "press_release", button: "up" }, lu: 2 },
      ],
    };

    function controllerWith(entities: Record<string, unknown>) {
      const call = jest.fn((options: HaCallOptions) => {
        void options;
        return Promise.resolve(history);
      });
      const snapshot = jest.fn(() => Promise.resolve({ a: entities }));
      const controller = new LookupsController({
        call,
        snapshot,
      } as unknown as HaConnectionService);
      return { controller, call, snapshot };
    }

    it("reads ten days of this one entity from HA history and groups the values by kind", async () => {
      const { controller, call } = controllerWith({ "event.dimmer": { s: "t", a: {} } });

      const result = await controller.eventValues("event.dimmer");

      expect(result.types.map((type) => [type.eventType, type.values])).toEqual([
        ["press", [{ button: "up" }]],
        ["press_release", [{ button: "up" }]],
      ]);
      const [options] = call.mock.calls[0] ?? [];
      const payload = options?.payload as Record<string, unknown>;
      expect(options?.type).toBe("history/history_during_period");
      expect(payload.entity_ids).toEqual(["event.dimmer"]);
      expect(payload.no_attributes).toBe(false);
      const span = Date.parse(String(payload.end_time)) - Date.parse(String(payload.start_time));
      expect(span).toBe(10 * 24 * 60 * 60 * 1000);
    });

    it("takes only an event entity ID (400) that HA has (404), and asks HA nothing else", async () => {
      const { controller, call, snapshot } = controllerWith({});

      for (const wrong of ["light.kitchen", "event.", "Event.x", "event.a b", "event.x,event.y"]) {
        await expect(controller.eventValues(wrong)).rejects.toMatchObject({ status: 400 });
      }
      expect(snapshot).not.toHaveBeenCalled();
      await expect(controller.eventValues("event.missing")).rejects.toMatchObject({ status: 404 });
      expect(call).not.toHaveBeenCalled();
    });
  });
});
