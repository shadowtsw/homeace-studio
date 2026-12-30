import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";

import { fetchEntities } from "@/services/editorService";
import { fetchAreas, fetchFloors, fetchLabels, fetchTags } from "@/services/lookupsService";
import type { EntityOption } from "@/types/editor";
import type { Area, Floor, Label, Tag } from "@/types/entry";
import { doubleNameIdsOf } from "@/utils/entities/doubleNames";
import { withEntryFolders } from "@/utils/entries/entryFolders";
import { withEntryNames } from "@/utils/entries/entryNames";
import { hasUnknownEntry } from "@/utils/entries/unknownEntries";
import { useLoadAgain } from "@/composables/studio/useLoadAgain";
import type { LiveState } from "@/utils/live/liveStates";
import { knownEntitiesOf, type KnownEntities } from "@/utils/templates/formulaPatterns";

import { useEntriesStore } from "./entriesStore";
import { createFreshLoad } from "./freshLoad";
import { createHaListHead } from "./haListHead";

/** Areas, floors, labels, tags and all entities from HA, for the pickers in the detail view and the editor. */
export const useLookupsStore = defineStore("lookups", () => {
  const entriesStore = useEntriesStore();
  const areas = ref<Area[]>([]);
  const floors = ref<Floor[]>([]);
  const labels = ref<Label[]>([]);
  const tags = ref<Tag[]>([]);
  /** The entities HA loads; pickers, flows and scenes only ever offer these. */
  const entities = ref<EntityOption[]>([]);
  /** The entities with the folder their entry has (scripts, scenes, helpers); for the fill list. */
  const entitiesWithFolders = computed(() =>
    withEntryFolders(entities.value, entriesStore.entries),
  );
  const { listState, isTooLarge, read, readFailed } = createHaListHead();
  /** Disabled entities of the registry (no state): only the list and their details show them. */
  const disabledEntities = ref<EntityOption[]>([]);

  /**
   * The entities whose full name another active one has too: their ID stands with the name wherever
   * it shows, also without "Technische Details" (0.17.3). Disabled ones do not count, HA offers them
   * nowhere. Computed once for all; rows and chips only ask `has`. A new value of an entity
   * (`applyStates`) leaves it alone, a new name or list computes it again.
   */
  const doubleNameIds = computed(() => doubleNameIdsOf(entities.value));

  /**
   * Entry ID → the name the list has (finding 10): wins over every other name list, also over the
   * names a flow brought from the backend when it was opened.
   */
  const entryNames = computed(() =>
    Object.fromEntries(
      entriesStore.entries.flatMap(({ entityId, name }) => (name ? [[entityId, name]] : [])),
    ),
  );

  /**
   * Entity ID → friendly name, so newly picked entities show their name right away. A script with
   * an entity ID of its own is also found by the action that calls it ("script.<key>"), and an
   * entry's name is the one the list has, also before the entity list is loaded (Fund 104).
   */
  const entityNames = computed(() => ({
    ...Object.fromEntries(entities.value.map((entity) => [entity.entityId, entity.name])),
    ...Object.fromEntries(
      entities.value.flatMap(({ scriptKey, name }) =>
        scriptKey ? [[`script.${scriptKey}`, name]] : [],
      ),
    ),
    ...entryNames.value,
  }));

  /**
   * What newer device blocks name (the registry ID) → entity ID, and device ID → device name, for
   * flows that come without them from the backend: a recipe's flow (0.17 demo finding 5).
   */
  const deviceContext = computed(() => {
    const known = [...entities.value, ...disabledEntities.value];
    return {
      deviceEntities: Object.fromEntries(
        known.flatMap(({ registryId, entityId }) => (registryId ? [[registryId, entityId]] : [])),
      ),
      deviceNames: Object.fromEntries(
        known.flatMap(({ deviceId, deviceName }) =>
          deviceId && deviceName ? [[deviceId, deviceName]] : [],
        ),
      ),
    };
  });

  /**
   * Every entity ID HA has (also disabled ones and the entries), for formulas that name one HA does
   * not have (0.17 #7). Null until the entity list is loaded, so nothing is called unknown too early.
   */
  const knownEntities = computed((): KnownEntities | null => {
    if (entities.value.length === 0) return null;

    return knownEntitiesOf(
      [...entities.value, ...disabledEntities.value, ...entriesStore.entries].map(
        ({ entityId }) => entityId,
      ),
    );
  });

  /** Entity ID → where HA's words for its states are, of those that have more than their domain's. */
  const statePlaces = computed((): Record<string, string[]> => {
    const known = [...entriesStore.entries, ...entities.value];
    const places = known.flatMap(({ entityId, statePlaces: list }): [string, string[]][] =>
      list ? [[entityId, list]] : [],
    );

    return Object.fromEntries(places);
  });

  /** Areas, floors, labels and tags are still missing; they load once and stay. */
  const hasLoadError = ref(false);

  const { load } = createFreshLoad({
    read: async () => {
      [areas.value, floors.value, labels.value, tags.value] = await Promise.all([
        fetchAreas(),
        fetchFloors(),
        fetchLabels(),
        fetchTags(),
      ]);
      hasLoadError.value = false;
    },
    onError: (error) => {
      // The detail still shows the names that come with each entry.
      console.error("Loading areas, floors, labels and tags failed", error);
      hasLoadError.value = true;
    },
  });
  useLoadAgain({ isFailed: () => hasLoadError.value, load });

  /** The load that is running, so overlapping reloads wait for it instead of racing it. */
  let running: Promise<void> | null = null;
  /** Fresh data was asked for while a load was running: load once more after it. */
  let isOutdated = false;
  /**
   * A group may count as something else in a blueprint since the entity list was read (live signal
   * "groups"), and no blueprint values were open to read it again. Any fresh read started later
   * settles it.
   */
  let hasMissedGroups = false;

  /**
   * Loads the entity list once, when the first entity picker opens; `isFresh` reads it again, for
   * views that show states right now (dependencies) and after live updates. At most one load runs;
   * fresh reloads asked for meanwhile become a single one after it, so an older answer never
   * overwrites a newer one and a busy HA does not pile up requests.
   */
  async function loadEntities(isFresh = false): Promise<void> {
    if (entities.value.length > 0 && !isFresh) return;
    if (running) {
      if (isFresh) isOutdated = true;
      return running;
    }

    running = (async () => {
      do {
        isOutdated = false;
        // This read settles a missed signal; if it fails the signal stays owed
        const owed = hasMissedGroups;
        hasMissedGroups = false;
        try {
          const list = await fetchEntities(true);
          const all = read({ list, known: entities.value });
          // An entry's name is the one the list has: one source for names (finding 10)
          const named = withEntryNames(all, entriesStore.entries);
          entities.value = named.filter((entity) => !entity.isDisabled);
          disabledEntities.value = named.filter((entity) => entity.isDisabled);
        } catch (error) {
          console.error("Loading the entities failed", error);
          readFailed(error);
          hasMissedGroups = hasMissedGroups || owed;
        }
      } while (isOutdated);
    })().finally(() => {
      running = null;
    });
    return running;
  }

  /** The live signal "groups" came while nobody needed the members' classes. */
  function missGroups(): void {
    hasMissedGroups = true;
    // A read on its way may have asked HA before the change: it runs once more, which settles it
    if (running) isOutdated = true;
  }

  /**
   * Makes up for a missed "groups" signal, once: blueprint values that open read the entity list
   * again, and a form does so before it suggests anything (a suggestion is worked out only once).
   */
  async function catchUpGroups(): Promise<void> {
    if (hasMissedGroups) await loadEntities(true);
  }

  // A helper or script created after the entity list was loaded must be known too, or dragging it
  // into a flow finds nothing and the drop is refused. Reload once the list shows an unknown one.
  // A renamed entry needs no reload: its new name comes from the list (finding 10).
  watch(
    () => entriesStore.entries,
    (entries) => {
      entities.value = withEntryNames(entities.value, entries);
      disabledEntities.value = withEntryNames(disabledEntities.value, entries);
      const isLoaded = entities.value.length > 0;
      if (isLoaded && hasUnknownEntry({ entries, entities: entities.value })) {
        void loadEntities(true);
      }
    },
  );

  /**
   * New values of entities from the live signal "states" (0.17-Fund 12), written into the loaded
   * ones in place: only the rows that changed draw again, nothing is read from HA. Unknown entities
   * are left out (the next full load brings them).
   */
  function applyStates(states: readonly LiveState[]): void {
    if (states.length === 0 || entities.value.length === 0) return;
    const byId = new Map(states.map((state) => [state.entityId, state]));
    for (const entity of entities.value) {
      const next = byId.get(entity.entityId);
      if (!next) continue;
      if (entity.state !== next.state) entity.state = next.state;
      if (entity.isStateHidden !== next.isStateHidden) entity.isStateHidden = next.isStateHidden;
      if (entity.unit !== next.unit) entity.unit = next.unit;
      if (entity.deviceClass !== next.deviceClass) entity.deviceClass = next.deviceClass;
      if (entity.eventType !== next.eventType) entity.eventType = next.eventType;
      if (!sameValues(entity.eventValues, next.eventValues)) entity.eventValues = next.eventValues;
    }
  }

  return {
    areas,
    floors,
    labels,
    tags,
    entities,
    disabledEntities,
    listState,
    isTooLarge,
    doubleNameIds,
    entityNames,
    entitiesWithFolders,
    entryNames,
    deviceContext,
    knownEntities,
    statePlaces,
    load,
    loadEntities,
    missGroups,
    catchUpGroups,
    applyStates,
  };
});

/** Same values of an event (Fund 18), or both none. */
function sameValues(
  first: Record<string, string> | undefined,
  second: Record<string, string> | undefined,
): boolean {
  if (!first || !second) return first === second;
  const keys = Object.keys(first);
  return (
    keys.length === Object.keys(second).length && keys.every((key) => first[key] === second[key])
  );
}
