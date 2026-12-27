import { useI18n } from "vue-i18n";

import { DOMAIN_ICON, FALLBACK_DOMAIN_ICON } from "@/constants/domainIcons";
import { ENTRY_KIND_ICON } from "@/constants/entries";
import { useEntriesStore } from "@/stores/entriesStore";
import { useLookupsStore } from "@/stores/lookupsStore";

/** How an open tab names what it shows. */
export type OpenTabLook = {
  name: string;
  /** The name in full; with the entity ID where another entity has the same name. */
  title: string;
  /** The entry's own icon in HA; null: `fallback`. */
  icon: string | null;
  fallback: string;
  /** The color pair of the kind (`kind-…`), empty for plain entities and an empty tab. */
  tone: string;
};

/**
 * Name and icon of what is open, always from the lists: a renamed entry has its new name at once.
 */
export function useOpenTabLook(): { lookOf: (entityId: string | null) => OpenTabLook } {
  const { t } = useI18n();
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();

  function lookOf(entityId: string | null): OpenTabLook {
    if (entityId === null) {
      const name = t("openTabs.add");
      return { name, title: name, icon: null, fallback: "mdi-tab", tone: "" };
    }

    const entry = entriesStore.entries.find((item) => item.entityId === entityId);
    const named =
      entry ??
      lookups.entities.find((item) => item.entityId === entityId) ??
      lookups.disabledEntities.find((item) => item.entityId === entityId);
    const name = named?.name || entityId;
    const domain = entityId.split(".")[0] ?? "";

    return {
      name,
      title: lookups.doubleNameIds.has(entityId) ? `${name} (${entityId})` : name,
      icon: entry?.icon ?? null,
      fallback: entry ? ENTRY_KIND_ICON[entry.kind] : (DOMAIN_ICON[domain] ?? FALLBACK_DOMAIN_ICON),
      tone: entry ? `kind-${entry.kind}` : "",
    };
  }

  return { lookOf };
}
