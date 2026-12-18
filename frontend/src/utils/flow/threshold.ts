import type { CatalogEntry, CatalogField } from "@/types/editor";
import { formatWithUnit, formatNumber } from "@/utils/formatNumber";
import { isRecord } from "@/utils/record";

import { formatEntities, formatReadable, type FormatTexts } from "./formatValue";

/**
 * HA's threshold ("above 20 °C", "between 5 and the value of a helper"): HomeAce has no editor for it
 * yet, so it is only shown, and what needs one is not offered for adding (0.17.0, G7).
 */

/** HA's selector of such a field. */
const THRESHOLD_SELECTOR = "numeric_threshold";

/** The kinds of thresholds with one limit, two limits or none, as HA names them. */
const ONE_LIMIT = ["above", "below"];
const TWO_LIMITS = ["between", "outside"];
const NO_LIMIT = "any";

/** How a threshold reads, by HA's kind of it; `flow.threshold` in the locales. */
export type ThresholdTexts = {
  one: (options: { kind: string; value: string }) => string;
  two: (options: { kind: string; from: string; to: string }) => string;
  any: string;
};

export function isThresholdField(field: CatalogField | undefined): boolean {
  return Boolean(field?.selector && THRESHOLD_SELECTOR in field.selector);
}

/** The block cannot be used without a threshold: HA would refuse a new one. */
export function needsThreshold(entry: CatalogEntry): boolean {
  return Object.values(entry.fields).some(
    (field) => isThresholdField(field) && field.required && field.default === undefined,
  );
}

export type ThresholdTextOptions = {
  value: unknown;
  entityNames: Record<string, string>;
  texts: FormatTexts & { threshold?: ThresholdTexts };
};

/**
 * A threshold in words. One in a form HA does not describe reads like any other value.
 *
 * @example thresholdText({ value: { type: "above", value: { number: 20, unit_of_measurement: "°C" } }, … })
 *   // "über 20 °C"
 */
export function thresholdText({ value, entityNames, texts }: ThresholdTextOptions): string {
  const words = texts.threshold;
  const kind = isRecord(value) ? value.type : undefined;
  if (!words || !isRecord(value) || typeof kind !== "string") return readable({ value, texts });

  const limit = (key: string): string | null =>
    limitText({ value: value[key], entityNames, texts });
  if (kind === NO_LIMIT) return words.any;
  if (ONE_LIMIT.includes(kind)) {
    const only = limit("value");
    if (only !== null) return words.one({ kind, value: only });
  }
  if (TWO_LIMITS.includes(kind)) {
    const [from, to] = [limit("value_min"), limit("value_max")];
    if (from !== null && to !== null) return words.two({ kind, from, to });
  }

  return readable({ value, texts });
}

const readable = ({ value, texts }: { value: unknown; texts: FormatTexts }): string =>
  typeof value === "string" ? value : formatReadable({ value, texts });

/** One limit: a number with its unit, or the entity whose value counts; null for anything else. */
function limitText({ value, entityNames, texts }: ThresholdTextOptions): string | null {
  if (!isRecord(value)) return null;

  // HA keeps both and says which one counts (`active_choice`); without it there is only one
  const { number, entity, active_choice: active, unit_of_measurement: unit } = value;
  const isEntity = active === "entity" || (active === undefined && entity !== undefined);
  if (isEntity)
    return typeof entity === "string" ? formatEntities({ value: entity, entityNames }) : null;
  if (typeof number !== "number") return null;

  const { locale, percent } = texts;
  return typeof unit === "string" && unit !== ""
    ? formatWithUnit({ value: number, unit, locale, percent })
    : formatNumber({ value: number, locale });
}
