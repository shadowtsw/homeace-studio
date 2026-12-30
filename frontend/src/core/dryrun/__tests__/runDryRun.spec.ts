// Copied from core/dryrun/__tests__/runDryRun.spec.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { describe, expect, it } from "vitest";

import {
  MAX_STEPS,
  MAX_TRACED_ROUNDS,
  OUTCOME,
  QUESTION_KIND,
  REASON,
  STEP_STATUS,
  type DryRunClock,
  type DryRunInput,
  type DryRunResult,
  type DryRunState,
  type Weekday,
} from "../dryrunFormat";
import { runDryRun, runDryRunAsking } from "../runDryRun";

const NOW = Date.parse("2026-11-30T07:30:00Z");

function clock(time: string, weekday: Weekday = "mon"): DryRunClock {
  const [hours = 0, minutes = 0, seconds = 0] = time.split(":").map(Number);
  return { epochMs: NOW, weekday, secondsOfDay: hours * 3600 + minutes * 60 + seconds };
}

const minutesAgo = (minutes: number) => NOW - minutes * 60_000;

function run(config: unknown, options: Partial<DryRunInput> = {}): DryRunResult {
  return runDryRun({ config, states: {}, trigger: { kind: "trigger", index: 0 }, ...options });
}

const status = (result: DryRunResult, path: string) => result.blocks[path]?.status;
const passed = (result: DryRunResult, path: string) => result.blocks[path]?.passed;
const reasonOf = (result: DryRunResult, path: string) => result.blocks[path]?.reason?.code;
const callNames = (result: DryRunResult) => result.calls.map((call) => call.name);

const on: DryRunState = { state: "on" };
const off: DryRunState = { state: "off" };

/** The demo's terrace light: motion → light on, wait, light off. */
const TERRACE_LIGHT = {
  alias: "Terrace light on motion",
  triggers: [{ trigger: "state", entity_id: "binary_sensor.terrace_motion", to: "on" }],
  conditions: [
    { condition: "state", entity_id: "input_boolean.guest_mode", state: "off" },
    { condition: "numeric_state", entity_id: "sensor.terrace_lux", below: 30 },
  ],
  actions: [
    {
      action: "light.turn_on",
      target: { entity_id: "light.terrace" },
      data: { brightness_pct: 60 },
    },
    { delay: { hours: 0, minutes: 5, seconds: 0 } },
    { action: "light.turn_off", target: { entity_id: "light.terrace" } },
  ],
};

const TERRACE_STATES = {
  "input_boolean.guest_mode": off,
  "sensor.terrace_lux": { state: "12" },
};

describe("a plain automation", () => {
  it("runs every action in order and only notes the calls", () => {
    const result = run(TERRACE_LIGHT, { states: TERRACE_STATES });

    expect(result.outcome).toBe(OUTCOME.done);
    expect(callNames(result)).toEqual(["light.turn_on", "light.turn_off"]);
    expect(result.calls[0]).toMatchObject({
      path: "actions.0",
      kind: "service",
      entityIds: ["light.terrace"],
      data: { brightness_pct: 60 },
    });
    expect(status(result, "triggers.0")).toBe(STEP_STATUS.ran);
    expect(reasonOf(result, "triggers.0")).toBe(REASON.fired);
    expect(passed(result, "conditions.0")).toBe(true);
    expect(result.blocks["conditions.1"]?.reason?.params).toMatchObject({ value: 12, below: 30 });
    expect(result.blocks["actions.1"]?.reason).toEqual({
      code: REASON.delaySkipped,
      params: { seconds: 300 },
    });
    expect(result.questions).toEqual([]);
  });

  it("stops at the first condition that fails; the rest is not reached", () => {
    const states = { ...TERRACE_STATES, "input_boolean.guest_mode": on };
    const result = run(TERRACE_LIGHT, { states });

    expect(result.outcome).toBe(OUTCOME.conditionsFailed);
    expect(passed(result, "conditions.0")).toBe(false);
    expect(result.blocks["conditions.0"]?.reason?.params).toMatchObject({
      entity: "input_boolean.guest_mode",
      actual: "on",
      expected: "off",
    });
    expect(status(result, "conditions.1")).toBe(STEP_STATUS.notReached);
    expect(status(result, "actions.0")).toBe(STEP_STATUS.notReached);
    expect(result.calls).toEqual([]);
  });

  it("counts an unknown entity or a value that is no number as an error, as HA does", () => {
    const missing = run(TERRACE_LIGHT, { states: { "input_boolean.guest_mode": off } });
    expect(missing.outcome).toBe(OUTCOME.conditionsFailed);
    expect(missing.blocks["conditions.1"]).toMatchObject({ isError: true, passed: false });
    expect(reasonOf(missing, "conditions.1")).toBe(REASON.entityMissing);

    const states = { ...TERRACE_STATES, "sensor.terrace_lux": { state: "unavailable" } };
    const noNumber = run(TERRACE_LIGHT, { states });
    expect(reasonOf(noNumber, "conditions.1")).toBe(REASON.notNumber);
  });

  it("an error does not stop the other conditions of the automation, but it still fails", () => {
    const config = {
      ...TERRACE_LIGHT,
      conditions: [
        { condition: "numeric_state", entity_id: "sensor.gone", above: 1 },
        { condition: "state", entity_id: "input_boolean.guest_mode", state: "off" },
      ],
    };
    const result = run(config, { states: TERRACE_STATES });

    expect(result.outcome).toBe(OUTCOME.conditionsFailed);
    expect(passed(result, "conditions.1")).toBe(true);
  });

  it("a manual run skips the conditions like HA's “Run actions”, or checks them when asked", () => {
    const states = { ...TERRACE_STATES, "input_boolean.guest_mode": on };
    const manual = run(TERRACE_LIGHT, { states, trigger: { kind: "manual" } });

    expect(manual.outcome).toBe(OUTCOME.done);
    expect(status(manual, "triggers.0")).toBe(STEP_STATUS.skipped);
    expect(reasonOf(manual, "conditions.0")).toBe(REASON.manualRun);
    expect(callNames(manual)).toEqual(["light.turn_on", "light.turn_off"]);

    const checked = run(TERRACE_LIGHT, {
      states,
      trigger: { kind: "manual", withConditions: true },
    });
    expect(checked.outcome).toBe(OUTCOME.conditionsFailed);
  });

  it("reads the old key style with the paths the config really has", () => {
    const config = {
      trigger: { platform: "state", entity_id: "binary_sensor.door", to: "on" },
      condition: { condition: "state", entity_id: "input_boolean.guest_mode", state: "off" },
      action: [{ service: "light.turn_on", entity_id: "light.hall" }],
    };
    const result = run(config, { states: TERRACE_STATES });

    expect(result.outcome).toBe(OUTCOME.done);
    expect(status(result, "trigger.0")).toBe(STEP_STATUS.ran);
    expect(passed(result, "condition.0")).toBe(true);
    expect(result.calls[0]).toMatchObject({ path: "action.0", entityIds: ["light.hall"] });
  });

  it("runs a script's sequence", () => {
    const result = run(
      { sequence: [{ action: "scene.turn_on", target: { entity_id: "scene.evening" } }] },
      { trigger: { kind: "manual" } },
    );

    expect(result.outcome).toBe(OUTCOME.done);
    expect(result.calls[0]?.path).toBe("sequence.0");
  });
});

