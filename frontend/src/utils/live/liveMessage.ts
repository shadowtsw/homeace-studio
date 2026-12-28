import { DETAIL_KIND } from "@/constants/detailCache";
import { isRecord } from "@/core/blueprints/import/tree";
import type { StaleScope } from "@/utils/detailCache/staleMarks";

import { readChangedIds, readSwitchedIds } from "./changedIds";
import { readLiveStates, type LiveStates } from "./liveStates";

/** The types of the default message (backend `live.controller.ts`). */
export const LIVE_MESSAGE = {
  changed: "changed",
  skipped: "skipped",
  /** A run of one automation or script started or ended (`entityId`). */
  run: "run",
  /** Values of entities changed (`states`, `isTrimmed`), at most every 2 s. */
  states: "states",
  /** The members of a group or their device classes may have changed. */
  groups: "groups",
} as const;

export type LiveMessage = {
  type: string;
  entityId: string | null;
  values: LiveStates | null;
  /** What a change touched; null: anything may have changed. */
  ids: string[] | null;
  /** The same when all of it was only switched, set or ran; null: a real change. */
  switched: string[] | null;
};

/**
 * A message (`{"type":"changed","ids":["light.a"],"seq":3}`, `{"type":"run","entityId":"automation.x","seq":4}`);
 * unreadable counts as a change.
 */
export function readLiveMessage(message: string | null): LiveMessage {
  try {
    const value: unknown = JSON.parse(message ?? "");
    const parsed = isRecord(value) ? value : null;
    const type = typeof parsed?.type === "string" ? parsed.type : LIVE_MESSAGE.changed;
    return {
      type,
      entityId: typeof parsed?.entityId === "string" ? parsed.entityId : null,
      values: type === LIVE_MESSAGE.states && parsed ? readLiveStates(parsed) : null,
      ids: parsed ? readChangedIds(parsed) : null,
      switched: parsed ? readSwitchedIds(parsed) : null,
    };
  } catch {
    return { type: LIVE_MESSAGE.changed, entityId: null, values: null, ids: null, switched: null };
  }
}

/**
 * What the details remember that may be old after this message (docs/features/detail-cache.md). A
 * message that does not say clearly what it is about makes all of it old.
 */
export function staleAfter({ type, entityId, ids, switched }: LiveMessage): StaleScope[] {
  switch (type) {
    case LIVE_MESSAGE.states:
      return [];
    case LIVE_MESSAGE.groups:
      return [{ kinds: [DETAIL_KIND.dependencies] }];
    case LIVE_MESSAGE.run:
      return entityId ? [{ kinds: [DETAIL_KIND.runs], entityIds: [entityId] }] : [{}];
    case LIVE_MESSAGE.changed:
      if (switched) return [{ kinds: [DETAIL_KIND.runs], entityIds: switched }];
      // Whom an entry uses changes with any other one: its name, or that it is gone
      return ids ? [{ entityIds: ids }, { kinds: [DETAIL_KIND.dependencies] }] : [{}];
    default:
      return [{}];
  }
}
