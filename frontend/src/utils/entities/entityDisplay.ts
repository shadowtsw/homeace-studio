import { i18n } from "@/i18n";

/** Decimal places HA offers for a sensor (`display_precision`), as in HA's own dialog. */
export const PRECISION_CHOICES = [0, 1, 2, 3, 4, 5, 6] as const;

type Translate = (key: string) => string;

/**
 * HA's device class in the UI language ("garage_door" → "Garagentor"), never the English key; an
 * unknown one (a newer HA) keeps its key with spaces.
 */
export function deviceClassLabel({
  t,
  deviceClass,
}: {
  t: Translate;
  deviceClass: string;
}): string {
  const key = `entity.deviceClass.${deviceClass}`;
  // Not replaceAll: the type check of the tests has no ES2021
  return i18n.global.te(key) ? t(key) : deviceClass.replace(/_/g, " ");
}
