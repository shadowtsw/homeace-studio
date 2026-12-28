import type { Flow } from "@/types/editor";
import { isSameData, type EntityIdMove } from "@/utils/drafts";

type Config = Record<string, unknown>;

/**
 * How long HA may still answer the config before a save, while it reloads the flow; the backend's
 * save guard allows the same (`OWN_SAVE_WINDOW_MS`).
 */
export const SAVE_LOADING_WINDOW_MS = 30_000;
/** Saves kept per flow within the window, like the backend (`MAX_OWN_SAVES_PER_FLOW`). */
const MAX_SAVES_PER_FLOW = 8;
/** Flows with a save that HA may still be loading; the one saved longest ago goes first. */
export const MAX_FLOWS_LOADING = 20;

/** The saves of one flow that HA may still be loading. */
type SaveChain = {
  /** HA's config before the first save, or the save HA answered last; then what was saved, in order. */
  configs: Config[];
  forgetTimer: ReturnType<typeof setTimeout>;
};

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
   * The last saves, per flow: the user can save one flow, go to the next and save that too, before HA
   * has loaded the first (Fund 127). HA reloads a flow after a save and may still answer an older
   * config for a moment, also to the reload that the own live message starts. Until HA answers the
   * last saved config or one that is none of these, such an answer is not shown; after
   * {@link SAVE_LOADING_WINDOW_MS} it counts as set back in HA (see `forgetLater`).
   */
  const chains = new Map<string, SaveChain>();

  /** The number of a load or reload sent now. */
  const ask = (): number => ++lastAsked;

  /**
   * After the window HA has long loaded the save. Someone may have set the flow back to the config
   * before it meanwhile (HA's editor, a backup), which `newest` would keep hiding: so the save is
   * forgotten and the open flow read once more, and the footer names a change in HA if there are
   * edits (0.17.0, Session 27).
   */
  function forgetLater(entityId: string): ReturnType<typeof setTimeout> {
    return setTimeout(() => {
      chains.delete(entityId);
      onSaveForgotten(entityId);
    }, SAVE_LOADING_WINDOW_MS);
  }

  /** From now on HA's answer counts as it is, also one from before the last save. */
  function forget(entityId: string): void {
    clearTimeout(chains.get(entityId)?.forgetTimer);
    chains.delete(entityId);
  }

  function keep(entityId: string, configs: Config[]): void {
    forget(entityId);
    chains.set(entityId, { configs, forgetTimer: forgetLater(entityId) });
    // Newest last, so the oldest goes first when there are too many
    for (const oldest of chains.keys()) {
      if (chains.size <= MAX_FLOWS_LOADING) break;
      forget(oldest);
    }
  }

  /** HA saved the flow: every answer about it asked before now is older than the save. */
  function noteSave({
    entityId,
    before,
    saved,
  }: {
    entityId: string;
    before: Config;
    saved: Config;
  }): void {
    newestAt.set(entityId, ask());
    const known = chains.get(entityId)?.configs ?? [];
    const last = known.at(-1);
    // Saved again while HA still loads the save before: any of them may be answered now
    const [first = before, ...later] = last && isSameData(last, before) ? known : [before];
    keep(entityId, [first, ...[...later, saved].slice(-MAX_SAVES_PER_FLOW)]);
  }

  /** Flows have new entity IDs: HA may still be loading their saves under those. */
  function move(moves: readonly EntityIdMove[]): void {
    const moved = moves.flatMap(({ from, to }) => {
      const chain = chains.get(from);
      return chain ? [{ from, to, configs: chain.configs }] : [];
    });
    for (const { from } of moved) forget(from);
    for (const { to, configs } of moved) keep(to, configs);
  }

  /**
   * What an answer may show: the flow, the saved config instead of HA's old one right after a
   * save, or null when a newer answer or a save came after it was asked.
   */
  function newest({ asked, loaded }: { asked: number; loaded: Flow }): Flow | null {
    if (asked <= (newestAt.get(loaded.entityId) ?? 0)) return null;
    newestAt.set(loaded.entityId, asked);

    const chain = chains.get(loaded.entityId);
    const saved = chain?.configs.at(-1);
    if (!chain || !saved) return loaded;

    const isAnswer = chain.configs.map((config) => isSameData(config, loaded.config));
    const index = isAnswer.lastIndexOf(true);
    const isLastSave = index === chain.configs.length - 1;
    // HA has loaded the last save and never goes back behind it. Unless the same was there before:
    // then this may be that one, with the saves between still to come
    const isDone = isLastSave && isAnswer.indexOf(true) === index;
    if (index === -1 || isDone) {
      forget(loaded.entityId);
      return loaded;
    }

    if (!isLastSave) chain.configs = chain.configs.slice(index);
    return isLastSave ? loaded : { ...loaded, config: saved };
  }

  return { ask, newest, noteSave, move, forget };
}
