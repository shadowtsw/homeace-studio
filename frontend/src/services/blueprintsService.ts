import type { BlueprintDomain, GateProblem, GateTexts } from "@/core/blueprints/import/blueprintFormat";
import type { FlowActions } from "@/core/blueprints/import/flowActions";
import type { Look } from "@/core/blueprints/import/haveALook";
import type { ValueProblem } from "@/core/blueprints/form/formModel";
import type { Recipe } from "@/core/blueprints/recipe/recipe";
import type { Raw } from "@/core/blueprints/import/tree";

import { apiFetch, apiPost, apiSend } from "./api";

/** Mirrors `backend/src/blueprints/blueprints.model.ts`. */

/** Where a blueprint lies: its domain and its path below `blueprints/<domain>/`. */
export type BlueprintRef = { domain: BlueprintDomain; path: string };

/** One installed blueprint as the list shows it. Texts are plain text, never markup. */
export type BlueprintSummary = BlueprintRef & {
  name: string;
  description: string;
  author: string;
  sourceUrl: string;
  inputCount: number;
  /** Made in HomeAce: in the `homeace/` folder. */
  isOwn: boolean;
  /** HA could not load the file (its reason, plain text); null when it is fine. */
  error: string | null;
};

/**
 * Which version of an own blueprint a file holds (E3 b): the newest for the main file, the frozen
 * one for a copy (`<name>_vN.yaml`).
 */
export type VersionMark = {
  number: number;
  /** The newest version of that blueprint. */
  latest: number;
  /** Its main file; a copy names the file it was frozen from. */
  mainPath: string;
  /** The blueprint's name in its newest version. */
  name: string;
};

/** A row of the list: the summary and the automations or scripts made from it. */
export type BlueprintListRow = BlueprintSummary & {
  users: string[];
  /** The file is not there; flows still name it and stand still. Name is the file name. */
  isMissing?: boolean;
  /** A missing frozen copy: its main file (its flows keep that from being deleted). */
  copyOf?: string;
  /** Own blueprints: the version this file holds. */
  version?: VersionMark;
  /**
   * Set by the app on a main file with frozen copies: the users of those, with the version each
   * runs on (`users` then holds them too). The copies get no row of their own.
   */
  older?: { entityId: string; number: number }[];
};

export type CheckedBlueprint =
  | { isOk: true; recipe: Recipe; text: GateTexts; actions: FlowActions; looks: Look[] }
  | { isOk: false; problems: GateProblem[] };

/**
 * An installed blueprint read through HA, shown as a recipe (scene A2). `fileHash` is the file as HA
 * handed it back; an own blueprint's draft keeps it (R36-1, R36-2).
 */
export type BlueprintView = {
  summary: BlueprintSummary;
  checked: CheckedBlueprint;
  fileHash?: string | null;
};

/** A value that does not fit, per input (HA would take it anyway). */
export type ValueWarning = { key: string; problems: ValueProblem[] };

export type NewBlueprintFlow = BlueprintRef & {
  name: string;
  /** "mdi:…"; null keeps the default icon. */
  icon?: string | null;
  categoryPath?: string | null;
  areaId?: string | null;
  labelIds?: string[];
  /** Input key → value; only the blueprint's inputs, empty ones left out. */
  values: Raw;
  /** "Gleich einschalten"; false: the backend switches a new automation off. Scripts ignore it. */
  isOn: boolean;
};

export type CreatedBlueprintFlow = {
  entityId: string;
  warnings: ValueWarning[];
  /** False when HA refused area or labels; the flow stays. */
  isPlaced: boolean;
  /** "Gleich einschalten" was off, but HA did not switch the automation off; it runs. */
  isLeftOn: boolean;
};

/** The values of a flow made from a blueprint, as stored (scene A4). */
export type BlueprintFlowValues = BlueprintRef & { values: Raw };

/** One device for a device field (`GET /api/devices`), sorted by name. */
export type DeviceOption = {
  deviceId: string;
  name: string;
  manufacturer: string | null;
  model: string | null;
  modelId: string | null;
  integrations: string[];
  areaId: string | null;
  areaName: string | null;
};

export function fetchDevices(): Promise<DeviceOption[]> {
  return apiFetch<DeviceOption[]>({ path: "/devices" });
}

const refQuery = ({ domain, path }: BlueprintRef): string =>
  `domain=${encodeURIComponent(domain)}&path=${encodeURIComponent(path)}`;

export function fetchBlueprints(): Promise<BlueprintListRow[]> {
  return apiFetch<BlueprintListRow[]>({ path: "/blueprints" });
}

export function fetchBlueprint(ref: BlueprintRef): Promise<BlueprintView> {
  return apiFetch<BlueprintView>({ path: `/blueprints/read?${refQuery(ref)}` });
}

