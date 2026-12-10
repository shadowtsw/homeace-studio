import { computed, type ComputedRef } from "vue";

import { useOpenGroup } from "@/composables/groups/useOpenGroup";
import { CATEGORY_FILTER, SCOPE_ALL, SCOPE_ENTITIES, type ListScope } from "@/constants/entries";
import { useEntityExtrasStore } from "@/stores/entityExtrasStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useEntryAreasStore } from "@/stores/entryAreasStore";
import { useFoldersStore } from "@/stores/foldersStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStudioStore } from "@/stores/studioStore";
import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";
import { applyFolderOrder } from "@/utils/categories/folderOrder";
import {
  buildCategoryTree,
  flattenCategoryPaths,
  type CategoryNode,
} from "@/utils/categories/categoryTree";
import { filterListEntities } from "@/utils/entities/entityList";
import { countByScope, filterEntries, isSpecialCategory } from "@/utils/entries/entryFilter";

/** One area in the tree of the area view. */
export type AreaNavItem = { areaId: string; name: string; icon: string | null; count: number };

type StudioData = {
  /** Entries of the current scope tab, regardless of tree selection and search. */
  scopedEntries: ComputedRef<Entry[]>;
  tree: ComputedRef<CategoryNode[]>;
  /** Every folder path in every scope, plus saved empty folders. */
  allCategoryPaths: ComputedRef<string[]>;
  /** The selected real folder; null for special nodes like "all". */
  currentFolder: ComputedRef<string | null>;
  uncategorizedCount: ComputedRef<number>;
  favoriteCount: ComputedRef<number>;
  /** What each scope tab would show here; filters that hide something leave it out. */
  scopeCounts: ComputedRef<Record<ListScope, number>>;
  /**
   * How many a tab holds when a filter hides some of them ("7/11" in the tab); only tabs where
   * something is hidden. One rule for "Deaktivierte" and "passen nicht in die Gruppe" (0.16.3).
   */
  scopeTotals: ComputedRef<Partial<Record<ListScope, number>>>;
  /**
   * The same counts in "Alle Einträge", while a search runs in a folder, area or filter; null
   * otherwise. An empty list offers "Überall suchen (N)" with them (0.16.3).
   */
  everywhereCounts: ComputedRef<Record<ListScope, number> | null>;
  visibleEntries: ComputedRef<Entry[]>;
  /**
   * Plain entities of the selection and search; empty unless the filter "Entitäten" is chosen
   * ("Favoriten" also shows its entities under "Alle").
   */
  visibleEntities: ComputedRef<EntityOption[]>;
  /** Disabled entities of the view, also while "Deaktivierte ausblenden" hides them. */
  disabledEntityCount: ComputedRef<number>;
  /**
   * Entities the "Entitäten" tab leaves out because they cannot join the open group; 0 when nothing
   * is left out.
   */
  groupHiddenCount: ComputedRef<number>;
  /**
   * Entities of the "Entitäten" tab that cannot join the open group, hidden or not; 0 without a
   * group or outside the tab. Above 0 the row under the tabs has the switch for them.
   */
  groupMisfitCount: ComputedRef<number>;
  /** The switch "passen nicht in die Gruppe · ausblenden": the choice for this group, else the setting. */
  isHidingGroupMisfits: ComputedRef<boolean>;
  /** Every area, those with entries in the current scope first, then by name. */
  areaNav: ComputedRef<AreaNavItem[]>;
  /** Entries of the current scope without any area. */
  noAreaCount: ComputedRef<number>;
  selectedEntry: ComputedRef<Entry | null>;
  /** The open plain entity (a click on its row); null while an entry or nothing is open. */
  selectedEntity: ComputedRef<EntityOption | null>;
};

