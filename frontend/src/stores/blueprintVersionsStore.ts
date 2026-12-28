import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { Raw } from "@/core/blueprints/import/tree";
import { i18n } from "@/i18n";
import {
  deleteBlueprint,
  fetchBehind,
  fetchBlueprintValues,
  fetchOwnVersions,
  fetchRunning,
  moveToVersion,
  restoreCopy,
  type BlueprintRef,
  type OwnVersionsView,
} from "@/services/blueprintsService";
import { blueprintKey } from "@/utils/blueprints/blueprintList";
import type { FillingMove, MoveDialog, VersionsRead } from "@/types/blueprintVersions";
import { changesSince, targetRows, valuesFor } from "@/utils/blueprints/versionTargets";
import type { EntityIdMove } from "@/utils/drafts";

import { useBlueprintsStore } from "./blueprintsStore";
import { useCheckupStore } from "./checkupStore";
import { useEntriesStore } from "./entriesStore";
import { useMessagesStore } from "./messagesStore";
import { useSettingsStore } from "./settingsStore";
import { useToastStore } from "./toastStore";
import { createVersionRecipes } from "./versionRecipes";

/** What a version list is made of; another one means other recipes behind the numbers. */
const listOf = (view: OwnVersionsView): string =>
  view.versions.map((version) => `${version.number}@${version.at}`).join(",");

/**
 * Versions of own blueprints (0.17 package 6): the list per blueprint (tab "Versionen"), moving
 * automations onto the newest (from the blueprint, an automation's head and the check-up), and
 * removing a frozen copy nobody uses any more (only when asked, E3 d).
 */