export function createBlueprintFlow(flow: NewBlueprintFlow): Promise<CreatedBlueprintFlow> {
  return apiPost<CreatedBlueprintFlow>({ path: "/blueprints/flows", body: flow });
}

export function fetchBlueprintValues(entityId: string): Promise<BlueprintFlowValues> {
  return apiFetch<BlueprintFlowValues>({
    path: `/blueprints/flows/${encodeURIComponent(entityId)}/values`,
  });
}

export function saveBlueprintValues({
  entityId,
  values,
}: {
  entityId: string;
  values: Raw;
}): Promise<ValueWarning[]> {
  return apiSend<ValueWarning[]>({
    method: "PUT",
    path: `/blueprints/flows/${encodeURIComponent(entityId)}/values`,
    body: { values },
  });
}

/** A text from outside after the check (scene A5); nothing is saved yet. */
export type ImportPreview = CheckedBlueprint & {
  suggestedPath?: string;
  /** A blueprint is at the first proposal already; `suggestedPath` is free next to it. */
  exists?: boolean;
  existingPath?: string;
  /** Where the one there came from (`source_url`, "" when it names none). */
  existingSourceUrl?: string;
  /** Its lines of "Schau drauf", for what the new version brings; null when unreadable. */
  existingLooks?: Look[] | null;
  /**
   * The author names a folder that is not for imports (Home Assistant's own, own blueprints), so it
   * goes to `imported/`; the preview says so.
   */
  reservedFolder?: ReservedFolder;
};

/** Folders an import never goes to (backend `RESERVED_FOLDERS`). */
export type ReservedFolder = "homeassistant" | "homeace";

export function checkBlueprintText(text: string): Promise<ImportPreview> {
  return apiPost<ImportPreview>({ path: "/blueprints/check", body: { text } });
}

/** A value typed as YAML, read by the backend: plain JSON, or why not (line and column). */
export type YamlValueCheck =
  { isOk: true; value: unknown } | { isOk: false; problems: GateProblem[] };

/** Reads a value typed as YAML (selector `object`) in the backend's worker; nothing is saved. */
export function checkYamlValue(text: string): Promise<YamlValueCheck> {
  return apiPost<YamlValueCheck>({ path: "/blueprints/yaml-value", body: { text } });
}

export function importBlueprint(options: {
  text: string;
  path: string;
  allowOverride: boolean;
  sourceUrl: string | null;
}): Promise<BlueprintSummary> {
  return apiPost<BlueprintSummary>({
    path: "/blueprints/import",
    body: {
      text: options.text,
      path: options.path,
      allowOverride: options.allowOverride,
      ...(options.sourceUrl ? { sourceUrl: options.sourceUrl } : {}),
    },
  });
}

// ---- Own blueprints (0.17 scenes B and E) ----------------------------------------------------

/**
 * Saves a recipe as a new own blueprint (`homeace/<name>.yaml`, version 1) → its list row and the
 * file's hash. `fromEntityId`: the automation it was made from; only that one may switch onto it.
 */
export function createOwnBlueprint({
  recipe,
  note = "",
  fromEntityId,
}: {
  recipe: Recipe;
  note?: string;
  fromEntityId?: string;
}): Promise<BlueprintListRow & OwnFile> {
  return apiPost<BlueprintListRow & OwnFile>({
    path: "/blueprints/own",
    body: { recipe, note, ...(fromEntityId ? { fromEntityId } : {}) },
  });
}

/** The next version of an own blueprint. `stayOn`: automations that keep the version so far. */
export function saveOwnBlueprint({
  target,
  ...rest
}: {
  target: BlueprintRef;
  recipe: Recipe;
  /** What changed, in the save line's words; plain text, at most 500 characters. */
  note: string;
  stayOn: string[];
  /** The versions `planOwnVersion` said would drop out for the size; saving drops no other one. */
  allowDrop: number[];
  /** The plan said the file cannot be read and saving overwrites it (`isUnreadable`). */
  allowUnreadable: boolean;
  language: string;
}): Promise<OwnVersionsView> {
  const body = { domain: target.domain, path: target.path, ...rest };
  return apiSend<OwnVersionsView>({ method: "PUT", path: "/blueprints/own", body });
}

/** One version as the tab "Versionen" lists it (E3 a). */
export type OwnVersionRow = {
  number: number;
  at: string;
  /** The save line's words of that save; plain text. */
  note: string;
  user?: { id: string; name: string };
  /** `outside`: the state of a main file changed outside HomeAce, kept before the next save. */
  source?: typeof OWN_VERSION_SOURCE.outside;
  /** The file in HA that holds it: the main file for the newest, its frozen copy, or null. */
  path: string | null;
  users: string[];
};

export const OWN_VERSION_SOURCE = { outside: "outside" } as const;

/** The main file as HomeAce wrote it last; null when HA could not hand it back right after. */
type OwnFile = { fileHash: string | null };

