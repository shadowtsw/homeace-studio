import type { ThingFound } from "@/core/blueprints/recipe";
import type { Raw } from "@/core/blueprints/tree";

/** Things whose name may be shared with another thing of the flow get their kind in brackets. */
export type NamedKind = "device" | "area";

/** "Floor lamp (Gerät)": the words come from the caller, in the UI language. */
export type SameNameWords = (options: { kind: NamedKind; name: string }) => string;

/** The same thing as `thingsIn` counts it: kind and value. */
export function thingIdOf(thing: Pick<ThingFound, "kind" | "value">): string {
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
  thing: Pick<ThingFound, "kind" | "value">;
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
 * The names of all things of a flow at once. A device or area named like another thing gets its
 * kind ("Floor lamp (Gerät)" next to the entity "Floor lamp"), so "Das brauchst du" tells them
 * apart (owner 12.12., demo finding 5). Entities keep their name; two entities of the same name
 * stay as they are.
 */
export function thingNames({
  things,
  names,
  sameName,
}: {
  things: readonly Pick<ThingFound, "kind" | "value">[];
  names: Record<string, string>;
  sameName: SameNameWords;
}): Map<string, string> {
  const plain = things.map((thing) => ({ thing, name: thingName({ thing, names }) }));
  const count = new Map<string, number>();
  for (const { name } of plain) count.set(name, (count.get(name) ?? 0) + 1);

  return new Map(
    plain.map(({ thing, name }) => {
      const isShared = (count.get(name) ?? 0) > 1;
      const kind = thing.kind === "device" || thing.kind === "area" ? thing.kind : null;
      return [thingIdOf(thing), isShared && kind ? sameName({ kind, name }) : name];
    }),
  );
}
