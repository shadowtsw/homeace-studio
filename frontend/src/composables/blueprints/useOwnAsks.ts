import { useDocumentVisibility } from "@vueuse/core";
import { computed, watch } from "vue";

import type { OwnDraft } from "@/stores/ownBlueprintStore";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useOwnAsksStore } from "@/stores/ownAsksStore";
import { blueprintKey } from "@/utils/blueprints/blueprintList";
import { namedAsks, type OwnAsk } from "@/utils/blueprints/ownAsks";
import { ownUserCount } from "@/utils/blueprints/ownUsers";

/**
 * Which automations of the own blueprint being edited ask for which trigger IDs in their places
 * (0.17.3, Session 140), by names. `asks`: [] while no automation uses it, null while unknown (the
 * editor then says the general sentence of Session 132). `isLoading`: this one asks the backend,
 * when the draft opens, when the number of automations changes and back on the tab (HA's values may
 * have changed meanwhile); a second user of the same draft only reads.
 */
export function useOwnAsks(
  draft: () => OwnDraft | null | undefined,
  { isLoading = false }: { isLoading?: boolean } = {},
) {
  const store = useOwnAsksStore();
  const blueprints = useBlueprintsStore();
  const entries = useEntriesStore();

  const users = computed(() => {
    const current = draft();
    return current ? ownUserCount(blueprints.allRows, current.target) : 0;
  });

  if (isLoading) {
    const load = () => {
      const target = draft()?.target;
      if (target && users.value > 0) void store.load(target);
    };
    watch(
      () => {
        const target = draft()?.target;
        return target && users.value > 0 ? `${blueprintKey(target)}#${users.value}` : null;
      },
      load,
      { immediate: true },
    );
    const visibility = useDocumentVisibility();
    watch(visibility, (current) => {
      if (current === "visible") load();
    });
  }

  const asks = computed((): OwnAsk[] | null => {
    const current = draft();
    if (!current?.target || users.value === 0) return [];
    const found = store.of(current.target);
    if (!found) return null;
    const names = new Map(entries.entries.map((entry) => [entry.entityId, entry.name]));
    const nameOf = (entityId: string) => names.get(entityId) ?? entityId;
    return namedAsks({ asks: found, recipe: current.recipe, nameOf });
  });

  return { asks };
}
