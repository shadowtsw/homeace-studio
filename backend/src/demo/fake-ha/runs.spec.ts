import { HA_COMMAND } from "../../ha/ha.constants";
import type { HaEntityRegistryEntry } from "../../ha/ha.types";
import { DEMO_RUN_MS, DEMO_STORED_TRACES } from "../demo.constants";
import { createDemoHome } from "../demo-home";
import type { DemoTrace } from "../demo-traces";
import { FakeHa } from "./fake-ha";

type Event = { event_type: string; data: Record<string, unknown> };

describe("FakeHa runs started with Ausführen (demo mode)", () => {
  afterEach(() => jest.useRealTimers());

  function setup() {
    jest.useFakeTimers();
    const fake = new FakeHa(createDemoHome());
    const events: Event[] = [];
    fake.subscribe({ eventType: "state_changed", handler: (event) => events.push(event as Event) });
    const entries = fake.call({ type: HA_COMMAND.entityRegistryList }) as HaEntityRegistryEntry[];
    const automation = entries.find((entry) => entry.entity_id.startsWith("automation."));
    if (!automation) throw new Error("The demo has no automation");
    const runs = (): DemoTrace[] =>
      fake.call({
        type: HA_COMMAND.traceList,
        payload: { domain: "automation", item_id: automation.unique_id },
      }) as DemoTrace[];
    const press = () =>
      fake.call({
        type: HA_COMMAND.callService,
        payload: {
          domain: "automation",
          service: "trigger",
          target: { entity_id: automation.entity_id },
        },
      });
    return { events, automation, runs, press };
  }

  it("adds a running run, which is done after a moment, and changes only HA's run counters", () => {
    const { events, automation, runs, press } = setup();
    const before = runs().length;

    press();
    const started = runs().at(-1);
    expect(runs().length).toBe(Math.min(before + 1, DEMO_STORED_TRACES));
    expect(started?.state).toBe("running");

    jest.advanceTimersByTime(DEMO_RUN_MS + 100);
    const done = runs().find((run) => run.run_id === started?.run_id);
    expect(done?.state).toBe("stopped");
    expect(done?.script_execution).toBe("finished");

    const own = events.filter((event) => event.data.entity_id === automation.entity_id);
    const counters = own.map(
      (event) => (event.data.new_state as { attributes: { current?: number } }).attributes.current,
    );
    expect(counters).toEqual([1, 0]);
    for (const event of own) {
      const { old_state: oldState, new_state: newState } = event.data as Record<
        string,
        { state: string }
      >;
      expect(newState?.state).toBe(oldState?.state);
    }
  });

  it("keeps as many runs as HA would: the oldest go", () => {
    const { runs, press } = setup();

    for (let index = 0; index < DEMO_STORED_TRACES + 2; index += 1) press();

    expect(runs()).toHaveLength(DEMO_STORED_TRACES);
    expect(runs().every((run) => run.run_id.startsWith("demo-live-run-"))).toBe(true);
  });
});
