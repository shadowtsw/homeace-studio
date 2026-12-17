import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";

import { Logger } from "@nestjs/common";

import type { BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";
import { OwnHistoryBrokenError } from "../own/own-history-broken.error";
import {
  OWN_HISTORY_MAX_LENGTH,
  emptyOwnHistory,
  indexOfHistory,
  type OwnHistory,
  type OwnHistoryIndex,
} from "../own/own-history";
import {
  brokenFileName,
  historyFileForLog,
  historyFileName,
  isCopyNameOf,
  isHistoryOf,
  keyOfHistoryFile,
  HISTORY_FILE_SUFFIX,
  type OwnHistoryKey,
} from "./own-history-files";

export type { OwnHistoryKey } from "./own-history-files";

export const OWN_HISTORY_REPOSITORY = Symbol("OWN_HISTORY_REPOSITORY");
export const OWN_HISTORY_DIR = Symbol("OWN_HISTORY_DIR");
/** Next to the overlay: in the add-on `/config/blueprint-versions` (part of HA backups). */
export const OWN_HISTORY_FOLDER = "blueprint-versions";

export type UpdateOwnHistoryOptions = OwnHistoryKey & {
  change: (history: OwnHistory) => OwnHistory;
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
}

const zip = promisify(gzip);
const unzip = promisify(gunzip);
const FILE_NOT_FOUND = "ENOENT";
const TEMP_SUFFIX = ".tmp";

/**
 * One gzipped JSON file per own blueprint, like the versions of automations. The index of all of
 * them is read once and then kept in step with every change, so listing never reads the recipes
 * again. Only HomeAce writes these files.
 */
export class FileOwnHistoryRepository implements OwnHistoryRepository {
  private readonly logger = new Logger(FileOwnHistoryRepository.name);
  private readonly queues = new Map<string, Promise<unknown>>();
  /** By file path; null until the folder was read once. */
  private index: Map<string, OwnHistoryIndex> | null = null;
  private indexLoading: Promise<Map<string, OwnHistoryIndex>> | null = null;
  /** History files that cannot be read, by file path: kept as they are until a restart. */
  private readonly broken = new Map<string, OwnHistoryKey>();

  constructor(
    private readonly dir: string,
    readonly maxLength = OWN_HISTORY_MAX_LENGTH,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async read(key: OwnHistoryKey): Promise<OwnHistory | null> {
    return this.readFile(this.pathOf(key));
  }

  update({ change, ...key }: UpdateOwnHistoryOptions): Promise<OwnHistory> {
    const path = this.pathOf(key);
    return this.queued(path, async () => {
      const stored = await this.readFile(path);
      if (!stored) await this.requireNoBrokenMain(key);
      const changed = change(stored ?? emptyOwnHistory(key));
      await mkdir(this.dir, { recursive: true });
      const zipped = await zip(JSON.stringify(changed));
      await writeFile(path + TEMP_SUFFIX, zipped);
      await rename(path + TEMP_SUFFIX, path);
      const entry = indexOfHistory(changed);
      this.changeIndex((index) => index.set(path, entry));
      return changed;
    });
  }

  async list(domain: BlueprintDomain): Promise<OwnHistoryIndex[]> {
    const index = await this.loadIndex();
    return [...index.values()].filter((item) => item.domain === domain);
  }

  remove(key: OwnHistoryKey): Promise<void> {
    const path = this.pathOf(key);
    return this.queued(path, async () => {
      await rm(path, { force: true });
      this.changeIndex((index) => index.delete(path));
    });
  }

  async restart(key: OwnHistoryKey): Promise<string | null> {
    // A frozen copy shows the note of its broken main file: that one starts anew (counter-review G5)
    const path = (await this.brokenMainOf(key)) ?? this.pathOf(key);
    return this.queued(path, async () => {
      try {
        await this.readFile(path);
        return null;
      } catch (error) {
        if (!(error instanceof OwnHistoryBrokenError)) throw error;
      }
      const taken = new Set(await readdir(this.dir));
      const name = brokenFileName({ name: basename(path), day: this.now(), taken });
      await rename(path, join(this.dir, name));
      this.broken.delete(path);
      this.changeIndex((index) => index.delete(path));
      this.logger.warn(`Version file ${historyFileForLog(basename(path))} kept aside as ${name}`);
      return name;
    });
  }

  /**
   * A frozen copy whose main file's history cannot be read gets no history of its own (finding 6
   * v2): it would stand apart from its blueprint for good.
   */
  async requireNoBrokenMain(key: OwnHistoryKey): Promise<void> {
    const path = await this.brokenMainOf(key);
    if (path) throw new OwnHistoryBrokenError(basename(path), `its frozen copy ${key.path} waits`);
  }

  /** The broken history file of the main file `key` is a frozen copy of; null when there is none. */
  private async brokenMainOf(key: OwnHistoryKey): Promise<string | null> {
    await this.loadIndex();
    for (const [path, main] of this.broken) {
      if (main.domain === key.domain && isCopyNameOf({ main: main.path, path: key.path })) {
        return path;
      }
    }
    return null;
  }

  /** A change while the index is still being read is applied once it is there, never lost. */
  private changeIndex(change: (index: Map<string, OwnHistoryIndex>) => void): void {
    if (this.index) change(this.index);
    else void this.indexLoading?.then(change, () => undefined);
  }

  /** Reads every history once (at the first list) and keeps only its index. */
  private loadIndex(): Promise<Map<string, OwnHistoryIndex>> {
    if (this.index) return Promise.resolve(this.index);
    this.indexLoading ??= this.readIndex().then(
      (index) => {
        this.index = index;
        return index;
      },
      (error: unknown) => {
        this.indexLoading = null;
        throw error;
      },
    );
    return this.indexLoading;
  }

  private async readIndex(): Promise<Map<string, OwnHistoryIndex>> {
    let names: string[];
    try {
      names = await readdir(this.dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === FILE_NOT_FOUND) return new Map();
      throw error;
    }
    const index = new Map<string, OwnHistoryIndex>();
    for (const name of names.filter((item) => item.endsWith(HISTORY_FILE_SUFFIX))) {
      const path = join(this.dir, name);
      // One at a time: a large history is in memory only while it is read
      const entry = await this.indexEntryOf(path);
      if (entry) index.set(path, entry);
    }
    return index;
  }

  /**
   * The index entry of one history file; null for one that is gone or cannot be read (empty or cut
   * off by a power loss, or not a history). Such a file is left as it is and named in the log: one
   * unreadable file must not keep every blueprint out of the list (review 16.12., finding 6). Its
   * own blueprint still cannot be read or saved (`read`, `update` throw), so nothing overwrites it.
   */
  private async indexEntryOf(path: string): Promise<OwnHistoryIndex | null> {
    try {
      const history = await this.readFile(path);
      return history ? indexOfHistory(history) : null;
    } catch (error) {
      // Not "broken" either way: one file the system cannot open now keeps no list out (G10)
      const [file, why] =
        error instanceof OwnHistoryBrokenError
          ? [error.file, error.why]
          : [basename(path), `not readable now: ${String(error)}`];
      this.logger.warn(
        `Version file ${historyFileForLog(file)} cannot be read, left as it is: ${why}`,
      );
      return null;
    }
  }

  private pathOf(key: OwnHistoryKey): string {
    return join(this.dir, historyFileName(key));
  }

  /**
   * One history; null when there is none. A file that cannot be read (empty, cut off, no gzip, no
   * history of this blueprint inside) throws `OwnHistoryBrokenError` and is remembered as broken;
   * an error of the file system itself is thrown as it is.
   */
  private async readFile(path: string): Promise<OwnHistory | null> {
    let raw: Buffer;
    try {
      raw = await readFile(path);
    } catch (error) {
      // Only a missing file means "none"; any other error of the file system (EACCES, EMFILE) is
      // passed on: a passing fault must not make a sound history "broken" (counter-review G10)
      if ((error as NodeJS.ErrnoException).code === FILE_NOT_FOUND) return null;
      throw error;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse((await unzip(raw)).toString("utf8"));
    } catch (error) {
      throw this.brokenFile(path, error instanceof Error ? error.message : String(error));
    }
    if (!isHistoryOf(parsed, keyOfHistoryFile(basename(path)))) {
      throw this.brokenFile(path, "no history of this blueprint inside");
    }
    this.broken.delete(path);
    return parsed;
  }

  private brokenFile(path: string, why: string): OwnHistoryBrokenError {
    const key = keyOfHistoryFile(basename(path));
    if (key) this.broken.set(path, key);
    return new OwnHistoryBrokenError(basename(path), why);
  }

  private queued<T>(path: string, task: () => Promise<T>): Promise<T> {
    const next = (this.queues.get(path) ?? Promise.resolve()).then(task);
    // A failed change must not block the ones after it
    this.queues.set(
      path,
      next.catch(() => undefined),
    );
    return next;
  }
}

export { MemoryOwnHistoryRepository } from "./memory-own-history.repository";
