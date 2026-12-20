import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";

import { HaCommandError } from "../../ha/ha-command.error";
import { HaTimeoutError } from "../../ha/ha-timeout.error";
import type { RunChange, RunService, RunState } from "./flow-run.model";
import type { FlowRunRepository, WatchRunsOptions } from "./flow-run.repository";
import { FlowRunsService } from "./flow-runs.service";

const ENTRY = { entityId: "automation.hall_light", name: "Hall light" };
const OWN_CALL = "call-own";
const STARTS = [
  "2026-12-20T10:00:00+00:00",
  "2026-12-20T10:00:01+00:00",
  "2026-12-20T10:00:02+00:00",
];

const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

/** Home Assistant, played by hand: every message arrives when the test says so, in its order. */
class PlayedHa implements FlowRunRepository {
  state: RunState | null;
  readonly calls: { answer: (callId: string | null) => void; fail: (error: Error) => void }[] = [];
  readonly watches: WatchRunsOptions[] = [];
  /** Runs while the service that starts it is looked up. */
  whileLookedUp: (() => void) | null = null;
  /** Runs right before HA answers how it has it now, i.e. what HA still sent before that. */
  beforeAsked: ((time: number) => void) | null = null;
  private asked = 0;

  constructor(state: Partial<RunState> | null) {
    this.state = state && {
      mode: "single",
      running: 0,
      max: null,
      lastTriggered: STARTS[0],
      ...state,
    };
  }

  findService(entityId: string): Promise<RunService> {
    this.whileLookedUp?.();
    return Promise.resolve({ domain: "automation", service: entityId });
  }

  findState(): Promise<RunState | null> {
    this.asked += 1;
    this.beforeAsked?.(this.asked);
    return Promise.resolve(this.state);
  }

  start(): Promise<string | null> {
    return new Promise((answer, fail) => this.calls.push({ answer, fail }));
  }

  watch(options: WatchRunsOptions): () => void {
    this.watches.push(options);
    return () => void this.watches.splice(this.watches.indexOf(options), 1);
  }

  report(change: RunChange): void {
    this.state = change.state;
    for (const { onChange } of [...this.watches]) onChange(change);
  }

  /** A run begins, ours unless said otherwise. */
  begin({ callId = OWN_CALL, at = 1 }: { callId?: string; at?: number } = {}): void {
    if (!this.state) throw new Error("Nothing to run");
    const state = { ...this.state, running: this.state.running + 1, lastTriggered: STARTS[at] };
    this.report({ state, isStart: true, causedBy: ["run", callId] });
  }
}

/** Presses "Ausführen" and waits until HA has the call. */
async function press(
  ha: PlayedHa,
): Promise<{ answer: () => Promise<unknown>; isDone: () => boolean }> {
  const service = new FlowRunsService(ha);
  let outcome: unknown;
  let isDone = false;
  const settled = service.start(ENTRY).then(
    () => (isDone = true),
    (error: unknown) => {
      outcome = error;
      isDone = true;
    },
  );
  await flush();
  return { answer: () => settled.then(() => outcome), isDone: () => isDone };
}