describe("branches", () => {
  const LAWN = {
    triggers: [{ trigger: "time", at: "05:30:00" }],
    actions: [
      { action: "switch.turn_on", target: { entity_id: "switch.sprinkler" } },
      {
        if: [{ condition: "numeric_state", entity_id: "sensor.lawn_moisture", below: 20 }],
        // oxlint-disable-next-line unicorn/no-thenable
        then: [{ delay: { minutes: 30 } }],
        else: [{ delay: { minutes: 15 } }],
      },
      { action: "switch.turn_off", target: { entity_id: "switch.sprinkler" } },
    ],
  };

  it("if takes then when its conditions pass and skips else", () => {
    const result = run(LAWN, { states: { "sensor.lawn_moisture": { state: "12.5" } } });

    expect(reasonOf(result, "actions.1")).toBe(REASON.thenTaken);
    expect(status(result, "actions.1.then.0")).toBe(STEP_STATUS.ran);
    expect(status(result, "actions.1.else.0")).toBe(STEP_STATUS.skipped);
    expect(status(result, "actions.2")).toBe(STEP_STATUS.ran);
  });

  it("if takes else when they fail, and also on an error, as HA does", () => {
    const dry = run(LAWN, { states: { "sensor.lawn_moisture": { state: "40" } } });
    expect(reasonOf(dry, "actions.1")).toBe(REASON.elseTaken);
    expect(status(dry, "actions.1.then.0")).toBe(STEP_STATUS.skipped);

    const broken = run(LAWN, { states: { "sensor.lawn_moisture": { state: "unknown" } } });
    expect(status(broken, "actions.1.else.0")).toBe(STEP_STATUS.ran);
    expect(broken.blocks["actions.1.if.0"]?.isError).toBe(true);
  });

  const MODES = {
    triggers: [{ trigger: "state", entity_id: "input_select.mode" }],
    actions: [
      {
        choose: [
          {
            conditions: [{ condition: "state", entity_id: "input_select.mode", state: "away" }],
            sequence: [{ action: "climate.set_preset_mode", data: { preset_mode: "away" } }],
          },
          {
            conditions: {
              condition: "state",
              entity_id: "input_select.mode",
              state: ["home", "guests"],
            },
            sequence: [{ action: "climate.set_preset_mode", data: { preset_mode: "home" } }],
          },
          {
            conditions: [{ condition: "state", entity_id: "input_select.mode", state: "guests" }],
            sequence: [{ action: "light.turn_on" }],
          },
        ],
        default: [{ action: "notify.notify", data: { message: "?" } }],
      },
    ],
  };

  it("choose takes the first option that passes and does not look at the later ones", () => {
    const result = run(MODES, { states: { "input_select.mode": { state: "guests" } } });

    expect(result.blocks["actions.0"]?.reason).toEqual({
      code: REASON.optionChosen,
      params: { option: 2 },
    });
    expect(passed(result, "actions.0.choose.0.conditions.0")).toBe(false);
    expect(status(result, "actions.0.choose.0.sequence.0")).toBe(STEP_STATUS.skipped);
    expect(status(result, "actions.0.choose.1.sequence.0")).toBe(STEP_STATUS.ran);
    // Would pass too, but HA never checks it.
    expect(status(result, "actions.0.choose.2.conditions.0")).toBe(STEP_STATUS.skipped);
    expect(status(result, "actions.0.default.0")).toBe(STEP_STATUS.skipped);
    expect(result.calls.map((call) => call.data)).toEqual([{ preset_mode: "home" }]);
  });

  it("choose falls back to default when no option passes", () => {
    const result = run(MODES, { states: { "input_select.mode": { state: "night" } } });

    expect(reasonOf(result, "actions.0")).toBe(REASON.defaultChosen);
    expect(callNames(result)).toEqual(["notify.notify"]);
  });

  it("checks the trigger condition against this run's trigger id, or its place without one", () => {
    const config = {
      triggers: [
        { trigger: "state", entity_id: "binary_sensor.door", to: "on", id: "opened" },
        { trigger: "state", entity_id: "binary_sensor.door", to: "off" },
      ],
      actions: [
        {
          if: [{ condition: "trigger", id: "opened" }],
          // oxlint-disable-next-line unicorn/no-thenable
          then: [{ action: "light.turn_on" }],
          else: [{ action: "light.turn_off" }],
        },
        // oxlint-disable-next-line unicorn/no-thenable
        { if: [{ condition: "trigger", id: ["1", "other"] }], then: [{ action: "lock.lock" }] },
      ],
    };

    expect(callNames(run(config))).toEqual(["light.turn_on"]);
    expect(callNames(run(config, { trigger: { kind: "trigger", index: 1 } }))).toEqual([
      "light.turn_off",
      "lock.lock",
    ]);
    const manual = run(config, { trigger: { kind: "manual" } });
    expect(callNames(manual)).toEqual(["light.turn_off"]);
    expect(reasonOf(manual, "actions.1")).toBe(REASON.noBranch);
  });

  it("works out and / or / not, and the and: shorthand", () => {
    const config = {
      triggers: [{ trigger: "state", entity_id: "binary_sensor.door" }],
      conditions: [
        {
          condition: "or",
          conditions: [
            { condition: "state", entity_id: "light.a", state: "on" },
            { condition: "state", entity_id: "light.b", state: "on" },
            { condition: "state", entity_id: "light.c", state: "on" },
          ],
        },
        {
          condition: "not",
          conditions: [{ condition: "state", entity_id: "light.c", state: "on" }],
        },
        { and: [{ condition: "state", entity_id: "light.b", state: "on" }] },
      ],
      actions: [{ action: "light.turn_off" }],
    };
    const result = run(config, { states: { "light.a": off, "light.b": on, "light.c": off } });

    expect(result.outcome).toBe(OUTCOME.done);
    expect(reasonOf(result, "conditions.0")).toBe(REASON.onePassed);
    expect(status(result, "conditions.0.conditions.2")).toBe(STEP_STATUS.notReached);
    expect(passed(result, "conditions.1")).toBe(true);
    expect(passed(result, "conditions.2.and.0")).toBe(true);
  });
});