export type OwnVersionsView = BlueprintRef & {
  versions: OwnVersionRow[];
  /** Older versions dropped out because all together grew too large. */
  isTrimmedForSize: boolean;
} & OwnFile;

export function fetchOwnVersions(ref: BlueprintRef): Promise<OwnVersionsView> {
  return apiFetch<OwnVersionsView>({ path: `/blueprints/own/versions?${refQuery(ref)}` });
}

/** The recipe of one version, for comparing and bringing it back. */
export function fetchOwnVersion(ref: BlueprintRef, number: number): Promise<Recipe> {
  return apiFetch<Recipe>({
    path: `/blueprints/own/version?${refQuery(ref)}&number=${encodeURIComponent(number)}`,
  });
}

/** What a new version means for one automation: required values it lacks, own ones without use. */
export type UpdatePlanRow = { entityId: string; missing: string[]; unused: string[] };

/**
 * Before saving the next version; saves nothing. `rows`: one per automation on the main file.
 * `next`: the number it gets. `outside`: the number the file state gets when it was changed outside
 * HomeAce, else null. `dropping`: versions that drop out because all would grow too large.
 */
export type UpdatePlan = {
  rows: UpdatePlanRow[];
  next: number;
  outside: number | null;
  dropping: number[];
  /** The version the main file holds now; automations that stay keep this one. */
  current: number;
  /** The recipe the main file holds now: "Was sich ändert" compares with it when it moved on. */
  currentRecipe: Recipe | null;
  /** The main file's hash now; a draft read at another one is based on an older state. */
  fileHash: string | null;
  /** Changed outside HomeAce so that it cannot be read: saving overwrites it (review 16.12., 16). */
  isUnreadable: boolean;
};

/** `note`: the save line's words as saving sends them; they count towards the size. */
export function planOwnVersion(
  ref: BlueprintRef,
  recipe: Recipe,
  note: string,
): Promise<UpdatePlan> {
  return apiPost<UpdatePlan>({ path: "/blueprints/own/plan", body: { ...ref, recipe, note } });
}

/** An automation on an older version (frozen copy), against the newest. */
export type BehindRow = UpdatePlanRow & { number: number };

export function fetchBehind(ref: BlueprintRef): Promise<BehindRow[]> {
  return apiFetch<BehindRow[]>({ path: `/blueprints/own/behind?${refQuery(ref)}` });
}

/** Which of these automations and scripts are in a run right now (saving one ends it). */
export function fetchRunning(entityIds: string[]): Promise<string[]> {
  if (entityIds.length === 0) return Promise.resolve([]);
  return apiPost<string[]>({ path: "/blueprints/flows/running", body: { entityIds } });
}

/** "Auf Version N umstellen": `unusedCopy` is a frozen copy nobody uses any more. */
export type MovedFlow = { warnings: ValueWarning[]; unusedCopy: string | null };

/** Puts an automation on an own blueprint onto a newer version, with the values for it. */
export function moveToVersion(options: {
  entityId: string;
  number: number;
  values: Raw;
}): Promise<MovedFlow> {
  return apiPost<MovedFlow>({
    path: `/blueprints/flows/${encodeURIComponent(options.entityId)}/move`,
    body: { number: options.number, values: options.values },
  });
}

/** Removes a blueprint file nobody uses; a frozen copy keeps its version in the list. */
export async function deleteBlueprint(ref: BlueprintRef): Promise<void> {
  await apiFetch<null>({ path: `/blueprints?${refQuery(ref)}`, options: { method: "DELETE" } });
}

/**
 * "Rückgängig" after "Datei entfernen": writes the frozen copy of version `number` again from the
 * stored version (R36-14); answers its path.
 */
export async function restoreCopy(options: {
  target: BlueprintRef;
  number: number;
  language: string;
}): Promise<string> {
  const restored = await apiPost<{ path: string }>({
    path: "/blueprints/own/copy",
    body: {
      domain: options.target.domain,
      path: options.target.path,
      number: options.number,
      language: options.language,
    },
  });
  return restored.path;
}

/** What switching an automation onto a blueprint does; `isSame`: it runs exactly as before. */
export type AdoptResult = { warnings: ValueWarning[]; isSame: boolean };

/**
 * "Automation auf die Blueprint umstellen": the automation runs from the blueprint with these
 * values. Refused (`BLUEPRINT_ADOPT_DIFFERS`) when it would run differently, unless `allowDifferent`.
 */
export function adoptBlueprint(options: {
  entityId: string;
  target: BlueprintRef;
  values: Raw;
  allowDifferent: boolean;
}): Promise<AdoptResult> {
  return apiPost<AdoptResult>({
    path: `/blueprints/flows/${encodeURIComponent(options.entityId)}/adopt`,
    body: {
      domain: options.target.domain,
      path: options.target.path,
      values: options.values,
      allowDifferent: options.allowDifferent,
    },
  });
}
