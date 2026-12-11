import {
  BLUEPRINT_FILE_SUFFIX,
  HA_FOLDER,
  OWN_FOLDER,
  RESERVED_FOLDERS,
  WRITABLE_PATH,
  type ReservedFolder,
} from "./blueprints.constants";

/** Folder of an import whose author gives no usable folder name. */
export const IMPORT_FOLDER = "imported";
const FALLBACK_FILE = "blueprint";
/** Room for `_v12` or `_2` behind the name within `WRITABLE_PATH`. */
const SLUG_MAX_LENGTH = 60;
const MAX_FREE_TRIES = 99;

/**
 * A file or folder name from a free text: lower case ASCII, digits and `_`, at most 60 characters.
 *
 * @example slugOf("Bewegungslicht Küche!") // "bewegungslicht_kuche"
 */
export function slugOf(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/_+$/, "");
}

/**
 * A path HomeAce may write: its own pattern, only own blueprints in `homeace/`, and never into
 * `homeassistant/`, which holds Home Assistant's own.
 */
export function isWritablePath({ path, isOwn }: { path: string; isOwn: boolean }): boolean {
  if (!WRITABLE_PATH.test(path)) return false;
  if (path.startsWith(HA_FOLDER + "/")) return false;
  return isOwnPath(path) === isOwn;
}

export function isOwnPath(path: string): boolean {
  return path.startsWith(OWN_FOLDER + "/");
}

/**
 * The folder an author names that is not for imports: `homeassistant` (Home Assistant's own) or
 * `homeace` (own blueprints); null for any other.
 *
 * @example reservedFolderOf("HomeAssistant") // "homeassistant"
 */
export function reservedFolderOf(author: string): ReservedFolder | null {
  const folder = slugOf(author);
  return RESERVED_FOLDERS.find((reserved) => reserved === folder) ?? null;
}

/**
 * Where an import goes, the way HA's own import names it: the author as folder, the name as file
 * (`frenck/motion_light.yaml`). Never into `homeace/` (own blueprints) or `homeassistant/` (Home
 * Assistant's own): such an author, or none, gives `imported/`.
 */
export function importPathFor({ name, author }: { name: string; author: string }): string {
  const folder = slugOf(author);
  const usable = folder !== "" && reservedFolderOf(author) === null ? folder : IMPORT_FOLDER;
  return `${usable}/${slugOf(name) || FALLBACK_FILE}${BLUEPRINT_FILE_SUFFIX}`;
}

/** Where an own blueprint goes: `homeace/<name>.yaml`. */
export function ownPathFor(name: string): string {
  return `${OWN_FOLDER}/${slugOf(name) || FALLBACK_FILE}${BLUEPRINT_FILE_SUFFIX}`;
}

/** The frozen copy of an older version: `homeace/motion_light_v2.yaml`. */
export function frozenPathFor({ path, version }: { path: string; version: number }): string {
  return `${stemOf(path)}_v${version}${BLUEPRINT_FILE_SUFFIX}`;
}

/** The path itself when free, else the first free `<name>_2.yaml`, `<name>_3.yaml` … */
export function freePathFor({ path, taken }: { path: string; taken: ReadonlySet<string> }): string {
  if (!taken.has(path)) return path;
  for (let number = 2; number <= MAX_FREE_TRIES; number += 1) {
    const candidate = `${stemOf(path)}_${number}${BLUEPRINT_FILE_SUFFIX}`;
    if (!taken.has(candidate)) return candidate;
  }
  return path;
}

function stemOf(path: string): string {
  return path.endsWith(BLUEPRINT_FILE_SUFFIX) ? path.slice(0, -BLUEPRINT_FILE_SUFFIX.length) : path;
}
