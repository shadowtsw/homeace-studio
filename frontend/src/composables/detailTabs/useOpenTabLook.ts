import { useI18n } from "vue-i18n";

import { DOMAIN_ICON, FALLBACK_DOMAIN_ICON } from "@/constants/domainIcons";
import { ENTRY_KIND_ICON } from "@/constants/entries";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useLookupsStore } from "@/stores/lookupsStore";

import { useKnownEntries } from "./useKnownEntries";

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
  const detailTabs = useDetailTabsStore();
  const lookups = useLookupsStore();
  const { entryOf, entityOf } = useKnownEntries();

  function lookOf(entityId: string | null): OpenTabLook {
    if (entityId === null) {
      const name = t("openTabs.add");
      return { name, title: name, icon: null, fallback: "mdi-tab", tone: "" };
    }
    // Restored after a reload: nothing is known but an ID from the browser's storage
    if (detailTabs.isWaitingFor(entityId)) {
      const name = t("openTabs.loading");
      return { name, title: name, icon: null, fallback: "mdi-tab", tone: "" };
    }

    const entry = entryOf(entityId);
    const name = (entry ?? entityOf(entityId))?.name || entityId;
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
