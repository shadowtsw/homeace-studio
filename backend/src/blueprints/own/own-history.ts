import type { BlueprintDomain } from "../../core/blueprints/blueprintFormat";
import type { Recipe } from "../../core/blueprints/recipe";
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
  /** When it was saved, ISO 8601. */
  at: string;
  /** What changed, in the user's words; plain text. */
  note: string;
  /** The checked recipe of this version (never the text the browser sent). */
  recipe: Recipe;
  user?: VersionUser;
  /** The frozen copy in HA while one exists (`homeace/bad_komplett_v2.yaml`). */
  copyPath?: string;
};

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
};

/** Versions without a frozen copy kept per blueprint; ones with a copy never drop out. */
export const MAX_OWN_VERSIONS = 30;
/** Longest change text; longer ones are cut. */
export const NOTE_MAX_LENGTH = 500;

export function emptyOwnHistory({
  domain,
  path,
}: {
  domain: BlueprintDomain;
  path: string;
}): OwnHistory {
  return { domain, path, versions: [] };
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
}: AddOwnVersionOptions): OwnHistory {
  const number = (latestVersion(history)?.number ?? 0) + 1;
  const version: OwnVersion = { number, at, note, recipe };
  if (user) version.user = user;

  const versions = [...history.versions, version];
  let dropping = versions.length - MAX_OWN_VERSIONS;
  const kept = versions.filter((item) => {
    if (dropping <= 0 || item.copyPath || item === version) return true;
    dropping -= 1;
    return false;
  });

  return { ...history, versions: kept };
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
