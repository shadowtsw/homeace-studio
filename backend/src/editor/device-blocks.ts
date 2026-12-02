import type { HaTranslations } from "../ha/ha.types";
import type { DeviceWords } from "./editor.model";

/** What the device triggers, conditions and actions of a flow refer to. */
export type DeviceRefs = {
  /** Their devices, each once. */
  deviceIds: string[];
  /** Their entities as the blocks name them: an entity ID or (newer HA) its registry ID; each once. */
  entityRefs: string[];
};

/** An integration's name as HA writes it ("light", "mobile_app"). */
const DOMAIN_PATTERN = /^[a-z0-9_]{1,64}$/;
/** More integrations than a flow ever has; keeps one request small. */
const MAX_DOMAINS = 50;
const LIST_SEPARATOR = ",";
/** HA's words of device blocks: `component.<domain>.device_automation.<kind>.<key>`. */
const WORDS_PREFIX = "component.";
const WORDS_INFIX = ".device_automation.";

/** HA takes a device and the integration's domain as the mark of all three kinds of device block. */
function isDeviceBlock(value: Record<string, unknown>): boolean {
  return typeof value.device_id === "string" && typeof value.domain === "string";
}

/**
 * Finds the devices and entities of every device block in a config, wherever it sits (lists of
 * triggers, short forms, branches, waits). A device that is only a target or the scanner of a tag
 * does not count.
 */
export function collectDeviceRefs(config: unknown): DeviceRefs {
  const deviceIds = new Set<string>();
  const entityRefs = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== "object") return;

    const record = value as Record<string, unknown>;
    if (isDeviceBlock(record)) {
      deviceIds.add(record.device_id as string);
      if (typeof record.entity_id === "string") entityRefs.add(record.entity_id);
    }
    Object.values(record).forEach(visit);
  };

  visit(config);

  return { deviceIds: [...deviceIds], entityRefs: [...entityRefs] };
}

/**
 * HA's words of device blocks per integration, without the common prefix:
 * "component.light.device_automation.action_type.turn_on" → `light["action_type.turn_on"]`. Every
 * asked integration gets an entry, an empty one when HA has no words for it.
 */
export function deviceWordsByDomain({
  resources,
  domains,
}: {
  resources: HaTranslations;
  domains: string[];
}): DeviceWords {
  // Maps and own entries only: a name like "constructor" must never reach a prototype.
  const pairs = new Map<string, [string, string][]>(domains.map((domain) => [domain, []]));

  for (const [key, text] of Object.entries(resources)) {
    if (!key.startsWith(WORDS_PREFIX) || typeof text !== "string") continue;

    const rest = key.slice(WORDS_PREFIX.length);
    const infixAt = rest.indexOf(WORDS_INFIX);
    const own = infixAt > 0 ? pairs.get(rest.slice(0, infixAt)) : undefined;

    own?.push([rest.slice(infixAt + WORDS_INFIX.length), text]);
  }

  return Object.fromEntries(
    [...pairs].map(([domain, entries]) => [domain, Object.fromEntries(entries)]),
  );
}

/**
 * The integrations of a comma-separated query value, each once; anything that is no integration
 * name is skipped, and at most fifty are kept.
 *
 * @example integrationDomainsIn("light, mobile_app") // ["light", "mobile_app"]
 */
export function integrationDomainsIn(value: unknown): string[] {
  // A query value given twice arrives as a list; that is no request of the app.
  const text = typeof value === "string" ? value : "";
  const names = text.split(LIST_SEPARATOR).map((name) => name.trim());
  const valid = names.filter((name) => DOMAIN_PATTERN.test(name));

  return [...new Set(valid)].slice(0, MAX_DOMAINS);
}
