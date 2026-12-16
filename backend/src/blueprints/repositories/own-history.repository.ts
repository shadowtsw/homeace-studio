import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";

import { Logger } from "@nestjs/common";

import type { BlueprintDomain } from "../../core/blueprints/import/blueprintFormat";
import {
  OWN_HISTORY_MAX_LENGTH,
  emptyOwnHistory,
  indexOfHistory,
  type OwnHistory,
  type OwnHistoryIndex,
} from "../own/own-history";

export const OWN_HISTORY_REPOSITORY = Symbol("OWN_HISTORY_REPOSITORY");
export const OWN_HISTORY_DIR = Symbol("OWN_HISTORY_DIR");
/** Next to the overlay: in the add-on `/config/blueprint-versions` (part of HA backups). */
export const OWN_HISTORY_FOLDER = "blueprint-versions";

export type OwnHistoryKey = { domain: BlueprintDomain; path: string };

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
}

const zip = promisify(gzip);
const unzip = promisify(gunzip);
const FILE_NOT_FOUND = "ENOENT";
const SUFFIX = ".json.gz";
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

  constructor(
    private readonly dir: string,
    readonly maxLength = OWN_HISTORY_MAX_LENGTH,
  ) {}

  async read(key: OwnHistoryKey): Promise<OwnHistory | null> {
    return this.readFile(this.pathOf(key));
  }

  update({ change, ...key }: UpdateOwnHistoryOptions): Promise<OwnHistory> {
    const path = this.pathOf(key);
    return this.queued(path, async () => {
      const stored = await this.readFile(path);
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
    for (const name of names.filter((item) => item.endsWith(SUFFIX))) {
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
      const why = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Version file ${this.nameOf(path)} cannot be read, left as it is: ${why}`);
      return null;
    }
  }

  /** A history file for the log: its name and its blueprint (`automation homeace/a.yaml`). */
  private nameOf(path: string): string {
    const name = basename(path);
    const [domain = "", encoded = ""] = name.slice(0, -SUFFIX.length).split(/-(.*)/s);
    const blueprint = Buffer.from(encoded, "base64url").toString("utf8");
    return JSON.stringify(`${name} (${domain} ${blueprint})`);
  }

  /** The path in the file name, encoded so any path gives a valid name. */
  private pathOf({ domain, path }: OwnHistoryKey): string {
    return join(this.dir, `${domain}-${Buffer.from(path, "utf8").toString("base64url")}${SUFFIX}`);
  }

  private async readFile(path: string): Promise<OwnHistory | null> {
    try {
      const zipped = await readFile(path);
      const text = await unzip(zipped);
      return JSON.parse(text.toString("utf8")) as OwnHistory;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === FILE_NOT_FOUND) return null;
      throw error;
    }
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
}

const keyOf = ({ domain, path }: OwnHistoryKey): string => `${domain}:${path}`;

function copy<T>(value: T): T {
  return value === null ? value : (JSON.parse(JSON.stringify(value)) as T);
}
