import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { Recipe } from "@/core/blueprints/recipe/recipe";
import { i18n } from "@/i18n";
import {
  deleteBlueprint,
  fetchBehind,
  fetchBlueprintValues,
  fetchOwnVersion,
  fetchOwnVersions,
  fetchRunning,
  moveToVersion,
  restoreCopy,
  type BlueprintRef,
  type OwnVersionsView,
} from "@/services/blueprintsService";
import { blueprintKey } from "@/utils/blueprints/blueprintList";
import {
  changesSince,
  targetRows,
  valuesFor,
  type TargetRow,
} from "@/utils/blueprints/versionTargets";

import { useBlueprintsStore } from "./blueprintsStore";
import { useCheckupStore } from "./checkupStore";
import { useEntriesStore } from "./entriesStore";
import { useMessagesStore } from "./messagesStore";
import { useSettingsStore } from "./settingsStore";
import { useToastStore } from "./toastStore";

/** The versions of one own blueprint, or why they could not be read. */
export type VersionsRead =
  | { status: "loading" }
  | { status: "ok"; view: OwnVersionsView }
  | { status: "error"; error: unknown };

/** The dialog "Für welche Automationen soll Version N gelten?" while moving on (E3 c). */
export type MoveDialog = {
  target: BlueprintRef;
  /** The newest version: where they move to. */
  number: number;
  /** Only these (the head of one automation); null: every one on an older version. */
  only: string[] | null;
  /**
   * Opened for one automation (its head, a check-up card), not from "Benutzt von": the dialog says
   * where several move at once.
   */
  isFromEntry: boolean;
  rows: TargetRow[] | null;
  changes: string[];
  changesFrom: number | undefined;
};

/** What a version list is made of; another one means other recipes behind the numbers. */
const listOf = (view: OwnVersionsView): string =>
  view.versions.map((version) => `${version.number}@${version.at}`).join(",");

/** "Wert eintragen …": the automation that moves once its values are saved (E3 c). */
export type FillingMove = { entityId: string; target: BlueprintRef; number: number };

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
    if (before?.status !== "ok" || listOf(before.view) !== listOf(view)) forgetRecipes(key);
    reads.value = { ...reads.value, [key]: { status: "ok", view } };
  }

  /** Everything that shows versions reads again: the list, the open blueprint, the check-up. */
  async function refresh(target: BlueprintRef): Promise<void> {
    await Promise.all([blueprints.load(), load(target), useCheckupStore().load()]);
  }

  // ---- Moving on (E3 c) ----

  /**
   * Recipes per version, read once. A failure is not kept (the next opening asks again), and a
   * changed version list drops them: a blueprint made anew under the same name starts at 1 again.
   */
  const recipes = new Map<string, Promise<Recipe | null>>();
  function recipeOf(target: BlueprintRef, number: number): Promise<Recipe | null> {
    const key = `${blueprintKey(target)}#${number}`;
    let known = recipes.get(key);
    if (!known) {
      known = fetchOwnVersion(target, number).catch(() => {
        recipes.delete(key);
        return null;
      });
      recipes.set(key, known);
    }
    return known;
  }

  function forgetRecipes(blueprint: string): void {
    for (const key of recipes.keys()) {
      if (key.startsWith(`${blueprint}#`)) recipes.delete(key);
    }
  }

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
        recipeOf(target, number),
        fetchRunning(behind.map((row) => row.entityId)),
        ...froms.map((from) => recipeOf(target, from)),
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
      const next = await recipeOf(current.target, current.number);
      if (!next) throw new Error("newest version not readable");
      for (const entityId of picked) {
        const { values } = await fetchBlueprintValues(entityId);
        const done = await moveToVersion({
          entityId,
          number: current.number,
          values: valuesFor(values, next),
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
    filling.value = { entityId, target: current.target, number: current.number };
    move.value = null;
    return filling.value;
  }

  function fillingFor(entityId: string): FillingMove | null {
    return filling.value?.entityId === entityId ? filling.value : null;
  }

  function stopFilling(): void {
    filling.value = null;
  }

  /** Saving the values entered for the newest version moves the automation onto it. */
  async function finishFilling(values: Record<string, unknown>): Promise<boolean> {
    const current = filling.value;
    if (!current) return false;
    isBusy.value = true;
    try {
      const done = await moveToVersion({
        entityId: current.entityId,
        number: current.number,
        values,
      });
      filling.value = null;
      movedToast({
        target: current.target,
        entityIds: [current.entityId],
        number: current.number,
        left: new Set(done.unusedCopy ? [done.unusedCopy] : []),
      });
      await refresh(current.target);
      return true;
    } catch (error) {
      toasts.show({
        text: messages.textFor({ error, fallback: t("blueprints.versions.moveFailed") }),
        tone: "error",
      });
      return false;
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
    finishFilling,
  };
});
