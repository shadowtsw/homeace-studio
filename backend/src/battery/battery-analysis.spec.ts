import { CATEGORY_SCOPE } from "../categories/categories.constants";
import type { DependencyIndex } from "../dependencies/dependency-analysis";
import type { Entry } from "../entries/entry.model";
import type { HaDevice, HaEntityRegistryEntry, HaState } from "../ha/ha.types";
import { analyzeBatteries, countBatteries, type BatteryInput } from "./battery-analysis";
import { DEFAULT_BATTERY_SETTINGS, HOUR_MS } from "./battery.constants";
import type { BatterySettings } from "./battery.model";

const NOW = Date.UTC(2026, 10, 28, 12, 0);
const hoursAgo = (hours: number): string => new Date(NOW - hours * HOUR_MS).toISOString();

const device = (id: string, extra: Partial<HaDevice> = {}): HaDevice => ({
  id,
  name: id,
  name_by_user: null,
  area_id: null,
  ...extra,
});

const entity = (
  entityId: string,
  deviceId: string,
  extra: Partial<HaEntityRegistryEntry> = {},
): HaEntityRegistryEntry => ({
  entity_id: entityId,
  unique_id: entityId,
  name: null,
  original_name: null,
  icon: null,
  platform: "zha",
  config_entry_id: null,
  categories: {},
  labels: [],
  area_id: null,
  device_id: deviceId,
  disabled_by: null,
  hidden_by: null,
  ...extra,
});

const state = (
  entityId: string,
  value: string,
  { deviceClass, reported }: { deviceClass?: string; reported?: string } = {},
): HaState => ({
  entity_id: entityId,
  state: value,
  attributes: deviceClass ? { device_class: deviceClass } : {},
  last_changed: reported ?? hoursAgo(1),
  last_reported: reported ?? hoursAgo(1),
});

function input(
  parts: Partial<BatteryInput> & { settings?: Partial<BatterySettings> },
): BatteryInput {
  return {
    states: [],
    registry: [],
    devices: [],
    areas: [{ area_id: "flur", name: "Flur", icon: null }],
    labels: [{ label_id: "sicherheit", name: "Sicherheit", icon: null, color: null }],
    entityCategories: [{ category_id: "c1", name: "Haus/Flur", icon: null }],
    entries: [],
    dependencies: new Map(),
    now: NOW,
    ...parts,
    settings: { ...DEFAULT_BATTERY_SETTINGS, ...parts.settings },
  };
}

/** A motion sensor (8 %, reported an hour ago) and a door contact without a battery. */
function motionHome(extra: Partial<BatteryInput> = {}): BatteryInput {
  return input({
    devices: [
      device("motion", { name: "Bewegungsmelder Flur", area_id: "flur", model: "RTCGQ11LM" }),
      device("plain"),
    ],
    registry: [
      entity("binary_sensor.flur_motion", "motion", {
        categories: { [CATEGORY_SCOPE.entities]: "c1" },
      }),
      entity("sensor.flur_motion_battery", "motion", { entity_category: "diagnostic" }),
      entity("binary_sensor.door", "plain"),
    ],
    states: [
      state("binary_sensor.flur_motion", "off", { deviceClass: "motion" }),
      state("sensor.flur_motion_battery", "8", { deviceClass: "battery", reported: hoursAgo(30) }),
      state("binary_sensor.door", "off", { deviceClass: "door" }),
    ],
    ...extra,
  });
}