describe("conditions with time", () => {
  const WORKDAY_MORNING = {
    triggers: [{ trigger: "time", at: "07:00:00" }],
    conditions: [
      {
        condition: "time",
        after: "06:00",
        before: "09:00:00",
        weekday: ["mon", "tue", "wed", "thu", "fri"],
      },
    ],
    actions: [{ action: "cover.open_cover" }],
  };

  it("checks the time window and the weekdays", () => {
    expect(run(WORKDAY_MORNING, { clock: clock("07:30:00") }).outcome).toBe(OUTCOME.done);

    const late = run(WORKDAY_MORNING, { clock: clock("09:00:00") });
    expect(late.outcome).toBe(OUTCOME.conditionsFailed);
    expect(late.blocks["conditions.0"]?.reason).toMatchObject({
      code: REASON.timeOutside,
      params: { now: "09:00:00", after: "06:00:00", before: "09:00:00" },
    });

    const sunday = run(WORKDAY_MORNING, { clock: clock("07:30:00", "sun") });
    expect(reasonOf(sunday, "conditions.0")).toBe(REASON.weekdayOther);
  });

  it("a window over midnight, and a time from an input_datetime", () => {
    const night = {
      ...WORKDAY_MORNING,
      conditions: [{ condition: "time", after: "input_datetime.night_from", before: "06:00" }],
    };
    const states = { "input_datetime.night_from": { state: "22:30:00" } };

    expect(run(night, { states, clock: clock("23:10:00") }).outcome).toBe(OUTCOME.done);
    expect(run(night, { states, clock: clock("05:59:59") }).outcome).toBe(OUTCOME.done);
    expect(run(night, { states, clock: clock("12:00:00") }).outcome).toBe(OUTCOME.conditionsFailed);
  });

  it("asks when it has no clock", () => {
    const result = run(WORKDAY_MORNING);

    expect(result.outcome).toBe(OUTCOME.done);
    expect(status(result, "conditions.0")).toBe(STEP_STATUS.assumed);
    expect(result.questions).toMatchObject([
      { id: "conditions.0", kind: QUESTION_KIND.condition, type: "time", assumed: true },
    ]);
  });

  it("state with for: from the time of the last change", () => {
    const config = {
      triggers: [{ trigger: "time_pattern", minutes: "/5" }],
      conditions: [
        {
          condition: "state",
          entity_id: "binary_sensor.window",
          state: "on",
          for: { minutes: 10 },
        },
      ],
      actions: [{ action: "climate.turn_off" }],
    };
    const held = { "binary_sensor.window": { state: "on", lastChanged: minutesAgo(12) } };
    const fresh = {
      "binary_sensor.window": { state: "on", lastChanged: new Date(minutesAgo(3)).toISOString() },
    };

    const long = run(config, { states: held, clock: clock("07:30:00") });
    expect(long.outcome).toBe(OUTCOME.done);
    expect(long.blocks["conditions.0"]?.reason?.params).toMatchObject({ held: 720, needed: 600 });

    expect(run(config, { states: fresh, clock: clock("07:30:00") }).outcome).toBe(
      OUTCOME.conditionsFailed,
    );

    const unknown = run(config, {
      states: { "binary_sensor.window": on },
      clock: clock("07:30:00"),
    });
    expect(unknown.questions[0]).toMatchObject({ id: "conditions.0", type: "state_for" });
  });
});

