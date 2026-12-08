import type { BlueprintDomain, GateProblem, GateTexts } from "@/core/blueprints/blueprintFormat";
import type { FlowActions } from "@/core/blueprints/flowActions";
import type { Look } from "@/core/blueprints/haveALook";
import type { ValueProblem } from "@/core/blueprints/formModel";
import type { Recipe } from "@/core/blueprints/recipe";
import type { Raw } from "@/core/blueprints/tree";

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

/** A row of the list: the summary and the automations or scripts made from it. */
export type BlueprintListRow = BlueprintSummary & {
  users: string[];
  /** The file is not there; flows still name it and stand still. Name is the file name. */
  isMissing?: boolean;
};

export type CheckedBlueprint =
  | { isOk: true; recipe: Recipe; text: GateTexts; actions: FlowActions; looks: Look[] }
  | { isOk: false; problems: GateProblem[] };

/** An installed blueprint read through HA, shown as a recipe (scene A2). */
export type BlueprintView = { summary: BlueprintSummary; checked: CheckedBlueprint };

/** A value that does not fit, per input (HA would take it anyway). */
export type ValueWarning = { key: string; problems: ValueProblem[] };

export type NewBlueprintFlow = BlueprintRef & {
  name: string;
  categoryPath?: string | null;
  areaId?: string | null;
  labelIds?: string[];
  /** Input key → value; only the blueprint's inputs, empty ones left out. */
  values: Raw;
};

export type CreatedBlueprintFlow = {
  entityId: string;
  warnings: ValueWarning[];
  /** False when HA refused area or labels; the flow stays. */
  isPlaced: boolean;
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
};

export function checkBlueprintText(text: string): Promise<ImportPreview> {
  return apiPost<ImportPreview>({ path: "/blueprints/check", body: { text } });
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

/** Saves a recipe as a new own blueprint (`homeace/<name>.yaml`, version 1) → its list row. */
export function createOwnBlueprint(recipe: Recipe): Promise<BlueprintListRow> {
  return apiPost<BlueprintListRow>({ path: "/blueprints/own", body: { recipe } });
}

/**
 * The next version of an own blueprint. `stayOn`: automations that keep the version so far (the
 * dialog "Für welche Automationen soll Version N gelten?" fills it, package 6); empty: all move on.
 */
export function saveOwnBlueprint(options: {
  target: BlueprintRef;
  recipe: Recipe;
  stayOn: string[];
  language: string;
}): Promise<unknown> {
  return apiSend<unknown>({
    method: "PUT",
    path: "/blueprints/own",
    body: {
      domain: options.target.domain,
      path: options.target.path,
      recipe: options.recipe,
      stayOn: options.stayOn,
      language: options.language,
    },
  });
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
