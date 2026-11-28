import { OUTCOME, STEP_STATUS, type DryRunInput } from "../core/dryrun/dryrunFormat";
import type { HaCallOptions, HaConnectionService } from "../ha/ha-connection.service";
import { HaCommandError } from "../ha/ha-command.error";
import { DRYRUN_HA_COMMAND } from "./dryrun.constants";
import { DryRunService } from "./dryrun.service";

type Sent = { kind: "call" | "snapshot"; type: string; payload: Record<string, unknown> };

/**
 * HA as far as the dry run sees it: `test_condition` answers by the condition's template text,
 * `render_template` by the template; anything unknown is HA's error.
 */
function fakeHa({
  conditions = {},
  templates = {},
}: {
  conditions?: Record<string, boolean | null>;
  templates?: Record<string, unknown>;
}) {
  const sent: Sent[] = [];
  const keyOf = (condition: unknown) =>
    typeof condition === "string" ? condition : JSON.stringify(condition);

  const ha = {
    call: ({ type, payload = {} }: HaCallOptions) => {
      sent.push({ kind: "call", type, payload });
      const key = keyOf(payload.condition);
      if (!(key in conditions)) {
        return Promise.reject(new HaCommandError("home_assistant_error", "unknown entity"));
      }
      return Promise.resolve({ result: conditions[key] });
    },
    snapshot: ({ type, payload = {} }: HaCallOptions) => {
      sent.push({ kind: "snapshot", type, payload });
      const template = String(payload.template);
      return Promise.resolve(
        template in templates
          ? { result: templates[template] }
          : { error: "UndefinedError", level: "ERROR" },
      );
    },
  } as unknown as HaConnectionService;

  return { service: new DryRunService(ha), sent };
}

const IS_HOME = "{{ is_state('person.anna', 'home') }}";
const SUN = { condition: "sun", after: "sunset" };

const NIGHT_LIGHT: DryRunInput = {
  config: {
    variables: { level: 40, due: "{{ ['sensor.a', 'sensor.b'] }}", "bad name": "{{ 1 }}" },
    triggers: [{ trigger: "state", entity_id: "binary_sensor.motion", to: "on", id: "moved" }],
    conditions: [SUN, IS_HOME],
    actions: [
      {
        repeat: {
          for_each: "{{ due }}",
          sequence: [{ action: "light.turn_on", data: { brightness_pct: "{{ level }}" } }],
        },
      },
      { wait_template: "{{ is_state('lock.door', 'locked') }}" },
    ],
  },
  states: { "binary_sensor.motion": { state: "on" } },
  trigger: { kind: "trigger", index: 0 },
};

describe("DryRunService", () => {
  it("lets HA answer the conditions and the loop's list, read only", async () => {
    const { service, sent } = fakeHa({
      conditions: { [JSON.stringify(SUN)]: true, [IS_HOME]: true },
      templates: {
        "{{ ['sensor.a', 'sensor.b'] }}": ["sensor.a", "sensor.b"],
        "{{ due }}": ["a", "b"],
      },
    });
    const result = await service.run(NIGHT_LIGHT);

    expect(result.outcome).toBe(OUTCOME.done);
    expect(result.blocks["conditions.0"]).toMatchObject({
      status: STEP_STATUS.ran,
      isAnswered: true,
    });
    expect(result.calls).toHaveLength(2);
    // The wait cannot be answered by HA: it stays open.
    expect(result.blocks["actions.1"]?.status).toBe(STEP_STATUS.open);
    expect(new Set(sent.map((message) => message.type))).toEqual(
      new Set([DRYRUN_HA_COMMAND.testCondition, DRYRUN_HA_COMMAND.renderTemplate]),
    );
  });

  it("sends the trigger and the automation's variables with every question", async () => {
    const { service, sent } = fakeHa({
      conditions: { [JSON.stringify(SUN)]: true, [IS_HOME]: true },
      templates: { "{{ ['sensor.a', 'sensor.b'] }}": ["sensor.a", "sensor.b"] },
    });
    await service.run(NIGHT_LIGHT);

    const question = sent.find((message) => message.type === DRYRUN_HA_COMMAND.testCondition);
    expect(question?.payload.variables).toEqual({
      trigger: {
        id: "moved",
        idx: "0",
        platform: "state",
        entity_id: "binary_sensor.motion",
        to_state: { entity_id: "binary_sensor.motion", state: "on", attributes: {} },
      },
      level: 40,
      due: ["sensor.a", "sensor.b"],
    });
  });

  it("a “no” from HA decides", async () => {
    const { service } = fakeHa({ conditions: { [JSON.stringify(SUN)]: false } });
    const result = await service.run(NIGHT_LIGHT);

    expect(result.outcome).toBe(OUTCOME.conditionsFailed);
    expect(result.calls).toEqual([]);
  });

  it("an error or a switched-off answer from HA leaves the engine's assumption", async () => {
    const { service } = fakeHa({ conditions: { [JSON.stringify(SUN)]: null } });
    const result = await service.run(NIGHT_LIGHT);

    expect(result.blocks["conditions.0"]?.status).toBe(STEP_STATUS.assumed);
    expect(result.blocks["conditions.1"]?.status).toBe(STEP_STATUS.assumed);
    expect(result.outcome).toBe(OUTCOME.done);
  });

  it("never overrules a given answer and never asks HA for it", async () => {
    const { service, sent } = fakeHa({
      conditions: { [JSON.stringify(SUN)]: true, [IS_HOME]: true },
    });
    const result = await service.run({ ...NIGHT_LIGHT, answers: { "conditions.1": false } });

    expect(result.outcome).toBe(OUTCOME.conditionsFailed);
    const asked = sent.filter((message) => message.type === DRYRUN_HA_COMMAND.testCondition);
    expect(asked.map((message) => message.payload.condition)).toEqual([SUN]);
  });

  it("skips variable names that could reach the prototype", async () => {
    const { service } = fakeHa({});
    const variables = await service.variablesFor({
      ...NIGHT_LIGHT,
      config: { variables: JSON.parse('{"__proto__": {"x": 1}, "ok": 1}') as unknown },
    });

    expect(Object.keys(variables)).toEqual(["trigger", "ok"]);
    expect(Object.getPrototypeOf(variables)).toBe(Object.prototype);
  });
});
