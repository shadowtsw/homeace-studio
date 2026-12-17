import { defineStore } from "pinia";
import { computed, ref, shallowRef } from "vue";

import { ApiError, isChangedInHa } from "@/services/api";
import { fetchCatalog, fetchDeviceWords, fetchFlow, saveFlow } from "@/services/editorService";
import type { DeviceWords, EditorCatalog, Flow, FlowChange } from "@/types/editor";
import { applyEditorChange, type TriggerIdNameOf } from "@/utils/flow/triggerIdFollow";

import { useVersionsStore } from "./versionsStore";

type Config = Record<string, unknown>;

/**
 * Unsaved edits of one flow. `base` is the config the edits started from; when HA's config
 * differs from it later, someone changed the flow meanwhile.
 */
type Draft = { base: Config; config: Config };

const HTTP_NOT_FOUND = 404;

/** HA does not find the flow: deleted, or for a moment while HA reloads its automations. */
const isGone = (error: unknown): boolean =>
  error instanceof ApiError && error.status === HTTP_NOT_FOUND;

const sameConfig = (first: Config, second: Config): boolean =>
  JSON.stringify(first) === JSON.stringify(second);

/**
 * How long HA may still answer the config before a save, while it reloads the flow; the backend's
 * save guard allows the same (`OWN_SAVE_WINDOW_MS`).
 */
export const SAVE_LOADING_WINDOW_MS = 30_000;

/**
 * The block catalog per language, the flow of the open automation or script, and unsaved edits.
 * Edits are kept per entry, so switching to another entry and back loses nothing.
 */
