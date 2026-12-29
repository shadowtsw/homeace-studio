import type { SceneValue } from "../scene.model";

/**
 * Whether a device still shows what a trial sent. "Exactly" would often say no: lamps round 20 % to
 * 21, colours come back in another form, a cover stops a little early. So only what was sent is
 * compared, with room for rounding; anything the device does not report counts as the same.
 */

/** 2 % of 255: lamps with 100 or 254 steps. */
const BRIGHTNESS_ROOM = 5;
/** Positions, speeds and humidity in percent. */
const PERCENT_ROOM = 5;
const VOLUME_ROOM = 0.03;
/** A thermostat without a step of its own. */
const TEMPERATURE_ROOM = 0.5;
/** Lamps count white tones in mireds: at 6500 K one mired is 42 K. */
const KELVIN_ROOM_SHARE = 0.03;
const HUE_ROOM = 10;
const HUE_CIRCLE = 360;
const SATURATION_ROOM = 10;
const CHANNEL_ROOM = 25;
const XY_ROOM = 0.03;
/** Against the noise of floating point numbers. */
const EPSILON = 1e-6;

const TEMPERATURE_KEYS = ["temperature", "target_temp_low", "target_temp_high"];
const PERCENT_KEYS = ["current_position", "current_tilt_position", "percentage", "humidity"];
const TEXT_KEYS = [
  "effect",
  "preset_mode",
  "fan_mode",
  "swing_mode",
  "operation_mode",
  "mode",
  "direction",
  "oscillating",
  "is_volume_muted",
  "source",
  "sound_mode",
];

/** In HA's order: the first one a value has decides, unless `color_mode` names another. */
const COLOR_KEYS = [
  "hs_color",
  "color_temp_kelvin",
  "rgb_color",
  "rgbw_color",
  "rgbww_color",
  "xy_color",
] as const;
type ColorKey = (typeof COLOR_KEYS)[number];

const COLOR_KEY_BY_MODE: Partial<Record<string, ColorKey>> = {
  hs: "hs_color",
  color_temp: "color_temp_kelvin",
  rgb: "rgb_color",
  rgbw: "rgbw_color",
  rgbww: "rgbww_color",
  xy: "xy_color",
};

const MEDIA_PLAYER_OFF = new Set(["off", "standby"]);

type Pair = { current: SceneValue; sent: SceneValue };

export type ShowsSentOptions = Pair & { entityId: string };

export function showsSent({ entityId, current, sent }: ShowsSentOptions): boolean {
  const isPlayer = entityId.startsWith("media_player.");
  if (!isSameState({ current, sent, isPlayer })) return false;
  // Off is off: what a lamp still reports beside it says nothing
  if (stateText(sent.state) === "off") return true;

  return (
    isNear({ current, sent, key: "brightness", room: BRIGHTNESS_ROOM }) &&
    isNear({ current, sent, key: "volume_level", room: VOLUME_ROOM }) &&
    TEMPERATURE_KEYS.every((key) =>
      isNear({ current, sent, key, room: temperatureRoom(current) }),
    ) &&
    PERCENT_KEYS.every((key) => isNear({ current, sent, key, room: percentRoom(current) })) &&
    TEXT_KEYS.every((key) => isSameText({ current, sent, key })) &&
    isSameColor({ current, sent })
  );
}

function isSameState({ current, sent, isPlayer }: Pair & { isPlayer: boolean }): boolean {
  if (sent.state === undefined || sent.state === null) return true;

  const now = stateText(current.state);
  const wanted = stateText(sent.state);
  // Playing, paused, idle: a player wanders through them on its own
  if (isPlayer) return MEDIA_PLAYER_OFF.has(now) === MEDIA_PLAYER_OFF.has(wanted);
  // HA adds the seconds to a time
  if (now === wanted || now === `${wanted}:00`) return true;

  const nowNumber = numberOf(now);
  const wantedNumber = numberOf(wanted);
  const room = (numberOf(current.step) ?? 0) / 2 + EPSILON;
  return nowNumber !== null && wantedNumber !== null && Math.abs(nowNumber - wantedNumber) <= room;
}