describe("what the engine cannot work out", () => {
  const NIGHT_LIGHT = {
    triggers: [{ trigger: "state", entity_id: "binary_sensor.hallway_motion", to: "on" }],
    conditions: [{ condition: "sun", after: "sunset" }, "{{ is_state('person.anna', 'home') }}"],
    actions: [{ action: "light.turn_on", target: { entity_id: "light.hallway" } }],
  };

  it("asks, takes the likely answer and marks it as assumed", () => {
    const result = run(NIGHT_LIGHT);

    expect(result.outcome).toBe(OUTCOME.done);
    expect(status(result, "conditions.0")).toBe(STEP_STATUS.assumed);
    expect(status(result, "conditions.1")).toBe(STEP_STATUS.assumed);
    expect(result.questions.map((question) => [question.id, question.type])).toEqual([
      ["conditions.0", "sun"],
      ["conditions.1", "template"],
    ]);
  });

  it("asks the template shorthand of a condition action too", () => {
    const config = {
      triggers: [{ trigger: "state", entity_id: "binary_sensor.door" }],
      actions: [{ condition: "{{ now().hour > 6 }}" }, { action: "light.turn_on" }],
    };
    const result = run(config, { answers: { "actions.0": false } });

    expect(result.questions[0]).toMatchObject({ id: "actions.0", type: "template" });
    expect(result.outcome).toBe(OUTCOME.stoppedByCondition);
  });

  it("an answer decides, and the question says which answer was used", () => {
    const result = run(NIGHT_LIGHT, { answers: { "conditions.1": false } });

    expect(result.outcome).toBe(OUTCOME.conditionsFailed);
    expect(result.blocks["conditions.1"]).toMatchObject({ passed: false, isAnswered: true });
    expect(result.questions[1]).toMatchObject({ id: "conditions.1", answer: false });
  });

  it("ignores an answer of the wrong kind", () => {
    const result = run(NIGHT_LIGHT, { answers: { "conditions.1": "comes" } });

    expect(status(result, "conditions.1")).toBe(STEP_STATUS.assumed);
    expect(result.questions[1]?.answer).toBeUndefined();
  });

  it("an unknown action or condition is marked unknown and the run goes on", () => {
    const config = {
      triggers: [{ trigger: "homeassistant", event: "start" }],
      conditions: [{ condition: "future_kind", value: 1 }],
      actions: [{ fancy_new_step: { a: 1 } }, { action: "light.turn_on" }],
    };
    const result = run(config);

    expect(status(result, "conditions.0")).toBe(STEP_STATUS.unknown);
    expect(status(result, "actions.0")).toBe(STEP_STATUS.unknown);
    expect(result.blocks["actions.0"]?.reason?.params).toEqual({ kind: "fancy_new_step" });
    expect(callNames(result)).toEqual(["light.turn_on"]);
  });

  it("switched-off blocks are skipped and do not count", () => {
    const config = {
      triggers: [{ trigger: "state", entity_id: "binary_sensor.door" }],
      conditions: [{ condition: "state", entity_id: "light.a", state: "on", enabled: false }],
      actions: [
        { action: "light.turn_on", enabled: false },
        {
          if: [{ condition: "state", entity_id: "light.a", state: "on", enabled: false }],
          // oxlint-disable-next-line unicorn/no-thenable
          then: [{ action: "lock.lock" }],
          enabled: false,
        },
        { action: "light.turn_off" },
      ],
    };
    const result = run(config, { states: { "light.a": off } });

    expect(result.outcome).toBe(OUTCOME.done);
    expect(reasonOf(result, "conditions.0")).toBe(REASON.disabled);
    expect(status(result, "actions.0")).toBe(STEP_STATUS.skipped);
    expect(status(result, "actions.1.then.0")).toBe(STEP_STATUS.skipped);
    expect(callNames(result)).toEqual(["light.turn_off"]);
  });
});

