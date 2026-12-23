// Copied from core/entityIdRefs.ts by scripts/sync-core.mjs. Edit it there and run the script.
/**
 * Where an entity ID stands in a config, and the config with a new one: the one rule for "Entity-ID
 * ändern" with "Verweise", which the backend runs on what HA has saved and the frontend on unsaved
 * edits (0.17.3, Frage 3), so both replace the same places.
 */

/**
 * Keys whose value names a service, not an entity: `action: script.good_night` calls the script by
 * its key in scripts.yaml, which stays the same when the entity ID changes. Rewriting it would break
 * the call.
 */
const SERVICE_KEYS = new Set(["action", "service"]);

/** How a template reaches an entity without quotes: `states.light.terrace.state`. */
const STATES_PREFIX = "states.";

/**
 * The whole ID only: "light.terrace" must not hit "light.terrace_paths" or "xlight.terrace". A
 * dot before it is a longer name too, with one exception (0.17.3, H4 of the counter-review of
 * Session 149): `states.light.terrace` in a template, where what follows is a dot or no part of a
 * name (`states.light.terrace_2` is another entity, `my.states.light.terrace` no template object).
 * The prefix is the first group and stays.
 */
function idPattern(entityId: string): RegExp {
  const escaped = entityId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const prefix = STATES_PREFIX.replace(".", "\\.");
  return new RegExp(`(?<![a-z0-9_.])(${prefix})?${escaped}(?![a-z0-9_])`, "g");
}

/**
 * A key that is the ID itself names the entity too: `scene.apply` with
 * `entities: { light.terrace: … }` (H4). Only the whole key, never an ID inside a longer key.
 */
const isIdKey = (key: string, entityId: string): boolean => key === entityId;

export type CountEntityIdOptions = {
  value: unknown;
  entityId: string;
  key?: string;
};

/**
 * How often an entity ID appears in a config: entity fields, targets, lists, templates and keys
 * alike, service names left out.
 */
export function countEntityId({ value, entityId, key }: CountEntityIdOptions): number {
  if (typeof value === "string") {
    return key !== undefined && SERVICE_KEYS.has(key)
      ? 0
      : (value.match(idPattern(entityId)) ?? []).length;
  }
  if (Array.isArray(value)) {
    return (value as unknown[]).reduce<number>(
      (sum, item) => sum + countEntityId({ value: item, entityId, key }),
      0,
    );
  }
  if (value && typeof value === "object") {
    return Object.entries(value).reduce(
      (sum: number, [childKey, child]) =>
        sum +
        (isIdKey(childKey, entityId) ? 1 : 0) +
        countEntityId({ value: child, entityId, key: childKey }),
      0,
    );
  }
  return 0;
}

export type ReplaceEntityIdOptions = {
  value: unknown;
  from: string;
  to: string;
  key?: string;
};

/**
 * A copy of a config with every occurrence of an entity ID replaced (see {@link countEntityId});
 * everything else stays as it is, the order of keys too. A key that is the ID gets the new one,
 * unless the object has the new ID as a key already: two entries cannot share a key, so that one
 * key stays on the old ID (and still counts).
 */
export function replaceEntityId({ value, from, to, key }: ReplaceEntityIdOptions): unknown {
  if (typeof value === "string") {
    if (key !== undefined && SERVICE_KEYS.has(key)) return value;
    return value.replace(
      idPattern(from),
      (_hit, prefix: string | undefined) => (prefix ?? "") + to,
    );
  }
  if (Array.isArray(value))
    return value.map((item) => replaceEntityId({ value: item, from, to, key }));
  if (value && typeof value === "object") {
    const isFree = !Object.hasOwn(value, to);
    return Object.fromEntries(
      Object.entries(value).map(([childKey, child]) => [
        isFree && isIdKey(childKey, from) ? to : childKey,
        replaceEntityId({ value: child, from, to, key: childKey }),
      ]),
    );
  }
  return value;
}
