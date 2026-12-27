import { ref } from "vue";

import { useBlockedReason } from "@/composables/forms/useBlockedReason";

import { useLabelLimit } from "./useLabelLimit";

/**
 * The clicks of the label picker at the label limit (useLabelLimit, useBlockedReason): a row that
 * would add a label (or "anlegen") is dimmed with the reason as tooltip, and a click on it shows the
 * reason instead of adding. A ticked row takes its label away, which always works.
 *
 * Without `addBlockedBy` the ticked labels are those of one entry (the forms, a new flow): adding is
 * blocked at 50 of them, or for a form at as many as the entry has in HA (`labelCountInHa`). The
 * bulk pickers say per label whether one of their entries is full.
 */
export function useLabelPick(props: {
  checkedIds: readonly string[];
  /** How many labels the one entry has in HA (its form): up to that many may stay ticked. */
  labelCountInHa?: number;
  /** Why a label (null: a new one) cannot be added; default: the limit of one entry. */
  addBlockedBy?: (labelId: string | null) => string | null;
}) {
  const limit = useLabelLimit();

  /** Why a click on this row (null: "anlegen") cannot add its label, or null. */
  function reasonFor(labelId: string | null): string | null {
    if (labelId !== null && props.checkedIds.includes(labelId)) return null;
    return props.addBlockedBy
      ? props.addBlockedBy(labelId)
      : limit.blockedFor(props.checkedIds, props.labelCountInHa);
  }

  // The row clicked last: its reason shows after a click while blocked and goes when the block ends
  const tried = ref<{ labelId: string | null } | null>(null);
  const blocked = useBlockedReason(() => (tried.value ? reasonFor(tried.value.labelId) : null));

  /** Bound to a row: dimmed like a blocked button (`btn--dimmed`, `aria-disabled`, tooltip). */
  function dim(labelId: string | null) {
    const reason = reasonFor(labelId);
    return {
      class: { "btn--dimmed": reason !== null },
      "aria-disabled": reason !== null || undefined,
      title: reason ?? undefined,
    };
  }

  /** Runs the click of this row (null: "anlegen"), or shows why it cannot add. */
  function run(labelId: string | null, action: () => unknown): void {
    tried.value = { labelId };
    blocked.run(action);
  }

  return { dim, run, shown: blocked.shown };
}
