import { defineStore } from "pinia";
import { computed, ref, shallowRef } from "vue";

import { useLoadAgain } from "@/composables/studio/useLoadAgain";
import { DETAIL_KIND } from "@/constants/detailCache";
import { ApiError, isPassing } from "@/services/api";
import { fetchEntityProperties } from "@/services/entitiesService";
import type { EntityProperties } from "@/types/entity";
import type { EntityIdMove } from "@/utils/drafts";
import { isSameThing } from "@/utils/entries/listChanges";

import { createFreshLoadOf } from "./freshLoadOf";
import { createRemembered } from "./remembered";

const isGone = (error: unknown): boolean =>
  error instanceof ApiError && error.messageId === "ENTITY_NOT_FOUND";

/**
 * The properties of the open plain entity (GET /api/entities/:id/properties). Answers for an entity
 * that is no longer open are dropped, so a slow answer never shows in another entity's details.
 */
export const useEntityDetailStore = defineStore("entityDetail", () => {
  const current = ref<EntityProperties | null>(null);
  const loadError = shallowRef<unknown>(null);
  const hasError = computed(() => loadError.value !== null);
  /** The open entity HA answered as gone (removed, or renamed outside HomeAce); `useGoneEntries`. */
  const goneId = ref<string | null>(null);
  /** …and another entity has its ID: whether it is gone or only renamed, the entity list tells. */
  const isTaken = ref(false);
  /** Counts the saves: an answer asked for before the last one is older than what it answered. */
  let saves = 0;
  const remembered = createRemembered<EntityProperties>({
    kind: DETAIL_KIND.properties,
    load: (entityId) => load(entityId, { isQuiet: true }),
  });

  const reading = createFreshLoadOf({
    read: async (entityId) => {
      const shown = current.value;
      const savesBefore = saves;
      const request = remembered.ask(entityId);
      const properties = await fetchEntityProperties(entityId);
      return () => {
        loadError.value = null;
        // Older than the save, but maybe with something else that is new: asked once more
        if (saves !== savesBefore) return void reading.refresh();
        // Handed on in HA: the details stay with theirs, and so does what is typed in them
        isTaken.value = shown !== null && !isSameThing(properties, shown);
        goneId.value = isTaken.value ? entityId : null;
        if (isTaken.value) return remembered.forget({ entityId });
        const ref = { entityId, registryId: properties.registryId ?? request.ref.registryId };
        current.value = remembered.keep({ ...request, ref }, properties);
      };
    },
    onError: (error) => {
      const after = remembered.fail(reading.wanted(), error);
      if (after === "dropped") current.value = null;
      loadError.value = after === "kept" ? null : error;
      // Gone meanwhile (renamed or removed; the lists catch up a moment later): no error worth logging
      if (isGone(error)) goneId.value = reading.wanted();
      else console.error("Loading the entity's properties failed", error);
    },
  });
  const { isLoading } = reading;

  /** `isQuiet`: another try after a failure; the details keep saying so until the answer is here. */
  function load(entityId: string | null, { isQuiet = false } = {}): Promise<void> {
    if (current.value?.entityId !== entityId) current.value = remembered.open(entityId);
    if (!isQuiet) loadError.value = null;
    if (entityId) forgetGone();
    return reading.load(entityId);
  }

  function forgetGone(): void {
    goneId.value = null;
    isTaken.value = false;
  }

  /** Reads the open entity again (live updates, after a change elsewhere). */
  function refresh(): Promise<void> {
    return reading.wanted() ? load(reading.wanted()) : Promise.resolve();
  }

  // HA was starting: its answer comes by itself as soon as there is one
  const tryAgain = useLoadAgain({
    isFailed: () => isPassing(loadError.value),
    load: () => load(reading.wanted(), { isQuiet: true }),
  });

  /** The minute: only what failed is asked for once more, whether something from before is shown or not. */
  function loadIfFailed(): void {
    tryAgain();
    remembered.askAgain();
  }

  /** A save answered with the entity as HA now has it. */
  function apply(properties: EntityProperties): void {
    if (properties.entityId !== reading.wanted()) return;
    saves += 1;
    current.value = properties;
    remembered.put(properties.entityId, properties);
  }

  /**
   * The star or the note, HomeAce's own data: nothing of HA is new by that. While HA has not
   * answered about a state from before, that one still counts as from before.
   */
  function applyOwn({
    entityId,
    ...own
  }: { entityId: string } & Partial<Pick<EntityProperties, "isFavorite" | "note">>): void {
    if (current.value?.entityId !== entityId) return;
    if (!remembered.isWaiting()) return apply({ ...current.value, ...own });
    saves += 1;
    current.value = { ...current.value, ...own };
  }

  /** With HA's own ID of the open entity: so a save says whom it means (services/registryIds.ts). */
  const idsOf = (entityId: string): { entityId: string; registryId?: string } =>
    current.value?.entityId === entityId
      ? { entityId, registryId: current.value.registryId }
      : { entityId };

  /**
   * New entity IDs in HA: the open entity is shown under its own, so its details stay on the page
   * with what was typed in them, until HA's answer for the new ID is here.
   */
  function follow(moves: readonly EntityIdMove[]): void {
    const wanted = reading.wanted();
    const to = moves.find(({ from }) => from === wanted)?.to;
    if (!to) return;
    if (current.value?.entityId === wanted) current.value = { ...current.value, entityId: to };
    reading.follow(to);
    // Said about the old ID, and the list has just told what became of it
    forgetGone();
  }

  /**
   * The details of this entity were left: nothing is open any more, so live updates stop reading it.
   * Another entity opened meanwhile stays.
   */
  function close(entityId: string): void {
    if (reading.wanted() !== entityId) return;
    reading.follow(null);
    current.value = remembered.open(null);
    loadError.value = null;
    goneId.value = null;
  }

  return {
    current,
    isLoading,
    hasError,
    goneId,
    isTaken,
    load,
    loadIfFailed,
    refresh,
    apply,
    applyOwn,
    idsOf,
    follow,
    close,
  };
});