/** scenes.yaml may hold true for "on" (YAML reads a bare `on` that way) and numbers. */
function stateText(state: unknown): string {
  if (state === true) return "on";
  if (state === false) return "off";

  return typeof state === "string" || typeof state === "number" ? String(state) : "";
}

function numberOf(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || value.trim() === "")) return null;
  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
}

function isNear({ current, sent, key, room }: Pair & { key: string; room: number }): boolean {
  const now = numberOf(current[key]);
  const wanted = numberOf(sent[key]);

  return now === null || wanted === null || Math.abs(now - wanted) <= room + EPSILON;
}

function temperatureRoom(current: SceneValue): number {
  const step = numberOf(current.target_temp_step);

  return step === null ? TEMPERATURE_ROOM : step / 2;
}

/** A fan with three speeds turns 50 % into 66 %. */
function percentRoom(current: SceneValue): number {
  return Math.max(PERCENT_ROOM, (numberOf(current.percentage_step) ?? 0) / 2);
}

function isSameText({ current, sent, key }: Pair & { key: string }): boolean {
  const now = current[key];
  const wanted = sent[key];
  if (now === null || now === undefined || wanted === null || wanted === undefined) return true;

  return JSON.stringify(now).toLowerCase() === JSON.stringify(wanted).toLowerCase();
}

function isSameColor({ current, sent }: Pair): boolean {
  const byMode = COLOR_KEY_BY_MODE[stateText(sent.color_mode)];
  const key = byMode && hasValue(sent[byMode]) ? byMode : COLOR_KEYS.find((k) => hasValue(sent[k]));
  if (!key) return true;
  if (key === "color_temp_kelvin") return isSameWhite({ current, sent });

  const now = numbersOf(current[key]);
  const wanted = numbersOf(sent[key]);
  if (!now || !wanted || now.length !== wanted.length) return true;
  if (key === "hs_color") return isSameHue({ now, wanted });

  const room = key === "xy_color" ? XY_ROOM : CHANNEL_ROOM;
  return now.every((part, index) => Math.abs(part - wanted[index]) <= room);
}

function isSameWhite({ current, sent }: Pair): boolean {
  const now = numberOf(current.color_temp_kelvin);
  const wanted = numberOf(sent.color_temp_kelvin);
  if (wanted === null) return true;
  if (now === null) {
    // Shows a colour although it could show the white tone: somebody chose that colour
    const modes = current.supported_color_modes;
    return !(Array.isArray(modes) && modes.includes("color_temp") && hasValue(current.color_mode));
  }

  // A lamp stops at the end of its range
  const min = numberOf(current.min_color_temp_kelvin) ?? 0;
  const max = numberOf(current.max_color_temp_kelvin) ?? Infinity;
  const reachable = Math.min(Math.max(wanted, min), max);
  return Math.abs(now - reachable) <= reachable * KELVIN_ROOM_SHARE;
}

function isSameHue({ now, wanted }: { now: number[]; wanted: number[] }): boolean {
  const [hue = 0, saturation = 0] = now;
  const [wantedHue = 0, wantedSaturation = 0] = wanted;
  if (Math.abs(saturation - wantedSaturation) > SATURATION_ROOM) return false;
  // Nearly white has no hue worth comparing
  if (wantedSaturation <= SATURATION_ROOM) return true;

  const apart = Math.abs(hue - wantedHue) % HUE_CIRCLE;
  return Math.min(apart, HUE_CIRCLE - apart) <= HUE_ROOM;
}

function hasValue(value: unknown): boolean {
  return value !== undefined && value !== null;
}

function numbersOf(value: unknown): number[] | null {
  return Array.isArray(value) && value.every((part) => typeof part === "number") ? value : null;
}
