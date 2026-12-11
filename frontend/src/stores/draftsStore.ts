import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { HelperSettings } from "@/constants/helpers";
import type { TemplateSettings } from "@/constants/templateHelpers";
import type { Raw } from "@/core/blueprints/tree";
import type { SceneDevice } from "@/services/scenesService";
import { plainCopy } from "@/utils/plainCopy";
import type { SceneValue } from "@/utils/sceneValues";

/** What a scene sets per device, in the order of its rows. */
export type SceneEntities = Record<string, SceneValue>;

/**
 * Unsaved edits of one entry. `base` is what HA had when the edits started; when HA's version
 * differs from it later, someone changed the entry meanwhile.
 */
type Draft<T> = { base: T; value: T };

/** A scene's draft also keeps the devices added to it, which HA does not know as members yet. */
type SceneDraft = Draft<SceneEntities> & { added: SceneDevice[] };

/** How the open scene was before its first automatic save, for "Alles rückgängig". */
type SceneUndo = { entityId: string; base: SceneEntities; savedAt: string };

/** An entry's edits next to what HA has saved right now. */
type KeepOptions<T> = { entityId: string; saved: T; value: T };
type KeepSceneOptions = KeepOptions<SceneEntities> & { added: SceneDevice[] };
type NoteAutoSaveOptions = { entityId: string; before: SceneEntities; savedAt: string };

const same = (first: unknown, second: unknown): boolean =>
  JSON.stringify(first) === JSON.stringify(second);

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
  function keepTemplate({ entityId, saved, value }: KeepOptions<TemplateSettings>): void {
    const rest = { ...templates.value };
    delete rest[entityId];

    if (same(value, saved)) {
      templates.value = rest;
      return;
    }

    const base = templates.value[entityId]?.base ?? plainCopy(saved);
    templates.value = { ...rest, [entityId]: { base, value: plainCopy(value) } };
  }

  function dropTemplate(entityId: string): void {
    const rest = { ...templates.value };
    delete rest[entityId];
    templates.value = rest;
  }

  /** Keeps changed blueprint values; changed back to what HA has, nothing is left to save. */
  function keepBlueprintValues({ entityId, saved, value }: KeepOptions<Raw>): void {
    const rest = { ...blueprintValues.value };
    delete rest[entityId];

    if (same(value, saved)) {
      blueprintValues.value = rest;
      return;
    }

    const base = blueprintValues.value[entityId]?.base ?? plainCopy(saved);
    blueprintValues.value = { ...rest, [entityId]: { base, value: plainCopy(value) } };
  }

  /** The values are saved or thrown away. */
  function dropBlueprintValues(entityId: string): void {
    const rest = { ...blueprintValues.value };
    delete rest[entityId];
    blueprintValues.value = rest;
  }

  /** Keeps the edited settings; edited back to what HA has, nothing is left to save. */
  function keepHelper({ entityId, saved, value }: KeepOptions<HelperSettings>): void {
    const rest = { ...helpers.value };
    delete rest[entityId];

    if (same(value, saved)) {
      helpers.value = rest;
      return;
    }

    const base = helpers.value[entityId]?.base ?? plainCopy(saved);
    helpers.value = { ...rest, [entityId]: { base, value: plainCopy(value) } };
  }

  /** The helper is saved (also from another entry opened meanwhile): nothing left to keep. */
  function dropHelper(entityId: string): void {
    const rest = { ...helpers.value };
    delete rest[entityId];
    helpers.value = rest;
  }

  /** Keeps a scene's edits with the devices added in the editor; like {@link keepHelper}. */
  function keepScene({ entityId, saved, value, added }: KeepSceneOptions): void {
    const rest = { ...scenes.value };
    delete rest[entityId];

    if (same(value, saved)) {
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
    const rest = { ...scenes.value };
    delete rest[entityId];
    scenes.value = rest;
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
