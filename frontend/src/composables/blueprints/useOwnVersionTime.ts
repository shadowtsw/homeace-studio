import { ref } from "vue";
import { useI18n } from "vue-i18n";

import { useVersionLines } from "@/composables/versions/useVersionLines";
import type { OwnVersionRow } from "@/types/ownVersion";

/**
 * When a version of an own blueprint was saved, as the tab "Versionen" and its compare dialog show
 * it: "Heute 12:51", or "Zeit unbekannt" for one built from a file in HA, whose time this app does
 * not know (0.17.3, Fund 119; its `at` is only the moment of building and keeps the order).
 */
export function useOwnVersionTime() {
  const { t } = useI18n();
  const { whenOf } = useVersionLines({ entry: ref(null) });

  function timeOf(version: Pick<OwnVersionRow, "at" | "isTimeUnknown">): string {
    return version.isTimeUnknown === true
      ? t("blueprints.versions.timeUnknown")
      : whenOf(version.at);
  }

  return { timeOf };
}
