import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";

import type { BlueprintDomain } from "../../core/blueprints/blueprintFormat";
import { emptyOwnHistory, type OwnHistory } from "../own/own-history";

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
  read(key: OwnHistoryKey): Promise<OwnHistory | null>;
  /** Changes one history; changes of the same history wait for each other. */
  update(options: UpdateOwnHistoryOptions): Promise<OwnHistory>;
  /** Every history of a domain, to find the one a frozen copy belongs to. */
  list(domain: BlueprintDomain): Promise<OwnHistory[]>;
  remove(key: OwnHistoryKey): Promise<void>;
}

const zip = promisify(gzip);
const unzip = promisify(gunzip);
const FILE_NOT_FOUND = "ENOENT";
const SUFFIX = ".json.gz";
const TEMP_SUFFIX = ".tmp";

/** One gzipped JSON file per own blueprint, like the versions of automations. */
export class FileOwnHistoryRepository implements OwnHistoryRepository {
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(private readonly dir: string) {}

  async read(key: OwnHistoryKey): Promise<OwnHistory | null> {
    return this.readFile(this.pathOf(key));
  }

  update({ change, ...key }: UpdateOwnHistoryOptions): Promise<OwnHistory> {
    const path = this.pathOf(key);
    return this.queued(path, async () => {
      const changed = change((await this.readFile(path)) ?? emptyOwnHistory(key));
      await mkdir(this.dir, { recursive: true });
      await writeFile(path + TEMP_SUFFIX, await zip(JSON.stringify(changed)));
      await rename(path + TEMP_SUFFIX, path);
      return changed;
    });
  }

  async list(domain: BlueprintDomain): Promise<OwnHistory[]> {
    let names: string[];
    try {
      names = await readdir(this.dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === FILE_NOT_FOUND) return [];
      throw error;
    }
    const prefix = `${domain}-`;
    const files = names.filter((name) => name.startsWith(prefix) && name.endsWith(SUFFIX));
    const histories = await Promise.all(files.map((name) => this.readFile(join(this.dir, name))));
    return histories.filter((history): history is OwnHistory => history !== null);
  }

  remove(key: OwnHistoryKey): Promise<void> {
    const path = this.pathOf(key);
    return this.queued(path, () => rm(path, { force: true }));
  }

  /** The path in the file name, encoded so any path gives a valid name. */
  private pathOf({ domain, path }: OwnHistoryKey): string {
    return join(this.dir, `${domain}-${Buffer.from(path, "utf8").toString("base64url")}${SUFFIX}`);
  }

  private async readFile(path: string): Promise<OwnHistory | null> {
    try {
      return JSON.parse((await unzip(await readFile(path))).toString("utf8")) as OwnHistory;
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
 * longest ago drops out beyond that number; the one just changed always stays.
 */
export class MemoryOwnHistoryRepository implements OwnHistoryRepository {
  /** In the order of their last change, the oldest first. */
  private readonly histories = new Map<string, OwnHistory>();

  constructor(private readonly maxHistories = Number.POSITIVE_INFINITY) {}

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

  list(domain: BlueprintDomain): Promise<OwnHistory[]> {
    return Promise.resolve(
      [...this.histories.values()]
        .filter((history) => history.domain === domain)
        .map((history) => copy(history)),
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
