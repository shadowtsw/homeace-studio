import type { Entry, EntryKind } from "../entries/entry.model";
import type { HaState } from "../ha/ha.types";
import { blueprintOfStill, type StandStill, type StillBlueprint } from "../blueprints/stand-still";
import type { ShownError } from "../traces/hidden-run-values";
import { collectEntityRefs } from "./checkup-refs";

export { collectEntityRefs, createdTimes } from "./checkup-refs";

/** What the check-up reports, in the order the UI shows it. */
export const CHECKUP_KIND = {
  /** Uses an entity that no longer exists in HA. */
  gone: "gone",
  /** Uses an entity that is unavailable right now. */
  unavailable: "unavailable",
  /** The newest run of an automation or script ended with an error. */
  failed: "failed",
  /** A helper no automation or script uses. */
  unused: "unused",
  /** An automation that has not run for a long time, or never. */
  stale: "stale",
  /** An automation or script HA cannot run because of its blueprint (missing, broken, asks more). */
  standStill: "standStill",
  /**
   * Runs on an older version of an own blueprint (a frozen copy). Allowed, no fault: the card only
   * offers to move it on (0.17 package 6).
   */
  behind: "behind",
  /**
   * The name in its own file is older than the entry's name (renamed before 0.17.3) and HomeAce can
   * write it: the card offers "Angleichen" (0.17.3, question 4b). Also for flows disabled in HA.
   */
  nameInFile: "nameInFile",
} as const;

export type CheckupKind = (typeof CHECKUP_KIND)[keyof typeof CHECKUP_KIND];

export type CheckupRef = {
  entityId: string;
  /** Friendly name when the entity still exists. */
  name: string | null;
  /** Unavailable only: since when. */
  since: string | null;
};

export type CheckupFinding = {
  /** "gone:automation.x"; used to hide a finding. */
  key: string;
  kind: CheckupKind;
  entityId: string;
  name: string;
  entryKind: EntryKind;
  /** gone / unavailable: the entities it refers to. */
  refs: CheckupRef[];
  /** stale: when it last ran; null when never. */
  lastTriggered: string | null;
  /** Automations: switched on. */
  isOn: boolean;
  /** failed: when the run started and HA's error. */
  failedAt: string | null;
  error: string | null;
  /** A part of `error` was left out: it may hold the value of a password helper. */
  isErrorHidden?: true;
  /** standStill: the blueprint and why. */
  blueprint?: StillBlueprint;
  /** behind: the own blueprint (its main file), the version it runs on and the newest. */
  older?: OlderVersion;
  /** nameInFile: the name its file still says. */
  fileName?: string;
};

/** An automation or script on an older version of an own blueprint. */
export type OlderVersion = { name: string; path: string; number: number; latest: number };

export type CheckupInput = {
  entries: Entry[];
  states: HaState[];
  /** Entity IDs in the registry, also disabled ones that have no state. */
  registryIds: ReadonlySet<string>;
  /**
   * Keys of scripts in scripts.yaml. `action: script.<key>` calls a script by this key, which stays
   * the same when its entity ID is renamed; such a call still works.
   */
  scriptKeys: ReadonlySet<string>;
  /** Config of every automation and script that could be read, by entity ID. */
  configs: ReadonlyMap<string, unknown>;
  /**
   * Config of the automations and scripts disabled in HA (registry `disabled_by`), from their files
   * (`snapshot.disabledConfigs`, the same read the tab "Abhängigkeiten" counts): what such a flow
   * names is used, it runs again once enabled. Nothing else is checked on them. No live state:
   * disabled in the registry is none.
   */
  disabledConfigs?: ReadonlyMap<string, unknown>;
  /** Everything that is in a group helper; those in scenes and `group.…` are found in the states. */
  groupMembers: ReadonlySet<string>;
  /** Everything a template helper's formulas or actions name (0.18, Fund 201). */
  templateUses: ReadonlySet<string>;
  /** Newest kept run per automation or script. */
  lastRuns: ReadonlyMap<string, ShownError & { startedAt: string; result: string }>;
  /** When each entity was created (ms since 1970), from the registry; new ones get some grace. */
  createdAt: ReadonlyMap<string, number>;
  now: Date;
  ignored: ReadonlySet<string>;
  /** Flows that stand still because of their blueprint (`BlueprintStandStillService`). */
  standStill?: readonly StandStill[];
  /** Flows on an older version of an own blueprint, by entity ID. */
  olderVersions?: ReadonlyMap<string, OlderVersion>;
  /** Entries whose file says another name HomeAce can write, by entity ID (`NamesInFilesService`). */
  namesInFiles?: ReadonlyMap<string, string>;
};

const SCRIPT_PREFIX = "script.";
const STATE_UNAVAILABLE = "unavailable";
const STATE_OFF = "off";
const RUN_ERROR = "error";
/** Helpers HA manages itself, made to be used by automations. Template or group helpers often only
 * feed dashboards, which HomeAce Studio cannot see, so they are left out. */
const CHECKED_HELPER_DOMAINS = new Set([
  "input_boolean",
  "input_button",
  "input_datetime",
  "input_number",
  "input_select",
  "input_text",
  "counter",
  "timer",
  "schedule",
]);
/** An automation that has not run for this long (or never, since it was created) is reported. */
export const STALE_AFTER_DAYS = 30;
/** A new helper is not reported as unused before it had this long to get into a flow. */
export const UNUSED_GRACE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const KIND_ORDER: CheckupKind[] = Object.values(CHECKUP_KIND);

