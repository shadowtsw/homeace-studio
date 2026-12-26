import type { Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useToastStore } from "@/stores/toastStore";
import type { DisplayFlow } from "@/types/editor";
import { flowSignature } from "@/utils/flow/flowSignature";

/**
 * Fund 69: a popover of the flow writes to a place (a path), not to a block. When HA changes the
 * flow while it is open (someone works on the same automation in HA, the editor shows it quietly),
 * a block put in front would move another one to that place. So a pick or "Übernehmen" first asks
 * whether the blocks are still the ones the popover opened on, and refuses with a sentence
 * otherwise: better nothing than the wrong block (like 0.17.1 keeps what was changed while saving,
 * Fund 57). `flowFromHa` is left out where only the page changes the flow (an own blueprint's draft).
 */
export function useChangedInHa(flowFromHa: Ref<DisplayFlow | null> | undefined) {
  const { t } = useI18n();
  /** The blocks when the popover opened; null: nothing to compare. */
  let openedOn: string | null = null;

  function remember(): void {
    openedOn = flowFromHa?.value ? flowSignature(flowFromHa.value) : null;
  }

  /** Whether the flow changed since the popover opened; then it says so and nothing is written. */
  function refuses(): boolean {
    const now = flowFromHa?.value;
    if (openedOn === null || !now || flowSignature(now) === openedOn) return false;
    // The store only when needed: a popover without `flowFromHa` never asks for it
    useToastStore().show({ text: t("flow.edit.changedInHa"), tone: "error" });
    return true;
  }

  return { remember, refuses };
}