export const useBlueprintVersionsStore = defineStore("blueprintVersions", () => {
  const blueprints = useBlueprintsStore();
  const toasts = useToastStore();
  const messages = useMessagesStore();
  const settings = useSettingsStore();
  const t = i18n.global.t;

  const reads = ref<Record<string, VersionsRead>>({});
  const move = ref<MoveDialog | null>(null);
  const filling = ref<FillingMove | null>(null);
  const isBusy = ref(false);
  const recipes = createVersionRecipes();

  function readOf(target: BlueprintRef | null): VersionsRead | null {
    return target ? (reads.value[blueprintKey(target)] ?? null) : null;
  }

  async function load(target: BlueprintRef): Promise<OwnVersionsView | null> {
    const key = blueprintKey(target);
    if (!reads.value[key]) reads.value = { ...reads.value, [key]: { status: "loading" } };
    try {
      const view = await fetchOwnVersions(target);
      keep(view);
      return view;
    } catch (error) {
      reads.value = { ...reads.value, [key]: { status: "error", error } };
      return null;
    }
  }

  /** After saving a version: the list the backend answered with. */
  function keep(view: OwnVersionsView): void {
    const key = blueprintKey(view);
    const before = reads.value[key];
    if (before?.status !== "ok" || listOf(before.view) !== listOf(view)) recipes.forget(view);
    reads.value = { ...reads.value, [key]: { status: "ok", view } };
  }

  /** Everything that shows versions reads again: the list, the open blueprint, the check-up. */
  async function refresh(target: BlueprintRef): Promise<void> {
    await Promise.all([blueprints.load({ isChanged: true }), load(target), useCheckupStore().load()]);
  }

  // ---- Moving on (E3 c) ----

  /**
   * Counts the openings: an answer for an earlier one is dropped. (Comparing `move.value.target`
   * with `target` never matches: the store hands back a reactive proxy of it.)
   */
  let opening = 0;

  /**
   * Opens the dialog for some automations (an automation's head, the check-up) or every one on an
   * older version ("Benutzt von").
   */
  async function openMove(
    target: BlueprintRef,
    only: string[] | null = null,
    { isFromEntry = false }: { isFromEntry?: boolean } = {},
  ): Promise<void> {
    const mine = ++opening;
    const view = await load(target);
    const number = view?.versions.at(-1)?.number;
    if (mine !== opening) return;
    if (!view || number === undefined) {
      toasts.show({ text: t("errors.loadFailed"), tone: "error" });
      return;
    }
    move.value = {
      target,
      number,
      only,
      isFromEntry,
      rows: null,
      changes: [],
      changesFrom: undefined,
    };
    try {
      const allBehind = await fetchBehind(target);
      const behind = allBehind.filter((row) => !only || only.includes(row.entityId));
      const froms = [...new Set(behind.map((row) => row.number))];
      const [next, running, ...olders] = await Promise.all([
        recipes.read(target, number),
        fetchRunning(behind.map((row) => row.entityId)),
        ...froms.map((from) => recipes.read(target, from)),
      ]);
      const before = new Map(froms.map((from, index) => [from, olders[index] ?? null]));
      const from = froms.length > 0 ? Math.min(...froms) : number;
      if (mine !== opening || !move.value) return;
      move.value = {
        ...move.value,
        rows: targetRows({
          plan: behind,
          next,
          before: (version) => before.get(version) ?? null,
          running: new Set(running),
        }),
        changes: changesSince({ versions: view.versions, from, to: number }),
        changesFrom: froms.length > 0 ? from : undefined,
      };
    } catch (error) {
      if (mine !== opening) return;
      move.value = null;
      toasts.show({
        text: messages.textFor({ error, fallback: t("errors.loadFailed") }),
        tone: "error",
      });
    }
  }

  function closeMove(): void {
    if (!isBusy.value) move.value = null;
  }

  /** Moves the picked ones; each keeps its values for ingredients the version still has. */
  async function confirmMove(picked: string[]): Promise<void> {
    const current = move.value;
    if (!current || picked.length === 0) return;
    isBusy.value = true;
    const left = new Set<string>();
    let moved = 0;
    let isFailed = false;
    try {
      const next = await recipes.read(current.target, current.number);
      if (!next) throw new Error("newest version not readable");
      for (const entityId of picked) {
        const { values } = await fetchBlueprintValues(entityId);
        const done = await moveToVersion({
          entityId,
          number: current.number,
          values: valuesFor(values, next),
          // Changed in HA between reading and moving: nothing moved, the toast says it (Fund 65)
          base: values,
        });
        moved += 1;
        if (done.unusedCopy) left.add(done.unusedCopy);
      }
      move.value = null;
      movedToast({ target: current.target, entityIds: picked, number: current.number, left });
    } catch (error) {
      isFailed = true;
      toasts.show({
        text: messages.textFor({ error, fallback: t("blueprints.versions.moveFailed") }),
        tone: "error",
      });
    } finally {
      isBusy.value = false;
      if (moved > 0) await refresh(current.target);
    }
    // Stopped half way: the rows read again, so the moved ones are no longer picked (R1-F3)
    if (isFailed && moved > 0 && move.value === current)
      await openMove(current.target, current.only, { isFromEntry: current.isFromEntry });
  }

  /** "„Bad oben“ steht jetzt auf Version 3." and, when a copy is left over, "Datei entfernen". */
  function movedToast({
    target,
    entityIds,
    number,
    left,
  }: {
    target: BlueprintRef;
    entityIds: string[];
    number: number;
    left: ReadonlySet<string>;
  }): void {
    const names = useEntriesStore().entries;
    const first = names.find((entry) => entry.entityId === entityIds[0])?.name ?? entityIds[0];
    const movedText =
      entityIds.length === 1
        ? t("blueprints.versions.movedOne", { name: first, number })
        : t("blueprints.versions.movedMany", { count: entityIds.length, number });
    if (left.size === 0) {
      toasts.show({ text: movedText });
      return;
    }
    const copies = [...left];
    const numbers = copies.map((path) => copyNumber(target, path)).filter((n) => n !== null);
    toasts.show({
      text: `${movedText} ${t("blueprints.versions.copyLeft", { numbers: numbers.join(", ") }, numbers.length)}`,
      action: {
        label: t("blueprints.versions.removeCopy"),
        run: () => void removeCopies(target, copies),
      },
    });
  }

  function copyNumber(target: BlueprintRef, path: string): number | null {
    const read = readOf(target);
    if (read?.status !== "ok") return null;
    return read.view.versions.find((version) => version.path === path)?.number ?? null;
  }

  /**
   * "Datei entfernen": only frozen copies nobody uses; their versions stay in the list. No question
   * before, "Rückgängig" after (R36-14): the files come back from the stored versions.
   */
  async function removeCopies(target: BlueprintRef, paths: string[]): Promise<void> {
    const numbers = paths.flatMap((path) => copyNumber(target, path) ?? []);
    try {
      for (const path of paths) await deleteBlueprint({ domain: target.domain, path });
      toasts.show({
        text: t("blueprints.versions.copyRemoved", paths.length),
        ...(numbers.length > 0 ? { undo: () => void restoreCopies(target, numbers) } : {}),
      });
    } catch (error) {
      toasts.show({
        text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
        tone: "error",
      });
    } finally {
      await refresh(target);
    }
  }

  /** "Rückgängig" after "Datei entfernen": each copy written again from its stored version. */
  async function restoreCopies(target: BlueprintRef, numbers: number[]): Promise<void> {
    try {
      for (const number of numbers) {
        await restoreCopy({ target, number, language: settings.locale });
      }
    } catch (error) {
      toasts.show({
        text: messages.textFor({ error, fallback: t("errors.actionFailed") }),
        tone: "error",
      });
    } finally {
      await refresh(target);
    }
  }

  // ---- "Wert eintragen …" ----

  /** Opens the automation's values on the newest version; saving there moves it. */
  function startFilling(entityId: string): FillingMove | null {
    const current = move.value;
    if (!current) return null;
    const hints = current.rows?.find((row) => row.entityId === entityId)?.hints ?? [];
    filling.value = { entityId, target: current.target, number: current.number, hints };
    move.value = null;
    return filling.value;
  }

  function fillingFor(entityId: string): FillingMove | null {
    return filling.value?.entityId === entityId ? filling.value : null;
  }

  function stopFilling(): void {
    filling.value = null;
  }

  /** New entity IDs in HA, all at once: it goes on with its automation (0.18). */
  function moveFilling(moves: readonly EntityIdMove[]): void {
    const current = filling.value;
    const to = moves.find(({ from }) => from === current?.entityId)?.to;
    if (current && to) filling.value = { ...current, entityId: to };
  }

  /**
   * Saving the values entered for the newest version moves the automation onto it. A refusal throws
   * and it stays filling: the page says why, like for any save of values (`base`: Fund 65).
   */
  async function finishFilling(values: Raw, base?: Raw): Promise<boolean> {
    const current = filling.value;
    if (!current) return false;
    isBusy.value = true;
    try {
      const { entityId, number, target } = current;
      const done = await moveToVersion({ entityId, number, values, base });
      // Its entity ID by now: it may have a new one since it was sent
      const entityIds = [filling.value?.entityId ?? entityId];
      filling.value = null;
      const left = new Set(done.unusedCopy ? [done.unusedCopy] : []);
      movedToast({ target, entityIds, number, left });
      await refresh(target);
      return true;
    } finally {
      isBusy.value = false;
    }
  }

  const isMoveOpen = computed(() => move.value !== null);

  return {
    reads,
    move,
    filling,
    isBusy,
    isMoveOpen,
    readOf,
    load,
    keep,
    refresh,
    openMove,
    closeMove,
    confirmMove,
    removeCopies,
    startFilling,
    fillingFor,
    stopFilling,
    moveFilling,
    finishFilling,
  };
});