describe("repeat, wait and stop", () => {
  const withActions = (actions: unknown[]) => ({
    triggers: [{ trigger: "state", entity_id: "binary_sensor.door" }],
    actions,
  });

  it("counts each block once per run (found by the trace counter-check)", () => {
    const result = run(
      withActions([
        { delay: 0 },
        // oxlint-disable-next-line unicorn/no-thenable
        { if: [], then: [{ event: "a" }] },
        { repeat: { count: 1, sequence: [{ event: "b" }] } },
        { parallel: [{ event: "c" }] },
      ]),
    );

    expect(Object.values(result.blocks).map((block) => block.runs)).toEqual(
      Object.values(result.blocks).map((block) => (block.section === "trigger" ? 1 : 1)),
    );
  });

  it("repeat count runs the sequence that often; a long count is traced only in part", () => {
    const three = run(
      withActions([{ repeat: { count: 3, sequence: [{ action: "light.toggle" }] } }]),
    );
    expect(callNames(three)).toEqual(["light.toggle", "light.toggle", "light.toggle"]);
    expect(three.blocks["actions.0.repeat.sequence.0"]?.runs).toBe(3);

    const many = run(
      withActions([{ repeat: { count: 5000, sequence: [{ action: "light.toggle" }] } }]),
    );
    expect(many.calls).toHaveLength(MAX_TRACED_ROUNDS);
    expect(many.blocks["actions.0"]?.reason?.params).toEqual({
      times: 1000,
      shown: MAX_TRACED_ROUNDS,
    });
  });

  it("for_each counts its list; a template list is asked", () => {
    const list = run(
      withActions([{ repeat: { for_each: ["a", "b"], sequence: [{ action: "notify.a" }] } }]),
    );
    expect(list.calls).toHaveLength(2);

    const template = withActions([
      { repeat: { for_each: "{{ battery_due }}", sequence: [{ action: "notify.a" }] } },
    ]);
    const asked = run(template);
    expect(status(asked, "actions.0")).toBe(STEP_STATUS.assumed);
    expect(asked.questions).toMatchObject([
      { id: "actions.0", kind: QUESTION_KIND.repeat, type: "for_each", assumed: 1 },
    ]);

    const none = run(template, { answers: { "actions.0": 0 } });
    expect(none.calls).toEqual([]);
    expect(status(none, "actions.0.repeat.sequence.0")).toBe(STEP_STATUS.skipped);
  });

  it("while that fails at once runs no round; until that passes at once runs one", () => {
    const states = { "light.a": off };
    const whileOn = run(
      withActions([
        {
          repeat: {
            while: [{ condition: "state", entity_id: "light.a", state: "on" }],
            sequence: [{ action: "light.turn_off" }],
          },
        },
      ]),
      { states },
    );
    expect(whileOn.calls).toEqual([]);
    expect(whileOn.questions).toEqual([]);

    const untilOff = run(
      withActions([
        {
          repeat: {
            until: [{ condition: "state", entity_id: "light.a", state: "off" }],
            sequence: [{ action: "light.turn_off" }],
          },
        },
      ]),
      { states },
    );
    expect(untilOff.calls).toHaveLength(1);

    const untilOn = run(
      withActions([
        {
          repeat: {
            until: [{ condition: "state", entity_id: "light.a", state: "on" }],
            sequence: [{ action: "light.turn_on" }],
          },
        },
      ]),
      { states, answers: { "actions.0": 0 } },
    );
    // until always runs at least once
    expect(untilOn.calls).toHaveLength(1);
  });

  it("while without a condition says so (HA takes it as met); until without one stays plain", () => {
    const reasonOf = (key: "while" | "until") =>
      run(withActions([{ repeat: { [key]: [], sequence: [{ action: "light.turn_off" }] } }]))
        .blocks["actions.0"]?.reason?.code;

    expect(reasonOf("while")).toBe(REASON.repeatWhileEmpty);
    expect(reasonOf("until")).toBe(REASON.repeatTimes);
  });

  it("while with only disabled conditions says the same: HA skips them (counter-review G3)", () => {
    const reasonOf = (key: "while" | "until", conditions: unknown[]) =>
      run(
        withActions([{ repeat: { [key]: conditions, sequence: [{ action: "light.turn_off" }] } }]),
      ).blocks["actions.0"]?.reason?.code;
    const off = { condition: "state", entity_id: "light.a", state: "on", enabled: false };

    expect(reasonOf("while", [off, { ...off }])).toBe(REASON.repeatWhileEmpty);
    expect(reasonOf("until", [off])).toBe(REASON.repeatTimes);
    // One switched on: a real condition, so not the 10,000-round case
    expect(reasonOf("while", [off, { ...off, enabled: true }])).toBe(REASON.repeatTimes);
  });

  it("a wait is open and taken as coming; the answer decides how it goes on", () => {
    const config = withActions([
      {
        wait_for_trigger: [{ trigger: "state", entity_id: "binary_sensor.door", to: "off" }],
        timeout: "00:05:00",
        continue_on_timeout: false,
      },
      { action: "lock.lock" },
    ]);

    const open = run(config);
    expect(status(open, "actions.0")).toBe(STEP_STATUS.open);
    expect(status(open, "actions.0.wait_for_trigger.0")).toBe(STEP_STATUS.open);
    expect(open.questions).toMatchObject([
      { id: "actions.0", kind: QUESTION_KIND.wait, assumed: "comes" },
    ]);
    expect(callNames(open)).toEqual(["lock.lock"]);

    const timedOut = run(config, { answers: { "actions.0": "timeout" } });
    expect(timedOut.outcome).toBe(OUTCOME.timedOut);
    expect(timedOut.blocks["actions.0"]?.reason).toEqual({
      code: REASON.waitTimeout,
      params: { seconds: 300 },
    });
    expect(status(timedOut, "actions.1")).toBe(STEP_STATUS.notReached);
  });

  it("a wait runs the list that fits its end and skips the other (HA 2027.1)", () => {
    const config = withActions([
      {
        wait_for_trigger: [{ trigger: "state", entity_id: "binary_sensor.door", to: "off" }],
        timeout: "00:05:00",
        on_complete: [{ action: "light.turn_off" }],
        on_timeout: { action: "notify.phone" },
      },
      { action: "lock.lock" },
    ]);

    const came = run(config);
    expect(callNames(came)).toEqual(["light.turn_off", "lock.lock"]);
    expect(status(came, "actions.0.on_timeout.0")).toBe(STEP_STATUS.skipped);

    const timedOut = run(config, { answers: { "actions.0": "timeout" } });
    expect(callNames(timedOut)).toEqual(["notify.phone", "lock.lock"]);
    expect(status(timedOut, "actions.0.on_complete.0")).toBe(STEP_STATUS.skipped);
    expect(status(timedOut, "actions.0.on_timeout.0")).toBe(STEP_STATUS.ran);
  });

  it("the lists of a wait that is not reached are not reached either", () => {
    const wait = { wait_template: "{{ x }}", timeout: 5, on_timeout: [{ action: "notify.phone" }] };
    const result = run(withActions([{ stop: "Ende" }, wait]));

    expect(status(result, "actions.1.on_timeout.0")).toBe(STEP_STATUS.notReached);
  });

  it("a wait without a timeout that never comes never ends", () => {
    const config = withActions([
      { wait_template: "{{ is_state('lock.door', 'locked') }}" },
      { action: "light.turn_off" },
    ]);
    const result = run(config, { answers: { "actions.0": "timeout" } });

    expect(result.outcome).toBe(OUTCOME.waitsForever);
    expect(status(result, "actions.1")).toBe(STEP_STATUS.notReached);
  });

  it("stop ends the run, from deep inside too", () => {
    const config = withActions([
      {
        if: [{ condition: "state", entity_id: "light.a", state: "off" }],
        // oxlint-disable-next-line unicorn/no-thenable
        then: [{ stop: "Licht ist aus" }, { action: "light.never" }],
      },
      { action: "light.turn_on" },
    ]);
    const result = run(config, { states: { "light.a": off } });

    expect(result.outcome).toBe(OUTCOME.stopped);
    expect(result.blocks["actions.0.then.0"]?.reason).toEqual({
      code: REASON.stopped,
      params: { text: "Licht ist aus" },
    });
    expect(status(result, "actions.0.then.1")).toBe(STEP_STATUS.notReached);
    expect(status(result, "actions.1")).toBe(STEP_STATUS.notReached);

    const failing = run(withActions([{ stop: "kaputt", error: true }]));
    expect(failing.outcome).toBe(OUTCOME.stoppedWithError);
  });

  it("a failed condition action ends only its own sequence, at the top the whole run", () => {
    const config = withActions([
      {
        if: [{ condition: "state", entity_id: "light.a", state: "off" }],
        // oxlint-disable-next-line unicorn/no-thenable
        then: [
          { condition: "state", entity_id: "light.b", state: "on" },
          { action: "light.never" },
        ],
      },
      { action: "light.turn_on" },
      { condition: "state", entity_id: "light.b", state: "on" },
      { action: "light.after" },
    ]);
    const result = run(config, { states: { "light.a": off, "light.b": off } });

    expect(status(result, "actions.0.then.1")).toBe(STEP_STATUS.notReached);
    expect(callNames(result)).toEqual(["light.turn_on"]);
    expect(result.outcome).toBe(OUTCOME.stoppedByCondition);
    expect(status(result, "actions.3")).toBe(STEP_STATUS.notReached);
  });

  it("parallel runs every branch; a stop in one ends the run after all of them", () => {
    const config = withActions([
      { parallel: [{ sequence: [{ stop: "fertig" }] }, { action: "light.turn_on" }] },
      { action: "light.after" },
    ]);
    const result = run(config);

    expect(callNames(result)).toEqual(["light.turn_on"]);
    expect(result.outcome).toBe(OUTCOME.stopped);
    expect(status(result, "actions.1")).toBe(STEP_STATUS.notReached);
  });

  it("notes scenes, events and device actions as calls", () => {
    const result = run(
      withActions([
        { scene: "scene.evening" },
        { event: "homeace_test", event_data: { a: 1 } },
        { device_id: "abc123", domain: "zha", type: "warn", entity_id: "siren.hall" },
      ]),
    );

    expect(result.calls.map((call) => [call.kind, call.name, call.entityIds])).toEqual([
      ["scene", "scene.evening", ["scene.evening"]],
      ["event", "homeace_test", []],
      ["device", "zha", ["siren.hall"]],
    ]);
  });
});

