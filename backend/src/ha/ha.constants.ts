/** Injection token for the resolved {@link HaEndpoint}. */
export const HA_ENDPOINT = Symbol("HA_ENDPOINT");

/** Injection token for the in-memory home of demo mode; null when a real HA is used. */
export const FAKE_HA = Symbol("FAKE_HA");

/**
 * Injection token: true in the demo app, i.e. demo mode inside HA with only ingress let in
 * (`HOMEACE_DEMO` and `HOMEACE_INGRESS_ONLY` or the Supervisor's token, `request-guard.ts`). There
 * the app turns off what has no part in trying it out (the AI access); the local demo stays as it is.
 */
export const DEMO_ADDON = Symbol("DEMO_ADDON");

/** Injection token for the address the servers listen on; null for every address. */
export const LISTEN_HOST = Symbol("LISTEN_HOST");

/** Environment variable behind {@link LISTEN_HOST}; only counts against a real HA outside of it. */
export const LISTEN_HOST_ENV = "HOST";

/**
 * The oldest HA HomeAce works with, the same as `homeassistant` in homeace-studio/config.yaml (a test
 * compares them). HA keeps to that line for the app; the own container checks it itself.
 */
export const MIN_HA_VERSION = "2025.8.0";

export const HA_ENV = {
  url: "HA_URL",
  token: "HA_TOKEN",
  /** A file holding HA_TOKEN instead (a Docker secret); `ha-token-file.ts`. */
  tokenFile: "HA_TOKEN_FILE",
  /**
   * Set by the Supervisor inside an add-on (without API rights too? a test build shows it); reaches
   * HA only with `homeassistant_api: true`.
   */
  supervisorToken: "SUPERVISOR_TOKEN",
} as const;

/** Inside an add-on the Supervisor proxies Home Assistant Core under these addresses. */
export const SUPERVISOR_REST_URL = "http://supervisor/core/api";
export const SUPERVISOR_WEBSOCKET_URL = "ws://supervisor/core/websocket";

/** Ingress, i.e. the Supervisor's proxy, always reaches an add-on from this address. */
export const INGRESS_PROXY_ADDRESS = "172.30.32.2";

/** Paths below HA_URL when connecting directly (local development). */
export const LOCAL_REST_PATH = "/api";
export const LOCAL_WEBSOCKET_PATH = "/api/websocket";

export const HA_MESSAGE = {
  auth: "auth",
  authRequired: "auth_required",
  authOk: "auth_ok",
  authInvalid: "auth_invalid",
  result: "result",
  event: "event",
} as const;

