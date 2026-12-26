import { defineStore } from "pinia";
import { ref } from "vue";

import { fetchOwnAsks } from "@/services/ownAsksService";
import type { BlueprintRef } from "@/services/blueprintsService";
import type { FlowAsks } from "@/types/ownPlan";
import { blueprintKey } from "@/utils/blueprints/blueprintList";

/**
 * Which automations of an own blueprint ask for which trigger IDs in their places (0.17.3, Session
 * 140), per main file. Asked again each time the editor opens it or comes back to the tab, so the
 * values of the automations are never older than that. Null while unknown (first asked, or failed):
 * then the editor says the general sentence instead
 * (named rather than passed over).
 */
export const useOwnAsksStore = defineStore("ownAsks", () => {
  const byFile = ref<Record<string, FlowAsks[] | null>>({});
  /** The newest question per file wins. */
  const asked = new Map<string, number>();

  async function load(target: BlueprintRef): Promise<void> {
    const key = blueprintKey(target);
    const turn = (asked.get(key) ?? 0) + 1;
    asked.set(key, turn);
    let found: FlowAsks[] | null = null;
    try {
      found = await fetchOwnAsks(target);
    } catch {
      found = null;
    }
    if (asked.get(key) === turn) byFile.value = { ...byFile.value, [key]: found };
  }

  const of = (target: BlueprintRef): FlowAsks[] | null =>
    byFile.value[blueprintKey(target)] ?? null;

  return { byFile, load, of };
});
