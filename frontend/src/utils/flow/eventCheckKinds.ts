import type { ConfigPath, DisplayBlock, DisplayFlow } from "@/types/editor";

import { allBlocks, eventTriggerOf, triggerIdOf } from "./eventChecks";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const pathOf = (block: DisplayBlock): ConfigPath => [
  ...block.position.listPath,
  block.position.index,
];

/** Does `inner` lie inside the block at `outer`? Paths compare as text: "0" and 0 are one place. */
const isInside = (inner: ConfigPath, outer: ConfigPath): boolean =>
  outer.length < inner.length &&
  outer.every((part, index) => String(inner[index]) === String(part));

/** The trigger IDs a condition asks for ("Auslöser ist …"); none for any other block. */
function askedTriggerIds(raw: unknown): string[] {
  if (!isRecord(raw) || raw.condition !== "trigger") return [];
  const ids = Array.isArray(raw.id) ? raw.id : [raw.id];

  return ids.filter((id): id is string => typeof id === "string" && id !== "");
}

/**
 * The kinds of event a value at `path` is checked for (0.17.0, Fund 29): the condition with the
 * value sits beside "Auslöser ist …" (the Wenn / Dann that Fund 18 builds), so the kinds are those
 * of the event triggers of that entity with these IDs. Null when its branch does not tell: then
 * every kind counts.
 */
export function eventTypesAt({
  flow,
  path,
  entityId,
}: {
  flow: DisplayFlow;
  path: ConfigPath;
  entityId: string;
}): string[] | null {
  const blocks = allBlocks([...flow.triggers, ...flow.conditions, ...flow.actions]);
  // The innermost block around the value is its condition; its neighbours share its list
  const [own] = blocks
    .filter((block) => isInside(path, pathOf(block)))
    .sort((first, second) => pathOf(second).length - pathOf(first).length);
  if (!own) return null;

  const list = own.position.listPath.join(".");
  const ids = blocks
    .filter((block) => block.position.listPath.join(".") === list)
    .flatMap((block) => askedTriggerIds(block.raw));
  const types = flow.triggers.flatMap((block) => {
    const trigger = eventTriggerOf(block.raw);
    const id = triggerIdOf(block.raw);
    const isAsked = id !== null && ids.includes(id) && trigger?.entityId === entityId;

    return isAsked ? (trigger?.types ?? []) : [];
  });

  return types.length > 0 ? [...new Set(types)] : null;
}
