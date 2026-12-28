import { defineStore } from "pinia";
import { ref, shallowRef } from "vue";

import { useSavingIds } from "@/composables/forms/useSavingIds";
import { useDeviceWords } from "@/composables/flow/useDeviceWords";
import { useFlowAnswers } from "@/composables/flow/useFlowAnswers";
import { useFlowDrafts } from "@/composables/flow/useFlowDrafts";
import { isChangedInHa, isDisabledElsewhere, isGone, isOtherEntry } from "@/services/api";
import { fetchCatalog, fetchFlow, saveFlow } from "@/services/editorService";
import type { EditorCatalog, Flow } from "@/types/editor";
import type { EntityIdMove } from "@/utils/drafts";
import { holdId } from "@/utils/heldIds";

import { useEntriesStore } from "./entriesStore";
import { useVersionsStore } from "./versionsStore";

/** What makes a copy a flow of its own in HA: its id (automations) and its name. */
const FLOW_IDENTITY = ["id", "alias"];

/**
 * The block catalog per language, the flow of the open automation or script, and unsaved edits.
 * Edits are kept per entry, so switching to another entry and back loses nothing.
 */
export const useEditorStore = defineStore("editor", () => {
  const catalogs = ref<Record<string, EditorCatalog>>({});
  /** Catalogs on their way, per language: every fresh list asks for the one it does not see yet. */
  const catalogLoads = new Map<string, Promise<void>>();
  const { deviceWords, loadDeviceWords } = useDeviceWords();
  const flow = ref<Flow | null>(null);
  const isFlowLoading = ref(false);
  const hasFlowError = ref(false);
  /** Why the flow did not load, for a reason the tab names (HA's answer too large); else null. */
  const flowError = shallowRef<unknown>(null);
  /** The flow to open is gone from HA; no error, the flow tab says so kindly. */
  const isFlowGone = ref(false);
  /** Disabled in HA and in no file HomeAce can read (a package): not gone, the tab says what is. */
  const isFlowDisabledElsewhere = ref(false);
  const saving = useSavingIds(() => flow.value?.entityId);
  /** The flow the user opened last (null after `clearFlow`); a load for another one shows nothing. */
  let wantedId: string | null = null;
  /** The number of the last quiet reload that failed; 0 once a later one was answered. */
  let failedRefresh = 0;

  const drafts = useFlowDrafts({ flow });
  const answers = useFlowAnswers({
    onSaveForgotten: (entityId) => {
      if (flow.value?.entityId === entityId) void refreshFlow();
    },
  });

  /** Loads the catalog of a language once; without it, blocks show their technical keys. */
  async function loadCatalog(language: string): Promise<void> {
    if (catalogs.value[language]) return;

    const running = catalogLoads.get(language) ?? readCatalog(language);
    catalogLoads.set(language, running);
    await running;
  }

  async function readCatalog(language: string): Promise<void> {
    try {
      const catalog = await fetchCatalog(language);
      catalogs.value = { ...catalogs.value, [language]: catalog };
    } catch (error) {
      console.error("Loading the editor catalog failed", error);
    } finally {
      catalogLoads.delete(language);
    }
  }

  /**
   * Opens a flow. Only the flow opened last counts: an answer for one the user has left changes
   * nothing. An answer asked before a save of this flow is old; if nothing newer of this flow is
   * shown yet (the user saved it, went to another entry and came back meanwhile), it asks again.
   * The flow the user left goes at once: until the next one is here, its unsaved edits belong to
   * nothing on the page, and "Verwerfen" or saving there would act on the wrong entry.
   *
   * `isQuiet`: another try after a failure; the tab keeps saying so until the flow is here.
   */
  async function loadFlow(entityId: string, { isQuiet = false } = {}): Promise<void> {
    wantedId = entityId;
    if (flow.value?.entityId !== entityId) flow.value = null;
    if (!isQuiet) {
      isFlowLoading.value = true;
      noteFlowError(null);
    }

    try {
      // Twice at most: a second save of this flow during the second load is not a real case
      for (let tries = 0; tries < 2; tries++) {
        const asked = answers.ask();
        const loaded = await fetchFlow(entityId);
        // Another entry was opened while this one was loading; its own load shows it
        if (wantedId !== entityId) return;
        const shown = answers.newest({ asked, loaded });
        if (shown) {
          flow.value = shown;
          noteFlowError(null);
          return;
        }
        // A newer answer or the save itself already shows this flow
        if (flow.value?.entityId === entityId) return;
      }
    } catch (error) {
      if (wantedId !== entityId) return;
      flow.value = null;
      noteFlowError(error);
      if (hasFlowError.value) console.error("Loading the flow failed", error);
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

    const asked = answers.ask();
    try {
      const loaded = await fetchFlow(entityId);
      const shown = flow.value?.entityId === entityId ? answers.newest({ asked, loaded }) : null;
      if (shown) flow.value = shown;
      if (asked > failedRefresh) failedRefresh = 0;
    } catch (error) {
      failedRefresh = asked;
      if (!isGone(error)) console.error("Refreshing the flow failed", error);
    }
  }

  /** Asks again after a failed quiet reload. */
  function refreshFlowIfOwed(): void {
    if (failedRefresh > 0) void refreshFlow();
  }

  function clearFlow(): void {
    wantedId = null;
    flow.value = null;
    isFlowLoading.value = false;
    noteFlowError(null);
  }

  /** Why the flow is not there, as the tab says it; null: nothing is wrong. */
  function noteFlowError(error: unknown): void {
    isFlowDisabledElsewhere.value = isDisabledElsewhere(error);
    isFlowGone.value = isGone(error) && !isFlowDisabledElsewhere.value;
    hasFlowError.value = error !== null && !isFlowGone.value && !isFlowDisabledElsewhere.value;
    flowError.value = hasFlowError.value ? error : null;
  }

  /**
   * An automation or script was renamed; HomeAce wrote the name as its alias where HA lets it
   * (Fund 104). Its edits go on from it, and the open flow reads HA again, quietly.
   */
  function renamed({ entityId, name }: { entityId: string; name: string }): void {
    const open = flow.value?.entityId === entityId ? flow.value : null;
    // A flow outside automations.yaml / scripts.yaml keeps its alias; it has no edits either
    if (open && !open.isEditable && !open.blueprint) return;

    drafts.renamed({ entityId, name });
    if (open) {
      flow.value = { ...open, config: { ...open.config, alias: name } };
      void refreshFlow();
    }
  }

  /**
   * A flow was duplicated with its edits: the copy gets them, with the id and alias HA has for the
   * copy (read once, the frontend does not know a new automation's id).
   *
   * @throws ApiError when the copy cannot be read; then it has no edits.
   */
  async function copyDraft({ from, to }: EntityIdMove): Promise<void> {
    if (!drafts.unsavedIds.value.has(from)) return;

    const { config } = await fetchFlow(to);
    const identity = Object.fromEntries(
      Object.entries(config).filter(([field]) => FLOW_IDENTITY.includes(field)),
    );
    drafts.copy({ from, to, identity });
  }

  /** New entity IDs: the edits go along, and the saves HA may still be loading. */
  function moveDrafts(moves: readonly EntityIdMove[]): void {
    drafts.move(moves);
    answers.move(moves);
  }

  /** Throws away the edits of the open flow. */
  function discard(): void {
    if (flow.value) drafts.drop(flow.value.entityId);
  }

  /**
   * Saves the edits of the open flow in HA, unless someone else changed it there meanwhile: then
   * nothing is saved, the flow reloads with HA's version, the edits stay and the footer says so
   * (`hasRemoteChange`); saving again overwrites what the footer showed. What the user changes
   * while it is being saved stays unsaved, on the version saved now (0.17.1, review finding 2).
   *
   * @returns Whether it was saved.
   * @throws ApiError when HA rejects the config, or it changed there and the footer cannot say it: the
   *   user has left the flow, its entity ID is another one's by now, or the note stood there before.
   */
  async function save(): Promise<boolean> {
    const draft = drafts.openDraft.value;

    if (!draft || !flow.value) return false;

    const { entityId, config: before } = flow.value;
    saving.start(entityId);
    // After the footer's note the user saves over the version it showed, on purpose
    const wasNoted = drafts.hasRemoteChange.value;
    const base = wasNoted ? before : draft.base;
    const sending = drafts.send(entityId);
    const own = holdId(entityId);

    try {
      const saved = await saveFlow({ entityId, config: draft.value, base });
      // Renamed in HA meanwhile, the answer is about the flow under its new entity ID
      const savedId = sending.entityId();
      if (savedId) answers.noteSave({ entityId: savedId, before, saved: saved.config });
      // The user may have opened another entry meanwhile; only this entry's draft is done.
      sending.saved(saved.config);
      if (savedId && flow.value?.entityId === savedId) flow.value = { ...saved, entityId: savedId };
      // The versions tab and the footer say which version the save went into.
      if (savedId) void useVersionsStore().noteSaved(savedId);
      return true;
    } catch (error) {
      sending.failed();
      // Left meanwhile: no save line of this flow is there to say it
      const isOther = isOtherEntry(error);
      if ((!isChangedInHa(error) && !isOther) || flow.value?.entityId !== entityId) throw error;
      // It may be another flow that has the entity ID by now: HA's list brings the edits to theirs
      await useEntriesStore().refresh();
      if (isOther || own.now() !== entityId || flow.value?.entityId !== entityId) throw error;
      // The server has seen HA past the last save: what HA answers now is no late answer
      answers.forget(entityId);
      await refreshFlow();
      // HA did not answer, or the note stood there before: the refusal itself has to say it
      if (wasNoted || !drafts.hasRemoteChange.value) throw error;
      return false;
    } finally {
      own.release();
      saving.end(entityId);
    }
  }

  return {
    catalogs,
    deviceWords,
    loadDeviceWords,
    flow,
    editedFlow: drafts.editedFlow,
    isFlowLoading,
    hasFlowError,
    flowError,
    isFlowGone,
    isFlowDisabledElsewhere,
    isDirty: drafts.isDirty,
    isSaving: saving.isSaving,
    hasRemoteChange: drafts.hasRemoteChange,
    unsavedIds: drafts.unsavedIds,
    loadCatalog,
    loadFlow,
    refreshFlow,
    refreshFlowIfOwed,
    clearFlow,
    applyChange: drafts.applyChange,
    discard,
    renamed,
    dropDraft: drafts.drop,
    moveDrafts,
    copyDraft,
    renameIdInDrafts: drafts.renameId,
    draftIdCounts: drafts.idCounts,
    save,
  };
});
