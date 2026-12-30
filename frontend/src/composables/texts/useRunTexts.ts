import { useI18n } from "vue-i18n";

import { useStateText } from "@/composables/texts/useStateText";
import { WAIT_BRANCHES } from "@/core/flow/waitBranches";
import type { Run } from "@/services/tracesService";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useTracesStore } from "@/stores/tracesStore";
import type { DisplayFlow } from "@/types/editor";
import { flatTriggers } from "@/utils/flow/flatTriggers";
import type { RunFit } from "@/utils/runs/runFit";
import type { BlockRunState, BlockRunStatus } from "@/utils/runs/runStates";
import { clockTime, dayLabel, runDuration, runSeconds } from "@/utils/runs/runTime";

export const RUN_STATUS_ICON: Record<BlockRunStatus, string> = {
  fired: "mdi-check",
  notFired: "mdi-minus",
  passed: "mdi-check",
  failed: "mdi-cancel",
  done: "mdi-check",
  error: "mdi-close",
  running: "mdi-timer-sand",
  interrupted: "mdi-restart",
  notReached: "mdi-minus",
  notTaken: "mdi-minus",
  disabled: "mdi-minus",
};

/** Color of a status: ok, warn, err, run or none (CSS modifiers). */
export function runStatusTone(status: BlockRunStatus): string {
  if (status === "fired" || status === "passed" || status === "done") return "ok";
  if (status === "failed") return "warn";
  if (status === "error") return "err";
  if (status === "running") return "run";
  return "none";
}

const UNAVAILABLE_ERROR = /^Entity (\S+) is unavailable/;

/** A run, and the flow it belongs to (for the names of its triggers); null while it loads. */
type RunOfFlow = { run: Run; flow: DisplayFlow | null };

type RunTexts = {
  /** "Erfüllt: war „aus“", "15 min 00 s gewartet", "„Sonst“ genommen", … */
  noteOf: (state: BlockRunState) => string;
  /** HA's English error in plain words where we know it; the rest as HA wrote it. */
  errorText: (error: string) => string;
  /** That parts of the error shown were left out; null when all of it is there. */
  hiddenErrorNote: (options: HiddenError) => string | null;
  /** "Bewegungsmelder Terrasse: „Erkannt“", "Von Hand gestartet", or the trigger block. */
  startText: (options: RunOfFlow) => string;
  /** How long the run took, or that it still runs. */
  durationText: (run: Run) => string;
  /** The second line of a run in the list: its duration and how it started. */
  lineText: (options: RunOfFlow) => string;
  /** The day of a run ("Heute", "Gestern" or the date), as of `now`. */
  dayText: (options: { iso: string; now: Date }) => string;
  /** "Heute, 14:32": when the run started. */
  whenText: (run: Run) => string;
  /** Why the blocks show nothing of a run that does not fit the flow shown (`RunFit`). */
  fitText: (fit: Exclude<RunFit, "current">) => string;
};

type HiddenError = { error: string | null; isErrorHidden?: true };

