import { defineStore } from "pinia";
import { computed, ref } from "vue";

import { MAX_BLUEPRINT_BYTES } from "@/core/blueprints/import/blueprintFormat";
import {
  importBlueprint,
  isStillAfter,
  planReplace as askReplace,
  type ReplaceRow,
} from "@/services/blueprintImportService";
import {
  checkBlueprintText,
  type BlueprintSummary,
  type ImportPreview,
} from "@/services/blueprintsService";
import {
  FETCH_PROBLEM,
  fetchBlueprintText,
  linkIn,
  readBlueprintFile,
  type FetchResult,
} from "@/utils/blueprints/fetchBlueprint";
import { rawSourceUrlIn } from "@/utils/blueprints/sourceNote";

/** Where "Blueprint holen" stands (0.17 scene A5). */
export type ImportStage = "start" | "checking" | "fetchFailed" | "refused" | "preview";

/** How a checked blueprint is saved: new, next to the one there already, or in its place. */
export type ImportSaveMode = "new" | "copy" | "replace";

/**
 * "Blueprint holen": a link, a file or a pasted text → the browser gets the text → the backend's
 * gate checks it → a preview → saved only on "In Home Assistant speichern". The backend checks the
 * text again when saving.
 */
export const useBlueprintImportStore = defineStore("blueprintImport", () => {
  const isOpen = ref(false);
  const stage = ref<ImportStage>("start");
  /** What the user typed or pasted: a link or the text itself. */
  const input = ref("");
  const fetchFailure = ref<Extract<FetchResult, { isOk: false }> | null>(null);
  const preview = ref<ImportPreview | null>(null);
  /** The checked text and where it came from; sent again when saving. */
  let text = "";
  const sourceUrl = ref<string | null>(null);
  /** The source link as it was given (typed link, or the text's `source_url`), for the preview's note. */
  const sourceRaw = ref<string | null>(null);
  const isSaving = ref(false);
  const checkError = ref<unknown>(null);
  /**
   * Counts the checks, like the theme import. A link still loading (up to 15 s) must not fill the
   * page after the user went back, opened it again or put in something else: only the newest
   * check's result counts.
   */
  let lastCheck = 0;
  /** "Bisherige ersetzen …": what HA says of each automation on it; null while asked (Fund 82). */
  const replaceRows = ref<ReplaceRow[] | null>(null);
  const replaceError = ref<unknown>(null);
  let lastReplaceAsk = 0;

  const host = computed(() => {
    if (!sourceUrl.value) return null;
    try {
      return new URL(sourceUrl.value).hostname;
    } catch {
      return null;
    }
  });

  /** The box on the start card: what the user types, pastes or drops. */
  function setInput(next: string): void {
    input.value = next;
  }

  function open(): void {
    isOpen.value = true;
    restart();
  }

  /** Back to the start card, the input kept so a typo can be fixed. */
  function restart(): void {
    lastCheck++;
    lastReplaceAsk++;
    replaceRows.value = null;
    stage.value = "start";
    fetchFailure.value = null;
    preview.value = null;
    checkError.value = null;
    text = "";
    sourceUrl.value = null;
    sourceRaw.value = null;
  }

  function close(): void {
    isOpen.value = false;
    input.value = "";
    restart();
  }

  async function checkInput(): Promise<void> {
    const run = ++lastCheck;
    const link = linkIn(input.value);
    if (!link) {
      await check({ isOk: true, text: input.value, sourceUrl: null }, run, null);
      return;
    }
    stage.value = "checking";
    const got = await fetchBlueprintText({ link });
    if (run === lastCheck) await check(got, run, link);
  }

  async function checkFile(file: Blob): Promise<void> {
    const run = ++lastCheck;
    stage.value = "checking";
    const got = await readBlueprintFile(file);
    if (run === lastCheck) await check(got, run, null);
  }

  async function check(got: FetchResult, run: number, link: string | null): Promise<void> {
    if (!got.isOk) {
      fetchFailure.value = got;
      stage.value = "fetchFailed";
      return;
    }
    // The backend refuses more as well; this spares sending it
    if (new TextEncoder().encode(got.text).length > MAX_BLUEPRINT_BYTES) {
      fetchFailure.value = { isOk: false, problem: FETCH_PROBLEM.tooLarge };
      stage.value = "fetchFailed";
      return;
    }
    stage.value = "checking";
    checkError.value = null;
    try {
      const answer = await checkBlueprintText(got.text);
      if (run !== lastCheck) return;
      text = got.text;
      sourceUrl.value = got.sourceUrl;
      sourceRaw.value = link ?? rawSourceUrlIn(got.text);
      preview.value = answer;
      stage.value = answer.isOk ? "preview" : "refused";
    } catch (error) {
      if (run !== lastCheck) return;
      checkError.value = error;
      stage.value = "start";
    }
  }

  /** Asks what replacing does to the automations on the blueprint there; saves nothing. */
  async function planReplace(): Promise<void> {
    const ask = ++lastReplaceAsk;
    const path = preview.value?.isOk ? preview.value.existingPath : undefined;
    replaceRows.value = null;
    replaceError.value = null;
    if (!path) return;
    try {
      const rows = await askReplace({ text, path });
      if (ask === lastReplaceAsk) replaceRows.value = rows;
    } catch (error) {
      if (ask === lastReplaceAsk) replaceError.value = error;
    }
  }

  /** Saves what was checked; the backend checks the text again. */
  async function save(mode: ImportSaveMode): Promise<BlueprintSummary | null> {
    const current = preview.value;
    if (!current?.isOk || isSaving.value) return null;
    const path = mode === "replace" ? current.existingPath : current.suggestedPath;
    if (!path) return null;
    isSaving.value = true;
    try {
      return await importBlueprint({
        text,
        path,
        allowOverride: mode === "replace",
        sourceUrl: sourceUrl.value,
        // Those the dialog named as standing still; the backend refuses one more (Fund 82)
        ...(mode === "replace" && {
          allowStill: (replaceRows.value ?? []).filter(isStillAfter).map((row) => row.entityId),
        }),
      });
    } finally {
      isSaving.value = false;
    }
  }

  return {
    isOpen,
    stage,
    input,
    setInput,
    fetchFailure,
    preview,
    sourceUrl,
    sourceRaw,
    host,
    isSaving,
    checkError,
    replaceRows,
    replaceError,
    open,
    restart,
    close,
    checkInput,
    checkFile,
    planReplace,
    save,
  };
});
