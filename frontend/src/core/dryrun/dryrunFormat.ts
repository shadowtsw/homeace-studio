// Copied from core/dryrun/dryrunFormat.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * The dry run ("Probelauf"): what an automation or script would do in one run, worked out from its
 * config and the states of the home, without Home Assistant and without running anything. These are
 * its input and output types; `runDryRun.ts` is the entry point.
 *
 * Every block is named by its place in the config, the same path the flow view uses
 * (`actions.2.then.0`). There are no texts here: statuses, reasons and questions are codes with
 * values, and the frontend says them in the user's language.
 */

/** What happened to one block in the run. */
export const STEP_STATUS = {
  /** Ran or was checked; for conditions `passed` says the result. */
  ran: "ran",
  /** Not taken: the other branch, a choice not chosen, switched off, or skipped by a manual run. */
  skipped: "skipped",
  /** The run ended before it got here (a condition failed, `stop`, a wait that never ends). */
  notReached: "notReached",
  /** The engine cannot work it out (template, sun, device, …) and took the likely answer. */
  assumed: "assumed",
  /** Waits for something outside (wait for a trigger or template): taken as "it comes". */
  open: "open",
  /** A block the engine does not know; the run goes on after it. */
  unknown: "unknown",
} as const;
export type StepStatus = (typeof STEP_STATUS)[keyof typeof STEP_STATUS];

export const SECTION = { trigger: "trigger", condition: "condition", action: "action" } as const;
export type Section = (typeof SECTION)[keyof typeof SECTION];

/** Why a block got its status; `params` hold the values for the text. */
export const REASON = {
  /** The trigger that starts this run / one that does not. */
  fired: "fired",
  notFired: "notFired",
  /** Started by hand: no trigger; conditions are skipped like HA's "Run actions". */
  manualRun: "manualRun",
  /** `enabled: false`. */
  disabled: "disabled",
  /** state: {entity} is {actual}, expected {expected}. */
  stateFits: "stateFits",
  stateOther: "stateOther",
  /** state with `for`: held {held} s, needs {needed} s. */
  heldLongEnough: "heldLongEnough",
  heldTooShort: "heldTooShort",
  /** numeric_state: {entity} is {value}, above {above}, below {below}. */
  numberFits: "numberFits",
  numberOutside: "numberOutside",
  /** {entity} is not a number ({actual}); HA counts this as an error. */
  notNumber: "notNumber",
  /** {entity} is not in the home; HA counts this as an error. */
  entityMissing: "entityMissing",
  /** time: now {now}, after {after}, before {before}, weekdays {weekdays}. */
  timeFits: "timeFits",
  timeOutside: "timeOutside",
  weekdayOther: "weekdayOther",
  /** trigger: this run's trigger is {fired}, the condition wants {ids}. */
  triggerFits: "triggerFits",
  triggerOther: "triggerOther",
  /** Groups: and / or / not, from the results of their conditions. */
  allPassed: "allPassed",
  oneFailed: "oneFailed",
  onePassed: "onePassed",
  nonePassed: "nonePassed",
  /** A condition inside raised an error, so the group counts as failed. */
  innerError: "innerError",
  /** The engine cannot work it out: {type}. It took the likely answer or the given one. */
  needsAnswer: "needsAnswer",
  answered: "answered",
  /** if: the conditions passed / did not. */
  thenTaken: "thenTaken",
  elseTaken: "elseTaken",
  noBranch: "noBranch",
  /** choose: option {option} chosen (counted from 1) / the default / none. */
  optionChosen: "optionChosen",
  defaultChosen: "defaultChosen",
  nothingChosen: "nothingChosen",
  /** repeat: {times} rounds; only {shown} are traced when there are more. */
  repeatTimes: "repeatTimes",
  /** repeat `while` without a condition: HA takes it as met and stops after 10,000 rounds. */
  repeatWhileEmpty: "repeatWhileEmpty",
  /** A call (service, scene, event, device action): noted, never run. */
  called: "called",
  /** delay of {seconds} s (or {text} when it is a template): skipped in the dry run. */
  delaySkipped: "delaySkipped",
  /** Waits; it was answered "comes" / "time runs out" ({timeout} s), or it waits for ever. */
  waitComes: "waitComes",
  waitTimeout: "waitTimeout",
  waitsForever: "waitsForever",
  /** variables: values from templates are not worked out. */
  variablesSet: "variablesSet",
  /** stop: {text}; with an error when `error: true`. */
  stopped: "stopped",
  /** An action or condition kind the engine does not know: {kind}. */
  unknownKind: "unknownKind",
  /** The run is too long or too deep to trace further. */
  limitReached: "limitReached",
} as const;
export type ReasonCode = (typeof REASON)[keyof typeof REASON];

export type Reason = {
  code: ReasonCode;
  /** Values for the text; strings are cleaned and short. */
  params: Record<string, string | number>;
};

