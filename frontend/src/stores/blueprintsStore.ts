import { defineStore } from "pinia";
import { computed, ref } from "vue";

import {
  fetchBlueprint,
  fetchBlueprints,
  type BlueprintListRow,
  type BlueprintRef,
  type BlueprintView,
} from "@/services/blueprintsService";
import { blueprintKey, foldCopies, isUnusable } from "@/utils/blueprints/blueprintList";

import { useDetailCacheStore } from "./detailCacheStore";
import { createFreshLoad } from "./freshLoad";

/** Where "Aus Blueprint: …" was clicked, for "← <name>" on the blueprint (scene A1). */
export type BlueprintReturn = { entityId: string; name: string; category: string };

/** A blueprint read through HA, or why it could not be read. */
export type BlueprintRead =
  | { status: "loading" }
  | { status: "ok"; view: BlueprintView }
  | { status: "error"; error: unknown };

/**
 * The blueprints of the navigation node "Blueprints" (0.17 scene A1): the list with who uses each,
 * the open one, and each one read as a recipe once it was opened (A2).
 */
export const useBlueprintsStore = defineStore("blueprints", () => {
  /** As HA lists them, frozen copies included. */
  const allRows = ref<BlueprintListRow[]>([]);
  /** The list as it shows: frozen copies under their blueprint (`foldCopies`). */
  const rows = computed(() => foldCopies(allRows.value));
  const hasLoaded = ref(false);
  const loadError = ref<unknown>(null);
  /** The open blueprint; null until one is picked (then the first usable one shows). */
  const pickedKey = ref<string | null>(null);
  const reads = ref<Record<string, BlueprintRead>>({});
  /** The entry "Aus Blueprint: …" was clicked in; cleared by any other way of opening. */
  const returnTo = ref<BlueprintReturn | null>(null);

  const byKey = computed(() => new Map(rows.value.map((row) => [blueprintKey(row), row])));

  /** The open row: the picked one, else the first one HA can load. */
  const selected = computed<BlueprintListRow | null>(() => {
    const picked = pickedKey.value ? byKey.value.get(pickedKey.value) : undefined;
    return picked ?? rows.value.find((row) => !isUnusable(row)) ?? rows.value[0] ?? null;
  });

  /**
   * The file an entity was made from, by entity ID: for one on an older version its frozen copy,
   * whose `version` names the blueprint (`mainPath`).
   */
  const byUser = computed(() => {
    const map = new Map<string, BlueprintListRow>();
    for (const row of allRows.value) for (const user of row.users) map.set(user, row);
    return map;
  });

  const reading = createFreshLoad({
    read: async () => {
      allRows.value = await fetchBlueprints();
      loadError.value = null;
      hasLoaded.value = true;
    },
    onError: (error) => (loadError.value = error),
  });
  const { loadIfOwed, isLoading } = reading;

  /**
   * `isChanged`: HomeAce changed the file of a blueprint, or moved entries onto another one. HA
   * tells nothing about files, so whatever the details remember of entries may be old.
   */
  function load({ isChanged = false } = {}): Promise<void> {
    if (isChanged) useDetailCacheStore().markStale();
    return reading.load();
  }

  /** Opens a blueprint the normal way (the list): a way back from an entry ends. */
  function pick(target: BlueprintRef): void {
    returnTo.value = null;
    pickedKey.value = blueprintKey(target);
    void read(target);
  }

  /** "Aus Blueprint: …" in an entry: opens the blueprint, "← <entry>" leads back. */
  function jump({ target, from }: { target: BlueprintRef; from: BlueprintReturn }): void {
    pick(target);
    returnTo.value = from;
  }

  /** Reads running right now, so a second caller waits for the same answer. */
  const pending = new Map<string, Promise<void>>();

  /**
   * Reads the blueprint as a recipe once; `force` reads it again, and the page keeps what it shows
   * until the answer (it is being worked on after saving). While a read runs, a caller
   * waits for it, so `readOf` afterwards holds its answer (a blueprint dropped onto a folder).
   */
  async function read(target: BlueprintRef, { force = false } = {}): Promise<void> {
    const key = blueprintKey(target);
    const running = pending.get(key);
    if (!force && running) return running;
    const known = reads.value[key];
    if (!force && known && known.status !== "error") return;

    if (known?.status !== "ok") reads.value = { ...reads.value, [key]: { status: "loading" } };
    const reading = fetchBlueprint(target)
      .then((view) => {
        reads.value = { ...reads.value, [key]: { status: "ok", view } };
      })
      .catch((error: unknown) => {
        reads.value = { ...reads.value, [key]: { status: "error", error } };
      })
      .finally(() => {
        if (pending.get(key) === reading) pending.delete(key);
      });
    pending.set(key, reading);
    return reading;
  }

  function readOf(target: BlueprintRef | null): BlueprintRead | null {
    return target ? (reads.value[blueprintKey(target)] ?? null) : null;
  }

  /** A deleted blueprint: its read goes, and when it was open the first usable one shows. */
  function forget(target: BlueprintRef): void {
    const key = blueprintKey(target);
    const { [key]: _gone, ...rest } = reads.value;
    reads.value = rest;
    if (pickedKey.value === key) {
      pickedKey.value = null;
      returnTo.value = null;
    }
  }

  return {
    rows,
    allRows,
    isLoading,
    hasLoaded,
    loadError,
    selected,
    byUser,
    returnTo,
    load,
    loadIfOwed,
    pick,
    jump,
    read,
    readOf,
    forget,
  };
});