describe("the battery notification HomeAce writes", () => {
  const BATTERY = {
    alias: "Batterie-Meldung",
    mode: "queued",
    variables: { homeace_format: 3, battery_devices: {} },
    triggers: [
      { trigger: "numeric_state", entity_id: ["sensor.door_battery"], below: 20, id: "weak" },
      { trigger: "state", entity_id: ["binary_sensor.smoke_battery_low"], to: "on", id: "low" },
      { trigger: "time_pattern", minutes: 0, id: "silent" },
    ],
    conditions: [],
    actions: [
      { variables: { battery_due: "{{ ... }}" } },
      {
        if: [
          { condition: "time", after: "22:00:00", before: "07:00:00" },
          { condition: "template", value_template: "{{ trigger.id is defined }}" },
        ],
        // oxlint-disable-next-line unicorn/no-thenable
        then: [
          {
            wait_for_trigger: [{ trigger: "time", at: "07:00:00" }],
            timeout: "12:00:00",
            continue_on_timeout: true,
          },
        ],
      },
      {
        repeat: {
          for_each: "{{ battery_due }}",
          sequence: [
            { variables: { battery_entity: "{{ repeat.item }}" } },
            {
              action: "notify.mobile_app_pixel_8",
              data: { title: "Batterie", message: "{{ battery_name }}" },
            },
          ],
        },
      },
    ],
  };

  it("at night a weak battery waits for the morning, then reports", () => {
    const result = run(BATTERY, { clock: clock("23:15:00"), answers: { "actions.1.if.1": true } });

    expect(reasonOf(result, "actions.1")).toBe(REASON.thenTaken);
    expect(status(result, "actions.1.then.0")).toBe(STEP_STATUS.open);
    expect(status(result, "actions.2")).toBe(STEP_STATUS.assumed);
    expect(callNames(result)).toEqual(["notify.mobile_app_pixel_8"]);
    expect(result.questions.map((question) => question.id)).toEqual([
      "actions.1.if.1",
      "actions.1.then.0",
      "actions.2",
    ]);
  });

  it("during the day it reports at once", () => {
    const result = run(BATTERY, {
      clock: clock("10:00:00"),
      trigger: { kind: "trigger", index: 1 },
    });

    expect(reasonOf(result, "actions.1")).toBe(REASON.noBranch);
    expect(status(result, "actions.1.if.1")).toBe(STEP_STATUS.notReached);
    expect(status(result, "actions.1.then.0")).toBe(STEP_STATUS.skipped);
  });

  it("run by hand at night it reports at once (no trigger id)", () => {
    const result = run(BATTERY, {
      clock: clock("23:15:00"),
      trigger: { kind: "manual" },
      answers: { "actions.1.if.1": false, "actions.2": 2 },
    });

    expect(status(result, "actions.1.then.0")).toBe(STEP_STATUS.skipped);
    expect(result.calls).toHaveLength(2);
  });
});

