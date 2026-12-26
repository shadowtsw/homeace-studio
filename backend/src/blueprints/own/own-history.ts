import type { BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";
import type { Recipe } from "../../core/blueprints/recipe/recipe";
import type { VersionUser } from "../../versions/versions.model";

/**
 * The versions of one own blueprint (`homeace/…`, scene E3). HA keeps only the newest in the main
 * file; an older version that automations stay on becomes a frozen copy of its own
 * (`<name>_vN.yaml`, "… (Version N)"). Which version an automation runs on follows from HA alone:
 * the main file is the newest, a copy is the version it was frozen from.
 */
export type OwnVersion = {
  /** Fixed: 1, 2, 3 …; never reused. */
  number: number;
  /** When it was saved, ISO 8601; with `isTimeUnknown` only when HomeAce took it (the order). */
  at: string;
  /** What changed, in the user's words; plain text. */
  note: string;
  /** The checked recipe of this version (never the text the browser sent). */
  recipe: Recipe;
  user?: VersionUser;
  /** The frozen copy in HA while one exists (`homeace/bad_komplett_v2.yaml`). */
  copyPath?: string;
  /** "outside": the main file as found, changed outside HomeAce since the version before. */
  source?: OwnVersionSource;
  /**
   * Taken from a file in HA this app never saw saved: built from frozen copies (`rebuiltHistory`,
   * Fund 118), version 1 at the first look at a file without copies (`own-main-history.ts`), or the
   * state of a file changed outside HomeAce (`source: "outside"`, Fund 96). When it was saved is not
   * known (HA's API gives no file dates), so `at` is the moment HomeAce took it, kept only for the
   * order; the tab "Versionen" shows "Zeit unbekannt" (Fund 119). Saves here never set it.
   */
  isTimeUnknown?: true;
};

export const OWN_VERSION_SOURCE = { outside: "outside" } as const;
export type OwnVersionSource = (typeof OWN_VERSION_SOURCE)[keyof typeof OWN_VERSION_SOURCE];

/**
 * The file could not be read back right after HomeAce wrote it (HA busy twice). Matches no real
 * hash, so the next plan treats the file as changed outside and keeps its state as a version
 * before saving over it: one version too many rather than an outside change overwritten without
 * one (counter-review G8).
 */
export const UNKNOWN_FILE_HASH = "unknown";

/** The main file's hash as HomeAce wrote it last; null when it is not known. */
export const writtenHash = ({ fileHash }: { fileHash?: string }): string | null =>
  fileHash === undefined || fileHash === UNKNOWN_FILE_HASH ? null : fileHash;

export type OwnHistory = {
  domain: BlueprintDomain;
  /** The main file, `homeace/<name>.yaml`. */
  path: string;
  /** Oldest first. */
  versions: OwnVersion[];
  /**
   * The automation or script it was made from (scene B); only that one may be switched onto it.
   * Missing for blueprints made outside HomeAce or before 0.17.0: then none may.
   */
  fromEntityId?: string;
  /**
   * The main file as HA handed it back right after HomeAce wrote it (hash, see
   * `InstalledCheckCache`). Another hash later means it was changed outside HomeAce. Missing in
   * histories from before 0.17.0: then no change can be told. `UNKNOWN_FILE_HASH` when it could
   * not be read back: the next plan then takes the file as changed outside and asks.
   */
  fileHash?: string;
  /** Versions dropped out because all together grew too large (the tab "Versionen" says so). */
  isTrimmedForSize?: boolean;
  /**
   * Built from the frozen copies found in HA, because this app had no history of the main file
   * (Fund 118: the history of another installation, like the Preview, stays in that app). Versions
   * without a copy of their own are not known here; the tab "Versionen" says so.
   */
  isRebuilt?: boolean;
  /**
   * Made in this app (`create`: "Neu", "Blueprint daraus machen"), so never begun by itself at a
   * first look: never built again from copies found later, like one HA wrote after it gave no answer
   * (Fund 85). Missing in histories from before 0.17.3; those made in the add-on name their user.
   */
  isCreated?: boolean;
};

/** What the list of own blueprints needs of a history, without the recipes. */
export type OwnHistoryIndex = {
  domain: BlueprintDomain;
  path: string;
  /** The name in its newest version. */
  name: string;
  versions: { number: number; copyPath?: string }[];
  /** Begun by itself at a first look and never saved since ({@link isUntouchedHistory}). */
  isUntouched?: boolean;
};

/** Versions without a frozen copy kept per blueprint; ones with a copy never drop out. */
export const MAX_OWN_VERSIONS = 30;
/** Longest change text; longer ones are cut. */
export const NOTE_MAX_LENGTH = 500;
/**
 * All versions of one own blueprint together, as the length of their JSON text, like the versions of
 * automations in the demo (`versionsJsonLength`); the demo app keeps less (`DEMO_LIMITS`).
 */
export const OWN_HISTORY_MAX_LENGTH = 16_000_000;

export function emptyOwnHistory({
  domain,
  path,
}: {
  domain: BlueprintDomain;
  path: string;
}): OwnHistory {
  return { domain, path, versions: [] };
}

/** The frozen copies on record. */
export function copyPathsOf(history: OwnHistory): string[] {
  return history.versions.flatMap((item) => (item.copyPath ? [item.copyPath] : []));
}

export function latestVersion(history: OwnHistory): OwnVersion | null {
  return history.versions.at(-1) ?? null;
}

/** The version a blueprint file holds: the newest for the main file, the frozen one for a copy. */
export function versionOfPath(history: OwnHistory, path: string): OwnVersion | null {
  if (path === history.path) return latestVersion(history);
  return history.versions.find((version) => version.copyPath === path) ?? null;
}

export type AddOwnVersionOptions = {
  history: OwnHistory;
  recipe: Recipe;
  note: string;
  at: string;
  user?: VersionUser;
  source?: OwnVersionSource;
  /** A file this app has never seen, taken as it is: when it was saved is not known (Fund 119). */
  isTimeUnknown?: true;
};

/**
 * Adds the next version. The oldest ones without a frozen copy drop out over the limit; a version
 * automations still run on (it has a copy) or the newest never does.
 */
export function addOwnVersion({
  history,
  recipe,
  note,
  at,
  user,
  source,
  isTimeUnknown,
}: AddOwnVersionOptions): OwnHistory {
  const number = (latestVersion(history)?.number ?? 0) + 1;
  const version: OwnVersion = { number, at, note, recipe };
  if (user) version.user = user;
  if (source) version.source = source;
  // A file changed outside HomeAce: when is not known, only when HomeAce noticed (Fund 96 and 119)
  if (isTimeUnknown === true || source === OWN_VERSION_SOURCE.outside) version.isTimeUnknown = true;

  const versions = [...history.versions, version];
  let dropping = versions.length - MAX_OWN_VERSIONS;
  const kept = versions.filter((item) => {
    if (dropping <= 0 || item.copyPath || item === version) return true;
    dropping -= 1;
    return false;
  });

  return { ...history, versions: kept };
}

/**
 * Adds the next version and keeps all of them within `maxLength`: the oldest drop out first, never
 * the newest, never the version so far (it may just have been frozen for automations staying on it)
 * and never one with a frozen copy (automations may run on it). `dropped` names what went for the
 * size; dropping over the number (`MAX_OWN_VERSIONS`) is not counted here, the tab says so before.
 */
export function addOwnVersionWithin({
  maxLength,
  ...options
}: AddOwnVersionOptions & { maxLength: number }): { history: OwnHistory; dropped: number[] } {
  const soFar = latestVersion(options.history)?.number;
  const added = addOwnVersion(options);
  const newest = latestVersion(added)?.number;
  const kept = new Set([soFar, newest].filter((number) => number !== undefined));

  let length = JSON.stringify(added).length;
  const dropped: number[] = [];
  const versions = [...added.versions];
  for (const version of added.versions) {
    if (length <= maxLength) break;
    if (version.copyPath || kept.has(version.number)) continue;
    versions.splice(versions.indexOf(version), 1);
    // The version and the comma before it
    length -= JSON.stringify(version).length + 1;
    dropped.push(version.number);
  }

  if (dropped.length === 0) return { history: added, dropped };
  return { history: { ...added, versions, isTrimmedForSize: true }, dropped };
}

/**
 * Drops exactly the versions `addOwnVersionWithin` chose before (what the owner was told), never the
 * newest one or one with a frozen copy. Saving applies this, so a few bytes more on the way (a copy
 * path, the file hash) never drop a version nobody announced.
 */
export function withoutVersions({
  history,
  numbers,
}: {
  history: OwnHistory;
  numbers: readonly number[];
}): OwnHistory {
  const newest = latestVersion(history);
  const versions = history.versions.filter(
    (version) => version === newest || version.copyPath || !numbers.includes(version.number),
  );
  if (versions.length === history.versions.length) return history;
  return { ...history, versions, isTrimmedForSize: true };
}

/** The small part of a history the list needs. */
export function indexOfHistory(history: OwnHistory): OwnHistoryIndex {
  return {
    domain: history.domain,
    path: history.path,
    name: latestVersion(history)?.recipe.name ?? "",
    versions: history.versions.map(({ number, copyPath }) =>
      copyPath ? { number, copyPath } : { number },
    ),
    ...(isUntouchedHistory(history) ? { isUntouched: true } : {}),
  };
}

/**
 * A history begun by itself at the first look at a file and never saved since: exactly one version,
 * no note, no user, no copy, nothing from outside, not made from an automation, not built from
 * copies (Fund 118). Only such a history may be kept aside or built again; one with a real save never.
 */
export function isUntouchedHistory(history: OwnHistory): boolean {
  const [only, ...more] = history.versions;
  if (!only || more.length > 0) return false;
  const isPlain = only.note === "" && !only.user && !only.copyPath && !only.source;
  const isBare = history.fromEntityId === undefined && history.isRebuilt !== true;
  return isPlain && isBare && history.isCreated !== true && history.isTrimmedForSize !== true;
}

/** Marks version `number` as frozen in `copyPath`. */
export function withCopy({
  history,
  number,
  copyPath,
}: {
  history: OwnHistory;
  number: number;
  copyPath: string;
}): OwnHistory {
  return {
    ...history,
    versions: history.versions.map((version) =>
      version.number === number ? { ...version, copyPath } : version,
    ),
  };
}

/** The copy was removed: its version stays in the list, without a file. */
export function withoutCopy({
  history,
  copyPath,
}: {
  history: OwnHistory;
  copyPath: string;
}): OwnHistory {
  return {
    ...history,
    versions: history.versions.map((version) => {
      if (version.copyPath !== copyPath) return version;
      const rest = { ...version };
      delete rest.copyPath;
      return rest;
    }),
  };
}