describe("FlowRunsService", () => {
  it("answers once the run has begun, although HA has not answered the call", async () => {
    const ha = new PlayedHa({});
    const { answer, isDone } = await press(ha);
    expect(isDone()).toBe(false);

    ha.begin();

    expect(await answer()).toBeUndefined();
    expect(ha.calls).toHaveLength(1);
  });

  it("leaves nothing behind for a long run: the call that runs out of time is nobody's error", async () => {
    const onUnhandled = jest.fn();
    process.on("unhandledRejection", onUnhandled);
    const ha = new PlayedHa({});
    const { answer } = await press(ha);
    ha.begin();
    await answer();

    ha.calls[0].fail(new HaTimeoutError("the command"));
    await flush();
    process.off("unhandledRejection", onUnhandled);

    expect(onUnhandled).not.toHaveBeenCalled();
    expect(ha.watches).toHaveLength(0);
  });

  it("takes a run that is over before anybody looked", async () => {
    const ha = new PlayedHa({});
    const { answer } = await press(ha);

    ha.begin();
    ha.report({ state: { ...ha.state!, running: 0 }, isStart: false, causedBy: [] });
    ha.calls[0].answer(OWN_CALL);

    expect(await answer()).toBeUndefined();
  });

  it("says that HA refused a second start", async () => {
    const ha = new PlayedHa({ running: 1 });
    const { answer } = await press(ha);

    ha.calls[0].answer(OWN_CALL);
    const error = await answer();

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toEqual({
      message: "ENTRY_ALREADY_RUNNING",
      params: { name: "Hall light" },
    });
  });

  it("says so too when somebody else's start came a moment earlier than ours", async () => {
    const ha = new PlayedHa({});
    const { answer } = await press(ha);

    // HA reports the other start first and refuses ours right behind it
    ha.beforeAsked = () => ha.calls[0].answer(OWN_CALL);
    ha.begin({ callId: "call-of-somebody-else" });

    expect(await answer()).toBeInstanceOf(ConflictException);
  });

  it("says so too when that start came while the script's own service was looked up", async () => {
    const ha = new PlayedHa({});
    ha.whileLookedUp = () => ha.begin({ callId: "call-of-somebody-else" });
    const { answer } = await press(ha);
    ha.calls[0].answer(OWN_CALL);

    expect(await answer()).toBeInstanceOf(ConflictException);
  });

  it("counts somebody else's start as done when HA does not refuse ours", async () => {
    const ha = new PlayedHa({ mode: "parallel", max: 10 });
    const { answer } = await press(ha);

    ha.begin({ callId: "call-of-somebody-else" });

    expect(await answer()).toBeUndefined();
  });

  it("takes a start in the queue and refuses one at the limit", async () => {
    const queue = new PlayedHa({ mode: "queued", max: 2, running: 1 });
    const second = await press(queue);
    queue.begin();
    expect(await second.answer()).toBeUndefined();

    const third = await press(queue);
    queue.calls[1].answer("call-3");
    expect(await third.answer()).toBeInstanceOf(ConflictException);
  });

  it("says that nothing was started when HA answers without a run", async () => {
    // An automation HA could not load: no mode, no start ever
    const ha = new PlayedHa({ mode: null, lastTriggered: null });
    const { answer } = await press(ha);

    ha.calls[0].answer(OWN_CALL);
    const error = await answer();

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toEqual({
      message: "ENTRY_NOT_STARTED",
      params: { name: "Hall light" },
    });
  });

  it("does not say so when a start was missed: HA has another time now", async () => {
    const ha = new PlayedHa({});
    const { answer } = await press(ha);

    ha.state = { ...ha.state!, lastTriggered: STARTS[1] };
    ha.calls[0].answer(OWN_CALL);

    expect(await answer()).toBeUndefined();
  });

  it("does not say so when HA did not tell how it had it, before or after", async () => {
    const unknownBefore = new PlayedHa(null);
    const first = await press(unknownBefore);
    unknownBefore.state = { mode: "single", running: 0, max: null, lastTriggered: null };
    unknownBefore.calls[0].answer(OWN_CALL);
    expect(await first.answer()).toBeUndefined();

    const unknownAfter = new PlayedHa({});
    const second = await press(unknownAfter);
    unknownAfter.findState = () => Promise.reject(new HaTimeoutError("the data"));
    unknownAfter.calls[0].answer(OWN_CALL);
    expect(await second.answer()).toBeUndefined();
  });

  it("claims no refusal when a start was missed: the events were off", async () => {
    const ha = new PlayedHa({ running: 1 });
    const { answer } = await press(ha);

    ha.state = { ...ha.state!, lastTriggered: STARTS[2] };
    ha.calls[0].answer(OWN_CALL);

    expect(await answer()).toBeUndefined();
  });

  it("claims no refusal when HA does not say how it has it now", async () => {
    const ha = new PlayedHa({ running: 1 });
    const { answer } = await press(ha);

    ha.findState = () => Promise.reject(new HaTimeoutError("the data"));
    ha.calls[0].answer(OWN_CALL);

    expect(await answer()).toBeUndefined();
  });

  it("stays a timeout when HA reports neither an answer nor a start", async () => {
    const ha = new PlayedHa({});
    const { answer } = await press(ha);
    const timeout = new HaTimeoutError('the command "call_service"');

    ha.calls[0].fail(timeout);

    expect(await answer()).toBe(timeout);
  });

  it("passes on HA's reason when it failed before it began", async () => {
    const ha = new PlayedHa({});
    const { answer } = await press(ha);

    ha.calls[0].fail(new HaCommandError("home_assistant_error", "'x' is undefined"));
    const error = await answer();

    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toEqual({
      message: "ENTRY_UPDATE_REFUSED",
      params: { reason: "'x' is undefined" },
    });
  });

  it("counts as run when a step failed right after the start", async () => {
    const ha = new PlayedHa({});
    const { answer } = await press(ha);

    ha.beforeAsked = () => ha.calls[0].fail(new HaCommandError("not_found", "no such action"));
    ha.begin();

    expect(await answer()).toBeUndefined();
  });

  it("stays an error when the connection drops before the start, and is done when after it", async () => {
    const dropped = new Error("Home Assistant disconnected");
    const before = new PlayedHa({});
    const first = await press(before);
    before.calls[0].fail(dropped);
    expect(await first.answer()).toBe(dropped);

    const after = new PlayedHa({});
    const second = await press(after);
    after.beforeAsked = () => after.calls[0].fail(dropped);
    after.begin();
    expect(await second.answer()).toBeUndefined();
  });

  it("says that the entry is gone when it was deleted meanwhile", async () => {
    const ha = new PlayedHa({ running: 1 });
    const { answer } = await press(ha);

    ha.report({ state: null, isStart: false, causedBy: [] });
    ha.calls[0].answer(OWN_CALL);

    expect(await answer()).toBeInstanceOf(NotFoundException);
  });
});