/**
 * Finds what needs a look, without any setup: flows pointing at entities that are gone or
 * unavailable, helpers nothing uses, automations that have not run for weeks.
 */
export function analyzeCheckup(input: CheckupInput): CheckupFinding[] {
  const stateById = new Map(input.states.map((state) => [state.entity_id, state]));
  const nameOf = (id: string): string | null => stateById.get(id)?.attributes.friendly_name ?? null;
  const findings: CheckupFinding[] = [];
  const ageOf = (timeMs: number): number => input.now.getTime() - timeMs;
  /** Unknown creation time counts as old: no grace. */
  const createdAgo = (id: string): number => ageOf(input.createdAt.get(id) ?? 0);
  const add = ({
    entry,
    kind,
    extra = {},
  }: {
    entry: Entry;
    kind: CheckupKind;
    extra?: Partial<CheckupFinding>;
  }): void => {
    findings.push({
      key: `${kind}:${entry.entityId}`,
      kind,
      entityId: entry.entityId,
      name: entry.name,
      entryKind: entry.kind,
      refs: [],
      lastTriggered: null,
      isOn: entry.state !== STATE_OFF,
      failedAt: null,
      error: null,
      ...extra,
    });
  };
  // A helper counts as used when its ID appears anywhere in a flow (templates included; also in a
  // flow disabled in HA, 0.17.3: the card contradicted the tab "Abhängigkeiten"), or as a member
  // of a scene or group (HA lists those in their entity_id attribute; group helpers apart).
  const members = input.states
    .filter((item) => /^(scene|group)\./.test(item.entity_id))
    .map((item) => item.attributes.entity_id ?? []);
  const disabled = input.disabledConfigs?.values() ?? [];
  const allConfigText = [...input.configs.values(), ...disabled, ...members]
    .map((config) => JSON.stringify(config))
    .join("\n");
  const isUsed = (id: string): boolean =>
    allConfigText.includes(id) || input.groupMembers.has(id) || input.templateUses.has(id);
  const standStill = new Map((input.standStill ?? []).map((item) => [item.entityId, item]));

  for (const entry of input.entries) {
    // Only the file decides, so a flow disabled in HA is no exception (rule "Prüfungen ohne Ist-Zustand")
    const fileName = input.namesInFiles?.get(entry.entityId);
    if (fileName !== undefined) add({ entry, kind: CHECKUP_KIND.nameInFile, extra: { fileName } });

    if (entry.isDisabled) continue;

    const config = input.configs.get(entry.entityId);

    if (config !== undefined) {
      const refs = [...collectEntityRefs(config)].filter((id) => id !== entry.entityId);
      const exists = (id: string): boolean =>
        stateById.has(id) ||
        input.registryIds.has(id) ||
        (id.startsWith(SCRIPT_PREFIX) && input.scriptKeys.has(id.slice(SCRIPT_PREFIX.length)));
      const gone = refs.filter((id) => !exists(id));
      const unavailable = refs.filter((id) => stateById.get(id)?.state === STATE_UNAVAILABLE);

      if (gone.length > 0) {
        add({
          entry,
          kind: CHECKUP_KIND.gone,
          extra: {
            refs: gone.map((id) => ({ entityId: id, name: null, since: null })),
          },
        });
      }

      if (unavailable.length > 0) {
        add({
          entry,
          kind: CHECKUP_KIND.unavailable,
          extra: {
            refs: unavailable.map((id) => ({
              entityId: id,
              name: nameOf(id),
              since: stateById.get(id)?.last_changed ?? null,
            })),
          },
        });
      }
    }

    // A newer run that went fine makes the finding go away; ignoring hides only this one failure.
    const lastRun = input.lastRuns.get(entry.entityId);
    if (lastRun?.result === RUN_ERROR) {
      add({
        entry,
        kind: CHECKUP_KIND.failed,
        extra: {
          key: `${CHECKUP_KIND.failed}:${entry.entityId}:${lastRun.startedAt}`,
          failedAt: lastRun.startedAt,
          error: lastRun.error,
          ...(lastRun.isErrorHidden && { isErrorHidden: true }),
        },
      });
    }

    if (entry.kind === "helper" && CHECKED_HELPER_DOMAINS.has(entry.domain)) {
      const isNew = createdAgo(entry.entityId) < UNUSED_GRACE_DAYS * DAY_MS;
      if (!isNew && !isUsed(entry.entityId)) add({ entry, kind: CHECKUP_KIND.unused });
    }

    const still = standStill.get(entry.entityId);
    if (still) {
      add({
        entry,
        kind: CHECKUP_KIND.standStill,
        extra: {
          blueprint: blueprintOfStill(still),
        },
      });
      // It cannot run at all; "not run for weeks" would say the same thing again
      continue;
    }

    const older = input.olderVersions?.get(entry.entityId);
    if (older) add({ entry, kind: CHECKUP_KIND.behind, extra: { older } });

    if (entry.kind === "automation") {
      const lastTriggered = stateById.get(entry.entityId)?.attributes.last_triggered ?? null;
      // Never ran: counted from its creation, so a new automation is not reported right away
      const age = lastTriggered ? ageOf(Date.parse(lastTriggered)) : createdAgo(entry.entityId);

      if (age > STALE_AFTER_DAYS * DAY_MS)
        add({ entry, kind: CHECKUP_KIND.stale, extra: { lastTriggered } });
    }
  }

  return findings
    .filter((finding) => !input.ignored.has(finding.key))
    .sort(
      (a, b) =>
        KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
}
