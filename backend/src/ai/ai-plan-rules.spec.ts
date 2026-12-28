import type { Entry } from "../entries/entry.model";
import {
  AI_OPERATION_STATE,
  AI_OPERATION_TYPE,
  AI_PLAN_STATUS,
  type AiPlan,
  type AiPlanOperation,
} from "./ai-plan.model";
import { checkProposal, operationState, toView, type PlanContext } from "./ai-plan-rules";

const entry = (entityId: string, registryId: string | undefined, categoryPath: string | null) =>
  ({
    entityId,
    registryId,
    name: "Alarm",
    kind: "automation",
    isInRegistry: true,
    categoryPath,
  }) as Entry;

const contextOf = (...entries: Entry[]): PlanContext => ({
  entries: new Map(entries.map((item) => [item.entityId, item])),
  folders: new Set(["Haus", "Garten"]),
});

const ALARM = "automation.alarm";
/** A plan on the alarm as it was when the AI proposed it. */
function proposed(): AiPlanOperation {
  const { operations, problems } = checkProposal({
    input: {
      title: "",
      reasoning: "",
      operations: [{ type: AI_OPERATION_TYPE.moveEntry, entityId: ALARM, to: "Haus" }],
    },
    context: contextOf(entry(ALARM, "a", null)),
  });
  expect(problems).toEqual([]);
  const [operation] = operations;
  if (!operation) throw new Error("no operation");
  return operation;
}

/** Fund 137: a plan waits for days; its entity ID can be another entry's by then. */
describe("a waiting plan and an entity ID that was handed on", () => {
  it("moves the entry it was made for", () => {
    const context = contextOf(entry(ALARM, "a", null));

    expect(operationState({ operation: proposed(), context })).toBe(AI_OPERATION_STATE.ok);
  });

  it("is gone when another entry has the entity ID, wherever that one lies", () => {
    for (const folder of [null, "Haus"]) {
      const context = contextOf(entry(ALARM, "b", folder));

      expect(operationState({ operation: proposed(), context })).toBe(AI_OPERATION_STATE.gone);
    }
  });

  it("shows nothing of the other entry", () => {
    const plan = {
      status: AI_PLAN_STATUS.open,
      operations: [proposed()],
    } as unknown as AiPlan;

    const [view] = toView({ plan, context: contextOf(entry(ALARM, "b", "Garten")) }).operations;

    expect(view).toMatchObject({ state: AI_OPERATION_STATE.gone, currentFolder: null });
    expect(view?.kind).toBeUndefined();
  });

  it("a plan kept before 0.18 knows no own ID: judged by the entity ID as before", () => {
    const old: AiPlanOperation = {
      id: "op1",
      type: AI_OPERATION_TYPE.moveEntry,
      entityId: ALARM,
      entryName: "Alarm",
      to: "Haus",
    };

    const state = (item: Entry) => operationState({ operation: old, context: contextOf(item) });
    expect(state(entry(ALARM, "b", null))).toBe(AI_OPERATION_STATE.ok);
    expect(state(entry(ALARM, "b", "Haus"))).toBe(AI_OPERATION_STATE.done);
  });
});
