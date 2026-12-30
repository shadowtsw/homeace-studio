import { fold } from "./entityPicker";

/** A letter or a digit of any script: what may not stand right before or after a whole name. */
const WORD = "[\\p{L}\\p{N}]";

export type DeviceToNameOptions = {
  /** The name the row shows. */
  label: string;
  deviceName: string | null | undefined;
};

/**
 * The device a row has to name in its second line: none without a device, and none when the shown
 * name already says it, as whole words ("Bad" is not said by "Badezimmer"). Case and umlauts do not
 * count.
 */
export function deviceToName({ label, deviceName }: DeviceToNameOptions): string | null {
  const device = fold(deviceName?.trim() ?? "");
  if (!device) return null;

  const literal = device.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const isSaid = new RegExp(`(?<!${WORD})${literal}(?!${WORD})`, "u").test(fold(label));

  return isSaid ? null : (deviceName ?? null);
}