export const useEditorStore = defineStore("editor", () => {
  const catalogs = ref<Record<string, EditorCatalog>>({});
  /** HA's words of device blocks per language and integration. */
  const deviceWords = ref<Record<string, DeviceWords>>({});
  /** Integrations per language whose words are loaded or on their way. */
  const deviceWordsAsked = new Map<string, Set<string>>();
  const flow = ref<Flow | null>(null);
  const isFlowLoading = ref(false);
  const hasFlowError = ref(false);
  /** Why the flow did not load, for a reason the tab names (HA's answer too large); else null. */
  const flowError = shallowRef<unknown>(null);
  /** The flow to open is gone from HA; no error, the flow tab says so kindly. */
  const isFlowGone = ref(false);
  const drafts = ref<Record<string, Draft>>({});
  const isSaving = ref(false);
  /**
   * Every load and reload of a flow gets the next number. Per flow, an answer only counts when it
   * was asked after the newest one shown and after the last save: a reload sent before a save that
   * answers after it carries the old flow, and the next save would write it back over the newer
   * one (0.16.3, Session 25).
   */
  let lastAsked = 0;
  const newestAt = new Map<string, number>();
  /** The flow the user opened last (null after `clearFlow`); a load for another one shows nothing. */
  let wantedId: string | null = null;
  /**
   * The last save: HA's config before it and the saved one. HA reloads the flow after a save and
   * may still answer the old config for a moment, also to the reload that the own live message
   * starts. Until HA answers the saved config or another one, such an answer is not shown; after
   * {@link SAVE_LOADING_WINDOW_MS} it counts as set back in HA (see `forgetSaveLater`).
   */
  let lastSave: { entityId: string; before: Config; saved: Config } | null = null;
  let forgetSaveTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * After the window HA has long loaded the save. Someone may have set the flow back to the config
   * before it meanwhile (HA's editor, a backup), which `newest` would keep hiding: so the save is
   * forgotten and the open flow read once more, and the footer names a change in HA if there are
   * edits (0.17.0, Session 27).
   */
  function forgetSaveLater(): void {
    clearTimeout(forgetSaveTimer);
    forgetSaveTimer = setTimeout(() => {
      const save = lastSave;
      lastSave = null;
      if (save && flow.value?.entityId === save.entityId) void refreshFlow();
    }, SAVE_LOADING_WINDOW_MS);
  }

  /**
   * What an answer may show: the flow, the saved config instead of HA's old one right after a
   * save, or null when a newer answer or a save came after it was asked.
   */
  function newest({ asked, loaded }: { asked: number; loaded: Flow }): Flow | null {
    if (asked <= (newestAt.get(loaded.entityId) ?? 0)) return null;
    newestAt.set(loaded.entityId, asked);

    const save = lastSave;
    if (!save || save.entityId !== loaded.entityId) return loaded;
    const isOldConfig =
      sameConfig(loaded.config, save.before) && !sameConfig(save.before, save.saved);
    if (isOldConfig) return { ...loaded, config: save.saved };
    lastSave = null;

    return loaded;
  }

  const openDraft = computed(() => (flow.value ? drafts.value[flow.value.entityId] : undefined));
  /** The open flow with its unsaved edits; what the flow view shows. */
  const editedFlow = computed((): Flow | null => {
    if (!flow.value) return null;
    if (!openDraft.value) return flow.value;

    return { ...flow.value, config: openDraft.value.config };
  });
  const isDirty = computed(() => openDraft.value !== undefined);
  const hasRemoteChange = computed(() => {
    const draft = openDraft.value;

    return draft !== undefined && flow.value !== null && !sameConfig(draft.base, flow.value.config);
  });
  /** Entries with unsaved edits, for the dot in the list. */
  const unsavedIds = computed(() => new Set(Object.keys(drafts.value)));

  /** Loads the catalog of a language once; without it, blocks show their technical keys. */
  async function loadCatalog(language: string): Promise<void> {
    if (catalogs.value[language]) return;

    try {
      catalogs.value = { ...catalogs.value, [language]: await fetchCatalog(language) };
    } catch (error) {
      console.error("Loading the editor catalog failed", error);
    }
  }

  /**
   * Opens a flow. Only the flow opened last counts: an answer for one the user has left changes
   * nothing. An answer asked before a save of this flow is old; if nothing newer of this flow is
   * shown yet (the user saved it, went to another entry and came back meanwhile), it asks again.
   */
  async function loadFlow(entityId: string): Promise<void> {
    wantedId = entityId;
    isFlowLoading.value = true;
    hasFlowError.value = false;
    flowError.value = null;
    isFlowGone.value = false;

    try {
      // Twice at most: a second save of this flow during the second load is not a real case
      for (let tries = 0; tries < 2; tries++) {
        const asked = ++lastAsked;
        const loaded = await fetchFlow(entityId);
        // Another entry was opened while this one was loading; its own load shows it
        if (wantedId !== entityId) return;
        const shown = newest({ asked, loaded });
        if (shown) {
          flow.value = shown;
          return;
        }
        // A newer answer or the save itself already shows this flow
        if (flow.value?.entityId === entityId) return;
      }
    } catch (error) {
      if (wantedId !== entityId) return;
      flow.value = null;
      if (isGone(error)) {
        isFlowGone.value = true;
      } else {
        hasFlowError.value = true;
        flowError.value = error;
        console.error("Loading the flow failed", error);
      }
    } finally {
      if (wantedId === entityId) isFlowLoading.value = false;
    }
  }

  /**
   * Reloads the open flow quietly, e.g. after a live change in HA. Unsaved edits stay; if HA's
   * version changed, `hasRemoteChange` tells the user. A flow that is gone says nothing here: the
   * list shows that it went, and HA may only be reloading its automations. An answer older than
   * the last save or HA's old config right after it changes nothing (see `newest`).
   */
  async function refreshFlow(): Promise<void> {
    const entityId = flow.value?.entityId;

    if (!entityId) return;

    const asked = ++lastAsked;
    try {
      const loaded = await fetchFlow(entityId);
      const shown = flow.value?.entityId === entityId ? newest({ asked, loaded }) : null;
      if (shown) flow.value = shown;
    } catch (error) {
      if (!isGone(error)) console.error("Refreshing the flow failed", error);
    }
  }

  function clearFlow(): void {
    wantedId = null;
    flow.value = null;
    isFlowLoading.value = false;
    hasFlowError.value = false;
    flowError.value = null;
    isFlowGone.value = false;
  }

  /**
   * Applies one change to the open flow: a value, or adding, moving, duplicating, disabling or
   * removing a block; a trigger ID follows kind and device (Fund 33). HA sees nothing until save.
   */
  function applyChange(change: FlowChange, nameOf?: TriggerIdNameOf): void {
    const current = flow.value;

    if (!current) return;

    const draft = drafts.value[current.entityId];
    const base = draft?.base ?? current.config;
    const config = applyEditorChange({ config: draft?.config ?? current.config, change, nameOf });

    // Edited back to how it was: nothing left to save.
    if (sameConfig(config, base)) {
      discard();
      return;
    }

    drafts.value = { ...drafts.value, [current.entityId]: { base, config } };
  }

  /** Throws away the edits of the open flow. */
  function discard(): void {
    if (flow.value) removeDraft(flow.value.entityId);
  }

  /** Throws away the edits of one flow, open or not (it was deleted, so they have nowhere to go). */
  function removeDraft(entityId: string): void {
    const rest = { ...drafts.value };
    delete rest[entityId];
    drafts.value = rest;
  }

  /**
   * Saves the edits of the open flow in HA, unless someone else changed it there meanwhile: then
   * nothing is saved, the flow reloads with HA's version, the edits stay and the footer says so
   * (`hasRemoteChange`); saving again overwrites what the footer showed.
   *
   * @returns Whether it was saved.
   * @throws ApiError when HA rejects the config.
   */
  async function save(): Promise<boolean> {
    const entityId = flow.value?.entityId;
    const draft = openDraft.value;

    if (!entityId || !draft || !flow.value) return false;

    isSaving.value = true;
    // After the footer's note the user saves over the version it showed, on purpose
    const base = hasRemoteChange.value ? flow.value.config : draft.base;
    const before = flow.value.config;

    try {
      const saved = await saveFlow({ entityId, config: draft.config, base });
      // Every answer about this flow asked before now is older than the save
      newestAt.set(entityId, ++lastAsked);
      lastSave = { entityId, before, saved: saved.config };
      forgetSaveLater();
      // The user may have opened another entry meanwhile; only this entry's draft is done.
      removeDraft(entityId);
      if (flow.value?.entityId === entityId) flow.value = saved;
      // The versions tab and the footer say which version the save went into.
      void useVersionsStore().noteSaved(entityId);
      return true;
    } catch (error) {
      if (!isChangedInHa(error)) throw error;
      await refreshFlow();
      return false;
    } finally {
      isSaving.value = false;
    }
  }

  /**
   * Loads HA's words of device blocks for these integrations, each once per language (also while a
   * load is on its way). Without them device blocks read "Gerät" and their kind.
   */
  async function loadDeviceWords({
    language,
    domains,
  }: {
    language: string;
    domains: string[];
  }): Promise<void> {
    const asked = deviceWordsAsked.get(language) ?? new Set<string>();
    const missing = domains.filter((domain) => !asked.has(domain));

    if (missing.length === 0) return;

    missing.forEach((domain) => asked.add(domain));
    deviceWordsAsked.set(language, asked);

    try {
      const words = await fetchDeviceWords({ language, domains: missing });
      deviceWords.value = {
        ...deviceWords.value,
        [language]: { ...deviceWords.value[language], ...words },
      };
    } catch (error) {
      // Asked again with the next flow that needs them
      missing.forEach((domain) => asked.delete(domain));
      console.error("Loading the words of device blocks failed", error);
    }
  }

  return {
    catalogs,
    deviceWords,
    loadDeviceWords,
    flow,
    editedFlow,
    isFlowLoading,
    hasFlowError,
    flowError,
    isFlowGone,
    isDirty,
    isSaving,
    hasRemoteChange,
    unsavedIds,
    loadCatalog,
    loadFlow,
    refreshFlow,
    clearFlow,
    applyChange,
    discard,
    dropDraft: removeDraft,
    save,
  };
});