/** How the whole run ends. */
export const OUTCOME = {
  /** Every reached action ran. */
  done: "done",
  /** A condition of the automation failed: no action runs. */
  conditionsFailed: "conditionsFailed",
  /** A condition action failed and ended the run. */
  stoppedByCondition: "stoppedByCondition",
  /** `stop` ended the run; with `error: true` it ends as an error. */
  stopped: "stopped",
  stoppedWithError: "stoppedWithError",
  /** A wait ran out of time with `continue_on_timeout: false`. */
  timedOut: "timedOut",
  /** A wait without a timeout was answered "does not come": the run never ends. */
  waitsForever: "waitsForever",
  /** Too many steps or too deep to trace: what is traced stays, the rest is not reached. */
  limit: "limit",
  /** A blueprint automation: its config only names the blueprint and inputs. */
  blueprint: "blueprint",
  /** The chosen trigger is not in the config, or it is switched off. */
  triggerMissing: "triggerMissing",
  triggerDisabled: "triggerDisabled",
  /** No config object at all. */
  invalid: "invalid",
} as const;
export type Outcome = (typeof OUTCOME)[keyof typeof OUTCOME];

/** What the engine asks when it cannot work something out; answers move the "Regler". */
export const QUESTION_KIND = {
  /** Does this condition pass? Answer `true` / `false`. */
  condition: "condition",
  /** How many rounds does this repeat run? Answer a whole number. */
  repeat: "repeat",
  /** Does what this wait waits for come, or does the time run out? Answer `"comes"` / `"timeout"`. */
  wait: "wait",
} as const;
export type QuestionKind = (typeof QUESTION_KIND)[keyof typeof QUESTION_KIND];

export const WAIT_ANSWER = { comes: "comes", timeout: "timeout" } as const;
export type WaitAnswer = (typeof WAIT_ANSWER)[keyof typeof WAIT_ANSWER];

export type DryRunAnswer = boolean | number | WaitAnswer;

export type DryRunQuestion = {
  /** The block's path; answers are given under this key. */
  id: string;
  kind: QuestionKind;
  section: Section;
  /** What kind of block asks (template, sun, device, wait_template, while, …). */
  type: string;
  /** What the engine took while there is no answer. */
  assumed: DryRunAnswer;
  /** The answer used in this run, when there was one. */
  answer?: DryRunAnswer;
  /** The block's own config, for whoever answers (Paket 2 asks HA with it). */
  raw: unknown;
};

/** The result for one block, by its path. */
export type BlockResult = {
  path: string;
  section: Section;
  status: StepStatus;
  /** How often it ran (more than once inside a repeat). */
  runs: number;
  /** Conditions: whether it passed, the first time it was checked. */
  passed?: boolean;
  /** Conditions: HA raised an error (unknown entity, no number); it counts as not passed. */
  isError?: boolean;
  /** An answer decided it, not the engine. */
  isAnswered?: boolean;
  reason?: Reason;
};

export const CALL_KIND = {
  service: "service",
  scene: "scene",
  event: "event",
  device: "device",
} as const;
export type CallKind = (typeof CALL_KIND)[keyof typeof CALL_KIND];

/** Something the run would do in the home; it is noted, never done. */
export type DryRunCall = {
  path: string;
  kind: CallKind;
  /** light.turn_on, scene.evening, the event type, or the device action's domain. */
  name: string;
  /** Entities named in `target`, `entity_id` or `data.entity_id`. */
  entityIds: string[];
  /** `data` as the config has it (templates not worked out). */
  data: unknown;
};

/** One entity as the engine needs it. */
export type DryRunState = {
  state: string;
  attributes?: Record<string, unknown>;
  /** When the state last changed: ISO text or milliseconds since 1970. */
  lastChanged?: string | number;
};

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** "Now" in the home's own time zone; whoever calls the engine knows it, the engine does not. */
export type DryRunClock = {
  epochMs: number;
  weekday: Weekday;
  /** Seconds since midnight, local time. */
  secondsOfDay: number;
};

export type DryRunTrigger =
  /**
   * The trigger at this place in the trigger list fires; `entityId` names the entity that changed
   * when the trigger lists several (HA's `trigger.entity_id`).
   */
  | { kind: "trigger"; index: number; entityId?: string }
  /** Started by hand; HA's "Run actions" skips the conditions, `withConditions` checks them. */
  | { kind: "manual"; withConditions?: boolean };

export type DryRunInput = {
  /** The stored automation or script config (old or new key style). */
  config: unknown;
  states: Record<string, DryRunState>;
  trigger: DryRunTrigger;
  /** Without it, time conditions and `for` are asked. */
  clock?: DryRunClock;
  /** Answers by question id (block path). */
  answers?: Record<string, DryRunAnswer>;
};

export type DryRunResult = {
  outcome: Outcome;
  /** Every block of the config by its path. */
  blocks: Record<string, BlockResult>;
  /** In the order they would happen. */
  calls: DryRunCall[];
  /** Everything the engine could not work out, answered or not. */
  questions: DryRunQuestion[];
};

/** Rounds a repeat may have when answered; more is cut. */
export const MAX_REPEAT_ANSWER = 1000;
/** Rounds of a repeat that are traced; the states never change in a dry run, so more add nothing. */
export const MAX_TRACED_ROUNDS = 10;
/** Blocks traced in one run, counting each round of a repeat. */
export const MAX_STEPS = 2000;
/** How deep blocks may sit inside each other. */
export const MAX_DEPTH = 30;
/** Length of a value in a reason. */
export const MAX_PARAM_LENGTH = 120;
/** Entities taken from one call or condition. */
export const MAX_ENTITIES = 200;
/** How often open questions are handed on for answers before the result stays as it is. */
export const MAX_ASK_ROUNDS = 3;
