import { HA_COMMAND } from "../../ha/ha.constants";
import type { HaContext, HaEntityRegistryEntry, HaState } from "../../ha/ha.types";
import { DEMO_LIMITS, DEMO_RUN_MS, DEMO_STORED_TRACES } from "../demo.constants";
import { createDemoHome } from "../demo-home";
import type { DemoTrace } from "../demo-traces";
import { FakeHa } from "./fake-ha";

type Event = { event_type: string; data: Record<string, unknown> };
type Answer = { context: HaContext };

const SWITCH_ON = { action: "light.turn_on" };

describe("FakeHa runs started with Ausführen (demo mode)", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  /** A demo home with one more automation and script of this config. */
  function setup(config: Record<string, unknown> = {}) {
    const fake = new FakeHa(createDemoHome());
    const events: Event[] = [];
    fake.restPost({
      path: "config/automation/config/run-probe",
      body: { alias: "Run probe", triggers: [], actions: [SWITCH_ON], ...config },
    });
    fake.restPost({
      path: "config/script/config/run_probe",
      body: { alias: "Run probe", sequence: [SWITCH_ON], ...config },
    });
    jest.runOnlyPendingTimers();
    fake.subscribe({ eventType: "state_changed", handler: (event) => events.push(event) });

    const call = (payload: Record<string, unknown>) =>
      Promise.resolve(fake.call({ type: HA_COMMAND.callService, payload }) as Answer);
    const on = (entityId: string) => ({ target: { entity_id: entityId } });
    const stateOf = (entityId: string) => {
      const states = fake.call({ type: HA_COMMAND.getStates }) as HaState[];
      const found = states.find((state) => state.entity_id === entityId);
      if (!found) throw new Error(`The demo has no ${entityId}`);
      return found;
    };
    const runs = (domain = "automation", key = "run-probe"): DemoTrace[] =>
      fake.call({
        type: HA_COMMAND.traceList,
        payload: { domain, item_id: key },
      }) as DemoTrace[];

    return {
      fake,
      events,
      stateOf,
      runs,
      press: () =>
        call({ domain: "automation", service: "trigger", ...on("automation.run_probe") }),
      runScript: () => call({ domain: "script", service: "run_probe" }),
      switchScriptOn: () =>
        call({ domain: "script", service: "turn_on", ...on("script.run_probe") }),
      switchOff: (domain: string) =>
        call({ domain, service: "turn_off", ...on(`${domain}.run_probe`) }),
    };
  }

  /** Whether HA has answered, without waiting for it. */
  async function isAnswered(answer: Promise<unknown>): Promise<boolean> {
    let isDone = false;
    void answer.then(() => (isDone = true));
    await jest.advanceTimersByTimeAsync(0);
    return isDone;
  }

  it("adds a running run, which is done after a moment, and changes only HA's run counters", () => {
    const { events, runs, press } = setup();

    void press();
    const started = runs().at(-1);
    expect(runs()).toHaveLength(1);
    expect(started?.state).toBe("running");

    jest.advanceTimersByTime(DEMO_RUN_MS + 100);
    const done = runs().find((run) => run.run_id === started?.run_id);
    expect(done?.state).toBe("stopped");
    expect(done?.script_execution).toBe("finished");

    const states = events.map((event) => event.data as Record<string, HaState>);
    expect(states.map((data) => data.new_state.attributes.current)).toEqual([1, 0]);
    for (const { old_state: before, new_state: after } of states) {
      expect(after.state).toBe(before.state);
    }
  });

  it("keeps as many runs as HA would: the oldest go", () => {
    const { runs, press } = setup();

    for (let index = 0; index < DEMO_STORED_TRACES + 2; index += 1) void press();

    expect(runs()).toHaveLength(DEMO_STORED_TRACES);
    expect(runs().every((run) => run.run_id.startsWith("demo-live-run-"))).toBe(true);
  });

  it("answers an automation's run when it is over, as long as its waiting times take", async () => {
    const { press } = setup({ actions: [{ delay: { seconds: 20 } }, SWITCH_ON] });

    const answer = press();
    await jest.advanceTimersByTimeAsync(19_000);
    expect(await isAnswered(answer)).toBe(false);
    await jest.advanceTimersByTimeAsync(1_000);
    expect(await isAnswered(answer)).toBe(true);
  });

  it("refuses a second start of mode single at once: same last_triggered, in the history", async () => {
    const { events, runs, stateOf, press } = setup();

    void press();
    jest.advanceTimersByTime(100);
    const before = stateOf("automation.run_probe").attributes;
    const seen = events.length;

    expect(await isAnswered(press())).toBe(true);
    jest.advanceTimersByTime(100);
    expect(stateOf("automation.run_probe").attributes).toEqual(before);
    expect(events).toHaveLength(seen);
    expect(runs().map((run) => run.script_execution)).toEqual([null, "failed_single"]);
  });

  it("names the call in the state and in the run: an automation below it, a script as itself", async () => {
    const { fake, stateOf, press, runScript } = setup();

    const pressed = press();
    const ran = runScript();
    const automation = stateOf("automation.run_probe");
    const script = stateOf("script.run_probe");
    await jest.advanceTimersByTimeAsync(DEMO_RUN_MS);

    expect(automation.context?.parent_id).toBe((await pressed).context.id);
    expect(script.context?.id).toBe((await ran).context.id);
    const trace = (
      fake.call({
        type: HA_COMMAND.traceList,
        payload: { domain: "script", item_id: "run_probe" },
      }) as DemoTrace[]
    ).at(-1);
    const full = fake.call({
      type: HA_COMMAND.traceGet,
      payload: { domain: "script", item_id: "run_probe", run_id: trace?.run_id },
    }) as DemoTrace;
    expect(full.context).toEqual((await ran).context);
  });

  it("lets runs wait in the queue, one after the other, up to the limit", async () => {
    const { stateOf, runs, press } = setup({ mode: "queued", max: 2 });

    const first = press();
    const second = press();
    const third = press();
    expect(stateOf("automation.run_probe").attributes).toMatchObject({
      mode: "queued",
      current: 2,
      max: 2,
    });
    expect(await isAnswered(third)).toBe(true);
    expect(runs().at(-1)?.script_execution).toBe("failed_max_runs");

    await jest.advanceTimersByTimeAsync(DEMO_RUN_MS);
    expect(await isAnswered(first)).toBe(true);
    expect(await isAnswered(second)).toBe(false);
    await jest.advanceTimersByTimeAsync(DEMO_RUN_MS);
    expect(await isAnswered(second)).toBe(true);
    expect(stateOf("automation.run_probe").attributes.current).toBe(0);
  });

  it("starts over in mode restart: the old run ends, its call is answered", async () => {
    const { stateOf, runs, press } = setup({ mode: "restart" });

    const first = press();
    void press();

    expect(await isAnswered(first)).toBe(true);
    expect(runs().map((run) => run.script_execution)).toEqual(["cancelled", null]);
    expect(stateOf("automation.run_probe").attributes.current).toBe(1);
  });

  it("shows a running script as on; script.turn_on answers at once, its own service at the end", async () => {
    const { stateOf, runScript, switchScriptOn } = setup({ mode: "parallel" });

    expect(await isAnswered(switchScriptOn())).toBe(true);
    expect(stateOf("script.run_probe").state).toBe("on");
    expect(await isAnswered(runScript())).toBe(false);

    await jest.advanceTimersByTimeAsync(DEMO_RUN_MS);
    expect(stateOf("script.run_probe").state).toBe("off");
  });

  it("ends the runs when switched off", async () => {
    const { stateOf, press, runScript, switchOff } = setup();
    const answers = [press(), runScript()];

    await switchOff("automation");
    await switchOff("script");

    expect(await Promise.all(answers.map(isAnswered))).toEqual([true, true]);
    expect(stateOf("automation.run_probe")).toMatchObject({
      state: "off",
      attributes: { current: 0 },
    });
    expect(stateOf("script.run_probe")).toMatchObject({ state: "off", attributes: { current: 0 } });
  });

  it("ends the runs of a flow saved with a change; saved as it was, they go on", async () => {
    const config = { alias: "Run probe", triggers: [], actions: [SWITCH_ON] };
    const { fake, stateOf, runs, press } = setup();
    const save = (changed: Record<string, unknown> = {}) =>
      fake.restPost({
        path: "config/automation/config/run-probe",
        body: { ...config, ...changed },
      });
    const answer = press();

    save();
    expect(await isAnswered(answer)).toBe(false);
    expect(stateOf("automation.run_probe").attributes.current).toBe(1);

    save({ actions: [SWITCH_ON, SWITCH_ON] });
    expect(await isAnswered(answer)).toBe(true);
    expect(stateOf("automation.run_probe").attributes.current).toBe(0);
    expect(runs().at(-1)?.script_execution).toBe("cancelled");
  });

  it("ends the runs of a deleted flow", async () => {
    const { fake, runs, runScript } = setup();
    const answer = runScript();

    fake.restDelete("config/script/config/run_probe");

    expect(await isAnswered(answer)).toBe(true);
    expect(runs("script", "run_probe").map((run) => run.state)).not.toContain("running");
  });

  it("holds only so many runs at once, however high the flow's own limit is", () => {
    const { stateOf, press } = setup({ mode: "parallel", max: 100_000 });

    for (let index = 0; index < DEMO_LIMITS.runsAtOnce + 5; index += 1) void press();

    expect(stateOf("automation.run_probe").attributes.current).toBe(DEMO_LIMITS.runsAtOnce);
  });

  it("refuses the service of a script that is not there, like HA", () => {
    const { fake } = setup();
    const payload = { domain: "script", service: "not_there" };

    expect(() => fake.call({ type: HA_COMMAND.callService, payload })).toThrow("not found");
  });

  it("finds the run again after the entity got another ID", async () => {
    const { fake, stateOf, press } = setup();
    void press();
    const entries = fake.call({ type: HA_COMMAND.entityRegistryList }) as HaEntityRegistryEntry[];
    const known = entries.find((entry) => entry.entity_id === "automation.run_probe");
    expect(known).toBeDefined();

    fake.call({
      type: HA_COMMAND.entityRegistryUpdate,
      payload: { entity_id: "automation.run_probe", new_entity_id: "automation.renamed" },
    });
    await jest.advanceTimersByTimeAsync(DEMO_RUN_MS);

    expect(stateOf("automation.renamed").attributes.current).toBe(0);
  });
});
