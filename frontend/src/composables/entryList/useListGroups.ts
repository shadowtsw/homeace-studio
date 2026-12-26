import { computed, ref, watch, type Ref } from "vue";

import type { EntityOption } from "@/types/editor";
import type { Entry } from "@/types/entry";
import { useGroupFolds } from "./useGroupFolds";
import { groupListItems, type ListGroup } from "@/utils/entities/entityList";
import { isGroupOpenByDefault } from "@/utils/entries/entryFilter";

/** Plain entities shown per group at first; more come with "Weitere … anzeigen". */
const ENTITY_PAGE = 150;
/** Key for the group of entries without a category (its path is null). */
const NO_CATEGORY_KEY = "\u0000";

type UseListGroupsOptions = {
  entries: Ref<Entry[]>;
  entities: Ref<EntityOption[]>;
  /** Selected tree node: a category path or one of CATEGORY_FILTER. */
  category: Ref<string>;
  selectedEntityId: Ref<string | null>;
  isSearching: Ref<boolean>;
  /** The search text as typed: each new text opens every group again. */
  search: Ref<string>;
};

/**
 * The folder groups of the entry list and which of them are open: as the rules say at first, as
 * the user toggled them until another folder is picked. A search opens every group (no result is
 * hidden), each one can be closed again; a new search text opens all again, and once the search is
 * cleared the groups are as before it (0.17-Fund 9). Plain entities come in pages, so a big HA
 * stays fast.
 */
export function useListGroups({
  entries,
  entities,
  category,
  selectedEntityId,
  isSearching,
  search,
}: UseListGroupsOptions) {
  const groups = computed(() =>
    groupListItems({ entries: entries.value, entities: entities.value }),
  );
  const entityLimits = ref<Record<string, number>>({});
  const folds = useGroupFolds({ isSearching, search, resetOn: category });

  watch(category, () => {
    entityLimits.value = {};
  });

  function shownEntities(group: ListGroup): EntityOption[] {
    const limit = entityLimits.value[group.path ?? NO_CATEGORY_KEY] ?? ENTITY_PAGE;

    return group.entities.slice(0, limit);
  }

  /** The open entity's name when its row is behind "Weitere … anzeigen" (the folder link, 0.17.3). */
  function hiddenOpenName(group: ListGroup): string | null {
    const id = selectedEntityId.value;
    if (!id) return null;
    const hidden = group.entities.slice(shownEntities(group).length);

    return hidden.find((entity) => entity.entityId === id)?.name ?? null;
  }

  function showMoreEntities(group: ListGroup): void {
    const key = group.path ?? NO_CATEGORY_KEY;
    entityLimits.value = {
      ...entityLimits.value,
      [key]: shownEntities(group).length + ENTITY_PAGE,
    };
  }

  const keyOf = (group: ListGroup): string => group.path ?? NO_CATEGORY_KEY;

  const defaultOpen = (group: ListGroup) => () =>
    isGroupOpenByDefault({
      group,
      context: {
        category: category.value,
        selectedEntityId: selectedEntityId.value,
        isSearching: isSearching.value,
        groupCount: groups.value.length,
      },
    });

  const isOpen = (group: ListGroup): boolean => folds.isOpen(keyOf(group), defaultOpen(group));

  const toggleGroup = (group: ListGroup): void => folds.toggle(keyOf(group), defaultOpen(group));

  /** Entries of the open groups, in the order they are shown. */
  const openEntries = computed(() =>
    groups.value.flatMap((group) => (isOpen(group) ? group.entries : [])),
  );

  /** Plain entities of the open groups, as far as they are shown. */
  const openEntities = computed(() =>
    groups.value.flatMap((group) => (isOpen(group) ? shownEntities(group) : [])),
  );

  return {
    groups,
    isOpen,
    toggleGroup,
    shownEntities,
    hiddenOpenName,
    showMoreEntities,
    openEntries,
    openEntities,
  };
}
