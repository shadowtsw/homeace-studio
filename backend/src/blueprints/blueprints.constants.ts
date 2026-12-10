import { MAX_BLUEPRINT_BYTES } from "../core/blueprints/blueprintFormat";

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

/** Checks at once per lane (outside texts, own work); more are refused (busy), none wait. */
export const MAX_PARALLEL_CHECKS = 2;

/** Characters of a blueprint text; the check counts the bytes (`MAX_BLUEPRINT_BYTES`). */
export const BLUEPRINT_TEXT_MAX_LENGTH = MAX_BLUEPRINT_BYTES;

export const SOURCE_URL_MAX_LENGTH = 2_000;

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
