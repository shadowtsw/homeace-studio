import { HaCommandError } from "../../ha/ha-command.error";
import type { HaConnectionService } from "../../ha/ha-connection.service";
import type { HaEvent } from "../../ha/ha.types";
import type { RunChange } from "./flow-run.model";
import { HaFlowRunRepository } from "./ha-flow-run.repository";

const START = "2026-12-20T10:00:00.000001+00:00";
const NEXT_START = "2026-12-20T10:00:05.000002+00:00";

function setup(answers: Record<string, unknown> = {}) {
  const call = jest.fn(({ type }: { type: string }) => {
    const answer = answers[type];
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  });
  const snapshot = jest.fn(() => Promise.resolve(answers.snapshot));
  const handlers: ((event: HaEvent) => void)[] = [];
  const subscribe = ({ handler }: { handler: (event: HaEvent) => void }) => handlers.push(handler);
  const repository = new HaFlowRunRepository({
    call,
    snapshot,
    subscribe,
  } as unknown as HaConnectionService);
  repository.onModuleInit();
  const emit = (data: Record<string, unknown>) =>
    handlers.forEach((handler) => handler({ event_type: "state_changed", data }));

  return { repository, call, emit };
}

/** The payload of the `call_service` the repository sent. */
const sentService = (call: jest.Mock) =>
  (call.mock.calls as [{ type: string; payload: unknown }][])
    .map(([options]) => options)
    .find((options) => options.type === "call_service")?.payload;

describe("HaFlowRunRepository", () => {
  it("triggers an automation and answers the ID of the call", async () => {
    const { repository, call } = setup({ call_service: { context: { id: "call-1" } } });

    expect(await repository.start(await repository.findService("automation.hall"))).toBe("call-1");
    expect(sentService(call)).toEqual({
      domain: "automation",
      service: "trigger",
      target: { entity_id: "automation.hall" },
    });
  });

  it("runs a script by its own service, under its key and not its entity ID", async () => {
    const { repository, call } = setup({
      "config/entity_registry/get": { unique_id: "evening" },
      call_service: { context: { id: "call-1" } },
    });

    await repository.start(await repository.findService("script.evening_renamed"));
    expect(sentService(call)).toEqual({ domain: "script", service: "evening" });
  });

  it("takes the end of the entity ID for a script without a registry entry", async () => {
    const { repository, call } = setup({
      "config/entity_registry/get": new HaCommandError("not_found", "Entity not found"),
      call_service: null,
    });

    expect(await repository.start(await repository.findService("script.evening"))).toBeNull();
    expect(sentService(call)).toEqual({ domain: "script", service: "evening" });
  });

  it("reads the run fields of the state and knows a missing one", async () => {
    const { repository } = setup({
      snapshot: {
        a: { "automation.hall": { s: "on", a: { mode: "queued", current: 2, max: 2 } } },
      },
    });

    expect(await repository.findState("automation.hall")).toEqual({
      mode: "queued",
      running: 2,
      max: 2,
      lastTriggered: null,
    });
    expect(await repository.findState("automation.gone")).toBeNull();
  });

  it("tells a start from other changes, with what caused it, only while watched", () => {
    const { repository, emit } = setup();
    const changes: RunChange[] = [];
    const entityId = "script.evening";
    const stop = repository.watch({ entityId, onChange: (change) => changes.push(change) });
    const at = (lastTriggered: string, current: number, context = {}) => ({
      state: current ? "on" : "off",
      attributes: { mode: "single", current, last_triggered: lastTriggered },
      context,
    });
    const context = { id: "call-1", parent_id: null, user_id: "somebody" };

    emit({ entity_id: entityId, old_state: at(START, 0), new_state: at(NEXT_START, 1, context) });
    emit({ entity_id: entityId, old_state: at(NEXT_START, 1), new_state: at(NEXT_START, 0) });
    emit({ entity_id: "script.other", old_state: at(START, 0), new_state: at(NEXT_START, 1) });
    emit({ entity_id: entityId, old_state: at(NEXT_START, 0), new_state: null });
    // HA loads it again and restores the start from before
    emit({ entity_id: entityId, old_state: null, new_state: at(NEXT_START, 0) });
    stop();
    emit({ entity_id: entityId, old_state: at(START, 0), new_state: at(NEXT_START, 1) });

    expect(changes.map((change) => change.isStart)).toEqual([true, false, false, false]);
    expect(changes[0].causedBy).toEqual(["call-1"]);
    expect(changes[2].state).toBeNull();
  });
});
