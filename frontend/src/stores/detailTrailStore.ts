import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";

import type { DetailTab } from "@/constants/entries";
import { NEW_GROUP_ID } from "@/constants/groupHelpers";
import { useEntriesStore } from "@/stores/entriesStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useLookupsStore } from "@/stores/lookupsStore";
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
 * A place deleted or renamed in the meantime is skipped: "←" never leads into an empty detail.
 */
export const useDetailTrailStore = defineStore("detailTrail", () => {
  const studio = useStudioStore();
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();
  const groupDrafts = useGroupDraftsStore();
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

  /** Every entry and entity HA has now; empty until they have loaded. */
  const knownIds = computed(
    () =>
      new Set(
        [...entriesStore.entries, ...lookups.entities, ...lookups.disabledEntities].map(
          (item) => item.entityId,
        ),
      ),
  );
  /** Whether a step still leads somewhere; before anything has loaded, every step does. */
  function isThere(entityId: string): boolean {
    if (entityId === NEW_GROUP_ID) return groupDrafts.newGroup !== null;
    return knownIds.value.size === 0 || knownIds.value.has(entityId);
  }
  /** The steps that still lead somewhere: one deleted or renamed meanwhile drops out. */
  const reachable = computed(() => steps.value.filter((step) => isThere(step.entityId)));

  /** The name for "← …"; null without a trail. */
  const lastStep = (): TrailStep | undefined => reachable.value[reachable.value.length - 1];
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

    steps.value = reachable.value.slice(0, -1);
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