export const HA_COMMAND = {
  getStates: "get_states",
  getConfig: "get_config",
  /** HA's users; only who is an active administrator is read (auth/admin-only/admin-ids.ts). */
  authList: "config/auth/list",
  entityRegistryList: "config/entity_registry/list",
  entityRegistryUpdate: "config/entity_registry/update",
  categoryRegistryList: "config/category_registry/list",
  categoryRegistryCreate: "config/category_registry/create",
  categoryRegistryUpdate: "config/category_registry/update",
  categoryRegistryDelete: "config/category_registry/delete",
  labelRegistryList: "config/label_registry/list",
  labelRegistryCreate: "config/label_registry/create",
  labelRegistryUpdate: "config/label_registry/update",
  labelRegistryDelete: "config/label_registry/delete",
  areaRegistryList: "config/area_registry/list",
  areaRegistryCreate: "config/area_registry/create",
  areaRegistryUpdate: "config/area_registry/update",
  areaRegistryDelete: "config/area_registry/delete",
  traceList: "trace/list",
  traceGet: "trace/get",
  deviceRegistryList: "config/device_registry/list",
  /** Only `area_id` is ever written (docs/api.md, entities). */
  deviceRegistryUpdate: "config/device_registry/update",
  /** The units a sensor of a device class can be shown in. */
  sensorConvertibleUnits: "sensor/device_class_convertible_units",
  /** The same for numbers; HA 2025.8 has none, then a number keeps its unit. */
  numberConvertibleUnits: "number/device_class_convertible_units",
  floorRegistryList: "config/floor_registry/list",
  /** Tags (NFC, QR codes); unknown to HA without its integration "tag". */
  tagList: "tag/list",
  /** Dashboard resources; icon packs like custom-brand-icons are among them. */
  lovelaceResources: "lovelace/resources",
  configEntriesGet: "config_entries/get",
  /** Every loaded integration with its name ("hue" → "Philips Hue"). */
  manifestList: "manifest/list",
  /** What an entity belongs to or is used by; only the groups it is in are used here. */
  searchRelated: "search/related",
  callService: "call_service",
  subscribeEvents: "subscribe_events",
  unsubscribeEvents: "unsubscribe_events",
  /** Its first event has the current states of these entities; of all of them when none is named. */
  subscribeEntities: "subscribe_entities",
  /** States of entities in a time span, from HA's recorder (read only). */
  historyDuringPeriod: "history/history_during_period",
  triggerPlatformsSubscribe: "trigger_platforms/subscribe",
  conditionPlatformsSubscribe: "condition_platforms/subscribe",
  getServices: "get_services",
  getTranslations: "frontend/get_translations",
  automationConfig: "automation/config",
  scriptConfig: "script/config",
  entityRegistryGet: "config/entity_registry/get",
  /** Several registry entries at once, by entity ID; `null` for those that have none. */
  entityRegistryGetEntries: "config/entity_registry/get_entries",
  /** Helper storage collections: `input_boolean/create`, `counter/create`, … */
  helperCreateSuffix: "/create",
  /** `input_boolean/delete` with `{ input_boolean_id: … }`, … */
  helperDeleteSuffix: "/delete",
  /** `input_number/list`: every stored helper of a type with its settings. */
  helperListSuffix: "/list",
  /** `input_number/update` with `{ input_number_id: … }`; HA replaces the stored helper with it. */
  helperUpdateSuffix: "/update",
  /** Every blueprint file of a domain with its header (admins only, like all `blueprint/*`). */
  blueprintList: "blueprint/list",
  /** A blueprint's body filled with values; reads an installed blueprint (docs/features/blueprints.md). */
  blueprintSubstitute: "blueprint/substitute",
  /** Writes a blueprint file; an existing one only with `allow_override`. */
  blueprintSave: "blueprint/save",
  /** Deletes a blueprint file; refused while it is in use. */
  blueprintDelete: "blueprint/delete",
  /** Whether HA would load these `triggers`, `conditions`, `actions`; writes nothing. */
  validateConfig: "validate_config",
} as const;

/** REST paths (below `/api`) of the files behind HA's automation and script editors. */
export const HA_REST_PATH = {
  automationConfig: "config/automation/config/",
  scriptConfig: "config/script/config/",
  /** scenes.yaml, by the scene's id; HA's own scene editor uses it too. */
  sceneConfig: "config/scene/config/",
  /** The dialog that sets up a config entry (a group helper), and its next steps by flow ID. */
  configEntryFlow: "config/config_entries/flow",
  /** The options dialog of a config entry, and its next steps by flow ID. */
  configEntryOptionsFlow: "config/config_entries/options/flow",
  /** A config entry by its ID (DELETE removes it). */
  configEntry: "config/config_entries/entry",
} as const;

export const HA_CONFIG_ENTRY_TYPE = {
  helper: "helper",
} as const;

export const HA_REQUEST_TIMEOUT_MS = 15_000;

const BYTES_PER_MB = 1024 * 1024;

/**
 * The largest answer of HA the app reads (WebSocket message or REST body), checked before it is
 * parsed: a parsed answer takes several times its size in memory, and the add-on has little of it.
 * YAML anchors let a small file in HA's config grow into a huge answer (lab 12a: one blueprint took
 * the app to 732 MiB). Big enough for the lists of large homes (`get_states` stays far below).
 */
export const HA_ANSWER_MAX_BYTES = 64 * BYTES_PER_MB;

/**
 * The same for one flow or one blueprint (`blueprint/substitute`, reading an automation or a
 * script): no handwritten flow comes near it, so a bigger one is a blown-up file, not a home.
 */
export const HA_FLOW_ANSWER_MAX_BYTES = 8 * BYTES_PER_MB;

/** Wait before reconnecting after the connection dropped, so a restarting HA is not hammered. */
export const HA_RECONNECT_DELAY_MS = 5_000;

/** Fallback when HA reports an error without a code. */
export const HA_UNKNOWN_ERROR_CODE = "unknown_error";

/** Error codes HA answers WebSocket commands with (`success: false`). */
export const HA_ERROR_CODE = {
  notFound: "not_found",
  /** The values do not fit together, e.g. an area for an entity without a name of its own. */
  invalidInfo: "invalid_info",
} as const;
