import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { HelperSettings } from "@/constants/helpers";
import type { TemplateSettings } from "@/constants/templateHelpers";
import type { Raw } from "@/core/blueprints/import/tree";
import type { SceneDevice } from "@/services/scenesService";
import { dropFrom, isSameData, keepIn, type Draft, type KeepOptions } from "@/utils/drafts";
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

  /** Keeps changed blueprint values; changed back to what HA has, nothing is left to save. */
  function keepBlueprintValues(options: KeepOptions<Raw>): void {
    blueprintValues.value = keepIn(blueprintValues.value, options);
  }

  /** The values are saved or thrown away, and "Rückgängig" in their places with them. */
  function dropBlueprintValues(entityId: string): void {
    blueprintValues.value = dropFrom(blueprintValues.value, entityId);
    useFlowUndoStore().drop(entityId);
  }

  /** Keeps the edited settings; edited back to what HA has, nothing is left to save. */
  function keepHelper(options: KeepOptions<HelperSettings>): void {
    helpers.value = keepIn(helpers.value, options);
  }

  /** The helper is saved (also from another entry opened meanwhile): nothing left to keep. */
  function dropHelper(entityId: string): void {
    helpers.value = dropFrom(helpers.value, entityId);
  }

  /** Keeps a scene's edits with the devices added in the editor; like {@link keepHelper}. */
  function keepScene({ entityId, saved, value, added }: KeepSceneOptions): void {
    const rest = dropFrom(scenes.value, entityId);

    if (isSameData(value, saved)) {
      scenes.value = rest;
      return;
    }

    const base = scenes.value[entityId]?.base ?? plainCopy(saved);
    scenes.value = {
      ...rest,
      [entityId]: { base, value: plainCopy(value), added: plainCopy(added) },
    };
  }

  /** The scene is saved (or its edits are thrown away): nothing left to keep. */
  function dropScene(entityId: string): void {
    scenes.value = dropFrom(scenes.value, entityId);
  }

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

  /** Another entry was opened: "Alles rückgängig" starts over there. */
  function forgetUndo(entityId?: string): void {
    if (!entityId || sceneUndo.value?.entityId !== entityId) sceneUndo.value = null;
  }

  return {
    helpers,
    templates,
    keepTemplate,
    dropTemplate,
    scenes,
    sceneUndo,
    blueprintValues,
    unsavedIds,
    keepBlueprintValues,
    dropBlueprintValues,
    keepHelper,
    dropHelper,
    keepScene,
    dropScene,
    dropEntry,
    noteAutoSave,
    forgetUndo,
  };
});
