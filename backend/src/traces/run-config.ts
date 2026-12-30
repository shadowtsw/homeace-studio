import { isRecord } from "../common/utils/record";
import { sameConfig } from "../common/utils/same-config";
import { WAIT_BRANCH } from "../core/flow/waitBranches";
import { FLOW_KIND, type FlowKind } from "../editor/editor.model";
import { RUN_CONFIG, type RunConfig } from "./traces.model";

type Config = Record<string, unknown>;

/**
 * The part of a flow's config that decides which block a step of a run belongs to: its triggers,
 * conditions and actions (a script: its sequence), with every value in them. A run is put on the
 * flow by HA's paths (`action/1/then/0`), and a block shows its values beside the mark, so any
 * change there can put a mark on a block that never ran, or on one that ran with other values.
 *
 * Left out, because they move no step and change no block: the flow's name, description, mode,
 * variables, `trace` ("Die letzten 20 merken" writes it), HomeAce's own marks in the head, and the
 * name (`alias`) of a step, a trigger, a condition or an option of a "choose". HA's two spellings
 * count the same (`trigger:` / `triggers:`, `service:` / `action:`, `platform:` / `trigger:`).
 *
 * Null when the config holds no flow to compare: a flow HA did not fill in from its blueprint
 * (`use_blueprint`), or one HomeAce knows only by its ID.
 */
export type FlowPart = Config;

type Kind = "triggers" | "conditions" | "actions";
type Walk = (value: unknown) => unknown;

/** HA's newer spelling of the top-level keys, with the older one beside it. */
const AUTOMATION_PARTS: readonly [newer: string, older: string, kind: Kind][] = [
  ["triggers", "trigger", "triggers"],
  ["conditions", "condition", "conditions"],
  ["actions", "action", "actions"],
];

/** Keys inside an item whose value holds more steps, triggers or conditions, and which kind. */
const NESTED: Record<Kind, Record<string, Kind | "repeat" | "choose">> = {
  triggers: { triggers: "triggers" },
  conditions: { conditions: "conditions", and: "conditions", or: "conditions", not: "conditions" },
  actions: {
    sequence: "actions",
    // oxlint-disable-next-line unicorn/no-thenable -- HA's key of an "if" step
    then: "actions",
    else: "actions",
    default: "actions",
    parallel: "actions",
    if: "conditions",
    conditions: "conditions",
    and: "conditions",
    or: "conditions",
    not: "conditions",
    wait_for_trigger: "triggers",
    [WAIT_BRANCH.complete]: "actions",
    [WAIT_BRANCH.timeout]: "actions",
    repeat: "repeat",
    choose: "choose",
  },
};

/** The older key of an item and its newer name, per kind. */
const RENAMED: Record<Kind, Record<string, string>> = {
  triggers: { platform: "trigger" },
  conditions: {},
  actions: { service: "action" },
};

const NAME_KEY = "alias";

/**
 * A single item or a list of them, each walked, as a list: HA makes a list of a single item
 * (`trigger: {…}` written by hand) and records the same paths for it (`trigger/0`, `action/0`,
 * `action/0/then/0`; measured, Session 213). Saving it in HA's editor writes the list; that moves no
 * step. Nothing (`then:` left empty) is no item.
 */
const each =
  (walk: Walk): Walk =>
  (value) => {
    if (value === undefined || value === null) return [];
    return (Array.isArray(value) ? value : [value]).map(walk);
  };

/** Only the keys that can hold more items are walked into: values (`data`, `target`) stay whole. */
function walkNested(kind: Kind | "repeat" | "choose", value: unknown): unknown {
  if (kind === "repeat") {
    return isRecord(value)
      ? withKeys(value, { sequence: "actions", while: "conditions", until: "conditions" })
      : value;
  }
  if (kind === "choose") return each(optionOf)(value);
  return each((item) => itemOf(kind, item))(value);
}

function withKeys(value: Config, nested: Record<string, Kind>): Config {
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      nested[key] ? walkNested(nested[key], item) : item,
    ]),
  );
}

/** One option of a "choose": its name left out, its conditions and steps walked. */
function optionOf(value: unknown): unknown {
  if (!isRecord(value)) return value;
  const rest = Object.fromEntries(Object.entries(value).filter(([key]) => key !== NAME_KEY));
  return withKeys(rest, { conditions: "conditions", sequence: "actions" });
}

/** One trigger, condition or step: its name left out, older keys renamed, nested items walked. */
function itemOf(kind: Kind, value: unknown): unknown {
  if (!isRecord(value)) return value;
  const renamed = RENAMED[kind];
  const result: Config = {};

  for (const [key, item] of Object.entries(value)) {
    if (key === NAME_KEY) continue;
    const newer = renamed[key];
    const name = newer && !(newer in value) ? newer : key;
    const nested = NESTED[kind][key];
    result[name] = nested ? walkNested(nested, item) : item;
  }
  return result;
}

/** A missing or empty top-level list counts as an empty list: HA runs both the same. */
const listOf = (value: unknown): unknown => value ?? [];

/** What a run's steps are matched against, of an automation or a script config (see `FlowPart`). */
export function flowPartOf({ kind, config }: { kind: FlowKind; config: unknown }): FlowPart | null {
  if (!isRecord(config) || "use_blueprint" in config) return null;

  if (kind === FLOW_KIND.script) {
    return "sequence" in config
      ? { sequence: walkNested("actions", listOf(config.sequence)) }
      : null;
  }

  const has = AUTOMATION_PARTS.some(([newer, older]) => newer in config || older in config);
  if (!has) return null;
  return Object.fromEntries(
    AUTOMATION_PARTS.map(([newer, older, partKind]) => [
      newer,
      walkNested(partKind, listOf(config[newer] ?? config[older])),
    ]),
  );
}

/**
 * Whether a run ran the flow as it is now (`current`), another one (`older`: changed since, also
 * through a new blueprint version or another value), or cannot tell (`unknown`: HA sent no config
 * with the run, or HomeAce has none of today's). Only `current` may be put on today's blocks.
 */
export function configAtRunOf({
  kind,
  ran,
  current,
}: {
  kind: FlowKind;
  /** The config HA kept with the run (`trace/get` → `config`). */
  ran: unknown;
  /** Today's, from {@link flowPartOf}. */
  current: FlowPart | null;
}): RunConfig {
  const ranPart = flowPartOf({ kind, config: ran });
  if (!ranPart || !current) return RUN_CONFIG.unknown;

  return sameConfig(ranPart, current) ? RUN_CONFIG.current : RUN_CONFIG.older;
}
