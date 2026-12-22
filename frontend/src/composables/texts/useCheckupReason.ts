import { useI18n } from "vue-i18n";

import type { CheckupFinding } from "@/services/checkupService";
import { relativeTime } from "@/utils/runs/relativeTime";

import { useStillText } from "./useStillText";

/** The second line of a finding's row on its check-up card: why it is there. */
export function useCheckupReason(): (finding: CheckupFinding) => string {
  const { t, locale } = useI18n();
  const stillText = useStillText();
  const since = (iso: string): string =>
    relativeTime({ iso, now: new Date(), locale: locale.value });

  return (finding) => {
    switch (finding.kind) {
      case "standStill":
        return stillText(finding.blueprint, "rows");
      case "gone":
        return t("checkup.rows.gone");
      case "unavailable":
        return t("checkup.rows.unavailable");
      case "failed":
        return finding.failedAt
          ? t("checkup.rows.failed", { time: since(finding.failedAt) })
          : t("checkup.kinds.failed");
      case "unused":
        return t("checkup.rows.unused");
      case "stale": {
        const when = finding.lastTriggered
          ? t("checkup.rows.lastRun", { time: since(finding.lastTriggered) })
          : t("checkup.rows.never");
        return finding.isOn ? when : `${when} · ${t("checkup.rows.off")}`;
      }
      case "behind":
        return finding.older
          ? t("checkup.rows.behind", {
              number: finding.older.number,
              name: finding.older.name,
              latest: finding.older.latest,
            })
          : t("checkup.kinds.behind");
      case "nameInFile":
        return t("checkup.rows.nameInFile", { alias: finding.fileName ?? "" });
    }
  };
}
