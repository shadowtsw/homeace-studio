import { ref } from "vue";
import { useI18n } from "vue-i18n";

import { useVersionLines } from "@/composables/versions/useVersionLines";
import type { TextHint } from "@/types/textHint";
import { OWN_VERSION_SOURCE, type OwnVersionRow } from "@/types/ownVersion";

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

  /** Why there is no time, on the words "Zeit unbekannt"; none for a version with a time. */
  function hintOf(version: Pick<OwnVersionRow, "isTimeUnknown" | "source">): TextHint | undefined {
    if (version.isTimeUnknown !== true) return undefined;
    const reason =
      version.source === OWN_VERSION_SOURCE.outside ? "timeUnknownOutside" : "timeUnknownFile";
    return {
      word: t("blueprints.versions.timeUnknown"),
      title: t(`blueprints.versions.${reason}`),
    };
  }

  return { timeOf, hintOf };
}
