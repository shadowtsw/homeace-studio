import { defineStore } from "pinia";

import { usePreference } from "@/composables/usePreference";
import { PREFERENCES } from "@/constants/preferences";

/** Entries kept at most; the one touched longest ago goes first. */
export const MAX_FOLDED_FLOWS = 200;
/** Folded blocks kept per entry; far more than a flow has blocks with branches. */
export const MAX_FOLDED_BLOCKS = 300;
/** A block's place ("actions.2.then.0"); anything else in the storage is left out. */
const PLACE = /^[a-z_]+(\.[a-z0-9_]+){1,60}$/;
const MAX_PLACE_LENGTH = 400;

type FoldedByFlow = Record<string, string[]>;

/** Only well-formed places: the browser's storage may hold anything. */
function cleanPlaces(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (place): place is string =>
        typeof place === "string" && place.length <= MAX_PLACE_LENGTH && PLACE.test(place),
    )
    .slice(0, MAX_FOLDED_BLOCKS);
}

/**
 * Folded blocks per entry (0.17.0, Fund 16, F3): HomeAce Studio remembers them by itself on this
 * device, like the column widths. An entry is an automation, a script, or a blueprint's flow (its
 * view's own key); a block is its place in the config, so a block moved in HA starts open.
 */
export const useFlowFoldsStore = defineStore("flowFolds", () => {
  const stored = usePreference<FoldedByFlow>({
    preference: PREFERENCES.flowFolded,
    defaultValue: {},
    isWritingDefaults: false,
  });

  function foldedOf(flowId: string): ReadonlySet<string> {
    const value: unknown = stored.value;
    if (!value || typeof value !== "object" || Array.isArray(value)) return new Set();

    return new Set(cleanPlaces((value as Record<string, unknown>)[flowId]));
  }

  /** Keeps the folded blocks of one entry; an entry with none is forgotten. */
  function setFolded({ flowId, places }: { flowId: string; places: Iterable<string> }): void {
    const value: unknown = stored.value;
    const old = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const others = Object.entries(old as Record<string, unknown>).filter(([id]) => id !== flowId);
    const clean = cleanPlaces([...places]);
    // The entry touched now goes last; the oldest beyond the limit go
    const entries = clean.length > 0 ? [...others, [flowId, clean] as const] : others;
    const kept = entries.slice(-MAX_FOLDED_FLOWS);

    stored.value = Object.fromEntries(kept.map(([id, places]) => [id, cleanPlaces(places)]));
  }

  return { foldedOf, setFolded };
});
