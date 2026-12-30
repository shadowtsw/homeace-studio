import { HIDDEN_STATE_FIELD } from "@/core/helpers/hiddenText";

/** What a scene sets for one device: HA's state plus attributes, as scenes.yaml keeps them. */
export type SceneValue = Record<string, unknown> & { state?: unknown };

/** What a device does right now; of a password helper only the seal, never a state beside it. */
export type DeviceNow =
  | { state: string; attributes: Record<string, unknown> }
  | { hiddenState: string; attributes: Record<string, unknown> };

/**
 * What a device is right now, as a value a scene can take over. A password helper's value stays
 * hidden: its seal stands in place of the state, the server puts the value back.
 */
export function valueOfNow(now: DeviceNow): SceneValue {
  return "hiddenState" in now
    ? { ...now.attributes, [HIDDEN_STATE_FIELD]: now.hiddenState }
    : { state: now.state, ...now.attributes };
}

/** The seal in place of a password helper's value; undefined for every other value. */
export function hiddenStateIn(value: SceneValue): string | undefined {
  const seal = value[HIDDEN_STATE_FIELD];
  return typeof seal === "string" ? seal : undefined;
}

/** What a light can do, from HA's supported_color_modes. */
export type LightCaps = {
  brightness: boolean;
  white: boolean;
  color: boolean;
  minKelvin: number;
  maxKelvin: number;
};

/** The editor's controls of one device; null where the device kind has no such control. */
export type SceneControls = {
  on: boolean | null;
  /** Light brightness in percent, 1–100. */
  brightness: number | null;
  kelvin: number | null;
  /** Hue 0–360 and saturation 0–100. */
  hs: [number, number] | null;
  /** Cover position, 0 (closed) – 100 (open). */
  position: number | null;
  /** Climate: HA's hvac mode, which is the climate's state. */
  hvacMode: string | null;
  temperature: number | null;
};

export const WHITE_PRESETS = { warm: 2700, neutral: 4000, cold: 6000 } as const;
export type WhitePreset = keyof typeof WHITE_PRESETS;

/** Colours offered as swatches, as hue and saturation. */
export const COLOR_PRESETS = {
  red: [0, 85],
  orange: [30, 90],
  green: [130, 75],
  blue: [215, 85],
  purple: [275, 70],
} as const satisfies Record<string, readonly [number, number]>;
export type ColorPreset = keyof typeof COLOR_PRESETS;

/** "light.kitchen" → "light". */
export const domainOf = (entityId: string): string => entityId.split(".")[0] ?? "";

/** A finite number, else null. */
export const numberOrNull = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/** The value, kept between min and max. */
export const clamp = ({ value, min, max }: { value: number; min: number; max: number }): number =>
  Math.min(max, Math.max(min, value));
