import { Logger } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { firstValueFrom, take, toArray } from "rxjs";

import {
  HaConnectionService,
  type HaEventHandler,
  type HaSubscribeOptions,
} from "../ha/ha-connection.service";
import { HaTokenGate } from "../ha/ha-token-gate";
import type { LiveChange } from "./live-changes";
import {
  LIVE_DEBOUNCE_MS,
  LIVE_STATES_MAX,
  LIVE_STATES_MS,
  LiveService,
  type LiveStates,
} from "./live.service";

describe("LiveService", () => {
  it("subscribes to the live event types and fires once after a burst of relevant events", async () => {
    jest.useFakeTimers();
    const handlers = new Map<string, HaEventHandler>();
    const ha = {
      subscribe: ({ eventType, handler }: HaSubscribeOptions) => handlers.set(eventType, handler),
      onRestored: () => undefined,
      onEventDropped: () => undefined,
    } as unknown as HaConnectionService;
    const service = new LiveService(ha);
    service.onModuleInit();

    const emitted = firstValueFrom(service.changes$.pipe(take(1), toArray()));
    const stateHandler = handlers.get("state_changed");

    const entityHandler = handlers.get("entity_registry_updated");
    entityHandler?.({
      event_type: "entity_registry_updated",
      data: { action: "update", entity_id: "script.neu", old_entity_id: "script.alt" },
    });
    stateHandler?.({
      event_type: "state_changed",
      data: {
        entity_id: "automation.licht",
        old_state: { state: "on" },
        new_state: { state: "off" },
      },
    });
    jest.advanceTimersByTime(LIVE_DEBOUNCE_MS);

    // Everything the burst touched, the renamed one with both IDs
    await expect(emitted).resolves.toEqual([
      { ids: ["script.alt", "script.neu", "automation.licht"], isSwitchOnly: false },
    ]);
    jest.useRealTimers();
  });

  it("starts anew after each burst; a category or a plan from an AI means anything", () => {
    jest.useFakeTimers();
    const handlers = new Map<string, HaEventHandler>();
    const ha = {
      subscribe: ({ eventType, handler }: HaSubscribeOptions) => handlers.set(eventType, handler),
      onRestored: () => undefined,
      onEventDropped: () => undefined,
    } as unknown as HaConnectionService;
    const service = new LiveService(ha);
    service.onModuleInit();
    const changed = jest.fn();
    const removed = (entity_id: string) =>
      handlers.get("entity_registry_updated")?.({
        event_type: "entity_registry_updated",
        data: { action: "remove", entity_id },
      });
    // Before a browser listens nothing is collected
    removed("light.before");
    service.changes$.subscribe(changed);

    removed("light.a");
    jest.advanceTimersByTime(LIVE_DEBOUNCE_MS);
    removed("light.b");
    handlers.get("category_registry_updated")?.({
      event_type: "category_registry_updated",
      data: {},
    });
    jest.advanceTimersByTime(LIVE_DEBOUNCE_MS);
    service.notify();
    jest.advanceTimersByTime(LIVE_DEBOUNCE_MS);
    removed("light.c");
    jest.advanceTimersByTime(LIVE_DEBOUNCE_MS);

    expect(changed.mock.calls.map(([{ ids }]: [LiveChange]) => ids)).toEqual([
      ["light.a"],
      null,
      null,
      ["light.c"],
    ]);
    jest.useRealTimers();
  });

  it("tells an open page when HA refuses HA_TOKEN: no event of HA comes any more", async () => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const ha = {
      subscribe: () => undefined,
      onRestored: () => undefined,
      onEventDropped: () => undefined,
    } as unknown as HaConnectionService;
    const gate = new HaTokenGate(true);
    // Through Nest: the gate has to be the one all of HomeAce shares, not the default of the service
    const app = await Test.createTestingModule({
      providers: [
        LiveService,
        { provide: HaConnectionService, useValue: ha },
        { provide: HaTokenGate, useValue: gate },
      ],
    }).compile();
    const service = app.get(LiveService);
    service.onModuleInit();
    const changed = jest.fn();
    service.changes$.subscribe(changed);

    gate.refused("Invalid access token");
    jest.advanceTimersByTime(LIVE_DEBOUNCE_MS);

    expect(changed).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledWith({ ids: null, isSwitchOnly: false });
    jest.useRealTimers();
  });

  it("says when a burst was nothing but switching; a save in it, a plan or a reconnect is more", () => {
    jest.useFakeTimers();
    const handlers = new Map<string, HaEventHandler>();
    let restored: () => void = () => undefined;
    const ha = {
      subscribe: ({ eventType, handler }: HaSubscribeOptions) => handlers.set(eventType, handler),
      onRestored: (handler: () => void) => (restored = handler),
      onEventDropped: () => undefined,
    } as unknown as HaConnectionService;
    const service = new LiveService(ha);
    service.onModuleInit();
    const changes: LiveChange[] = [];
    service.changes$.subscribe((change) => changes.push(change));
    const goes = (entity_id: string, from: string, to: string) =>
      handlers.get("state_changed")?.({
        event_type: "state_changed",
        data: {
          entity_id,
          old_state: { state: from, attributes: {} },
          new_state: { state: to, attributes: {} },
        },
      });
    const settle = () => jest.advanceTimersByTime(LIVE_DEBOUNCE_MS);

    goes("input_boolean.gast", "off", "on");
    goes("script.abend", "off", "on");
    settle();
    goes("input_boolean.gast", "on", "off");
    goes("automation.licht", "on", "unavailable");
    goes("automation.licht", "unavailable", "on");
    settle();
    // The burst before does not stick to the next one
    goes("input_boolean.gast", "off", "on");
    settle();
    goes("input_boolean.gast", "on", "off");
    service.notify();
    settle();
    goes("input_boolean.gast", "off", "on");
    restored();
    settle();

    expect(changes).toEqual([
      { ids: ["input_boolean.gast", "script.abend"], isSwitchOnly: true },
      { ids: ["input_boolean.gast", "automation.licht"], isSwitchOnly: false },
      { ids: ["input_boolean.gast"], isSwitchOnly: true },
      { ids: null, isSwitchOnly: false },
      { ids: null, isSwitchOnly: false },
    ]);
    jest.useRealTimers();
  });

  it("says once after a burst of skipped events that a change may be missing, reloads nothing", () => {
    jest.useFakeTimers();
    let dropped: () => void = () => undefined;
    const ha = {
      subscribe: () => undefined,
      onRestored: () => undefined,
      onEventDropped: (handler: () => void) => {
        dropped = handler;
      },
    } as unknown as HaConnectionService;
    const service = new LiveService(ha);
    service.onModuleInit();
    const skipped = jest.fn();
    const changed = jest.fn();
    const cleared = jest.fn();
    service.skipped$.subscribe(skipped);
    service.changes$.subscribe(changed);
    service.eachChange$.subscribe(cleared);

    dropped();
    dropped();
    jest.advanceTimersByTime(LIVE_DEBOUNCE_MS);

    expect(skipped).toHaveBeenCalledTimes(1);
    // No reload for the UI; caches read again, as after any change (it may have been one)
    expect(changed).not.toHaveBeenCalled();
    expect(cleared).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });

  it("reads again after the connection was down: nobody heard what changed meanwhile", () => {
    jest.useFakeTimers();
    let restored: () => void = () => undefined;
    const ha = {
      subscribe: () => undefined,
      onRestored: (handler: () => void) => (restored = handler),
      onEventDropped: () => undefined,
    } as unknown as HaConnectionService;
    const service = new LiveService(ha);
    service.onModuleInit();
    const changed = jest.fn();
    service.changes$.subscribe(changed);

    restored();
    jest.advanceTimersByTime(LIVE_DEBOUNCE_MS);

    expect(changed).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it("names each automation once after a burst of its runs, every automation on its own", () => {
    jest.useFakeTimers();
    let stateHandler: HaEventHandler = () => undefined;
    const ha = {
      subscribe: ({ eventType, handler }: HaSubscribeOptions) => {
        if (eventType === "state_changed") stateHandler = handler;
      },
      onRestored: () => undefined,
      onEventDropped: () => undefined,
    } as unknown as HaConnectionService;
    const service = new LiveService(ha);
    service.onModuleInit();
    const runs: string[] = [];
    const changed = jest.fn();
    service.runs$.subscribe((entityId) => runs.push(entityId));
    service.changes$.subscribe(changed);

    const run = (entityId: string, current: number) =>
      stateHandler({
        event_type: "state_changed",
        data: {
          entity_id: entityId,
          old_state: { state: "on", attributes: { current: current === 1 ? 0 : 1 } },
          new_state: { state: "on", attributes: { current } },
        },
      });

    run("automation.licht", 1);
    jest.advanceTimersByTime(LIVE_DEBOUNCE_MS / 2);
    run("automation.licht", 0);
    run("automation.flur", 1);
    jest.advanceTimersByTime(LIVE_DEBOUNCE_MS);

    expect(runs.sort()).toEqual(["automation.flur", "automation.licht"]);
    // A run reloads no list: only the history of that entry
    expect(changed).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it("says once after a burst that a group may count as something else, never for a value alone", () => {
    jest.useFakeTimers();
    let stateHandler: HaEventHandler = () => undefined;
    const ha = {
      subscribe: ({ eventType, handler }: HaSubscribeOptions) => {
        if (eventType === "state_changed") stateHandler = handler;
      },
      onRestored: () => undefined,
      onEventDropped: () => undefined,
    } as unknown as HaConnectionService;
    const service = new LiveService(ha);
    service.onModuleInit();
    const groups = jest.fn();
    const changed = jest.fn();
    service.groups$.subscribe(groups);
    service.changes$.subscribe(changed);

    const group = (state: string, memberIds: string[] | null) => ({
      state,
      attributes: memberIds ? { entity_id: memberIds } : { restored: true },
    });
    const send = (oldState: unknown, newState: unknown) =>
      stateHandler({
        event_type: "state_changed",
        data: { entity_id: "binary_sensor.melder", old_state: oldState, new_state: newState },
      });

    // A member's motion turns the group on: no reason to read every state again
    send(group("off", ["binary_sensor.flur"]), group("on", ["binary_sensor.flur"]));
    jest.advanceTimersByTime(LIVE_DEBOUNCE_MS);
    expect(groups).not.toHaveBeenCalled();

    // Its members were changed in HA: HA takes the group away and brings it back with the new ones
    send(group("on", ["binary_sensor.flur"]), group("unavailable", null));
    jest.advanceTimersByTime(LIVE_DEBOUNCE_MS / 2);
    send(group("unavailable", null), group("off", ["binary_sensor.flur", "binary_sensor.bad"]));
    jest.advanceTimersByTime(LIVE_DEBOUNCE_MS);

    expect(groups).toHaveBeenCalledTimes(1);
    // A group of sensors is no shown domain: the lists do not reload for it
    expect(changed).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  describe("values of entities (0.17-Fund 12)", () => {
    afterEach(() => jest.useRealTimers());

    function setup() {
      jest.useFakeTimers();
      const handlers = new Map<string, HaEventHandler>();
      const ha = {
        subscribe: ({ eventType, handler }: HaSubscribeOptions) => handlers.set(eventType, handler),
        onRestored: () => undefined,
        onEventDropped: () => undefined,
      } as unknown as HaConnectionService;
      const service = new LiveService(ha);
      service.onModuleInit();
      const batches: LiveStates[] = [];
      service.states$.subscribe((batch) => batches.push(batch));
      const change = (entityId: string, state: string) =>
        handlers.get("state_changed")?.({
          event_type: "state_changed",
          data: { entity_id: entityId, old_state: null, new_state: { state, attributes: {} } },
        });
      return { service, batches, change };
    }

    it("collects nothing while no browser listens", () => {
      const { service, batches, change } = setup();
      change("sensor.a", "1");
      jest.advanceTimersByTime(LIVE_STATES_MS * 3);
      expect(batches).toEqual([]);
      service.onModuleDestroy();
    });

    it("sends one batch per period with the newest value per entity, none without a change", () => {
      const { service, batches, change } = setup();
      service.listen();
      change("sensor.a", "1");
      change("sensor.b", "5");
      change("sensor.a", "2");

      jest.advanceTimersByTime(LIVE_STATES_MS);
      expect(batches).toHaveLength(1);
      expect(batches[0]?.states.map((item) => [item.entityId, item.state])).toEqual([
        ["sensor.b", "5"],
        ["sensor.a", "2"],
      ]);
      expect(batches[0]?.isTrimmed).toBe(false);

      jest.advanceTimersByTime(LIVE_STATES_MS * 3);
      expect(batches).toHaveLength(1);
      service.unlisten();
    });

    it("keeps the entities changed last when more changed, and says it was trimmed", () => {
      const { service, batches, change } = setup();
      service.listen();
      for (let index = 0; index < LIVE_STATES_MAX + 20; index++) change(`sensor.s${index}`, "1");

      jest.advanceTimersByTime(LIVE_STATES_MS);

      expect(batches[0]?.states).toHaveLength(LIVE_STATES_MAX);
      expect(batches[0]?.states[0]?.entityId).toBe("sensor.s20");
      expect(batches[0]?.isTrimmed).toBe(true);
      service.unlisten();
    });

    it("stops and forgets once the last browser left", () => {
      const { service, batches, change } = setup();
      service.listen();
      service.listen();
      change("sensor.a", "1");
      service.unlisten();
      service.unlisten();
      jest.advanceTimersByTime(LIVE_STATES_MS * 2);
      expect(batches).toEqual([]);

      service.listen();
      jest.advanceTimersByTime(LIVE_STATES_MS);
      expect(batches).toEqual([]);
      service.unlisten();
    });
  });
});
