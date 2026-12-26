// Names, ports, timings and the test home of the HA check (run.mjs).

export const HA_IMAGE = "ghcr.io/home-assistant/home-assistant";
export const DEFAULT_HA_TAG = "beta";
export const APP_IMAGE = "homeace-ha-check";

/** Host ports. Not 8123 / 8099, which a real HA or the demo container often use already. */
export const PORT = { ha: 8124, app: 8199 };
export const HA_URL = `http://localhost:${PORT.ha}`;
export const APP_URL = `http://localhost:${PORT.app}`;

export const DOCKER_NAME = {
  network: "homeace-ha-check",
  ha: "homeace-ha-check-ha",
  app: "homeace-ha-check-app",
  haVolume: "homeace-ha-check-ha-config",
  appVolume: "homeace-ha-check-app-data",
};

/** A throwaway HA must never take the memory or CPU of other containers, even caught in a loop. */
export const HA_LIMITS = ["--memory", "1400m", "--memory-swap", "1400m", "--cpus", "2"];

/** Ports inside the containers: HA's default and the app's (homeace-studio/Dockerfile). */
export const CONTAINER_PORT = { ha: 8123, app: 8099 };

/** How the app container reaches HA inside the Docker network. */
export const HA_URL_IN_NETWORK = `http://${DOCKER_NAME.ha}:${CONTAINER_PORT.ha}`;

/** HA's configuration.yaml: HA's usual default plus the demo integration (lights, sensors, devices). */
export const HA_CONFIGURATION = [
  "default_config:",
  "",
  "automation: !include automations.yaml",
  "script: !include scripts.yaml",
  "scene: !include scenes.yaml",
  "",
  "demo:",
  "",
].join("\n");

export const TIMING = {
  /** First start of a fresh HA, demo integration included. */
  haStartMs: 300_000,
  appStartMs: 60_000,
  pollMs: 1000,
  /** HA reloads a saved flow, scene or registry entry in the background. */
  settleMs: 500,
  /** Demo lights switch with a short delay. */
  switchMs: 1500,
  /** Runs and live events need a moment to show up. */
  runMs: 2000,
  liveEventMs: 4000,
  /** The check-up keeps what it read for 20 seconds. */
  checkupMs: 30_000,
};

/** Owner of the throwaway HA; the onboarding API takes these fields as they are. */
export const OWNER = {
  name: "HA Check",
  username: "ha-check",
  password: "ha-check-throwaway",
  language: "en",
};

/** The test home: what the setup creates and the checks look for, by name. */
export const TEST_DATA = {
  floor: "Ground floor",
  livingRoom: "Living Room",
  kitchen: "Kitchen",
  label: "Lights",
  helpers: {
    guest: "Guest mode",
    brightness: "Evening brightness",
    doorbell: "Doorbell count",
    mode: "Mode",
  },
  brightness: { initial: 40, max: 100, step: 5, changedMax: 90 },
  automations: {
    motion: { id: "1001", name: "Light on motion" },
    oldSyntax: { id: "1002", name: "Old syntax" },
    floorOff: { id: "1003", name: "Floor off except kitchen" },
    ifThen: { id: "1004", name: "If then" },
    moreBlocks: { id: "1005", name: "More blocks" },
  },
  /** Brightness of the motion automation, and the value the edit check sets. */
  motionBrightness: { initial: 80, changed: 65 },
  script: { key: "evening_mood", name: "Evening mood" },
  scene: { id: "2001", name: "Living room dimmed" },
  /** Made, run, repaired and deleted by the check of the check-up. */
  failingScript: { key: "check_failing", name: "Check failing script" },
  /** Made from HA's own blueprint by the checks (0.15.1): read-only, then deleted in HA. */
  blueprint: {
    id: "3001",
    name: "Check blueprint",
    path: "homeassistant/motion_light.yaml",
  },
  /** A text imported through the app's check (0.17); the app makes an automation from it; removed after. */
  importedBlueprint: { path: "ha_check/imported_light.yaml" },
  /** Inputs shown only when (`visible`, HA 2026.11, 0.17.0 test finding 2); removed after. */
  visibleBlueprint: { path: "ha_check/visible_inputs.yaml" },
  /** Own steps in a place and a YAML value, through the app (0.17 point 6); removed after. */
  slotBlueprint: { path: "ha_check/slot_steps.yaml" },
  /** A line break only HA's YAML knows, written the old way and through the app (0.17); removed after. */
  lineBreakBlueprint: {
    before: "ha_check/line_break_before.yaml",
    after: "ha_check/line_break_after.yaml",
  },
  /** An own blueprint made through the app and its frozen copy (0.17); removed afterwards. */
  appOwnBlueprint: {
    main: "homeace/ha_check_own.yaml",
    copy: "homeace/ha_check_own_v1.yaml",
  },
  /** An own blueprint where the app keeps them, and its frozen copy (0.17); removed afterwards. */
  ownBlueprint: {
    main: "homeace/ha_check_light.yaml",
    copy: "homeace/ha_check_light_v1.yaml",
    onCopy: { id: "3002", name: "Check on version 1" },
    onMain: { id: "3003", name: "Check on version 2" },
  },
  /** A script on a script blueprint, moved onto a second file (0.17 package 5); removed afterwards. */
  scriptBlueprint: {
    first: "homeace/ha_check_script.yaml",
    second: "homeace/ha_check_script_v1.yaml",
    script: { key: "ha_check_on_blueprint", name: "Check script on blueprint" },
  },
  /** A plain automation made into an own blueprint through the app and switched over (0.17); removed after. */
  adoptBlueprint: {
    main: "homeace/ha_check_adopt.yaml",
    automation: { id: "3004", name: "Check adopt" },
  },
  /** An automation and a script that run long, for "Ausführen" (0.17.2); removed after each check. */
  runs: { id: "ha_check_run", name: "Check run", longRunS: 60 },
  /** A script and an automation that wait, for "Läuft gerade" (0.17 package 6); removed after. */
  running: {
    script: { key: "ha_check_running", name: "Check running script" },
    automation: { id: "3005", name: "Check running automation" },
  },
};
