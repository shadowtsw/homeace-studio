import type { HaState } from "../ha/ha.types";
import { statePlacesOf, type StatePlacesOptions } from "../ha/state-words";
import { shownState } from "../hidden-texts/hidden-text";
import type { Entry } from "./entry.model";

/** The state as the browser may see it (`shownState`), null while HA has none. */
export function stateIn({
  entityId,
  state,
}: {
  entityId: string;
  state: HaState | undefined;
}): Pick<Entry, "state" | "isStateHidden" | "stateChangedAt"> {
  if (!state) return { state: null };

  const shown = shownState({ entityId, now: state });
  if (!shown.isStateHidden || !state.last_changed) return shown;
  return { ...shown, stateChangedAt: state.last_changed };
}

/** Left out when it has none, as for most: there can be hundreds of entries. */
export function placesIn(options: StatePlacesOptions): Pick<Entry, "statePlaces"> {
  const statePlaces = statePlacesOf(options);

  return statePlaces.length > 0 ? { statePlaces } : {};
}
