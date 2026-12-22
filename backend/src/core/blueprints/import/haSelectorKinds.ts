// Copied from core/blueprints/import/haSelectorKinds.ts by scripts/sync-core.mjs. Edit it there and run the script.
import { isRecord, own } from "./tree";

/** The Home Assistant version the list below is read from. */
export const HA_SELECTOR_KINDS_FROM = "2026.12";

/**
 * The kinds of selector Home Assistant 2026.12.3 knows (`SELECTORS` in helpers/selector.py, read in
 * its container). A fixed list on purpose: HA has no way to ask for them, and the answer must not
 * depend on what the home looks like right now. Every HA version may bring new ones, so a kind not
 * listed is only said, never refused (0.17.3, Fund 93); update the list with the HA release check.
 */
export const HA_SELECTOR_KINDS: ReadonlySet<string> = new Set([
  "action",
  "addon",
  "app",
  "area",
  "assist_pipeline",
  "attribute",
  "automation_behavior",
  "backup_location",
  "boolean",
  "choose",
  "color_rgb",
  "color_temp",
  "condition",
  "config_entry",
  "constant",
  "conversation_agent",
  "country",
  "date",
  "datetime",
  "device",
  "device_class",
  "duration",
  "entity",
  "file",
  "floor",
  "icon",
  "label",
  "language",
  "location",
  "media",
  "number",
  "numeric_threshold",
  "object",
  "qr_code",
  "select",
  "serial_port",
  "state",
  "state_class",
  "statistic",
  "target",
  "template",
  "text",
  "theme",
  "time",
  "trigger",
  "unit_of_measurement",
]);

/**
 * The kinds of selector in a script's `fields` that HA {@link HA_SELECTOR_KINDS_FROM} does not know,
 * each once, in order. HA then does not set the script up; a field without a selector, or one HA
 * refuses for its shape (`fieldsMisfit` in the backend), names none.
 *
 * @example unknownFieldKinds({ a: { selector: { nope: {} } }, b: { selector: { text: {} } } }) // ["nope"]
 */
export function unknownFieldKinds(fields: unknown): string[] {
  if (!isRecord(fields)) return [];
  const kinds = Object.values(fields).flatMap((field) => {
    const selector = isRecord(field) ? own(field, "selector") : undefined;
    return isRecord(selector) ? Object.keys(selector) : [];
  });
  return [...new Set(kinds.filter((kind) => !HA_SELECTOR_KINDS.has(kind)))];
}
