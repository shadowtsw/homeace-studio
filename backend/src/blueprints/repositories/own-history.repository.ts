import type { BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";
import type { OwnHistory, OwnHistoryIndex } from "../own/own-history";
import type { OwnHistoryKey } from "./own-history-files";

export type { OwnHistoryKey } from "./own-history-files";

export const OWN_HISTORY_REPOSITORY = Symbol("OWN_HISTORY_REPOSITORY");
export const OWN_HISTORY_DIR = Symbol("OWN_HISTORY_DIR");
/** Next to the overlay: in the add-on `/config/blueprint-versions` (part of HA backups). */
export const OWN_HISTORY_FOLDER = "blueprint-versions";

export type UpdateOwnHistoryOptions = OwnHistoryKey & {
  change: (history: OwnHistory) => OwnHistory;
};

/** `isStale`: whether the history as stored now is still one to keep aside; `why` for the log. */
export type PutAsideOptions = OwnHistoryKey & {
  isStale: (history: OwnHistory) => boolean;
  why: string;
};

/** The versions of own blueprints, one history per main file. */
export interface OwnHistoryRepository {
  /** All versions of one blueprint together at most, as the length of their JSON text. */
  readonly maxLength: number;
  read(key: OwnHistoryKey): Promise<OwnHistory | null>;
  /** Changes one history; changes of the same history wait for each other. */
  update(options: UpdateOwnHistoryOptions): Promise<OwnHistory>;
  /**
   * The index of every history of a domain (paths, numbers, copies, name; no recipes), to find the
   * one a frozen copy belongs to and to mark list rows.
   */
  list(domain: BlueprintDomain): Promise<OwnHistoryIndex[]>;
  remove(key: OwnHistoryKey): Promise<void>;
  /**
   * "Versionsgeschichte neu beginnen" (finding 6 v2): a history file that cannot be read is kept
   * aside under another name (never deleted), so the next save starts a new history. Answers that
   * name; null when the history can be read or is not there (nothing is touched).
   */
  restart(key: OwnHistoryKey): Promise<string | null>;
  /**
   * Refuses a new history for a frozen copy of a main file whose history cannot be read (finding 6
   * v2); asked before a new file is written into HA (counter-review G9).
   *
   * @throws OwnHistoryBrokenError naming the main file's history.
   */
  requireNoBrokenMain(key: OwnHistoryKey): Promise<void>;
  /**
   * Keeps a readable history aside as `<name>.orphan-<day>` (never deleted) while `isStale` holds
   * for it (Fund 118). Answers that name; null when it is not there, cannot be read or does not hold.
   */
  putAside(options: PutAsideOptions): Promise<string | null>;
}

export { FileOwnHistoryRepository } from "./file-own-history.repository";
export { MemoryOwnHistoryRepository } from "./memory-own-history.repository";
