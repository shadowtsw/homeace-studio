import type { Run, RunStep } from "@/services/tracesService";
import type { DisplayBlock, DisplayFlow, StateSource } from "@/types/editor";
import { flatTriggers } from "@/utils/flow/flatTriggers";
import { fieldsOf } from "@/utils/flow/toDisplayFlow/optionsPlace";
import { entityIdsOf } from "@/utils/flow/valueEditors";
import { asRecord } from "@/utils/record";

/** What a block did in one run. */
export type BlockRunStatus =
  | "fired"
  | "notFired"
  | "passed"
  | "failed"
  | "done"
  | "error"
  | "running"
  | "interrupted"
  | "notReached"
  | "notTaken"
  | "disabled";

export type BlockRunState = {
  status: BlockRunStatus;
  /** HA's error text. */
  error: string | null;
  /** Conditions: the value HA found, and what it wanted ("off"; "< 20"). */
  value: string | null;
  wanted: string | null;
  /** The condition compared the value of a password helper: `value` and `wanted` are null then. */
  isValueHidden?: true;
  /** Whose state these are, so they read in HA's words; null when they are no state of one entity. */
  of: StateSource | null;
  /** Delays: how long it waited, in seconds. */
  delaySeconds: number | null;
  /** If and choose: the branch HA took ("then", "else", "default" or the option index). */
  choice: string | number | null;
};

/** The first key of a flow config ("actions") as HA's trace paths name it ("action"). */
const TOP_LEVEL: Record<string, string> = {
  triggers: "trigger",
  trigger: "trigger",
  conditions: "condition",
  condition: "condition",
  actions: "action",
  action: "action",
};

/** Keys that hold a list of conditions in HA's short forms; in a run HA names it "conditions". */
const SHORT_FORM_KEYS = new Set(["and", "or", "not", "condition"]);
const INDEX = /^\d+$/;
/** The branch of a "Warten bis" block that holds its triggers. */
const WAIT_TRIGGERS_KEY = "wait_for_trigger";

/**
 * The number of the trigger a "Warten bis" step waited for, as HA counts them (those in a list one
 * after the other, like the triggers of an automation); null while it waits, after the time ran
 * out and when the run was stopped. HA keeps no step of its own per trigger, it files the trigger
 * on the wait step: `{ wait: { remaining, completed, trigger: { idx: "1", id, … } } }` (lab HA
 * 2025.8.0 and 2026.12.2).
 */
function waitedTriggerIndex(step: RunStep): number | null {
  const idx = asRecord(asRecord(step.result?.wait).trigger).idx;
  const text = typeof idx === "number" ? String(idx) : idx;

  return typeof text === "string" && INDEX.test(text) ? Number(text) : null;
}

/**
 * HA's trace path of a block, from its id (its config path).
 *
 * @example tracePathOf("actions.1.then.0") // "action/1/then/0"
 * @example tracePathOf("actions.1.if.0") // "action/1/if/condition/0" (HA files if-conditions there)
 * @example tracePathOf("conditions.0.or.1") // "condition/0/conditions/1"
 */
export function tracePathOf(blockId: string): string {
  const [first = "", ...rest] = blockId.split(".");
  const segments = [TOP_LEVEL[first] ?? first];

  rest.forEach((segment, index) => {
    const isList = INDEX.test(rest[index + 1] ?? "");
    const isShortForm = isList && SHORT_FORM_KEYS.has(segment);

    segments.push(isShortForm ? "conditions" : segment);
    if (isList && segment === "if") segments.push("condition");
  });

  return segments.join("/");
}

/**
 * Whether a branch of a reached block was taken, from HA's `choice` ("then", "else", 2, "default").
 */
function isBranchTaken({ branchKey, choice }: { branchKey: string; choice: unknown }): boolean {
  if (branchKey === "then" || branchKey === "else" || branchKey === "default") {
    return choice === branchKey;
  }
  const option = /^choose\.(\d+)$/.exec(branchKey);
  if (option) return choice === Number(option[1]);

  // if-conditions, repeat, sequence, parallel, wait: no choice, always part of the run.
  return true;
}

const stateText = (value: unknown): string | null =>
  value === undefined || value === null ? null : String(value);

/** The place of the entity a condition looked at: "condition/1/entity_id/0" is the first one. */
const ENTITY_STEP = /\/entity_id\/(\d+)$/;

/** Whose state a step of a condition compared: that of one of the block's entities. */
function comparedSource({
  step,
  block,
}: {
  step: RunStep;
  block: DisplayBlock;
}): StateSource | null {
  const { entity_id: ids, attribute } = fieldsOf(block.raw);
  const index = ENTITY_STEP.exec(step.path)?.[1];
  const entityId = index === undefined ? undefined : entityIdsOf(ids)[Number(index)];

  if (entityId === undefined) return null;

  return typeof attribute === "string"
    ? { entityIds: [entityId], attribute }
    : { entityIds: [entityId] };
}

/** "< 20", "> 1500" or HA's wanted state. */
function wantedText(result: Record<string, unknown>): string | null {
  if (result.wanted_state !== undefined) return stateText(result.wanted_state);
  if (result.wanted_state_below !== undefined) return `< ${String(result.wanted_state_below)}`;
  if (result.wanted_state_above !== undefined) return `> ${String(result.wanted_state_above)}`;
  return null;
}

export type RunStatesForOptions = {
  run: Run;
  flow: DisplayFlow;
};

/**
 * What every block of a flow did in a run, keyed by block id. Blocks without a recorded step were
 * not reached, sit in a branch that was not taken, or are disabled.
 */
