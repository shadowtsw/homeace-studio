import { ENTRY_KINDS, SCOPE_ALL, SCOPE_ENTITIES, type ListScope } from "@/constants/entries";
import { toggleScope } from "@/utils/entries/listScopes";

/** Whether the chosen filters hide entries, i.e. "Alle" is not among them. */
export function isListNarrowed(scopes: readonly ListScope[]): boolean {
  return !scopes.includes(SCOPE_ALL);
}

/** Why a list shows nothing. */
export type EmptyListReason =
  /**
   * The chosen filters hide what is here. Entries of other kinds come first, because "Alle zeigen"
   * brings them back; hidden entities only count when no entry is hidden ("Entitäten zeigen").
   */
  | { kind: "filtered"; hides: "entries" | "entities"; count: number }
  /** A real folder with nothing in it, whatever the filter. */
  | { kind: "emptyFolder" }
  /** A search without hits here: "Suche löschen", and "Überall suchen (N)" when it finds some elsewhere. */
  | { kind: "noHits" }
  /** Nothing to show at all. */
  | { kind: "nothing" };

/**
 * Says why the list is empty: the filters hide something here, the folder really is empty, or there
 * is nothing at all. Only for a list that shows nothing.
 *
 * @param options.counts - What each filter would show here (folder and search), as on the filter tabs.
 * @example emptyListReason({ scopes: ["scene"], counts, isRealCategory: true, isSearching: false })
 *   // { kind: "filtered", hides: "entries", count: 35 } when the folder holds 35 other entries
 */
export function emptyListReason({
  scopes,
  counts,
  isRealCategory,
  isSearching,
}: {
  scopes: readonly ListScope[];
  counts: Record<ListScope, number>;
  isRealCategory: boolean;
  isSearching: boolean;
}): EmptyListReason {
  const shownEntries = scopes.includes(SCOPE_ALL)
    ? counts[SCOPE_ALL]
    : ENTRY_KINDS.filter((kind) => scopes.includes(kind)).reduce(
        (sum, kind) => sum + counts[kind],
        0,
      );
  const hiddenEntries = Math.max(0, counts[SCOPE_ALL] - shownEntries);
  const hiddenEntities = scopes.includes(SCOPE_ENTITIES) ? 0 : counts[SCOPE_ENTITIES];

  if (hiddenEntries > 0) return { kind: "filtered", hides: "entries", count: hiddenEntries };
  if (hiddenEntities > 0) return { kind: "filtered", hides: "entities", count: hiddenEntities };

  if (isSearching) return { kind: "noHits" };

  return isRealCategory ? { kind: "emptyFolder" } : { kind: "nothing" };
}

/**
 * How many the list would show with these filters: all entries or the chosen kinds, plus the
 * entities when their filter is chosen.
 *
 * @example shownCount({ scopes: ["scene", "entities"], counts }) // counts.scene + counts.entities
 */
export function shownCount({
  scopes,
  counts,
}: {
  scopes: readonly ListScope[];
  counts: Record<ListScope, number>;
}): number {
  const entries = scopes.includes(SCOPE_ALL)
    ? counts[SCOPE_ALL]
    : ENTRY_KINDS.filter((kind) => scopes.includes(kind)).reduce(
        (sum, kind) => sum + counts[kind],
        0,
      );

  return entries + (scopes.includes(SCOPE_ENTITIES) ? counts[SCOPE_ENTITIES] : 0);
}

/** What "Überall suchen" brings from "Alle Einträge" when the list here finds nothing. */
export type EverywhereSearch =
  /** Hits in the chosen filters: "Überall suchen (N)", the filters stay. */
  | { kind: "same"; count: number }
  /**
   * Hits only in other filters: the button names them ("Überall suchen: 3 Entitäten") and widens
   * the filters to `scopes`, like "Alle zeigen" and "Entitäten zeigen" do; `entries + entities` is
   * exactly what the list shows then.
   */
  | { kind: "wider"; scopes: ListScope[]; entries: number; entities: number };

/**
 * What the same search finds in "Alle Einträge": in the chosen filters, or else in others. Hits of
 * other kinds and entities together widen to both, so nothing the number counts stays hidden.
 *
 * @param options.counts - The counts of each filter in "Alle Einträge" with the same search.
 * @returns null when the search finds nothing there either.
 * @example everywhereSearch({ scopes: ["scene"], counts }) // { kind: "wider", scopes: ["all", "entities"],
 *   entries: 0, entities: 3 } when "Alle Einträge" has no entry but 3 entities for the search
 */
export function everywhereSearch({
  scopes,
  counts,
}: {
  scopes: readonly ListScope[];
  counts: Record<ListScope, number>;
}): EverywhereSearch | null {
  const same = shownCount({ scopes, counts });
  if (same > 0) return { kind: "same", count: same };

  const entries = counts[SCOPE_ALL];
  const entities = scopes.includes(SCOPE_ENTITIES) ? 0 : counts[SCOPE_ENTITIES];
  if (entries === 0 && entities === 0) return null;

  let wider = [...scopes];
  if (entries > 0) wider = toggleScope({ scopes: wider, scope: SCOPE_ALL });
  if (entities > 0) wider = toggleScope({ scopes: wider, scope: SCOPE_ENTITIES });

  return { kind: "wider", scopes: wider, entries, entities };
}
