import { ref, watch, type Ref, type WatchSource } from "vue";

/**
 * Which heads of a grouped list are open, one rule for every grouped list (0.17-Fund 9, 0.17.1):
 * as the list says at first, as the user toggled them until `resetOn` changes. A search opens
 * every group (no result is hidden), each one can be closed again; a new search text opens all
 * again, and once the search is cleared the groups are as before it (what was closed in the
 * search is never written into the toggles of the list itself).
 */
export function useGroupFolds({
  isSearching,
  search,
  resetOn,
}: {
  isSearching: Ref<boolean>;
  /** The search text as typed. */
  search: Ref<string>;
  /** Another folder or another tile: what was folded is forgotten. */
  resetOn: WatchSource;
}) {
  /** Groups the user opened or closed by hand. */
  const toggled = ref<Record<string, boolean>>({});
  /** Groups closed or opened by hand during a search. */
  const searchToggled = ref<Record<string, boolean>>({});

  watch(resetOn, () => {
    toggled.value = {};
    searchToggled.value = {};
  });
  watch(search, () => {
    searchToggled.value = {};
  });

  /** `byDefault` says how the list opens a group that nobody toggled (only asked when needed). */
  function isOpen(key: string, byDefault: () => boolean = () => true): boolean {
    if (isSearching.value) return searchToggled.value[key] ?? true;

    return toggled.value[key] ?? byDefault();
  }

  function toggle(key: string, byDefault: () => boolean = () => true): void {
    const next = !isOpen(key, byDefault);
    if (isSearching.value) searchToggled.value = { ...searchToggled.value, [key]: next };
    else toggled.value = { ...toggled.value, [key]: next };
  }

  return { isOpen, toggle };
}