export function runStatesFor({ run, flow }: RunStatesForOptions): Map<string, BlockRunState> {
  const byPath = new Map<string, RunStep[]>();
  for (const step of run.steps) byPath.set(step.path, [...(byPath.get(step.path) ?? []), step]);

  // HA counts the triggers through, those in a list one after the other
  const triggerPaths = new Map(
    flatTriggers(flow.triggers).map((block, index) => [block.id, `trigger/${index}`]),
  );
  const listIds = new Set(
    flow.triggers.map((block) => block.id).filter((id) => !triggerPaths.has(id)),
  );
  const pathOf = (id: string): string => triggerPaths.get(id) ?? tracePathOf(id);
  const hasFired = (block: DisplayBlock): boolean =>
    listIds.has(block.id)
      ? flatTriggers([block]).some((inner) => byPath.has(pathOf(inner.id)))
      : byPath.has(pathOf(block.id));

  const states = new Map<string, BlockRunState>();
  const nothing = { value: null, wanted: null, of: null };
  const blank = { error: null, ...nothing, delaySeconds: null, choice: null };

  const detailOf = ({
    path,
    block,
  }: {
    path: string;
    block: DisplayBlock;
  }): Pick<BlockRunState, "value" | "wanted" | "of" | "isValueHidden"> => {
    // Conditions record what they compared one level deeper, e.g. "condition/1/entity_id/0".
    const inner = run.steps.find(
      (step) => step.path.startsWith(`${path}/`) && step.result && "state" in step.result,
    );
    if (!inner?.result) return nothing;
    if (inner.result.isStateHidden === true) return { ...nothing, isValueHidden: true };

    return {
      value: stateText(inner.result.state),
      wanted: wantedText(inner.result),
      of: comparedSource({ step: inner, block }),
    };
  };

  const stateOf = ({
    block,
    isSkipped,
  }: {
    block: DisplayBlock;
    isSkipped: boolean;
  }): BlockRunState => {
    const path = pathOf(block.id);
    const steps = byPath.get(path);

    if (triggerPaths.has(block.id) || listIds.has(block.id)) {
      return { ...blank, status: hasFired(block) ? "fired" : "notFired" };
    }
    if (!steps) {
      if (block.isDisabled) return { ...blank, status: "disabled" };
      return { ...blank, status: isSkipped ? "notTaken" : "notReached" };
    }

    const last = steps[steps.length - 1];
    const result = last?.result ?? null;

    if (last?.error) return { ...blank, status: "error", error: last.error };
    if (run.lastStep === path && run.result === "running") return { ...blank, status: "running" };
    if (run.lastStep === path && run.result === "cancelled") {
      return { ...blank, status: "interrupted" };
    }
    if (result && typeof result.result === "boolean") {
      return {
        ...blank,
        ...detailOf({ path, block }),
        status: result.result ? "passed" : "failed",
      };
    }

    const delay = typeof result?.delay === "number" ? result.delay : null;
    const choice =
      typeof result?.choice === "string" || typeof result?.choice === "number"
        ? result.choice
        : null;
    return { ...blank, status: "done", delaySeconds: delay, choice };
  };

  /**
   * The triggers of a reached "Warten bis": the one HA waited for "fired", the others not; all of
   * them wait while the run waits there. A list fired when one of its triggers did.
   */
  const markWaitTriggers = ({
    blocks,
    step,
    path,
  }: {
    blocks: DisplayBlock[];
    step: RunStep;
    path: string;
  }): void => {
    const index = waitedTriggerIndex(step);
    const firedId = index === null ? undefined : flatTriggers(blocks)[index]?.id;
    const isWaiting = run.result === "running" && run.lastStep === path;
    const statusOf = (trigger: DisplayBlock): BlockRunStatus => {
      if (trigger.id === firedId) return "fired";
      return isWaiting && !trigger.isDisabled ? "running" : "notFired";
    };

    for (const trigger of blocks) {
      const inner = trigger.branches[0]?.blocks ?? [];
      for (const listed of inner) states.set(listed.id, { ...blank, status: statusOf(listed) });

      const hasListFired = inner.some((listed) => listed.id === firedId);
      const status = inner.length > 0 && hasListFired ? "fired" : statusOf(trigger);
      states.set(trigger.id, { ...blank, status });
    }
  };

  const walk = ({ blocks, isSkipped }: { blocks: DisplayBlock[]; isSkipped: boolean }): void => {
    for (const block of blocks) {
      const state = stateOf({ block, isSkipped });
      states.set(block.id, state);

      const blockSteps = byPath.get(tracePathOf(block.id));
      const step = blockSteps?.[blockSteps.length - 1];
      for (const branch of block.branches) {
        const firstId = branch.blocks[0]?.id;
        if (!firstId) continue;

        // "then.0" → "then"; "choose.1.conditions.0" → "choose.1".
        const parts = firstId.slice(block.id.length + 1).split(".");
        const key = parts[0] === "choose" ? parts.slice(0, 2).join(".") : (parts[0] ?? "");
        if (key === WAIT_TRIGGERS_KEY && step !== undefined) {
          markWaitTriggers({ blocks: branch.blocks, step, path: tracePathOf(block.id) });
          continue;
        }
        const isTaken =
          step !== undefined && isBranchTaken({ branchKey: key, choice: step.result?.choice });
        walk({ blocks: branch.blocks, isSkipped: isSkipped || (step !== undefined && !isTaken) });
      }
    }
  };

  walk({ blocks: flow.triggers, isSkipped: false });
  walk({ blocks: flow.conditions, isSkipped: false });
  walk({ blocks: flow.actions, isSkipped: false });

  return states;
}

/** How long a run took, in seconds; null while it runs. */
export function runSeconds(run: Run): number | null {
  if (!run.finishedAt) return null;
  return (Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000;
}