describe("analyzeBatteries", () => {
  it("finds devices with a battery sensor and reads what HA knows about them", () => {
    const [motion, ...rest] = analyzeBatteries(motionHome());

    expect(rest).toEqual([]);
    expect(motion).toMatchObject({
      deviceId: "motion",
      name: "Bewegungsmelder Flur",
      areaName: "Flur",
      categoryPath: "Haus/Flur",
      model: "RTCGQ11LM",
      kind: "sensor",
      deviceType: "motion",
      percent: 8,
      reportsLow: null,
      isWeak: true,
      isSilent: false,
    });
    // The motion sensor reported an hour ago, the battery 30 hours ago: the newest report counts
    expect(motion?.lastReportedAt).toBe(hoursAgo(1));
  });

  it("calls a device silent after the rest hours, or after the first matching rule", () => {
    const quiet = motionHome({
      states: [
        state("binary_sensor.flur_motion", "off", {
          deviceClass: "motion",
          reported: hoursAgo(30),
        }),
        state("sensor.flur_motion_battery", "80", {
          deviceClass: "battery",
          reported: hoursAgo(30),
        }),
      ],
    });
    expect(analyzeBatteries(quiet)[0]).toMatchObject({
      isSilent: false,
      silentAfterHours: 72,
      silentRule: null,
    });

    const rule = { field: "area" as const, value: "flur", hours: 24 };
    const withRule = {
      ...quiet,
      settings: {
        ...quiet.settings,
        rules: [{ field: "label" as const, value: "x", hours: 12 }, rule],
      },
    };
    expect(analyzeBatteries(withRule)[0]).toMatchObject({
      isSilent: true,
      silentAfterHours: 24,
      silentRule: rule,
    });
  });

  it("does not count an unavailable entity as a report", () => {
    const home = motionHome({
      states: [
        state("binary_sensor.flur_motion", "unavailable", {
          deviceClass: "motion",
          reported: hoursAgo(1),
        }),
        state("sensor.flur_motion_battery", "unavailable", {
          deviceClass: "battery",
          reported: hoursAgo(1),
        }),
      ],
    });
    expect(analyzeBatteries(home)[0]).toMatchObject({
      isSilent: true,
      lastReportedAt: null,
      percent: null,
    });
  });

  it("shows a device with only a 'battery low' sensor as low or fine", () => {
    const home = input({
      devices: [device("smoke")],
      registry: [
        entity("binary_sensor.smoke", "smoke"),
        entity("binary_sensor.smoke_battery", "smoke"),
      ],
      states: [
        state("binary_sensor.smoke", "off", { deviceClass: "smoke" }),
        state("binary_sensor.smoke_battery", "on", { deviceClass: "battery" }),
      ],
    });
    expect(analyzeBatteries(home)[0]).toMatchObject({
      deviceType: "smoke",
      percent: null,
      reportsLow: true,
      isWeak: true,
    });
  });

  it("tells actors from sensors and knows thermostats and buttons", () => {
    const home = input({
      devices: [device("trv"), device("remote")],
      registry: [
        entity("climate.bad", "trv"),
        entity("sensor.bad_battery", "trv"),
        entity("event.remote_button", "remote"),
        entity("sensor.remote_battery", "remote"),
      ],
      states: [
        state("climate.bad", "heat"),
        state("sensor.bad_battery", "22", { deviceClass: "battery" }),
        state("event.remote_button", "2026-11-28T10:00:00Z"),
        state("sensor.remote_battery", "41", { deviceClass: "battery" }),
      ],
    });
    const [remote, trv] = analyzeBatteries(home);
    expect(trv).toMatchObject({ kind: "actor", deviceType: "thermostat" });
    expect(remote).toMatchObject({ kind: "sensor", deviceType: "button" });
  });

  it("takes the own battery type before Battery Notes, and Battery Notes when there is none", () => {
    const home = motionHome();
    home.registry.push(
      entity("sensor.flur_motion_battery_type", "motion", { platform: "battery_notes" }),
    );
    home.states.push(state("sensor.flur_motion_battery_type", "CR2450"));

    expect(analyzeBatteries(home)[0]?.batteryType).toEqual({
      text: "CR2450",
      source: "batteryNotes",
    });

    const own = { ...home, settings: { ...home.settings, types: { motion: "CR2032" } } };
    expect(analyzeBatteries(own)[0]?.batteryType).toEqual({ text: "CR2032", source: "own" });
  });

  it("lists the automations, scripts and scenes that use one of its entities", () => {
    const entries = [
      { entityId: "automation.flur_licht", name: "Flur-Licht", kind: "automation" },
      { entityId: "automation.other", name: "Anderes", kind: "automation" },
    ] as Entry[];
    const dependencies: DependencyIndex = new Map([
      [
        "automation.flur_licht",
        new Map([["binary_sensor.flur_motion", new Set(["trigger" as const])]]),
      ],
      ["automation.other", new Map([["binary_sensor.door", new Set(["trigger" as const])]])],
    ]);

    expect(analyzeBatteries(motionHome({ entries, dependencies }))[0]?.usedBy).toEqual([
      { entityId: "automation.flur_licht", name: "Flur-Licht", kind: "automation" },
    ]);
    // HomeAce's own battery notification names every device: no "user"
    const own = motionHome({ entries, dependencies, ownFlowIds: ["automation.flur_licht"] });
    expect(analyzeBatteries(own)[0]?.usedBy).toEqual([]);
  });

  it("matches a rule on a piece of the device name, in any case", () => {
    const rule = { field: "name" as const, value: "FLUR", hours: 12 };
    const [motion] = analyzeBatteries(
      (() => {
        const home = motionHome();
        return { ...home, settings: { ...home.settings, rules: [rule] } };
      })(),
    );
    expect(motion).toMatchObject({ silentAfterHours: 12, silentRule: rule });

    const other = { field: "name" as const, value: "Keller", hours: 12 };
    expect(
      analyzeBatteries(
        (() => {
          const home = motionHome();
          return { ...home, settings: { ...home.settings, rules: [other] } };
        })(),
      )[0]?.silentRule,
    ).toBeNull();
  });

  it("says since when a device whose entities are all unavailable cannot be reached", () => {
    const home = motionHome({
      states: [
        state("binary_sensor.flur_motion", "unavailable", { reported: hoursAgo(20) }),
        state("sensor.flur_motion_battery", "unavailable", {
          deviceClass: "battery",
          reported: hoursAgo(26),
        }),
      ],
    });
    expect(analyzeBatteries(home)[0]).toMatchObject({
      unavailableSince: hoursAgo(20),
      lastReportedAt: null,
      isSilent: true,
    });
    expect(analyzeBatteries(motionHome())[0]?.unavailableSince).toBeNull();
  });

  it("leaves phones of the HA app out unless chosen, and any device the user left out", () => {
    const home = input({
      devices: [device("phone", { name: "Tims iPhone" }), device("motion")],
      registry: [
        entity("sensor.tims_iphone_battery_level", "phone", { platform: "mobile_app" }),
        entity("sensor.motion_battery", "motion"),
      ],
      states: [
        state("sensor.tims_iphone_battery_level", "12", { deviceClass: "battery" }),
        state("sensor.motion_battery", "80", { deviceClass: "battery" }),
      ],
    });
    const watched = (settings: Partial<BatterySettings>): [string, boolean, boolean][] =>
      analyzeBatteries({ ...home, settings: { ...home.settings, ...settings } }).map((item) => [
        item.deviceId,
        item.isPhone,
        item.isWatched,
      ]);

    expect(watched({})).toEqual([
      ["motion", false, true],
      ["phone", true, false],
    ]);
    expect(watched({ watch: { phone: true, motion: false } })).toEqual([
      ["motion", false, false],
      ["phone", true, true],
    ]);
  });

  it("leaves out disabled entities and service devices", () => {
    const home = motionHome();
    home.registry = home.registry.map((entry) =>
      entry.entity_id === "sensor.flur_motion_battery" ? { ...entry, disabled_by: "user" } : entry,
    );
    expect(analyzeBatteries(home)).toEqual([]);

    const service = motionHome();
    service.devices = service.devices.map((item) => ({ ...item, entry_type: "service" as const }));
    expect(analyzeBatteries(service)).toEqual([]);
  });
});

describe("countBatteries", () => {
  it("counts weak only when not silent, and what needs care in flows", () => {
    const devices = analyzeBatteries(motionHome()).map((item) => ({
      ...item,
      usedBy: [{ entityId: "a", name: "A", kind: "automation" as const }],
    }));
    expect(countBatteries(devices)).toEqual({
      all: 1,
      unwatched: 0,
      weak: 1,
      silent: 0,
      needsCare: 1,
      inFlows: 1,
    });
    expect(countBatteries(devices.map((item) => ({ ...item, isSilent: true })))).toEqual({
      all: 1,
      unwatched: 0,
      weak: 0,
      silent: 1,
      needsCare: 1,
      inFlows: 1,
    });
  });

  it("counts devices not watched only as such", () => {
    const devices = analyzeBatteries(motionHome()).map((item) => ({ ...item, isWatched: false }));
    expect(countBatteries(devices)).toEqual({
      all: 0,
      unwatched: 1,
      weak: 0,
      silent: 0,
      needsCare: 0,
      inFlows: 0,
    });
  });
});
