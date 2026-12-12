import { defineStore } from "pinia";
import { ref } from "vue";

import { ApiError } from "@/services/api";
import { fetchEntityProperties } from "@/services/entitiesService";
import type { EntityProperties } from "@/types/entity";

const isGone = (error: unknown): boolean =>
  error instanceof ApiError && error.messageId === "ENTITY_NOT_FOUND";

/**
 * The properties of the open plain entity (GET /api/entities/:id/properties). Answers for an entity
 * that is no longer open are dropped, so a slow answer never shows in another entity's details.
 */
export const useEntityDetailStore = defineStore("entityDetail", () => {
  const current = ref<EntityProperties | null>(null);
  const isLoading = ref(false);
  const hasError = ref(false);
  /** The open entity HA answered as gone (removed, or renamed outside HomeAce); `useGoneEntries`. */
  const goneId = ref<string | null>(null);
  /** The entity whose properties are wanted now; null while no entity is open. */
  let wanted: string | null = null;

  async function load(entityId: string | null): Promise<void> {
    wanted = entityId;
    if (!entityId) {
      current.value = null;
      hasError.value = false;
      return;
    }

    if (current.value?.entityId !== entityId) current.value = null;
    isLoading.value = true;
    hasError.value = false;
    goneId.value = null;

    try {
      const properties = await fetchEntityProperties(entityId);
      if (wanted === entityId) current.value = properties;
    } catch (error) {
      // Gone meanwhile (renamed or removed; the lists catch up a moment later): no error worth logging
      if (!isGone(error)) console.error("Loading the entity's properties failed", error);
      if (wanted === entityId) hasError.value = true;
      if (wanted === entityId && isGone(error)) goneId.value = entityId;
    } finally {
      if (wanted === entityId) isLoading.value = false;
    }
  }

  /** Reads the open entity again (live updates, after a change elsewhere). */
  function refresh(): Promise<void> {
    return wanted ? load(wanted) : Promise.resolve();
  }

  /** A save answered with the entity as HA now has it. */
  function apply(properties: EntityProperties): void {
    if (properties.entityId === wanted) current.value = properties;
  }

  /** After a new entity ID the open entity is the renamed one. */
  function follow(entityId: string): void {
    wanted = entityId;
  }

  /**
   * The details of this entity were left: nothing is open any more, so live updates stop reading it.
   * Another entity opened meanwhile stays.
   */
  function close(entityId: string): void {
    if (wanted !== entityId) return;
    wanted = null;
    current.value = null;
    isLoading.value = false;
    hasError.value = false;
    goneId.value = null;
  }

  return { current, isLoading, hasError, goneId, load, refresh, apply, follow, close };
});