/** Everything the studio page derives from entries, folders and the current selection. */
export function useStudioData(): StudioData {
  const entriesStore = useEntriesStore();
  const foldersStore = useFoldersStore();
  const studio = useStudioStore();
  const entryAreas = useEntryAreasStore();
  const lookups = useLookupsStore();
  const extras = useEntityExtrasStore();
  const settings = useSettingsStore();
  const openGroup = useOpenGroup();
  const areaIdsOf = (entityId: string): string[] =>
    entryAreas.linksOf(entityId).map((link) => link.areaId);

  // Counts follow the filters; the folders themselves stay, so the tree keeps its shape.
  const scopedEntries = computed(() =>
    filterEntries({
      entries: entriesStore.entries,
      filter: {
        scopes: studio.scopes,
        category: CATEGORY_FILTER.all,
        search: "",
      },
    }),
  );
  // Plain entities: everything HA has minus the entries, which have rows of their own.
  const entryIds = computed(() => new Set(entriesStore.entries.map((entry) => entry.entityId)));
  const allPlainEntities = computed(() =>
    [...lookups.entities, ...lookups.disabledEntities].filter(
      (entity) => !entryIds.value.has(entity.entityId),
    ),
  );
  /** Without the disabled ones while "Deaktivierte ausblenden" is on. */
  const plainEntities = computed(() =>
    studio.isHidingDisabled
      ? allPlainEntities.value.filter((entity) => !entity.isDisabled)
      : allPlainEntities.value,
  );
  /** Plain entities count and show only while their filter is chosen. */
  const scopedEntities = computed(() => (studio.isShowingEntities ? plainEntities.value : []));
  /** The switch under the tabs: the choice for this group, else the setting (on by default). */
  const isHidingGroupMisfits = computed(
    () => openGroup.misfitsChoice.value ?? settings.isHidingGroupMisfits,
  );
  /** A group is open and its switch hides what cannot join (in the "Entitäten" tab only). */
  const isGroupFilterOn = computed(
    () => openGroup.openGroup.value !== null && isHidingGroupMisfits.value,
  );
  /** Cannot join at all (another kind, no group for its kind); members already in stay, pale. */
  const isIncompatible = (entityId: string): boolean => {
    const misfit = openGroup.misfitOf(entityId);
    return misfit === "noGroup" || misfit === "otherKind";
  };
  const tree = computed(() =>
    applyFolderOrder({
      nodes: buildCategoryTree({
        categoryPaths: [
          ...scopedEntries.value.map((entry) => entry.categoryPath),
          ...scopedEntities.value.map((entity) => entity.categoryPath),
        ],
        savedFolders: foldersStore.folders,
        allCategoryPaths: [
          ...entriesStore.entries.map((entry) => entry.categoryPath),
          ...plainEntities.value.map((entity) => entity.categoryPath),
        ],
      }),
      order: foldersStore.order,
    }),
  );
  // Suggestions and the rename preview cover every scope, because a rename affects all of them.
  const allCategoryPaths = computed(() =>
    flattenCategoryPaths(
      buildCategoryTree({
        categoryPaths: [
          ...entriesStore.entries.map((entry) => entry.categoryPath),
          ...plainEntities.value.map((entity) => entity.categoryPath),
        ],
        savedFolders: foldersStore.folders,
      }),
    ),
  );
  const currentFolder = computed(() =>
    isSpecialCategory(studio.category) ? null : studio.category,
  );
  const uncategorizedCount = computed(
    () =>
      scopedEntries.value.filter((entry) => entry.categoryPath === null).length +
      scopedEntities.value.filter((entity) => entity.categoryPath === null).length,
  );
  const favoriteCount = computed(
    () =>
      scopedEntries.value.filter((entry) => entry.isFavorite).length +
      allPlainEntities.value.filter((entity) => extras.favorites.has(entity.entityId)).length,
  );
  /**
   * The "Entitäten" tab in a place: all of it with the search, and what its filters leave (disabled
   * ones while hidden, what cannot join the open group while its switch is on).
   */
  function entitiesIn(category: string): { shown: number; total: number } {
    const all = filterListEntities({
      entities: allPlainEntities.value,
      filter: {
        category,
        search: studio.search,
        entryIds: entryIds.value,
        favoriteIds: extras.favorites,
      },
    });
    const shown = all.filter(
      (entity) =>
        !(studio.isHidingDisabled && entity.isDisabled) &&
        !(isGroupFilterOn.value && isIncompatible(entity.entityId)),
    );

    return { shown: shown.length, total: all.length };
  }
  /** What each filter would show in a place with the search, whatever is chosen right now. */
  function countsIn(category: string): Record<ListScope, number> {
    const entries = filterEntries({
      entries: entriesStore.entries,
      filter: { scopes: [SCOPE_ALL], category, search: studio.search, areaIdsOf },
    });
    return { ...countByScope(entries), [SCOPE_ENTITIES]: entitiesIn(category).shown };
  }
  // The numbers on the filters: what each one would show here, whatever is chosen right now
  const scopeCounts = computed(() => countsIn(studio.category));
  const entityTab = computed(() => entitiesIn(studio.category));
  const everywhereCounts = computed(() =>
    studio.search.trim() !== "" && studio.category !== CATEGORY_FILTER.all
      ? countsIn(CATEGORY_FILTER.all)
      : null,
  );
  const scopeTotals = computed((): Partial<Record<ListScope, number>> => {
    const { shown, total } = entityTab.value;
    return shown < total ? { [SCOPE_ENTITIES]: total } : {};
  });
  const visibleEntries = computed(() =>
    filterEntries({
      entries: entriesStore.entries,
      filter: {
        scopes: studio.scopes,
        category: studio.category,
        search: studio.search,
        areaIdsOf,
      },
    }),
  );
  /** "Favoriten" shows its entities also under "Alle": the user marked each one on purpose. */
  const entitiesOfView = (entities: readonly EntityOption[]): EntityOption[] =>
    filterListEntities({
      entities,
      filter: {
        category: studio.category,
        search: studio.search,
        entryIds: entryIds.value,
        favoriteIds: extras.favorites,
      },
    });
  const isFavoritesWithEntries = computed(
    () => studio.category === CATEGORY_FILTER.favorites && studio.scopes.includes(SCOPE_ALL),
  );
  const entitiesBeforeGroup = computed(() =>
    entitiesOfView(isFavoritesWithEntries.value ? plainEntities.value : scopedEntities.value),
  );
  /**
   * A group is open and its switch is on: the "Entitäten" tab shows only what can join it. Only
   * there: in the entry tabs every row stays, pale, so other helpers can still be opened (owner).
   */
  const isLeavingOutMisfits = computed(() => isGroupFilterOn.value && studio.isShowingEntities);
  const visibleEntities = computed(() =>
    isLeavingOutMisfits.value
      ? entitiesBeforeGroup.value.filter((entity) => !isIncompatible(entity.entityId))
      : entitiesBeforeGroup.value,
  );
  const groupHiddenCount = computed(
    () => entitiesBeforeGroup.value.length - visibleEntities.value.length,
  );
  const groupMisfitCount = computed(() =>
    openGroup.openGroup.value !== null && studio.isShowingEntities
      ? entitiesBeforeGroup.value.filter((entity) => isIncompatible(entity.entityId)).length
      : 0,
  );
  const disabledEntityCount = computed(() => {
    const isShown = isFavoritesWithEntries.value || studio.isShowingEntities;
    if (!isShown) return 0;
    return entitiesOfView(allPlainEntities.value).filter((entity) => entity.isDisabled).length;
  });
  // Every area HA has, also empty ones (a target for dragged entries); those with entries first.
  const areaNav = computed(() => {
    const counts = new Map<string, number>();
    const items = new Map(
      lookups.areas.map((area) => [
        area.areaId,
        { areaId: area.areaId, name: area.name, icon: area.icon },
      ]),
    );

    for (const entry of scopedEntries.value) {
      for (const link of entryAreas.linksOf(entry.entityId)) {
        counts.set(link.areaId, (counts.get(link.areaId) ?? 0) + 1);
        if (!items.has(link.areaId))
          items.set(link.areaId, { areaId: link.areaId, name: link.name, icon: null });
      }
    }

    // A plain entity counts in HA's area of it (its own or its device's)
    for (const entity of scopedEntities.value) {
      if (entity.areaId) counts.set(entity.areaId, (counts.get(entity.areaId) ?? 0) + 1);
    }

    return [...items.values()]
      .map((area) => ({ ...area, count: counts.get(area.areaId) ?? 0 }))
      .sort(
        (a, b) =>
          Number(b.count > 0) - Number(a.count > 0) ||
          a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
      );
  });
  const noAreaCount = computed(
    () =>
      scopedEntries.value.filter((entry) => areaIdsOf(entry.entityId).length === 0).length +
      scopedEntities.value.filter((entity) => entity.areaId === null).length,
  );
  const selectedEntry = computed(
    () => entriesStore.entries.find((entry) => entry.entityId === studio.selectedEntityId) ?? null,
  );
  const selectedEntity = computed(() => {
    if (selectedEntry.value || !studio.selectedEntityId) return null;
    return (
      allPlainEntities.value.find((entity) => entity.entityId === studio.selectedEntityId) ?? null
    );
  });

  return {
    scopedEntries,
    tree,
    allCategoryPaths,
    currentFolder,
    uncategorizedCount,
    favoriteCount,
    scopeCounts,
    scopeTotals,
    everywhereCounts,
    visibleEntries,
    visibleEntities,
    disabledEntityCount,
    groupHiddenCount,
    groupMisfitCount,
    isHidingGroupMisfits,
    areaNav,
    noAreaCount,
    selectedEntry,
    selectedEntity,
  };
}
