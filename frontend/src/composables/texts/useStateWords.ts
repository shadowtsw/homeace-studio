import { computed, type ComputedRef } from "vue";

import { useEditorStore } from "@/stores/editorStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { StateLookup } from "@/utils/flow/stateWords";

/**
 * HA's words for states and attributes in the UI language, and where those of each entity are: as the entities and
 * entries say, or the open flow for those it mentions while the entities are not loaded.
 */
export function useStateWords(): ComputedRef<StateLookup> {
  const settings = useSettingsStore();
  const editor = useEditorStore();
  const lookups = useLookupsStore();

  return computed(() => {
    const known = lookups.statePlaces;
    const ofFlow = editor.flow?.statePlaces ?? {};

    const catalog = editor.catalogs[settings.locale];

    return {
      words: catalog?.states ?? {},
      attributes: catalog?.attributes ?? {},
      placesOf: (entityId) => known[entityId] ?? ofFlow[entityId] ?? [],
    };
  });
}
