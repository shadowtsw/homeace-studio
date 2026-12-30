import { configAtRunOf, flowPartOf } from "./run-config";

const automation = (config: Record<string, unknown>) => flowPartOf({ kind: "automation", config });

/** Whether a run with `ran` ran the automation as it is with `now`. */
const atRun = (ran: unknown, now: Record<string, unknown>) =>
  configAtRunOf({ kind: "automation", ran, current: automation(now) });

const LIGHTS = {
  id: "1700000000000",
  alias: "Flur Licht",
  triggers: [{ trigger: "state", entity_id: "binary_sensor.motion", to: "on" }],
  conditions: [],
  actions: [
    { action: "light.turn_on", target: { entity_id: "light.hall" } },
    { delay: { minutes: 2 } },
    { action: "light.turn_off", target: { entity_id: "light.hall" } },
  ],
};

describe("configAtRunOf", () => {
  it("knows a run ran the flow as it is now, whatever the order of its keys", () => {
    const reordered = {
      actions: LIGHTS.actions.map((step) => Object.fromEntries(Object.entries(step).reverse())),
      conditions: [],
      triggers: LIGHTS.triggers,
    };

    expect(atRun(reordered, LIGHTS)).toBe("current");
  });

  // Session 213, measured on HA 2026.12.3: HA records the same paths for a single item as for a list of one,
  // and its own editor writes the list (counter-review of old runs, finding 2)
  it("counts a single item written by hand the same as a list of one, also nested", () => {
    const byHand = {
      id: "1",
      alias: "By hand",
      trigger: { platform: "state", entity_id: "input_boolean.key", to: "on" },
      condition: { condition: "state", entity_id: "input_boolean.key", state: "on" },
      action: {
        if: { condition: "state", entity_id: "input_boolean.key", state: "on" },
        then: { service: "input_boolean.turn_on", target: { entity_id: "input_boolean.l1" } },
      },
    };
    const savedInHa = {
      id: "1",
      alias: "By hand",
      description: "",
      triggers: [{ trigger: "state", entity_id: "input_boolean.key", to: "on" }],
      conditions: [{ condition: "state", entity_id: "input_boolean.key", state: "on" }],
      actions: [
        {
          if: [{ condition: "state", entity_id: "input_boolean.key", state: "on" }],
          then: [{ action: "input_boolean.turn_on", target: { entity_id: "input_boolean.l1" } }],
        },
      ],
      mode: "single",
    };

    expect(atRun(byHand, savedInHa)).toBe("current");
    expect(
      atRun(
        { ...byHand, action: { sequence: { delay: 1 } } },
        { ...savedInHa, actions: [{ sequence: [{ delay: 1 }] }] },
      ),
    ).toBe("current");
    // A second step is still a change
    expect(atRun(byHand, { ...savedInHa, actions: [...savedInHa.actions, { delay: 1 }] })).toBe(
      "older",
    );
  });

  it("knows a run is older when a step came in between (a new blueprint version, Fund F1)", () => {
    const now = {
      ...LIGHTS,
      actions: [LIGHTS.actions[0], { action: "notify.notify" }, ...LIGHTS.actions.slice(1)],
    };

    expect(atRun(LIGHTS, now)).toBe("older");
  });

  it("knows a run is older when only a value changed: the block shows the new one", () => {
    const now = {
      ...LIGHTS,
      triggers: [{ trigger: "state", entity_id: "binary_sensor.door", to: "on" }],
    };

    expect(atRun(LIGHTS, now)).toBe("older");
  });

  it("knows a run is older when a trigger went, the next one moved up", () => {
    const two = { ...LIGHTS, triggers: [...LIGHTS.triggers, { trigger: "sun", event: "sunset" }] };

    expect(atRun(two, LIGHTS)).toBe("older");
  });

  it("counts a step switched off as a change: HA skips it", () => {
    const now = {
      ...LIGHTS,
      actions: [{ ...LIGHTS.actions[0], enabled: false }, ...LIGHTS.actions.slice(1)],
    };

    expect(atRun(LIGHTS, now)).toBe("older");
  });

  it("leaves out what moves no step: name, description, mode, variables, kept runs", () => {
    const now = {
      ...LIGHTS,
      alias: "Hall light",
      description: "Made in HomeAce",
      mode: "restart",
      variables: { brightness: 80 },
      trace: { stored_traces: 20 },
    };

    expect(atRun(LIGHTS, now)).toBe("current");
  });

  it("leaves out the names of steps, triggers, conditions and options, also nested", () => {
    const nested = (alias?: string) => ({
      triggers: [{ trigger: "sun", event: "sunset", ...(alias ? { alias } : {}) }],
      conditions: [{ condition: "or", alias, conditions: [{ condition: "state", alias }] }],
      actions: [
        {
          alias,
          choose: [
            {
              alias,
              conditions: [{ condition: "trigger", id: "a", alias }],
              sequence: [{ alias, delay: 1 }],
            },
          ],
          // oxlint-disable-next-line unicorn/no-thenable
          default: [{ if: [{ condition: "state", alias }], then: [{ alias, delay: 2 }] }],
        },
        { repeat: { while: [{ condition: "state", alias }], sequence: [{ alias, delay: 3 }] } },
        { wait_for_trigger: [{ trigger: "state", alias }] },
        {
          wait_template: "{{ x }}",
          timeout: 5,
          on_complete: [{ alias, delay: 5 }],
          on_timeout: [{ alias, delay: 6 }],
        },
        { parallel: [{ sequence: [{ alias, delay: 4 }] }] },
      ],
    });

    expect(atRun(nested("Alt"), nested("Neu"))).toBe("current");
  });

  it("keeps a value called alias inside the data of a step: it is a value, no name", () => {
    const withData = (alias: string) => ({
      ...LIGHTS,
      actions: [{ action: "script.turn_on", data: { variables: { alias } } }],
    });

    expect(atRun(withData("a"), withData("b"))).toBe("older");
  });

  it("counts HA's older spelling the same as the newer one", () => {
    const older = {
      trigger: [{ platform: "state", entity_id: "binary_sensor.motion", to: "on" }],
      condition: [],
      action: [
        { service: "light.turn_on", target: { entity_id: "light.hall" } },
        { delay: { minutes: 2 } },
        { service: "light.turn_off", target: { entity_id: "light.hall" } },
      ],
    };

    expect(atRun(older, LIGHTS)).toBe("current");
  });

  it("counts a missing list of conditions as an empty one", () => {
    const without: Record<string, unknown> = { ...LIGHTS };
    delete without.conditions;

    expect(atRun(without, LIGHTS)).toBe("current");
  });

  it("cannot tell without the config of the run (a summary, HA dropped the run)", () => {
    expect(atRun(undefined, LIGHTS)).toBe("unknown");
  });

  it("cannot tell without today's flow: known only by its ID, or not filled in", () => {
    expect(atRun(LIGHTS, { id: "1700000000000" })).toBe("unknown");
    expect(atRun(LIGHTS, { use_blueprint: { path: "a.yaml", input: {} } })).toBe("unknown");
  });

  it("compares a script by its sequence", () => {
    const script = (delay: number) => ({ alias: "Abend", sequence: [{ delay }] });
    const current = flowPartOf({ kind: "script", config: script(1) });

    expect(configAtRunOf({ kind: "script", ran: script(1), current })).toBe("current");
    expect(configAtRunOf({ kind: "script", ran: script(2), current })).toBe("older");
    expect(flowPartOf({ kind: "script", config: { alias: "Abend" } })).toBeNull();
  });
});
