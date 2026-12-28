import { computed, ref, type Ref } from "vue";

import { replaceEntityId } from "@/core/entityIdRefs";
import { useFlowUndoStore } from "@/stores/flowUndoStore";
import type { Flow, FlowChange } from "@/types/editor";
import {
  copyIn,
  dropFrom,
  idCountsIn,
  isSameConfig,
  isSameData,
  keepIn,
  moveIn,
  moveKeys,
  renameIdIn,
  sendDraft,
  type Draft,
  type EntityIdMove,
} from "@/utils/drafts";
import { configPutBack } from "@/utils/flow/putBack";
import { applyEditorChange, type EventDevices } from "@/utils/flow/triggerIdFollow";

type Config = Record<string, unknown>;

/** A flow's edits on their way to HA. */
export type SentFlow = {
  /** HA saved it and has `config` now; edits made since sending stay, on that config. */
  saved: (config: Config) => void;
  /** HA did not save it. */
  failed: () => void;
  /** Its entity ID, also after a rename meanwhile (`SentDraft`). */
  entityId: () => string | null;
};

/**
 * The unsaved edits of automations and scripts (part of `editorStore`), kept per entry, so
 * switching to another entry and back loses nothing; with "Rückgängig" after "Löschen".
 */
export function useFlowDrafts({
  flow,
  isFromBefore = () => false,
}: {
  flow: Readonly<Ref<Flow | null>>;
  /** `flow` is what HA had when it was open last; HA has not answered yet. */
  isFromBefore?: () => boolean;
}) {
  const flowUndo = useFlowUndoStore();
  const drafts = ref<Record<string, Draft<Config>>>({});
  /** What HA has, per edited flow, for "Rückgängig" once another entry is open. */
  const inHa = new Map<string, Config>();
  /**
   * What was sent for the `base` of a draft that went on while it was saved: HA writes the same
   * flow in its own order and spelling, so back at it nothing is left to save.
   */
  const asSent = new Map<string, Config>();

  const openDraft = computed(() => (flow.value ? drafts.value[flow.value.entityId] : undefined));
  /** The open flow with its unsaved edits; what the flow view shows. */
  const editedFlow = computed((): Flow | null => {
    if (!flow.value) return null;
    if (!openDraft.value) return flow.value;

    return { ...flow.value, config: openDraft.value.value };
  });
  const isDirty = computed(() => openDraft.value !== undefined);
  /**
   * HA has another config than when the edits started, and not the one they would save: after a
   * save whose answer was lost (HA away for a moment) HA holds exactly these edits, nobody else
   * changed anything, and the next save goes through (`refuseIfChangedInHa`, 0.17.3). Compared
   * like the server does, without the order of the keys: HA writes a flow's head in its own order.
   * A flow from before says nothing about that: HomeAce may have written it itself since.
   */
  const hasRemoteChange = computed(() => {
    const draft = openDraft.value;
    if (draft === undefined || flow.value === null || isFromBefore()) return false;

    const inHaNow = flow.value.config;
    return !isSameConfig(draft.base, inHaNow) && !isSameConfig(draft.value, inHaNow);
  });
  /** Entries with unsaved edits, for the dot in the list. */
  const unsavedIds = computed(() => new Set(Object.keys(drafts.value)));

  /** What HA has of a flow, open or not. */
  const savedOf = (entityId: string): Config =>
    (flow.value?.entityId === entityId ? flow.value.config : inHa.get(entityId)) ?? {};

  /** Keeps the edits of a flow; edited back to how it was, nothing is left to save. */
  function keep({ entityId, config }: { entityId: string; config: Config }): void {
    const base = drafts.value[entityId]?.base ?? savedOf(entityId);
    const sent = asSent.get(entityId);
    const value = sent && isSameData(config, sent) ? base : config;
    drafts.value = keepIn(drafts.value, { entityId, saved: base, value });
    if (!drafts.value[entityId]) asSent.delete(entityId);
  }

  /**
   * Applies one change to the open flow: a value, or adding, moving, duplicating, disabling or
   * removing a block; trigger IDs and checks follow kind and device (Fund 33). HA sees it on save.
   */
  function applyChange(change: FlowChange, devices?: EventDevices): void {
    if (!flow.value || !editedFlow.value) return;

    const { entityId } = flow.value;
    inHa.set(entityId, flow.value.config);
    const before = editedFlow.value.config;
    const config = applyEditorChange({ config: before, change, devices });
    keep({ entityId, config });

    // "Rückgängig" after "Löschen" (0.17.1), also once another entry is open
    const putBack = configPutBack({
      change,
      before,
      after: config,
      read: () => drafts.value[entityId]?.value ?? savedOf(entityId),
      write: (next) => keep({ entityId, config: next }),
    });
    flowUndo.changed({ flowId: entityId, change, now: config, putBack });
  }

  /**
   * The edits of one flow, open or not, are thrown away or have nowhere to go (it was deleted);
   * "Rückgängig" of a deleted block goes with them.
   */
  function drop(entityId: string): void {
    drafts.value = dropFrom(drafts.value, entityId);
    asSent.delete(entityId);
    flowUndo.drop(entityId);
  }

  /**
   * Flows have new entity IDs ("Entity-ID ändern", or renamed in HA): their edits go along and stay
   * unsaved (Fund 106), all at once. "Rückgängig" of a deleted block ends, since it would put the
   * block back under the old ID.
   */
  function move(moves: readonly EntityIdMove[]): void {
    drafts.value = moveIn(drafts.value, moves);
    for (const kept of [inHa, asSent]) moveKeys(kept, moves);
    for (const { from } of moves) flowUndo.drop(from);
  }

  /**
   * The flow was duplicated with its edits (owner 22.12.): the copy gets them as its own unsaved
   * edits, the original keeps them. `identity` is what makes the copy a flow of its own in HA (its
   * id and alias); the edits never take the original's back. "Rückgängig" stays with the original.
   */
  function copy({ from, to, identity }: EntityIdMove & { identity: Config }): void {
    const own = (config: Config): Config => ({ ...config, ...identity });
    drafts.value = copyIn(drafts.value, { from, to }, (draft) => ({
      ...draft,
      base: own(draft.base),
      value: own(draft.value),
    }));
    const saved = inHa.get(from);
    if (saved && drafts.value[to]) inHa.set(to, own(saved));
  }

  /**
   * An entry got a new entity ID with "Verweise" (Frage 3): every flow's edits name the new one,
   * its own too when it names itself (Punkt 9), like the backend rewrote what HA has saved; they stay
   * unsaved (`renameIdIn`).
   */
  function renameId(move: EntityIdMove): void {
    drafts.value = renameIdIn(drafts.value, move);
    for (const kept of [inHa, asSent]) {
      for (const [entityId, config] of kept) {
        kept.set(entityId, replaceEntityId({ value: config, ...move }) as Config);
      }
    }
  }

  /**
   * The flow was renamed and HA has the name as its alias now (Fund 104): the edits stay and go on
   * from it, so the footer does not call it a change in HA and a save does not write the old name
   * back. An alias the user changed in the draft stays theirs.
   */
  function renamed({ entityId, name }: { entityId: string; name: string }): void {
    const draft = drafts.value[entityId];
    if (!draft) return;

    const isOwnAlias = draft.value.alias !== draft.base.alias;
    const base = { ...draft.base, alias: name };
    const value = isOwnAlias ? draft.value : { ...draft.value, alias: name };
    drafts.value = { ...drafts.value, [entityId]: { ...draft, base, value } };
    const saved = inHa.get(entityId);
    if (saved) inHa.set(entityId, { ...saved, alias: name });
  }

  /** The edits go to HA; saved, "Rückgängig" of what was deleted before ends. */
  function send(entityId: string): SentFlow {
    const undo = flowUndo.send(entityId);
    asSent.delete(entityId);
    const sent = drafts.value[entityId]?.value;
    const sending = sendDraft({ drafts, entityId });

    return {
      saved: (config) => {
        const id = sending.entityId();
        if (id) inHa.set(id, config);
        undo.saved();
        if (sending.saved(config) && id && sent) asSent.set(id, sent);
      },
      failed: () => {
        undo.failed();
        sending.failed();
      },
      entityId: sending.entityId,
    };
  }

  return {
    openDraft,
    editedFlow,
    isDirty,
    hasRemoteChange,
    unsavedIds,
    applyChange,
    drop,
    move,
    copy,
    renameId,
    idCounts: (entityId: string) => idCountsIn(drafts.value, entityId),
    renamed,
    send,
  };
}
