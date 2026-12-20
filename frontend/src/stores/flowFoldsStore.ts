import { defineStore } from "pinia";
import { shallowRef } from "vue";

import { usePreference } from "@/composables/usePreference";
import { PREFERENCES } from "@/constants/preferences";
import type { ConfigPath, FlowChange } from "@/types/editor";
import { remapFoldedAfter } from "@/utils/flow/foldRemoved";
import { asRecord, isRecord } from "@/utils/record";

/** Entries kept at most; the one touched longest ago goes first. */
export const MAX_FOLDED_FLOWS = 200;
/** Folded blocks kept per entry; far more than a flow has blocks with branches. */
export const MAX_FOLDED_BLOCKS = 300;
/** A block's place ("actions.2.then.0"); anything else in the storage is left out. */
const PLACE = /^[a-z_]+(\.[a-z0-9_]+){1,60}$/;
const MAX_PLACE_LENGTH = 400;

type FoldedByFlow = Record<string, string[]>;

/**
 * The folded blocks in a part of a flow, and those of them the app had opened, by what follows the
 * part's own place ("", ".then.0").
 */
export type FoldsInside = { folded: string[]; opened: string[] };

/** What the app opened in a flow while its page stands open (0.17.1, Fund 46); never kept. */
type FlowInView = {
  /** Folded blocks it opened; each stays open until the user folds it. */
  opened?: ReadonlySet<string>;
  /** The section "Ablauf" of a page that fills in a blueprint, once the page showed it. */
  isSectionOpen?: boolean;
  /** The run shown on the blocks last (`tracesStore.showings`), and the blocks it reached. */
  run?: { showing: number; reached: ReadonlySet<string> };
};

const NONE: ReadonlySet<string> = new Set();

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
 *
 * Beside it, only for the page that stands open: the folded blocks the app opened itself (a shown
 * run, "Zur Stelle"). It opens, it never folds (0.17.1, Fund 46): they stay open until the user
 * folds them or another page opens (`endView`). Here and not in the flow's components, because a
 * change of the tab builds those anew.
 */
export const useFlowFoldsStore = defineStore("flowFolds", () => {
  const stored = usePreference<FoldedByFlow>({
    preference: PREFERENCES.flowFolded,
    defaultValue: {},
    isWritingDefaults: false,
  });

  function foldedOf(flowId: string): ReadonlySet<string> {
    const value: unknown = stored.value;
    if (!isRecord(value)) return new Set();

    return new Set(cleanPlaces(value[flowId]));
  }

  /** Keeps the folded blocks of one entry; an entry with none is forgotten. */
  function setFolded({ flowId, places }: { flowId: string; places: Iterable<string> }): void {
    const value: unknown = stored.value;
    const others = Object.entries(asRecord(value)).filter(([id]) => id !== flowId);
    const clean = cleanPlaces([...places]);
    // The entry touched now goes last; the oldest beyond the limit go
    const entries = clean.length > 0 ? [...others, [flowId, clean] as const] : others;
    const kept = entries.slice(-MAX_FOLDED_FLOWS);

    stored.value = Object.fromEntries(kept.map(([id, places]) => [id, cleanPlaces(places)]));
  }

  const inView = shallowRef<Record<string, FlowInView>>({});
  const viewOf = (flowId: string): FlowInView => inView.value[flowId] ?? {};
  function setInView(flowId: string, part: FlowInView): void {
    inView.value = { ...inView.value, [flowId]: { ...viewOf(flowId), ...part } };
  }

  /** The folded blocks the app opened for the view. */
  const openedOf = (flowId: string): ReadonlySet<string> => viewOf(flowId).opened ?? NONE;

  function setOpened({ flowId, places }: { flowId: string; places: Iterable<string> }): void {
    setInView(flowId, { opened: new Set(places) });
  }

  /** Opens the folded ones of these blocks for the view; the kept state stays. */
  function openForView({ flowId, places }: { flowId: string; places: string[] }): void {
    const folded = foldedOf(flowId);
    const opened = openedOf(flowId);
    const more = places.filter((place) => folded.has(place) && !opened.has(place));
    if (more.length > 0) setOpened({ flowId, places: [...opened, ...more] });
  }

  /** Whether the section "Ablauf" stands open; undefined until the page showed it. */
  const isSectionOpen = (flowId: string): boolean | undefined => viewOf(flowId).isSectionOpen;

  function setSectionOpen({ flowId, isOpen }: { flowId: string; isOpen: boolean }): void {
    if (isSectionOpen(flowId) !== isOpen) setInView(flowId, { isSectionOpen: isOpen });
  }

  /** The blocks a run had reached when it was looked at last; none for a run shown anew. */
  function reachedBefore({ flowId, showing }: { flowId: string; showing: number }) {
    const { run } = viewOf(flowId);
    return run?.showing === showing ? run.reached : NONE;
  }

  /** A run goes on and a flow changes: what it reached once stays reached. */
  function noteReached({
    flowId,
    showing,
    reached,
  }: {
    flowId: string;
    showing: number;
    reached: Iterable<string>;
  }): void {
    const all = new Set([...reachedBefore({ flowId, showing }), ...reached]);
    setInView(flowId, { run: { showing, reached: all } });
  }

  /** Another page opened: the next time its flow is folded as the user had it. */
  function endView(): void {
    inView.value = {};
  }

  /** The folded blocks in a part that is about to go ("Löschen"), so "Rückgängig" folds them again. */
  function insideOf({ flowId, path }: { flowId: string; path: ConfigPath }): FoldsInside {
    const own = path.join(".");
    const inside = (places: ReadonlySet<string>): string[] =>
      [...places]
        .filter((place) => place === own || place.startsWith(`${own}.`))
        .map((place) => place.slice(own.length));
    return { folded: inside(foldedOf(flowId)), opened: inside(openedOf(flowId)) };
  }

  /** "Rückgängig" put a part back at `path`: the blocks behind it move down, its own fold again. */
  function putBack({
    flowId,
    change,
    path,
    inside,
  }: {
    flowId: string;
    change: FlowChange;
    path: ConfigPath;
    inside: FoldsInside;
  }): void {
    const withInside = (ids: ReadonlySet<string>, own: string[]): string[] => [
      ...remapFoldedAfter({ ids, change }),
      ...own.map((place) => path.join(".") + place),
    ];
    setFolded({ flowId, places: withInside(foldedOf(flowId), inside.folded) });
    // Its page was left meanwhile: nothing is open for the view there any more
    if (!inView.value[flowId]) return;
    setOpened({ flowId, places: withInside(openedOf(flowId), inside.opened) });
  }

  return {
    foldedOf,
    setFolded,
    openedOf,
    setOpened,
    openForView,
    isSectionOpen,
    setSectionOpen,
    reachedBefore,
    noteReached,
    endView,
    insideOf,
    putBack,
  };
});
