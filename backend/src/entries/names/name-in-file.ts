import { isRecord } from "../../common/utils/record";
import type { HaEntityRegistryEntry } from "../../ha/ha.types";
import { ENTRY_KIND, type Entry } from "../entry.model";

/**
 * Why HomeAce leaves the name in the entry's own config as it is: `outside` an automation or script
 * outside automations.yaml / scripts.yaml (packages, other YAML files), `number` a flow with a whole
 * number HomeAce could only save rounded, `yaml` a scene or helper from YAML (packages,
 * configuration.yaml). HA does not let HomeAce write there.
 */
export const NAME_KEPT_REASON = {
  outside: "outside",
  number: "number",
  yaml: "yaml",
} as const;

export type NameKeptReason = (typeof NAME_KEPT_REASON)[keyof typeof NAME_KEPT_REASON];

/**
 * The name in the entry's own config, as its file (or HA's store of helpers) holds it. Null when the
 * entry keeps no name of its own beside HA's display name (config-entry helpers, scenes of
 * integrations).
 */
export type FileName =
  | { isWritable: true; alias: string | null }
  | { isWritable: false; alias: string | null; reason: NameKeptReason }
  | null;

/**
 * `differs`: the file says another name than the entry and HomeAce can write it ("Angleichen");
 * `same`: nothing to do; `kept`: HomeAce cannot write the file (see `reason`); `none`: no name of its
 * own, or none written in the file (HA shows the entry's name then).
 */
export type NameInFileStatus = "same" | "differs" | "kept" | "none";

export type NameInFileState = {
  status: NameInFileStatus;
  /** The name in the file; null when unknown or not written there. */
  alias: string | null;
  reason: NameKeptReason | null;
};

/**
 * Whether the name in the file differs from the entry's name, and whether HomeAce may write it. The
 * one place that decides it: the name field under "Eigenschaften", the check-up card and the hints
 * after a rename all ask here. Only the file and the registry count, never on/off or whether it
 * runs (rule "Prüfungen ohne Ist-Zustand").
 *
 * `ownName` is the name the user gave the entry in HA's registry (null: none). Only against it can
 * a file be behind: without one the entry shows the name HA loaded from the file last, and a file
 * that says another name then was changed by hand and is the newer one, never to be overwritten
 * with the loaded name (Session 151, note B). The card and the field share this condition.
 *
 * `loadedName` is the name HA loaded from the entry's file last (the registry's `original_name`).
 * It stands in for the file only where nothing can read that file: a scene or helper from YAML
 * (`yaml`), so the rename can say which name stays there (Session 147 question 3).
 *
 * @example nameInFileState({ ownName: "Eingang aus", file: { isWritable: true, alias: "Flur aus" } })
 *   // { status: "differs", alias: "Flur aus", reason: null }
 */
export function nameInFileState({
  ownName,
  loadedName = null,
  file,
}: {
  ownName: string | null;
  loadedName?: string | null;
  file: FileName;
}): NameInFileState {
  if (file === null) return { status: "none", alias: null, reason: null };
  if (!file.isWritable) {
    const isUnread = file.alias === null && file.reason === NAME_KEPT_REASON.yaml;
    return { status: "kept", alias: isUnread ? loadedName : file.alias, reason: file.reason };
  }
  if (file.alias === null) return { status: "none", alias: null, reason: null };
  const isBehind = hasOwnName(ownName) && file.alias !== ownName;
  return { status: isBehind ? "differs" : "same", alias: file.alias, reason: null };
}

/** Whether the user gave the entry a name in HA's registry; HA keeps none as null. */
export function hasOwnName(name: string | null | undefined): name is string {
  return typeof name === "string" && name !== "";
}

type CandidateInput = {
  entries: readonly Entry[];
  registry: readonly Pick<
    HaEntityRegistryEntry,
    "entity_id" | "name" | "original_name" | "disabled_by"
  >[];
  /** The config HA runs of every automation and script it could hand out, by entity ID. */
  configs: ReadonlyMap<string, unknown>;
};

/**
 * The entries whose file may hold another name, so only those are read from their file (each read
 * parses a whole YAML file in HA). A name differs only where the user gave one in HA's registry: without
 * it HA shows the name of the file. Then:
 * - an automation or script HA runs: its `alias` there is the file's as of the last load;
 * - one disabled in HA (HA does not set it up, Fund 85 b): always read, its file is the only source;
 * - a scene or helper: HA keeps the name it loaded from the file as `original_name`.
 * Only a pre-selection: whether it differs, decides the file ({@link nameInFileState}).
 */
export function nameCandidates({ entries, registry, configs }: CandidateInput): Entry[] {
  const byId = new Map(registry.map((item) => [item.entity_id, item]));
  return entries.filter((entry) => {
    const registered = byId.get(entry.entityId);
    if (!entry.isInRegistry || !hasOwnName(registered?.name) || entry.isIntegrationScene)
      return false;
    if (entry.kind === ENTRY_KIND.automation || entry.kind === ENTRY_KIND.script) {
      if (registered.disabled_by) return true;
      const config = configs.get(entry.entityId);
      return !isRecord(config) || config.alias !== registered.name;
    }
    return registered.original_name !== registered.name;
  });
}
