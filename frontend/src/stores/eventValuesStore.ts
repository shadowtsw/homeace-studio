import { defineStore } from "pinia";
import { ref } from "vue";

import { fetchEventValues } from "@/services/editorService";
import {
  readCombo,
  readEventValueHistory,
  type EventCombo,
  type EventValueHistory,
} from "@/utils/flow/eventValues";
import type { LiveState } from "@/utils/live/liveStates";

/** How a history is: being read, there, or not readable (then only what comes live counts). */
export type EventHistoryStatus = "loading" | "ready" | "failed";

type Entry = { status: EventHistoryStatus; history: EventValueHistory | null; loadedAt: number };

/** One event that came while the app was open: its kind and values. */
export type LearnedEvent = { eventType: string; values: EventCombo };

/** A history is read again after this long; what came live meanwhile is kept apart anyway. */
export const EVENT_HISTORY_KEEP_MS = 5 * 60_000;
/** A history that could not be read is tried again only after this long, not at every menu. */
export const EVENT_HISTORY_RETRY_MS = 30_000;
/** At most this many events per entity are kept from the live updates, the newest. */
export const LEARNED_MAX = 50;
/** At most this many entities are kept at all; the oldest go first. */
const ENTITIES_MAX = 30;

/**
 * Values of event entities (0.17.0, Fund 18): HA's history of the last days, read once per entity
 * when it is dragged or its menu opens, and every event that comes live meanwhile ("Fehlt eine
 * Taste? Drück sie jetzt"). The menus build their choices from here, so a press shows at once.
 */
export const useEventValuesStore = defineStore("eventValues", () => {
  const entries = ref<Record<string, Entry>>({});
  const learned = ref<Record<string, LearnedEvent[]>>({});
  const running = new Map<string, Promise<EventValueHistory | null>>();

  function forget(): void {
    const ids = Object.keys(entries.value);
    if (ids.length <= ENTITIES_MAX) return;
    const oldest = ids.sort(
      (first, second) =>
        (entries.value[first]?.loadedAt ?? 0) - (entries.value[second]?.loadedAt ?? 0),
    );
    const rest = { ...entries.value };
    for (const id of oldest.slice(0, ids.length - ENTITIES_MAX)) delete rest[id];
    entries.value = rest;
  }

  /** Reads the history of an event entity, unless it was read a moment ago or is being read. */
  function load(entityId: string): Promise<EventValueHistory | null> {
    const known = entries.value[entityId];
    if (known?.status === "ready" && Date.now() - known.loadedAt < EVENT_HISTORY_KEEP_MS) {
      return Promise.resolve(known.history);
    }
    if (known?.status === "failed" && Date.now() - known.loadedAt < EVENT_HISTORY_RETRY_MS) {
      return Promise.resolve(null);
    }
    const already = running.get(entityId);
    if (already) return already;

    entries.value = {
      ...entries.value,
      [entityId]: { status: "loading", history: known?.history ?? null, loadedAt: Date.now() },
    };
    const reading = fetchEventValues(entityId)
      .then((raw) => {
        const history = readEventValueHistory(raw);
        const isOwn = history?.entityId === entityId;
        entries.value = {
          ...entries.value,
          [entityId]: {
            status: isOwn ? "ready" : "failed",
            history: isOwn ? history : null,
            loadedAt: Date.now(),
          },
        };
        return isOwn ? history : null;
      })
      .catch(() => {
        entries.value = {
          ...entries.value,
          [entityId]: { status: "failed", history: null, loadedAt: Date.now() },
        };
        return null;
      })
      .finally(() => {
        running.delete(entityId);
        forget();
      });
    running.set(entityId, reading);

    return reading;
  }

  /** The events of event entities in a batch of the live updates, kept per entity. */
  function learn(states: readonly LiveState[]): void {
    let next: Record<string, LearnedEvent[]> | null = null;
    for (const state of states) {
      if (!state.events?.length) continue;
      const events = state.events.flatMap((event): LearnedEvent[] => {
        const values = readCombo(event.values);
        return values ? [{ eventType: event.eventType, values }] : [];
      });
      next ??= { ...learned.value };
      next[state.entityId] = [...(next[state.entityId] ?? []), ...events].slice(-LEARNED_MAX);
    }
    if (next) learned.value = next;
  }

  return {
    entries,
    learned,
    load,
    learn,
    historyOf: (entityId: string): EventValueHistory | null =>
      entries.value[entityId]?.history ?? null,
    statusOf: (entityId: string): EventHistoryStatus | null =>
      entries.value[entityId]?.status ?? null,
    learnedOf: (entityId: string): readonly LearnedEvent[] => learned.value[entityId] ?? [],
  };
});
