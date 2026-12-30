import type { FakeHaData } from "./data";
import { text, type Payload } from "./shared";
import { renderDemoTemplate } from "./templates";

const ON = "on";
const OFF = "off";
export const UNKNOWN = "unknown";
const UNAVAILABLE = "unavailable";
/** What HA's binary sensor takes as on (`template` → `result_as_boolean`). */
const TRUE_TEXTS = new Set(["true", "yes", "on", "enable"]);

/** A template helper's config entry: its kind and what HA stores as its options. */
export type TemplateEntry = { kind: string; options: Payload };

/** The state of a template helper from its template, worked out by the demo's small reader. */
export function stateOf({ ha, entry }: { ha: FakeHaData; entry: TemplateEntry }): string {
  const template = text(
    entry.kind === "switch" ? entry.options.value_template : entry.options.state,
  );
  if (!template) return entry.kind === "button" ? UNKNOWN : OFF;

  const rendered = renderDemoTemplate({ template, states: ha.states });
  if ("error" in rendered) return UNAVAILABLE;

  const result = rendered.result;
  // The reader gives texts, numbers, true/false or null; anything else is no state
  const shown =
    typeof result === "string" || typeof result === "number" || typeof result === "boolean"
      ? String(result)
      : null;
  if (entry.kind === "sensor") return shown ?? UNKNOWN;
  if (typeof result === "number") return result > 0 ? ON : OFF;

  return TRUE_TEXTS.has((shown ?? "").toLowerCase()) ? ON : OFF;
}

/** What the state shows of the helper's options, by HA's names. */
export function attributesOf(entry: TemplateEntry): Payload {
  const attributes: Payload = {};
  for (const name of ["device_class", "state_class", "unit_of_measurement"]) {
    if (typeof entry.options[name] === "string") attributes[name] = entry.options[name];
  }
  return attributes;
}
