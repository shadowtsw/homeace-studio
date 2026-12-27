import { defineStore } from "pinia";
import { computed } from "vue";

import { CATEGORY_FILTER } from "@/constants/entries";
import { NEW_GROUP_ID } from "@/constants/groupHelpers";
import { useBlueprintsStore } from "@/stores/blueprintsStore";
import { useDetailTabsStore } from "@/stores/detailTabsStore";
import { useEntriesStore } from "@/stores/entriesStore";
import { useGroupDraftsStore } from "@/stores/groupDraftsStore";
import { useLookupsStore } from "@/stores/lookupsStore";
import { useStudioStore } from "@/stores/studioStore";
import { blueprintKey } from "@/utils/blueprints/blueprintList";
import { isEntryStep, type AnyStep, type TrailStep } from "@/utils/detailTabs/trail";

/**
 * The way back after jumping by link from one detail into another (owner, 05.12.: "gemäß
 * konsistenz fehlt mir oft der zurück-button"): from "Abhängigkeiten", from a group's members.
 * The detail then shows "← <where it came from>" at the top left, like an entry opened from the
 * check-up. Several jumps go back one by one. The trail ends as soon as something is opened the
 * normal way (list, navigation, search …) in its place. Each open tab has its own trail
 * (detailTabsStore keeps them), which also holds the card or the blueprint its entry came from.
 * A place deleted or renamed in the meantime is skipped: "←" never leads into an empty detail.
 */
export const useDetailTrailStore = defineStore("detailTrail", () => {
  const studio = useStudioStore();
  const entriesStore = useEntriesStore();
  const lookups = useLookupsStore();
  const groupDrafts = useGroupDraftsStore();
  const blueprints = useBlueprintsStore();
  const detailTabs = useDetailTabsStore();

  /** The way back from the open entry; none while a page stands in front of the tabs. */
  const steps = computed((): readonly AnyStep[] =>
    detailTabs.current.entityId === studio.selectedEntityId ? detailTabs.current.trail : [],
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
  function isEntryThere(entityId: string): boolean {
    if (entityId === NEW_GROUP_ID) return groupDrafts.newGroup !== null;
    return knownIds.value.size === 0 || knownIds.value.has(entityId);
  }
  /** A card and a blueprint are places to go back to as long as the navigation stands on them. */
  function isThere(step: AnyStep): boolean {
    if (isEntryStep(step)) return isEntryThere(step.entityId);
    if ("card" in step) return studio.category === CATEGORY_FILTER.checkup;

    const key = blueprintKey(step.blueprint);
    const isKnown = blueprints.rows.some((row) => blueprintKey(row) === key);
    return studio.category === CATEGORY_FILTER.blueprints && isKnown;
  }
  /** The steps that still lead somewhere: one deleted or renamed meanwhile drops out. */
  const reachable = computed(() => steps.value.filter(isThere));
  const lastStep = computed(() => reachable.value[reachable.value.length - 1] ?? null);

  /** The card "← …" leads to; null for any other place. */
  const backCard = computed(() =>
    lastStep.value && "card" in lastStep.value ? lastStep.value.card : null,
  );
  /** The name for "← …"; null without a trail, and for a card, which has its title. */
  const backLabel = computed(() =>
    lastStep.value && "name" in lastStep.value ? lastStep.value.name : null,
  );

  /** A link to another detail: remember where it started, then open it. */
  function jump({ from, to }: { from: TrailStep; to: string }): void {
    if (to === from.entityId) return;
    detailTabs.jump({ from, to });
  }

  /** "← …": the last place, on the tab it was on. False without a trail. */
  function back(): boolean {
    const step = lastStep.value;
    if (!step) return false;

    detailTabs.goBack({ step, left: reachable.value.slice(0, -1) });
    return true;
  }

  return { steps, backLabel, backCard, jump, back };
});
