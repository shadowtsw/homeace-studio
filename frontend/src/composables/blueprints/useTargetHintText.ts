import { useI18n } from "vue-i18n";

import { useWhyText } from "@/composables/blueprints/useWhyText";
import { HA_SELECTOR_KINDS_FROM } from "@/core/blueprints/import/haSelectorKinds";
import { HA_HINT } from "@/utils/blueprints/stuckRows";
import { TARGET_HINT, type TargetHint } from "@/utils/blueprints/versionTargets";

export type HintText = { kind: TargetHint["kind"]; tone: "ok" | "warn" | "muted"; text: string };

type HintPlace = {
  mode: "save" | "move";
  /** The version they get. */
  number: number;
  /** The version this one runs on now. */
  from: number;
};

/** What the dialog "Für welche Automationen soll Version N gelten?" says below a row. */
export function useTargetHintText(): (hint: TargetHint, place: HintPlace) => HintText {
  const { t } = useI18n();
  const quoted = (names: string[]) =>
    names.map((name) => t("blueprints.own.quoted", { name })).join(", ");
  const say = (key: string, params: Record<string, unknown> = {}) =>
    t(`blueprints.versions.target.${key}`, params);
  // A run setting HA does not take, in the app's words (0.17.3, Fund 79); else HA's reason
  const whyOf = useWhyText();

  return (hint, { mode, number, from }) => {
    const { kind } = hint;
    const isSaving = mode === "save";
    const warn = (text: string): HintText => ({ kind, tone: "warn", text });
    switch (hint.kind) {
      case TARGET_HINT.missing:
        return warn(say("missing", { names: quoted(hint.names) }));
      case TARGET_HINT.unused:
        return { kind, tone: "muted", text: say("unused", { names: quoted(hint.names), number }) };
      case TARGET_HINT.lostSteps:
        // Saving keeps the steps stored without effect; moving leaves them behind (a version keeps
        // the state before)
        return warn(
          say(isSaving ? "lostStepsSave" : "lostStepsMove", { names: quoted(hint.names), number }),
        );
      case TARGET_HINT.emptiedSteps:
        // A new empty place where the version it runs on has fixed steps (0.17-Fund 15)
        return warn(
          say(isSaving ? "emptiedStepsSave" : "emptiedStepsMove", {
            names: quoted(hint.names),
            number,
          }),
        );
      case TARGET_HINT.lostAsks:
        // Only saving asks it: moving an older one onto the newest does not look into its steps
        return warn(
          say("lostAsksSave", { names: quoted(hint.names), ids: quoted(hint.ids), number }),
        );
      case TARGET_HINT.running:
        return warn(say(isSaving ? "runningSave" : "runningMove"));
      case TARGET_HINT.unknownKind: {
        // From the list of the HA version it was read from: never refused (Fund 93)
        const params = { names: quoted(hint.names), version: HA_SELECTOR_KINDS_FROM };
        return warn(t("blueprints.versions.target.unknownKind", params, hint.names.length));
      }
      case HA_HINT.still:
        return warn(say(hint.isUnfinished ? "stillUnfinished" : "stillRefused", { from }));
      case HA_HINT.stillMissing:
        return warn(say("stillAfterMissing", { names: quoted(hint.names) }));
      case HA_HINT.stillRefused: {
        const why = whyOf(hint.why);
        if (why !== null) return warn(say("stillAfterWhy", { why }));
        return warn(say("stillAfterRefused", { number, reason: hint.reason }));
      }
      case HA_HINT.refused: {
        const why = whyOf(hint.why);
        if (why !== null) return warn(say("refusedWhy", { from, why }));
        return warn(say("refused", { from, number, reason: hint.reason }));
      }
      default:
        return { kind, tone: "ok", text: say("fits") };
    }
  };
}