/** Texts for runs and for what a block did in one, shared by the run history and the flow. */
export function useRunTexts(): RunTexts {
  const { t } = useI18n();
  const settings = useSettingsStore();
  const lookups = useLookupsStore();
  const stateText = useStateText();
  const traces = useTracesStore();

  function noteOf(state: BlockRunState): string {
    if (state.status === "done" && state.delaySeconds !== null) {
      return t("history.status.waited", {
        duration: runDuration({ seconds: state.delaySeconds, locale: settings.locale }),
      });
    }
    if (state.status === "done" && state.choice !== null) {
      if (typeof state.choice === "number") {
        return t("history.status.option", { number: state.choice + 1 });
      }
      if (WAIT_BRANCHES.some((key) => key === state.choice))
        return t(`flow.labels.${state.choice}`);
      return t(state.choice === "then" ? "history.status.branchThen" : "history.status.branchElse");
    }
    const isCondition = state.status === "passed" || state.status === "failed";
    if (isCondition && state.isValueHidden) return t(`history.status.${state.status}Hidden`);
    if ((state.status === "passed" || state.status === "failed") && state.value !== null) {
      const of = state.of ?? undefined;
      const value = stateText({ state: state.value, of });
      const wanted = state.wanted === null ? null : stateText({ state: state.wanted, of });

      if (state.status === "passed" && (wanted === null || wanted === value)) {
        return t("history.status.passedWas", { value });
      }
      const isSameWord = wanted === value && state.wanted !== state.value;
      if (state.status === "failed" && isSameWord) {
        // "war „Erkannt“, verlangt: Erkannt" helps nobody: the state HA compared beside its word
        const raws = { raw: state.value, wantedRaw: state.wanted ?? "" };
        const isText = wanted === state.wanted;
        return t(isText ? "stateWord.failedText" : "stateWord.failedRaw", {
          value,
          wanted,
          ...raws,
        });
      }
      return t(`history.status.${state.status}With`, { value, wanted: wanted ?? "" });
    }

    return t(`history.status.${state.status}`);
  }

  function errorText(error: string): string {
    const entityId = UNAVAILABLE_ERROR.exec(error)?.[1];
    if (entityId) {
      return t("history.errors.unavailable", { name: lookups.entityNames[entityId] ?? entityId });
    }
    return t("history.errors.other", { error });
  }

  function hiddenErrorNote({ error, isErrorHidden }: HiddenError): string | null {
    // In our own words for it nothing is left out
    if (!error || !isErrorHidden || UNAVAILABLE_ERROR.test(error)) return null;
    return t("history.errors.hidden");
  }

  function startText({ run, flow }: RunOfFlow): string {
    const start = run.start;

    if (start.by === "user") return t("history.start.user");
    if (start.by === "flow") return t("history.start.flow");
    if (start.entityId && start.to !== null) {
      return t("history.start.entity", {
        name: lookups.entityNames[start.entityId] ?? start.entityId,
        state: stateText({ state: start.to, of: { entityIds: [start.entityId] } }),
      });
    }

    if (start.entityId && start.isStateHidden) {
      return t("history.start.entityHidden", {
        name: lookups.entityNames[start.entityId] ?? start.entityId,
      });
    }

    // The trigger by its number only on the flow the run ran: in an older one the number may name
    // another trigger (0.17.3, old runs), in unsaved edits too
    const triggers = traces.fitOf(run) === "current" ? flatTriggers(flow?.triggers ?? []) : [];
    const trigger = start.triggerIndex !== null ? triggers[start.triggerIndex] : undefined;
    if (trigger) {
      return t("history.start.trigger", {
        text: [trigger.title, ...trigger.chips.map((chip) => chip.text)].join(" "),
      });
    }

    return t("history.start.unknown");
  }

  function durationText(run: Run): string {
    const seconds = runSeconds(run);
    return seconds === null
      ? t("history.runningSince")
      : t("history.took", { duration: runDuration({ seconds, locale: settings.locale }) });
  }

  function lineText({ run, flow }: RunOfFlow): string {
    const seconds = runSeconds(run);
    const duration =
      seconds === null
        ? t("history.runningShort")
        : runDuration({ seconds, locale: settings.locale });
    return `${duration} · ${startText({ run, flow })}`;
  }

  function dayText({ iso, now }: { iso: string; now: Date }): string {
    const texts = { today: t("history.today"), yesterday: t("history.yesterday") };

    return dayLabel({ iso, now, locale: settings.locale, texts });
  }

  function whenText(run: Run): string {
    const day = dayText({ iso: run.startedAt, now: new Date() });
    return `${day}, ${clockTime({ iso: run.startedAt, locale: settings.locale })}`;
  }

  function fitText(fit: Exclude<RunFit, "current">): string {
    return fit === "rereading" ? t("history.loading") : t(`history.configAtRun.${fit}`);
  }

  return {
    noteOf,
    errorText,
    hiddenErrorNote,
    startText,
    durationText,
    lineText,
    dayText,
    whenText,
    fitText,
  };
}
