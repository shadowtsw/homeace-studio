import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { HelperSettings } from "@/constants/helpers";
import type { TemplateSettings } from "@/constants/templateHelpers";
import type { Raw } from "@/core/blueprints/import/tree";
import type { SceneDevice } from "@/services/scenesService";
import {
  copyIn,
  dropFrom,
  idCountsIn,
  isSameData,
  keepIn,
  moveIn,
  renameIdIn,
  sendDraft,
  type Draft,
  type EntityIdMove,
  type KeepOptions,
  type SentDraft,
} from "@/utils/drafts";
import { plainCopy } from "@/utils/plainCopy";
import type { SceneValue } from "@/utils/sceneValues";

import { useFlowUndoStore } from "./flowUndoStore";

/** What a scene sets per device, in the order of its rows. */
export type SceneEntities = Record<string, SceneValue>;

/** A scene's draft also keeps the devices added to it, which HA does not know as members yet. */
type SceneDraft = Draft<SceneEntities> & { added: SceneDevice[] };

/** How the open scene was before its first automatic save, for "Alles rückgängig". */
type SceneUndo = { entityId: string; base: SceneEntities; savedAt: string };

type KeepSceneOptions = KeepOptions<SceneEntities> & { added: SceneDevice[] };
type NoteAutoSaveOptions = { entityId: string; before: SceneEntities; savedAt: string };

/**
 * Unsaved edits of helper settings and scenes, kept per entry like flow drafts in the editorStore.
 * Their tabs are unmounted when the user opens another tab or entry; the draft waits here, the list
 * shows the dot, and the browser asks before closing.
 *
 * Every `send…` marks a draft as being saved (`sendDraft`): what is edited until HA answers stays.
 */
