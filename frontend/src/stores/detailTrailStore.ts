import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";

import type { DetailTab } from "@/constants/entries";
import { useStudioStore } from "@/stores/studioStore";

/** Where a jump by link started: the detail, its name for "← …" and the tab it was on. */
export type TrailStep = {
  entityId: string;
  name: string;
  /** The tab to come back to; null where the detail has none (a new group's draft). */
  tab: DetailTab | null;
};

/**
 * The way back after jumping by link from one detail into another (owner, 05.12.: "gemäß
 * konsistenz fehlt mir oft der zurück-button"): from "Abhängigkeiten", from a group's members.
 * The detail then shows "← <where it came from>" at the top left, like an entry opened from the
 * check-up. Several jumps go back one by one. The trail ends as soon as something is opened the
 * normal way (list, navigation, search …): every other change of the open entry clears it.
 */
export const useDetailTrailStore = defineStore("detailTrail", () => {
  const studio = useStudioStore();
  const steps = ref<TrailStep[]>([]);
  /** The entry a jump or "back" is opening right now; any other change of the selection ends the trail. */
  let expected: string | null = null;
  /** The tab "back" returns to, taken once by the detail that opens. */
  const returnTab = ref<{ entityId: string; tab: DetailTab } | null>(null);

  watch(
    () => studio.selectedEntityId,
    (entityId) => {
      if (entityId !== expected) steps.value = [];
      expected = null;
    },
    { flush: "sync" },
  );

  /** The name for "← …"; null without a trail. */
  const lastStep = (): TrailStep | undefined => steps.value[steps.value.length - 1];
  const backLabel = computed(() => lastStep()?.name ?? null);

  function open(entityId: string): void {
    expected = entityId;
    studio.selectEntry(entityId);
  }

  /** A link to another detail: remember where it started, then open it. */
  function jump({ from, to }: { from: TrailStep; to: string }): void {
    if (to === from.entityId) return;
    steps.value = [...steps.value, from];
    open(to);
  }

  /** "← …": the last place, on the tab it was on. False without a trail. */
  function back(): boolean {
    const step = lastStep();
    if (!step) return false;

    steps.value = steps.value.slice(0, -1);
    returnTab.value = step.tab ? { entityId: step.entityId, tab: step.tab } : null;
    open(step.entityId);
    return true;
  }

  /** The tab to open this detail on, once, when "back" led here; null otherwise. */
  function takeReturnTab(entityId: string): DetailTab | null {
    const kept = returnTab.value;
    if (kept?.entityId !== entityId) return null;

    returnTab.value = null;
    return kept.tab;
  }

  return { steps, backLabel, jump, back, takeReturnTab };
});
