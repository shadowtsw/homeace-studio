import { isEnvFlagOn } from "../common/utils/env-flag";

/**
 * Demo mode: the backend talks to an invented home kept in memory instead of a real Home Assistant.
 * For screenshots, trying the UI without HA, and development. Nothing is saved; a restart resets it.
 */
export const DEMO_ENV = "HOMEACE_DEMO";

/**
 * Only HA's ingress may reach the app (UI, API), as in the real app. The demo app sets it in its
 * `config.yaml`: there the demo runs inside HA, and every other app in HA's network could reach it.
 * Set on purpose and not guessed from `SUPERVISOR_TOKEN`, which an app without API rights may lack;
 * the token only counts as a second sign that closes (`ha/request-guard.ts`).
 */
export const INGRESS_ONLY_ENV = "HOMEACE_INGRESS_ONLY";

/**
 * How much the invented home may hold. A visitor never gets near it; it stops a script from
 * growing the home in memory until the HA computer slows down. Measured on 08.12.2026: the demo
 * home starts with 224 entries, at most 16 folders per kind, 13 areas and 6 labels.
 */
export const DEMO_LIMITS = {
  /** Entries and entities together (HA's entity registry). */
  entries: 500,
  /** Folders per kind (automations, scripts, scenes, helpers, entities). */
  foldersPerKind: 200,
  areas: 100,
  labels: 100,
  /** Dialogs of group helpers that were opened and not finished. */
  openGroupDialogs: 20,
  /** Lists and tables of the overlay (favorites, notes, folders without entries, …), each. */
  overlayItems: 1_000,
  /** Version histories, the trash included; the oldest deleted entry drops out beyond this. */
  versionHistories: 1_000,
  /**
   * Sizes, as the length of the JSON text, since counting alone lets each item have the whole
   * request (100 kB): one saved automation, script or scene; the whole overlay; all versions.
   * Beyond the versions' size the oldest deleted entries drop out, then the oldest versions of the
   * entry being saved (its newest always stays). The demo app's heap limit (`NODE_OPTIONS` in its
   * `config.yaml`) stays the hard stop behind these.
   */
  configJsonLength: 32_768,
  overlayJsonLength: 2_000_000,
  versionsJsonLength: 16_000_000,
  /** Runs of one automation or script at once, however high its own limit (`max`) is. */
  runsAtOnce: 50,
  /** The longest run; a longer waiting time in a flow ends here. */
  runMs: 60 * 60 * 1000,
  /** Blueprint files per kind (automation, script); overwriting one is always allowed. */
  blueprintsPerDomain: 50,
  /** One blueprint file, as the length of its YAML text (the blueprint routes take up to 1 MB). */
  blueprintYamlLength: 32_768,
  /**
   * Version histories of own blueprints (each keeps at most 30 versions); the one changed longest
   * ago drops out beyond this.
   */
  ownBlueprintHistories: 100,
  /**
   * All versions of one own blueprint together, as the length of their JSON text (the add-on keeps
   * 16 MB): 100 of them stay well within the demo app's 256 MB. Beyond it the oldest versions drop
   * out; saving says so before.
   */
  ownBlueprintHistoryLength: 400_000,
} as const;

/** Placeholder endpoint for demo mode; nothing ever connects to it. */
export const DEMO_ENDPOINT = {
  restUrl: "http://demo.invalid/api",
  websocketUrl: "ws://demo.invalid/api/websocket",
  token: "demo",
  isAddon: false,
} as const;

/** The HA version the demo answers `get_config` with. */
export const DEMO_HA_VERSION = "2026.12.0";

/** Events reach subscribers a moment later, like over a real connection. */
export const DEMO_EVENT_DELAY_MS = 20;

/**
 * How long a run started with "Ausführen" runs in the demo, so "Läuft gerade" can be seen; waiting
 * times in the flow make it longer.
 */
export const DEMO_RUN_MS = 2000;

/** HA's limit for `queued` and `parallel` when the flow names none. */
export const DEMO_DEFAULT_MAX_RUNS = 10;

/** Runs HA keeps per automation or script without `trace.stored_traces`. */
export const DEMO_STORED_TRACES = 5;

export function isDemoMode(value: string | undefined): boolean {
  return isEnvFlagOn(value);
}
