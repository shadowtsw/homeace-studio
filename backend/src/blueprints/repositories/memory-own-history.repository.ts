import {
  indexOfHistory,
  emptyOwnHistory,
  OWN_HISTORY_MAX_LENGTH,
  type OwnHistory,
  type OwnHistoryIndex,
} from "../own/own-history";
import type { BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";
import type { OwnHistoryRepository, UpdateOwnHistoryOptions } from "./own-history.repository";
import type { OwnHistoryKey } from "./own-history-files";

/**
 * The demo keeps the versions in memory, like its overlay. With `maxHistories` the history changed
 * longest ago drops out beyond that number; the one just changed always stays. `maxLength` is
 * smaller there (`DEMO_LIMITS`), so all histories together stay well within the demo app's memory.
 */
export class MemoryOwnHistoryRepository implements OwnHistoryRepository {
  /** In the order of their last change, the oldest first. */
  private readonly histories = new Map<string, OwnHistory>();

  constructor(
    private readonly maxHistories = Number.POSITIVE_INFINITY,
    readonly maxLength = OWN_HISTORY_MAX_LENGTH,
  ) {}

  read(key: OwnHistoryKey): Promise<OwnHistory | null> {
    return Promise.resolve(copy(this.histories.get(keyOf(key)) ?? null));
  }

  update({ change, ...key }: UpdateOwnHistoryOptions): Promise<OwnHistory> {
    const changed = change(copy(this.histories.get(keyOf(key)) ?? null) ?? emptyOwnHistory(key));
    this.histories.delete(keyOf(key));
    this.histories.set(keyOf(key), copy(changed));
    for (const oldest of this.histories.keys()) {
      if (this.histories.size <= this.maxHistories) break;
      this.histories.delete(oldest);
    }
    return Promise.resolve(copy(changed));
  }

  list(domain: BlueprintDomain): Promise<OwnHistoryIndex[]> {
    return Promise.resolve(
      [...this.histories.values()]
        .filter((history) => history.domain === domain)
        .map((history) => indexOfHistory(history)),
    );
  }

  remove(key: OwnHistoryKey): Promise<void> {
    this.histories.delete(keyOf(key));
    return Promise.resolve();
  }

  /** In memory (the demo) no history is ever unreadable. */
  restart(): Promise<string | null> {
    return Promise.resolve(null);
  }

  requireNoBrokenMain(): Promise<void> {
    return Promise.resolve();
  }
}

const keyOf = ({ domain, path }: OwnHistoryKey): string => `${domain}:${path}`;

function copy<T>(value: T): T {
  return value === null ? value : (JSON.parse(JSON.stringify(value)) as T);
}