export const useDraftsStore = defineStore("drafts", () => {
  const helpers = ref<Record<string, Draft<HelperSettings>>>({});
  const scenes = ref<Record<string, SceneDraft>>({});
  const sceneUndo = ref<SceneUndo | null>(null);
  /** The values of flows made from a blueprint (0.17 scene A4). */
  const blueprintValues = ref<Record<string, Draft<Raw>>>({});
  /** Settings of template helpers (0.17 K4). */
  const templates = ref<Record<string, Draft<TemplateSettings>>>({});

  const unsavedIds = computed(
    () =>
      new Set([
        ...Object.keys(helpers.value),
        ...Object.keys(scenes.value),
        ...Object.keys(blueprintValues.value),
        ...Object.keys(templates.value),
      ]),
  );

  /** Keeps a template helper's changed settings; changed back to what HA has, nothing is kept. */
  function keepTemplate(options: KeepOptions<TemplateSettings>): void {
    templates.value = keepIn(templates.value, options);
  }

  function dropTemplate(entityId: string): void {
    templates.value = dropFrom(templates.value, entityId);
  }

  const sendTemplate = (entityId: string): SentDraft<TemplateSettings> =>
    sendDraft({ drafts: templates, entityId });

  /** Keeps changed blueprint values; changed back to what HA has, nothing is left to save. */
  function keepBlueprintValues(options: KeepOptions<Raw>): void {
    blueprintValues.value = keepIn(blueprintValues.value, options);
  }

  /** The values are thrown away, and "Rückgängig" in their places with them. */
  function dropBlueprintValues(entityId: string): void {
    blueprintValues.value = dropFrom(blueprintValues.value, entityId);
    useFlowUndoStore().drop(entityId);
  }

  /** The values go to HA; saved, "Rückgängig" of what was deleted in their places before ends. */
  function sendBlueprintValues(entityId: string): SentDraft<Raw> {
    const undo = useFlowUndoStore().send(entityId);
    const sending = sendDraft({ drafts: blueprintValues, entityId });

    return {
      ...sending,
      saved: (saved) => {
        undo.saved();
        return sending.saved(saved);
      },
      failed: () => {
        undo.failed();
        sending.failed();
      },
    };
  }

  /** Keeps the edited settings; edited back to what HA has, nothing is left to save. */
  function keepHelper(options: KeepOptions<HelperSettings>): void {
    helpers.value = keepIn(helpers.value, options);
  }

  function dropHelper(entityId: string): void {
    helpers.value = dropFrom(helpers.value, entityId);
  }

  const sendHelper = (entityId: string): SentDraft<HelperSettings> =>
    sendDraft({ drafts: helpers, entityId });

  /** Keeps a scene's edits with the devices added in the editor; like {@link keepHelper}. */
  function keepScene({ entityId, saved, value, added }: KeepSceneOptions): void {
    const kept = scenes.value[entityId];

    if (!kept?.isSending && isSameData(value, saved)) {
      dropScene(entityId);
      return;
    }

    const base = kept?.base ?? plainCopy(saved);
    scenes.value = {
      ...scenes.value,
      [entityId]: { ...kept, base, value: plainCopy(value), added: plainCopy(added) },
    };
  }

  function dropScene(entityId: string): void {
    scenes.value = dropFrom(scenes.value, entityId);
  }

  const sendScene = (entityId: string): SentDraft<SceneEntities> =>
    sendDraft({ drafts: scenes, entityId });

  /** Notes an automatic save; only the first one since opening the scene keeps how it was. */
  function noteAutoSave({ entityId, before, savedAt }: NoteAutoSaveOptions): void {
    const isSavedBefore = sceneUndo.value?.entityId === entityId;
    const base = isSavedBefore && sceneUndo.value ? sceneUndo.value.base : plainCopy(before);

    sceneUndo.value = { entityId, base, savedAt };
  }

  /** The entry is gone (deleted here or in HA): none of its edits has anywhere to go. */
  function dropEntry(entityId: string): void {
    dropHelper(entityId);
    dropScene(entityId);
    dropTemplate(entityId);
    dropBlueprintValues(entityId);
  }

  /**
   * Entries have new entity IDs ("Entity-ID ändern", or renamed in HA): their edits go along and
   * stay unsaved (Fund 106), all at once. "Rückgängig" in places of blueprint values ends with the
   * old ID (`useFlowDrafts.move`).
   */
  function moveEntries(moves: readonly EntityIdMove[]): void {
    helpers.value = moveIn(helpers.value, moves);
    scenes.value = moveIn(scenes.value, moves);
    templates.value = moveIn(templates.value, moves);
    blueprintValues.value = moveIn(blueprintValues.value, moves);
    const undo = sceneUndo.value;
    const undoMove = moves.find(({ from }) => from === undo?.entityId);
    if (undo && undoMove) sceneUndo.value = { ...undo, entityId: undoMove.to };
    for (const { from } of moves) useFlowUndoStore().drop(from);
  }

  /**
   * The entry was duplicated with its edits (owner 22.12.): the copy gets them as its own unsaved
   * edits, the original keeps them. The copy has the same settings, devices and values in HA, and
   * none of these edits holds a name.
   */
  function copyEntry(copy: EntityIdMove): void {
    helpers.value = copyIn(helpers.value, copy);
    scenes.value = copyIn(scenes.value, copy);
    templates.value = copyIn(templates.value, copy);
    blueprintValues.value = copyIn(blueprintValues.value, copy);
  }

  /**
   * Another entry got a new entity ID with "Verweise" (Frage 3): blueprint values name the new one,
   * like the backend rewrote the flows HA has saved. Scenes, helper and template settings stay: the
   * backend does not rewrite them in HA either.
   */
  function renameIdInValues(move: EntityIdMove): void {
    blueprintValues.value = renameIdIn(blueprintValues.value, move);
  }

  /** Another entry was opened: "Alles rückgängig" starts over there. */
  function forgetUndo(entityId?: string): void {
    if (!entityId || sceneUndo.value?.entityId !== entityId) sceneUndo.value = null;
  }

  return {
    helpers,
    templates,
    keepTemplate,
    dropTemplate,
    sendTemplate,
    scenes,
    sceneUndo,
    blueprintValues,
    unsavedIds,
    keepBlueprintValues,
    dropBlueprintValues,
    sendBlueprintValues,
    keepHelper,
    dropHelper,
    sendHelper,
    keepScene,
    dropScene,
    sendScene,
    dropEntry,
    moveEntries,
    copyEntry,
    renameIdInValues,
    valueIdCounts: (entityId: string) => idCountsIn(blueprintValues.value, entityId),
    noteAutoSave,
    forgetUndo,
  };
});
