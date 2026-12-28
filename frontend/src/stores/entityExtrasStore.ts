import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { fetchEntityExtras, updateEntityExtras } from "@/services/entitiesService";
import type { ThingRef } from "@/utils/entries/listChanges";

/**
 * Favorites and notes of plain entities, kept in HomeAce Studio (not in HA). The list shows the
 * star, "Favoriten" shows them in a section of their own.
 */
export const useEntityExtrasStore = defineStore("entityExtras", () => {
  const favorites = ref<ReadonlySet<string>>(new Set());
  const notes = ref<Readonly<Record<string, string>>>({});
  const favoriteCount = computed(() => favorites.value.size);

  async function load(): Promise<void> {
    try {
      const extras = await fetchEntityExtras();
      favorites.value = new Set(extras.favorites);
      notes.value = extras.notes;
    } catch (error) {
      // Without them the list just shows no stars; the details read their own.
      console.error("Loading favorites and notes of entities failed", error);
    }
  }

  function isFavorite(entityId: string): boolean {
    return favorites.value.has(entityId);
  }

  /** @throws ApiError when HomeAce could not save it; nothing changes then. */
  async function setFavorite({
    entityId,
    registryId,
    isFavorite: favorite,
  }: ThingRef & { isFavorite: boolean }): Promise<void> {
    await updateEntityExtras({ entityId, registryId, extras: { isFavorite: favorite } });
    const next = new Set(favorites.value);
    if (favorite) next.add(entityId);
    else next.delete(entityId);
    favorites.value = next;
  }

  /** A blank note removes it. @throws ApiError when HomeAce could not save it. */
  async function saveNote({
    entityId,
    registryId,
    note,
  }: ThingRef & { note: string }): Promise<void> {
    const text = note.trim();
    await updateEntityExtras({ entityId, registryId, extras: { note: text || null } });
    const next = { ...notes.value };
    if (text) next[entityId] = text;
    else delete next[entityId];
    notes.value = next;
  }

  return { favorites, notes, favoriteCount, load, isFavorite, setFavorite, saveNote };
});
