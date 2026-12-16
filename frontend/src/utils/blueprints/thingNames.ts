import type { ThingFound } from "@/core/blueprints/recipe/recipe";
import type { Raw } from "@/core/blueprints/import/tree";

/** Things whose name may be shared with another thing of the flow get their kind in brackets. */
export type NamedKind = "device" | "area";

type Thing = Pick<ThingFound, "kind" | "value">;

/** The words for names that would be the same, in the UI language (the caller's i18n). */
export type SameNameWords = {
  /** "Floor lamp (Gerät)" */
  kind: (options: { kind: NamedKind; name: string }) => string;
  /** "Floor lamp (Wohnzimmer)", a device "Floor lamp (Gerät, Wohnzimmer)" */
  area: (options: { isDevice: boolean; name: string; area: string }) => string;
  /** "Floor lamp 2" */
  number: (options: { name: string; number: number }) => string;
  /** "2 Lampen", "3 Entitäten" (several of no one known domain): a list of entities (R36-9) */
  list: (options: { domain: string | null; count: number }) => string;
};

/**
 * A list of two or more entities: their count and the one domain they share (null when they are of
 * several). Null for a single entity and anything else.
 */
export function entityListOf(thing: Thing): { domain: string | null; count: number } | null {
  if (thing.kind !== "entity" || !Array.isArray(thing.value) || thing.value.length < 2) return null;
  const domains = new Set(thing.value.map((id) => String(id).split(".")[0] ?? ""));
  const [domain = null] = domains;
  return { domain: domains.size === 1 ? domain : null, count: thing.value.length };
}

/** The same thing as `thingsIn` counts it: kind and value. */
export function thingIdOf(thing: Thing): string {
  return `${thing.kind}:${JSON.stringify(thing.value)}`;
}

/**
 * A thing's name for its ingredient ("Blueprint daraus machen"): the name of the entity, device or
 * area as HA shows it (0.17 demo finding 5: a device was named by its ID), a target by the first
 * name it holds; the ID only when the home has no name for it, the kind for anything else.
 *
 * @example thingName({ thing: { kind: "device", value: "a1b2" }, names: { a1b2: "Floor lamp" } })
 *   // "Floor lamp"
 */
export function thingName({
  thing,
  names,
}: {
  thing: Thing;
  names: Record<string, string>;
}): string {
  const first = Array.isArray(thing.value) ? thing.value[0] : thing.value;
  if (typeof first === "string" && names[first]) return names[first];
  if (thing.kind === "target" && first && typeof first === "object") {
    const ids = Object.values(first as Raw).flat();
    const named = ids.find((id) => typeof id === "string" && names[id]);
    if (typeof named === "string") return names[named] ?? named;
  }
  return typeof first === "string" ? first : thing.kind;
}

/**
 * The names of all things of a flow at once, so no two new ingredients share one (owner 12.12.,
 * demo finding 5 and question b). Only a proposal: the page shows it before saving and it can be
 * changed; HA renames nothing.
 * 1. A device or area named like another thing gets its kind: "Floor lamp (Gerät)" next to the
 *    entity "Floor lamp".
 * 2. Names still the same get the thing's area: "Floor lamp (Wohnzimmer)", "Floor lamp
 *    (Schlafzimmer)"; a device "Floor lamp (Gerät, Wohnzimmer)".
 * 3. Still the same (same area, or none known): numbered from the second on, "Floor lamp 2", and
 *    never onto a name another thing has.
 * A list of two or more entities is named by its kind and count ("2 Lampen", R36-9); two such lists
 * are told apart by number like any other name.
 */
export function thingNames({
  things,
  names,
  areaOf = () => null,
  words,
}: {
  things: readonly Thing[];
  names: Record<string, string>;
  /** The area's name of an entity or device; null when it has none. */
  areaOf?: (thing: Thing) => string | null;
  words: SameNameWords;
}): Map<string, string> {
  // A list is named by its kind and count, not by its first entity (R36-9: "2 Lampen")
  const plain = things.map((thing) => {
    const list = entityListOf(thing);
    return { thing, name: list ? words.list(list) : thingName({ thing, names }) };
  });

  // 1. The kind, for a device or area that shares its name with another thing
  const byName = countOf(plain.map(({ name }) => name));
  const kinded = plain.map(({ thing, name }) => {
    const kind = thing.kind === "device" || thing.kind === "area" ? thing.kind : null;
    const isShared = (byName.get(name) ?? 0) > 1;
    return { thing, name, label: isShared && kind ? words.kind({ kind, name }) : name };
  });

  // 2. The area, for names that are still the same
  const byLabel = countOf(kinded.map(({ label }) => label));
  const placed = kinded.map(({ thing, name, label }) => {
    const area = (byLabel.get(label) ?? 0) > 1 ? areaOf(thing) : null;
    return {
      thing,
      label: area ? words.area({ isDevice: thing.kind === "device", name, area }) : label,
    };
  });

  // 3. A number from the second on, never one that is taken
  const taken = new Set(placed.map(({ label }) => label));
  const used = new Set<string>();
  return new Map(
    placed.map(({ thing, label }) => {
      let shown = label;
      for (let number = 2; used.has(shown); number += 1) {
        shown = words.number({ name: label, number });
        if (taken.has(shown)) shown = label;
      }
      used.add(shown);
      return [thingIdOf(thing), shown];
    }),
  );
}

function countOf(values: readonly string[]): Map<string, number> {
  const count = new Map<string, number>();
  for (const value of values) count.set(value, (count.get(value) ?? 0) + 1);
  return count;
}
