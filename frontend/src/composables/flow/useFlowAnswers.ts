import type { Flow } from "@/types/editor";
import { isSameData } from "@/utils/drafts";

type Config = Record<string, unknown>;

/**
 * How long HA may still answer the config before a save, while it reloads the flow; the backend's
 * save guard allows the same (`OWN_SAVE_WINDOW_MS`).
 */
export const SAVE_LOADING_WINDOW_MS = 30_000;

/**
 * Which of HA's answers about a flow count (part of `editorStore`): a late or old one never
 * replaces a newer one or the last save.
 */
export function useFlowAnswers({
  onSaveForgotten,
}: {
  /** {@link SAVE_LOADING_WINDOW_MS} after a save; see `forgetSaveLater`. */
  onSaveForgotten: (entityId: string) => void;
}) {
  /**
   * Every load and reload of a flow gets the next number. Per flow, an answer only counts when it
   * was asked after the newest one shown and after the last save: a reload sent before a save that
   * answers after it carries the old flow, and the next save would write it back over the newer
   * one (0.16.3, Session 25).
   */
  let lastAsked = 0;
  const newestAt = new Map<string, number>();
  /**
   * The last save: HA's config before it and the saved one. HA reloads the flow after a save and
   * may still answer the old config for a moment, also to the reload that the own live message
   * starts. Until HA answers the saved config or another one, such an answer is not shown; after
   * {@link SAVE_LOADING_WINDOW_MS} it counts as set back in HA (see `forgetSaveLater`).
   */
  let lastSave: { entityId: string; before: Config; saved: Config } | null = null;
  let forgetSaveTimer: ReturnType<typeof setTimeout> | undefined;

  /** The number of a load or reload sent now. */
  const ask = (): number => ++lastAsked;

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
      if (save) onSaveForgotten(save.entityId);
    }, SAVE_LOADING_WINDOW_MS);
  }

  /** HA saved the flow: every answer about it asked before now is older than the save. */
  function noteSave(save: { entityId: string; before: Config; saved: Config }): void {
    newestAt.set(save.entityId, ask());
    lastSave = save;
    forgetSaveLater();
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
      isSameData(loaded.config, save.before) && !isSameData(save.before, save.saved);
    if (isOldConfig) return { ...loaded, config: save.saved };
    lastSave = null;

    return loaded;
  }

  return { ask, newest, noteSave };
}
