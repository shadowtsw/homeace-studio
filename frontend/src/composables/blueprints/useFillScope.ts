import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { CATEGORY_FILTER } from "@/constants/entries";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { scopeOf } from "@/utils/blueprints/fillCandidates";

/**
 * What the navigation narrows the list column to while filling in a blueprint (0.17 scene A3): the
 * scope, its name, and the line under the search that says so.
 */
export function useFillScope() {
  const { t } = useI18n();
  const lookups = useLookupsStore();
  const studio = useStudioStore();

  const scope = computed(() => scopeOf(studio.category));
  const areaName = (areaId: string | null): string | null =>
    areaId ? (lookups.areas.find((area) => area.areaId === areaId)?.name ?? null) : null;

  const scopeName = computed(() => {
    const current = scope.value;
    if (current.kind === "area") {
      return areaName(current.areaId) ?? t("blueprints.fill.list.noArea");
    }
    if (current.kind === "folder") {
      return current.path?.split("/").pop() ?? t("nav.uncategorized");
    }
    return t("nav.all");
  });

  /**
   * The line under the search (0.17-Fund 7): "Gefiltert: Bereich „…“" or "Ordner „…“" while the
   * navigation narrows the list; null under "Alle", where the line says how to narrow (Fund 5).
   */
  const filterLabel = computed(() => {
    const current = scope.value;
    if (current.kind === "area") {
      return t("blueprints.fill.list.filteredArea", { name: scopeName.value });
    }
    if (current.kind === "folder") {
      return t("blueprints.fill.list.filteredFolder", { name: scopeName.value });
    }
    return null;
  });

  /** "Überall zeigen": the navigation goes to "Alle"; the new entry's folder stays as it is. */
  function showEverywhere(): void {
    studio.category = CATEGORY_FILTER.all;
  }

  return { scope, areaName, scopeName, filterLabel, showEverywhere };
}
