import { isRecord } from "../common/utils/record";
import { HIDDEN_TEXT_DOMAIN } from "../core/helpers/hiddenText";
import { enginePath } from "../dryrun/trace-replay";
import { isNoValue, namesTextHelper, type HidesRecord } from "../hidden-texts/hidden-text";
import { LEFT_OUT, struckFrom } from "./struck-values";
import type { RunStart, RunStepResult } from "./traces.model";

/**
 * What the answers leave out of a run: the value of a password helper, wherever HA wrote it down (the
 * state that started the run, what a condition compared, an error). HA's trace holds far more than the
 * page reads (a service call with its data, the states of a trigger), so a step's result is built
 * from the fields the page knows, never handed on.
 */

type Raw = Record<string, unknown>;

const TEXT_HELPERS = new RegExp(`${HIDDEN_TEXT_DOMAIN}[.][a-z0-9_]+`, "g");
/** `"action":"input_text.set_value"` names an action of HA, no helper. */
const ACTION_NAMES = new RegExp(`"(?:action|service)":"${HIDDEN_TEXT_DOMAIN}[.][a-z0-9_]+"`, "g");

/** Whether `content` names a text helper whose value stays hidden. */
function namesHidden({ content, hides }: { content: unknown; hides: HidesRecord }): boolean {
  if (!namesTextHelper(content)) return false;

  const names = JSON.stringify(content).replace(ACTION_NAMES, "").match(TEXT_HELPERS) ?? [];
  return names.some((entityId) => hides({ entityId }));
}

/** What started a run: the entity and its state before and after, as HA's trace has them. */
export type TriggerStates = { entityId: string | null; from: Raw | null; to: Raw | null };

const stateOf = (value: Raw | null): string | null =>
  typeof value?.state === "string" ? value.state : null;

function hidesTrigger({
  trigger: { entityId, from, to },
  hides,
}: {
  trigger: TriggerStates;
  hides: HidesRecord;
}): boolean {
  if (entityId === null) return false;
  return [from, to].some((value) => value && hides({ entityId, recorded: value.attributes }));
}

/** The state a trigger went from or to, and whether it stays hidden. */
export function shownTriggerStates(options: {
  trigger: TriggerStates;
  hides: HidesRecord;
}): Pick<RunStart, "from" | "to" | "isStateHidden"> {
  const { from, to } = options.trigger;
  const [before, after] = [stateOf(from), stateOf(to)];
  if (!hidesTrigger(options)) return { from: before, to: after };

  const shown = (state: string | null): string | null => (isNoValue(state) ? state : null);
  return { from: shown(before), to: shown(after), isStateHidden: true };
}

/** The place of the entity a condition looked at: "condition/1/entity_id/0". */
const ENTITY_STEP = /\/entity_id\/\d+$/;

function nodeAt({ config, path }: { config: unknown; path: string }): unknown {
  return path.split(".").reduce<unknown>((node, key) => {
    if (Array.isArray(node)) return node[Number(key)];
    // HA also takes a single block without a list
    if (isRecord(node)) return key in node || key !== "0" ? node[key] : node;
    return undefined;
  }, config);
}

/**
 * Whether what a condition compared stays hidden. Its whole block counts, not only the entity: HA also
 * compares with the value of another helper (`state: input_text.pin`). Where the block cannot be found
 * the whole flow counts.
 */
function hidesCompared({
  path,
  config,
  hides,
}: {
  path: string;
  config: unknown;
  hides: HidesRecord;
}): boolean {
  if (!namesHidden({ content: config, hides })) return false;

  const blockPath = enginePath(path.replace(ENTITY_STEP, ""), config);
  const block = blockPath === null ? undefined : nodeAt({ config, path: blockPath });
  return block === undefined || namesHidden({ content: block, hides });
}

const isScalar = (value: unknown): value is string | number =>
  typeof value === "string" || typeof value === "number";

const COMPARED_FIELDS = [
  "state",
  "wanted_state",
  "wanted_state_above",
  "wanted_state_below",
] as const;

