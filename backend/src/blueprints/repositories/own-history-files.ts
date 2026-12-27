import { logText } from "../../common/utils/log-text";
import type { BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";
import { BLUEPRINT_DOMAINS } from "../blueprints.constants";
import type { OwnHistory } from "../own/own-history";

/** The files of own blueprint histories in `blueprint-versions` (`FileOwnHistoryRepository`). */

export type OwnHistoryKey = { domain: BlueprintDomain; path: string };

export const HISTORY_FILE_SUFFIX = ".json.gz";
const BROKEN_MARK = ".broken-";
/** A history that belongs to no blueprint of its own, kept aside (Fund 118). */
export const ORPHAN_MARK = ".orphan-";
/** Tries for a free name of a broken file kept aside; more on one day are not expected. */
const MAX_BROKEN_NAMES = 100;
const BLUEPRINT_SUFFIX = ".yaml";

/** The file name of a history: the path encoded, so any path gives a valid name. */
export function historyFileName({ domain, path }: OwnHistoryKey): string {
  return `${domain}-${Buffer.from(path, "utf8").toString("base64url")}${HISTORY_FILE_SUFFIX}`;
}

/** The blueprint a history file belongs to, from its name; null for any other file. */
export function keyOfHistoryFile(name: string): OwnHistoryKey | null {
  if (!name.endsWith(HISTORY_FILE_SUFFIX)) return null;
  const [domain = "", encoded = ""] = name.slice(0, -HISTORY_FILE_SUFFIX.length).split(/-(.*)/s);
  const known = BLUEPRINT_DOMAINS.find((item) => item === domain);
  if (!known || encoded === "") return null;
  return { domain: known, path: Buffer.from(encoded, "base64url").toString("utf8") };
}

/** A history file for the log: its name and its blueprint (`automation homeace/a.yaml`). */
export function historyFileForLog(name: string): string {
  const key = keyOfHistoryFile(name);
  return logText(key ? `${name} (${key.domain} ${key.path})` : name);
}

/** What JSON parsing gave is a history of this blueprint (not `{}`, not another one's). */
export function isHistoryOf(value: unknown, key: OwnHistoryKey | null): value is OwnHistory {
  if (typeof value !== "object" || value === null) return false;
  const { domain, path, versions, isRebuilt, isCreated } = value as Record<string, unknown>;
  // Only `true` or missing (Fund 118): built from frozen copies, made in this app
  if ([isRebuilt, isCreated].some((flag) => flag !== undefined && flag !== true)) return false;
  const isVersions = Array.isArray(versions) && versions.every(isVersionShape);
  return isVersions && (key === null || (domain === key.domain && path === key.path));
}

/** A version: a whole number, a recipe, `isTimeUnknown` only `true` or missing (Fund 119). */
function isVersionShape(item: unknown): boolean {
  if (typeof item !== "object" || item === null) return false;
  const { number, recipe, isTimeUnknown } = item as Record<string, unknown>;
  const isFlag = isTimeUnknown === undefined || isTimeUnknown === true;
  return Number.isInteger(number) && typeof recipe === "object" && isFlag;
}

/**
 * The name a broken history file is kept under: `<name>.broken-2026-12-16`, then `-2`, `-3` … when
 * that is taken (`mark` `ORPHAN_MARK` for one that belongs to no blueprint of its own). Such a name
 * never ends in `.json.gz`, so it is never read as a history again.
 */
export function brokenFileName({
  name,
  day,
  taken,
  mark = BROKEN_MARK,
}: {
  name: string;
  day: Date;
  taken: ReadonlySet<string>;
  mark?: string;
}): string {
  const base = `${name}${mark}${day.toISOString().slice(0, 10)}`;
  if (!taken.has(base)) return base;
  for (let count = 2; count <= MAX_BROKEN_NAMES; count += 1) {
    if (!taken.has(`${base}-${count}`)) return `${base}-${count}`;
  }
  throw new Error(`No free name to keep ${name} aside`);
}

/**
 * Whether `path` is named like a frozen copy of the main file `main`: `homeace/bad_v2.yaml` or
 * `homeace/bad_v2_3.yaml` for `homeace/bad.yaml` (`frozenPathFor`, `freePathFor`).
 */
export function isCopyNameOf({ main, path }: { main: string; path: string }): boolean {
  if (!main.endsWith(BLUEPRINT_SUFFIX) || !path.endsWith(BLUEPRINT_SUFFIX)) return false;
  const stem = `${main.slice(0, -BLUEPRINT_SUFFIX.length)}_v`;
  if (!path.startsWith(stem)) return false;
  return /^\d{1,6}(?:_\d{1,6})?$/.test(path.slice(stem.length, -BLUEPRINT_SUFFIX.length));
}

/**
 * The main file a path is named like a frozen copy of, and the version in the name:
 * `homeace/bad_v2_3.yaml` → `homeace/bad.yaml`, 2; null for any other name. The same names as
 * {@link isCopyNameOf}: the part after the last `_v` is the number.
 */
export function copyNameOf(path: string): { main: string; number: number } | null {
  const match = /^(.+)_v(\d{1,6})(?:_\d{1,6})?\.yaml$/s.exec(path);
  if (!match) return null;
  return { main: `${match[1]}${BLUEPRINT_SUFFIX}`, number: Number(match[2]) };
}