describe("outside input", () => {
  it("says what it cannot run", () => {
    expect(run(null).outcome).toBe(OUTCOME.invalid);
    expect(run("triggers: []").outcome).toBe(OUTCOME.invalid);
    expect(run({ use_blueprint: { path: "motion_light.yaml", input: {} } }).outcome).toBe(
      OUTCOME.blueprint,
    );
    expect(run(TERRACE_LIGHT, { trigger: { kind: "trigger", index: 4 } }).outcome).toBe(
      OUTCOME.triggerMissing,
    );
    expect(run(TERRACE_LIGHT, { trigger: { kind: "trigger", index: 0.5 } }).outcome).toBe(
      OUTCOME.triggerMissing,
    );

    const off = { ...TERRACE_LIGHT, triggers: [{ ...TERRACE_LIGHT.triggers[0], enabled: false }] };
    expect(run(off).outcome).toBe(OUTCOME.triggerDisabled);
  });

  it("treats a broken trigger, clock or answers as missing instead of failing", () => {
    const result = runDryRun({
      config: TERRACE_LIGHT,
      states: TERRACE_STATES,
      trigger: "now" as never,
      clock: { epochMs: Number.NaN, weekday: "someday", secondsOfDay: -1 } as never,
      answers: ["true"] as never,
    });

    expect(result.outcome).toBe(OUTCOME.done);
    expect(reasonOf(result, "conditions.0")).toBe(REASON.manualRun);
  });

  it("never reads an entity from the prototype", () => {
    const states = Object.create({ "light.ghost": { state: "on" } }) as Record<string, DryRunState>;
    const config = {
      triggers: [{ trigger: "state", entity_id: "light.ghost" }],
      conditions: [{ condition: "state", entity_id: "light.ghost", state: "on" }],
      actions: [],
    };

    expect(reasonOf(run(config, { states }), "conditions.0")).toBe(REASON.entityMissing);
  });

  it("cleans values for the reasons: no tags, no invisible characters, short", () => {
    const config = {
      triggers: [{ trigger: "state", entity_id: "sensor.name" }],
      conditions: [{ condition: "state", entity_id: "sensor.name", state: "x" }],
      actions: [],
    };
    const states = {
      "sensor.name": { state: `<img src=x onerror=alert(1)>Anna‮${"a".repeat(500)}` },
    };
    const actual = String(run(config, { states }).blocks["conditions.0"]?.reason?.params.actual);

    expect(actual).not.toContain("<");
    expect(actual).not.toContain("‮");
    expect(actual.length).toBeLessThanOrEqual(120);
  });

  it("stops at a limit on very deep or very long configs, without breaking", () => {
    let deep: unknown = { action: "light.turn_on" };
    for (let level = 0; level < 200; level += 1) deep = { sequence: [deep] };
    const tooDeep = run({ triggers: [{ trigger: "x" }], actions: [deep] });
    expect(tooDeep.outcome).toBe(OUTCOME.limit);
    expect(tooDeep.calls).toEqual([]);

    const long = Array.from({ length: 5000 }, () => ({ action: "light.toggle" }));
    const tooLong = run({ triggers: [{ trigger: "x" }], actions: long });
    expect(tooLong.outcome).toBe(OUTCOME.limit);
    expect(tooLong.calls.length).toBeLessThanOrEqual(MAX_STEPS);
    expect(status(tooLong, "actions.4999")).toBe(STEP_STATUS.notReached);

    const deepConditions: unknown = Array.from({ length: 200 }).reduce(
      (inner) => ({ condition: "and", conditions: [inner] }),
      { condition: "state", entity_id: "light.a", state: "on" },
    );
    expect(
      run({ triggers: [{ trigger: "x" }], conditions: [deepConditions], actions: [] }).outcome,
    ).toBe(OUTCOME.limit);
  });

  it("does not change the config it reads", () => {
    const config = structuredClone(TERRACE_LIGHT);
    run(config, { states: TERRACE_STATES });

    expect(config).toEqual(TERRACE_LIGHT);
  });
});