/**
 * What a "Warten bis" step waited for: which trigger came, without the states it carries, and the
 * seconds left (0 once the time ran out, null without a time limit).
 */
function shownWait(wait: unknown): Raw {
  if (!isRecord(wait)) return {};

  const trigger = isRecord(wait.trigger) ? { idx: wait.trigger.idx, id: wait.trigger.id } : null;
  const remaining = typeof wait.remaining === "number" ? wait.remaining : null;
  return { wait: { completed: wait.completed === true, remaining, trigger } };
}

/** The fields of a step's result the page reads (runStates.ts there), fresh. */
export function shownStepResult({
  path,
  result,
  config,
  hides,
}: {
  path: string;
  result: Raw | undefined;
  /** The flow as HA ran it. */
  config: unknown;
  hides: HidesRecord;
}): RunStepResult | null {
  if (!result) return null;

  const shown: RunStepResult = {
    ...(typeof result.result === "boolean" ? { result: result.result } : {}),
    ...(isScalar(result.choice) ? { choice: result.choice } : {}),
    ...(typeof result.delay === "number" ? { delay: result.delay } : {}),
    ...shownWait(result.wait),
  };
  if (!("state" in result)) return shown;
  if (hidesCompared({ path, config, hides }) && !isNoValue(result.state)) {
    return { ...shown, state: "", isStateHidden: true };
  }

  const compared = COMPARED_FIELDS.filter((key) => result[key] !== undefined);
  return { ...shown, ...Object.fromEntries(compared.map((key) => [key, result[key]])) };
}

export type HiddenValuesInRunOptions = {
  trigger: TriggerStates | null;
  steps: readonly { path: string; result?: Raw }[];
  /** The flow as HA ran it. */
  config: unknown;
  hides: HidesRecord;
};

/**
 * The hidden values a run holds in the places we know: what the trigger went from and to, what a
 * condition compared. An error of the same run may repeat them (shownError).
 */
export function hiddenValuesInRun({
  trigger,
  steps,
  config,
  hides,
}: HiddenValuesInRunOptions): string[] {
  const triggered =
    trigger && hidesTrigger({ trigger, hides }) ? [trigger.from?.state, trigger.to?.state] : [];
  const compared = steps.flatMap(({ path, result }) =>
    result && "state" in result && hidesCompared({ path, config, hides })
      ? [result.state, result.wanted_state]
      : [],
  );

  return [...triggered, ...compared].filter((value) => typeof value === "string");
}

/** HA's "In 'numeric_state' condition: " in front of an error; it holds no value. */
const ERROR_LEAD = /^(?:\s*In '[a-z_]+'[^:'"]*:\s*)*/;
/** From the first quote to the last: a value may have quotes itself. */
const QUOTED = /['"][\s\S]*['"]/;

/** An error as an answer carries it: with `isErrorHidden`, a part of the text was left out. */
export type ShownError = { error: string | null; isErrorHidden?: true };

/**
 * HA's error of a run. It quotes the value it could not work with ("entity input_text.pin state '1234'
 * cannot be processed as a number"), so in a flow with a password helper what it quotes is left out.
 * The hidden values we know are left out everywhere: HA also writes one without quotes, and in a
 * script that only got it handed over nothing names the helper.
 */
export function shownError({
  error,
  isErrorHidden,
  config,
  hides,
  values,
}: {
  error: string | null | undefined;
  /** Whether a part of it was left out before. */
  isErrorHidden?: true;
  config: unknown;
  hides: HidesRecord;
  /** The hidden values we know: the helpers' of now (hiddenInRunsOf), the run's own. */
  values: readonly string[];
}): ShownError {
  if (error === null || error === undefined) return { error: null };

  let shown = struckFrom({ text: error, values });
  if (namesHidden({ content: [error, config], hides })) {
    const lead = ERROR_LEAD.exec(shown)?.[0] ?? "";
    shown = lead + shown.slice(lead.length).replace(QUOTED, `'${LEFT_OUT}'`);
  }
  return { error: shown, ...((isErrorHidden || shown !== error) && { isErrorHidden: true }) };
}
