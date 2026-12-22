import { computed, ref, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useAlignNames, type AlignProgress } from "@/composables/actions/useAlignNames";
import { FLOW_KINDS } from "@/constants/entries";
import type { CheckupFinding } from "@/services/checkupService";
import type { AlignItem, AlignOutcome } from "@/services/entriesService";
import { useMessagesStore } from "@/stores/messagesStore";
import { useToastStore } from "@/stores/toastStore";

import { useRunningRows } from "./useRunningRows";

/** Why a row is still on the card after a run; `unanswered`: its answer was lost on the way. */
type RowOutcome = Exclude<AlignOutcome, "written" | "same"> | "unanswered";

export type CheckupNames = {
  progress: Ref<AlignProgress | null>;
  /** After a run that did not align everything: what was aligned and what not. */
  notice: Ref<string | null>;
  isRunning: ComputedRef<boolean>;
  isBusy: (entityId: string) => boolean;
  /** Why the row is still there after the last run; null before one. */
  outcomeText: (entityId: string) => string | null;
  /** "Läuft gerade: Angleichen bricht den Durchlauf ab" while the row's flow runs (question 6). */
  runningText: (entityId: string) => string | null;
  align: (findings: readonly CheckupFinding[]) => Promise<void>;
};

const isDone = (result: AlignOutcome | undefined): boolean =>
  result === "written" || result === "same";

/**
 * The card "Name in der Datei weicht ab" (0.17.3, question 4b): "Angleichen" per row and "Alle
 * angleichen". The rows are the preview: exactly what they show is sent, with the names they show,
 * and the server writes nothing that changed since. Afterwards the card says what was aligned and
 * what not, and each row left says why (pattern "Waiting while something moves"). `rows` are the
 * card's findings; their automations and scripts are asked whether they run.
 */
export function useCheckupNames(rows: () => readonly CheckupFinding[]): CheckupNames {
  const { t } = useI18n();
  const toasts = useToastStore();
  const messages = useMessagesStore();
  const aligner = useAlignNames();
  const outcomes = ref(new Map<string, RowOutcome>());
  const sending = ref(new Set<string>());
  const notice = ref<string | null>(null);
  const running = useRunningRows(() =>
    rows().flatMap((row) => (FLOW_KINDS.includes(row.entryKind) ? [row.entityId] : [])),
  );

  function report({ items, done, error }: { items: AlignItem[]; done: number; error: unknown }) {
    const rest = items.length - done;
    if (error) {
      notice.value = t("checkup.names.lost", { count: done });
      const fallback = t("errors.actionFailed");
      toasts.show({ text: messages.textFor({ error, fallback }), tone: "error" });
    } else if (rest > 0) {
      notice.value = t("checkup.names.summary", { done, rest });
      toasts.show({ text: notice.value, tone: "info" });
    } else {
      notice.value = null;
      const [only] = items;
      const text =
        items.length === 1 && only
          ? t("toast.nameAligned", { name: only.name })
          : t("toast.namesAligned", { count: done }, done);
      toasts.show({ text });
    }
  }

  async function align(findings: readonly CheckupFinding[]): Promise<void> {
    const items = findings.flatMap(({ entityId, name, fileName }) =>
      fileName === undefined ? [] : [{ entityId, name, alias: fileName }],
    );
    if (items.length === 0 || aligner.progress.value) return;
    sending.value = new Set(items.map((item) => item.entityId));
    try {
      const { results, error } = await aligner.align(items);
      const answered = new Map(results.map((row) => [row.entityId, row.result]));
      const next = new Map(outcomes.value);
      for (const { entityId } of items) {
        const result = answered.get(entityId);
        if (isDone(result)) next.delete(entityId);
        else next.set(entityId, (result ?? "unanswered") as RowOutcome);
      }
      outcomes.value = next;
      const done = items.filter(({ entityId }) => isDone(answered.get(entityId))).length;
      report({ items, done, error });
    } finally {
      sending.value = new Set();
    }
  }

  return {
    progress: aligner.progress,
    notice,
    isRunning: computed(() => sending.value.size > 0),
    isBusy: (entityId) => sending.value.has(entityId),
    outcomeText: (entityId) => {
      const outcome = outcomes.value.get(entityId);
      return outcome ? t(`checkup.names.outcome.${outcome}`) : null;
    },
    runningText: (entityId) => (running.value.has(entityId) ? t("detail.nameRunningAlign") : null),
    align,
  };
}