describe("asking somewhere else (Paket 2 prepares HA's condition test)", () => {
  const config = {
    triggers: [{ trigger: "state", entity_id: "binary_sensor.door" }],
    conditions: ["{{ states('sensor.a') | int > 3 }}", { condition: "sun", after: "sunset" }],
    actions: [
      {
        if: ["{{ is_state('person.anna', 'home') }}"],
        // oxlint-disable-next-line unicorn/no-thenable
        then: [{ action: "light.turn_on" }],
        else: [{ action: "light.turn_off" }],
      },
    ],
  };

  it("asks only the open questions, runs again with the answers, and never overrides the given ones", async () => {
    const asked: string[][] = [];
    const result = await runDryRunAsking(
      {
        config,
        states: {},
        trigger: { kind: "trigger", index: 0 },
        answers: { "conditions.1": true },
      },
      async (questions) => {
        asked.push(questions.map((question) => question.id));
        return { "conditions.0": true, "conditions.1": false, "actions.0.if.0": false };
      },
    );

    expect(asked).toEqual([["conditions.0", "actions.0.if.0"]]);
    expect(result.outcome).toBe(OUTCOME.done);
    expect(passed(result, "conditions.1")).toBe(true);
    expect(callNames(result)).toEqual(["light.turn_off"]);
  });

  /** if → else → if → else …, each asking a template; only "no" reaches the next one. */
  function chain(depth: number): unknown {
    let inner: unknown = [{ action: "light.last" }];
    for (let level = depth; level > 0; level -= 1) {
      inner = [
        // oxlint-disable-next-line unicorn/no-thenable
        { if: [`{{ step_${level} }}`], then: [{ action: `light.step_${level}` }], else: inner },
      ];
    }
    return { triggers: [{ trigger: "state", entity_id: "binary_sensor.door" }], actions: inner };
  }
  const allNo = (asked: string[][]) => async (questions: { id: string }[]) => {
    asked.push(questions.map((question) => question.id));
    return Object.fromEntries(questions.map((question) => [question.id, false]));
  };

  it("asks the questions of branches an answer newly reaches", async () => {
    const asked: string[][] = [];
    const result = await runDryRunAsking(
      { config: chain(2), states: {}, trigger: { kind: "trigger", index: 0 } },
      allNo(asked),
    );

    expect(asked).toEqual([["actions.0.if.0"], ["actions.0.else.0.if.0"]]);
    expect(callNames(result)).toEqual(["light.last"]);
  });

  it("asks a few rounds at most", async () => {
    const asked: string[][] = [];
    const result = await runDryRunAsking(
      { config: chain(6), states: {}, trigger: { kind: "trigger", index: 0 } },
      allNo(asked),
    );

    expect(asked).toHaveLength(3);
    expect(callNames(result)).toEqual(["light.step_4"]);
  });

  it("keeps the result when the answers are of no use", async () => {
    const result = await runDryRunAsking(
      { config, states: {}, trigger: { kind: "trigger", index: 0 } },
      async () => ({}),
    );

    expect(result.outcome).toBe(OUTCOME.done);
    expect(result.questions.every((question) => question.answer === undefined)).toBe(true);
  });
});
