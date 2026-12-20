import {
  BLUEPRINT_DOMAIN,
  MAX_BLUEPRINT_BYTES,
  type BlueprintDomain,
} from "../core/blueprints/import/blueprintFormat";

/** The domains that have blueprints, in the order the app lists them. */
export const BLUEPRINT_DOMAINS: readonly BlueprintDomain[] = [
  BLUEPRINT_DOMAIN.automation,
  BLUEPRINT_DOMAIN.script,
];

export const BLUEPRINT_REPOSITORY = Symbol("BLUEPRINT_REPOSITORY");

/** Below `/api`; main.ts gives only these routes the larger body limit. */
export const BLUEPRINTS_ROUTE = "blueprints";

/** Own blueprints (made in HomeAce from a recipe) live in `blueprints/<domain>/homeace/`. */
export const OWN_FOLDER = "homeace";

/**
 * Home Assistant's own blueprints (`motion_light.yaml` …) live in `blueprints/<domain>/homeassistant/`.
 * HomeAce reads and fills them, but never writes there (review 0.17, point 6).
 */
export const HA_FOLDER = "homeassistant";

/** Folders an import never goes to; an author named like one lands in `imported/` instead. */
export const RESERVED_FOLDERS = [HA_FOLDER, OWN_FOLDER] as const;
export type ReservedFolder = (typeof RESERVED_FOLDERS)[number];

export const BLUEPRINT_FILE_SUFFIX = ".yaml";

/**
 * A path HomeAce writes: one folder and a file, lower case, digits, `_` and `-`, ending in `.yaml`
 * (`homeace/motion_light.yaml`). HA takes more (also `.hidden.yaml` and `C:/…`); HomeAce never
 * writes such names. Paths HA lists are read as they are.
 */
export const WRITABLE_PATH = /^[a-z0-9][a-z0-9_-]{0,59}\/[a-z0-9][a-z0-9_-]{0,79}\.yaml$/;

/** Longest path HA may list (HA's own limit is the file system); longer ones are refused. */
export const BLUEPRINT_PATH_MAX_LENGTH = 300;

/**
 * Blueprint texts are up to 1 MB; as JSON with escapes they can grow. Only the blueprint routes take
 * bodies this large (main.ts), all others keep Express's 100 KB.
 */
export const BLUEPRINT_BODY_LIMIT = "4mb";

/**
 * The largest filled-in flow HA is asked about (`validate_config`): HA takes messages up to 4 MB and
 * drops the whole connection over a bigger one.
 */
export const FLOW_CHECK_MAX_BYTES = 2 * 1024 * 1024;

/**
 * The shape a body of the blueprint routes may have, counted in its raw text before it is parsed
 * (blueprint-body-shape.ts). The global ValidationPipe walks every body before any handler, and
 * class-transformer removes doubled keys with one `indexOf` per key: its time grows with the square
 * of the keys of one object (measured 11.12.2026: 10 000 keys 0.14 s, 50 000 keys 2.1 s, 100 000 keys
 * 7.5 s; lab 12a, case R1: the whole app stood still for 14 s). Over a limit: 413 PAYLOAD_TOO_LARGE,
 * like a body over BLUEPRINT_BODY_LIMIT. Real blueprints (178 community files, aliases written out):
 * at most 195 keys in one object, 31 456 values, 43 deep.
 */
export const BLUEPRINT_BODY_SHAPE = {
  /** Never stricter than the later checks: a recipe may be 60 deep (MAX_TREE_DEPTH), a value 20. */
  maxDepth: 100,
  /** The 50 000 values of a recipe (MAX_TREE_NODES), and room for the wrapper and the values. */
  maxValues: 60_000,
  /**
   * Deliberately stricter than the recipe check, which only counts all values: an object with
   * 5 001 to 50 000 keys would pass it. Real ones have at most 195; within this limit the slowest
   * body allowed takes under 1 s instead of about 2.8 s (one object with 60 000 keys).
   */
  maxKeysPerObject: 5_000,
} as const;

/** Checks at once per lane (outside texts, own work); more are refused (busy), none wait. */
export const MAX_PARALLEL_CHECKS = 2;

/** Characters of a blueprint text; the check counts the bytes (`MAX_BLUEPRINT_BYTES`). */
export const BLUEPRINT_TEXT_MAX_LENGTH = MAX_BLUEPRINT_BYTES;

/** HA's own error text of a refused blueprint is shown as plain text, at most this long. */
export const HA_REASON_MAX_LENGTH = 500;

/**
 * Error codes of HA's `blueprint/*` commands (HA 2026.12, scripts/ha-check). A missing file comes
 * as `unknown_error` with a file system text, so HomeAce looks into the list first instead.
 */
export const HA_BLUEPRINT_ERROR = {
  /** `blueprint/save` on an existing path without `allow_override`. */
  alreadyExists: "already_exists",
  /** `blueprint/save` of a blueprint HA does not take; the message says why. */
  invalidFormat: "invalid_format",
  /** `blueprint/delete` of a blueprint still in use ("Blueprint in use"). */
  inUse: "home_assistant_error",
} as const;
