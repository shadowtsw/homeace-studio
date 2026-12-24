import { i18n } from "@/i18n";
import { ApiError } from "@/services/api";
import { useEntriesStore } from "@/stores/entriesStore";
import { useMessagesStore } from "@/stores/messagesStore";
import type { BulkEntityResult } from "@/types/entity";
import type { FlowSetUp } from "@/types/entry";
import { listedNames } from "@/utils/entries/listedNames";

const SCRIPT_PREFIX = "script.";
const PENDING: FlowSetUp = "pending";
const DONE_ALL: FlowSetUp = "doneAll";

export type Toast = { text: string; tone?: "error" };

/**
 * The toast after enabling an automation or script (0.17.3, Fund 112): Home Assistant sets it up
 * only when it reloads, so HomeAce asks for that and the toast says so. `pending`: it is enabled,
 * but Home Assistant has not loaded it, and the toast says what to do. `doneAll`: Home Assistant
 * refused to reload the one automation, all were reloaded, and the toast says that too.
 */
export function enabledFlowToast({
  entityId,
  flowSetUp,
}: {
  entityId: string;
  flowSetUp: FlowSetUp;
}): Toast {
  const kind = entityId.startsWith(SCRIPT_PREFIX) ? "script" : "automation";

  if (flowSetUp === PENDING) {
    return { text: i18n.global.t(`toast.enabledFlowPending.${kind}`), tone: "error" };
  }

  return {
    text: i18n.global.t(
      flowSetUp === DONE_ALL ? "toast.enabledFlow.automationAll" : `toast.enabledFlow.${kind}`,
    ),
  };
}

/**
 * The toast after the same change for several entities: how many worked and why the first other
 * one did not; with automations or scripts enabled among them, that Home Assistant reloaded, or
 * which of them it has not loaded, by name (0.17.3, Fund 5 of the counter-review).
 */
export function bulkToast(results: BulkEntityResult[]): Toast {
  const { t } = i18n.global;
  const failed = results.filter((result) => !result.isOk);
  const total = results.length;
  const setUps = results.flatMap((result) => result.flowSetUp ?? []);
  const pending = results.filter((result) => result.flowSetUp === PENDING);
  const isPending = pending.length > 0;
  const { entries } = useEntriesStore();
  const nameOf = (entityId: string): string =>
    entries.find((entry) => entry.entityId === entityId)?.name ?? entityId;
  const names = listedNames({
    names: pending.map((result) => nameOf(result.entityId)),
    moreKey: "toast.enabledFlowsMore",
  });
  const loaded = setUps.length > pending.length ? t("toast.enabledFlows") : "";
  const reloaded = isPending ? t("toast.enabledFlowsPending", { names }) : loaded;
  const all = setUps.includes(DONE_ALL) ? t("toast.enabledFlowsAll") : "";
  const text = (parts: string[]) => [...parts, reloaded, all].filter(Boolean).join(" ");

  if (failed.length === 0) {
    return {
      text: text([t("entity.toast.bulkDone", { count: total }, total)]),
      ...(isPending ? { tone: "error" as const } : {}),
    };
  }

  const first = failed[0];
  const reason = first?.message
    ? useMessagesStore().textFor({
        error: new ApiError(first.message, 400, { params: first.params }),
        fallback: "",
      })
    : "";
  const done = total - failed.length;

  return { text: text([t("entity.toast.bulkPartly", { done, total }), reason]), tone: "error" };
}
