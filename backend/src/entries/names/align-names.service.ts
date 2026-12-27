import { HttpException, Inject, Injectable, Logger } from "@nestjs/common";

import { logError } from "../../common/utils/log-text";
import { FlowWriteGate } from "../../editor/flow-write-gate";
import { HaCommandError } from "../../ha/ha-command.error";
import { HaRestError } from "../../ha/ha-rest.service";
import { ENTRY_REPOSITORY, RUN_KINDS } from "../entries.constants";
import type { Entry } from "../entry.model";
import type { EntryRepository } from "../repositories/entry.repository";
import { NameInFileService, type AlignOutcome } from "./name-in-file.service";

/** One row of the card as the page showed it: the entry's name and the name in its file. */
export type AlignItem = { entityId: string; name: string; alias: string };

/**
 * What happened to one entry: `written`; `same` (nothing differs any more); `changed` (the name or
 * the file is not what the page showed: nothing written); `kept` (HomeAce may not write the file);
 * `failed` (HA refused or did not answer); `notTried` (an earlier one lost HA, so nothing more ran);
 * `later` (the time of this request was up: not tried, the page sends the row again).
 */
export type AlignResult = {
  entityId: string;
  result: AlignOutcome | "failed" | "notTried" | "later";
};

/**
 * How long one request starts new rows. The page waits 60 s for an answer, and on a slow Home
 * Assistant one row takes seconds (measured: 25 rows over 60 s at a fifth of a core, the page gave
 * up while the server wrote on). After this time the rest comes back as `later`, so the answer
 * arrives well before the page stops waiting; the row in work is always finished.
 */
export const ALIGN_PART_MS = 20_000;

/** HA said no to this one entry; the next ones may still work. Anything else stops the run. */
function isRefusal(error: unknown): boolean {
  return (
    error instanceof HttpException ||
    error instanceof HaCommandError ||
    error instanceof HaRestError
  );
}

/**
 * "Alle angleichen" and "Angleichen" (0.17.3, questions 4 and 4b): writes each entry's name into its
 * own file, the same writing as a rename (`NameInFileService`), flows under the lock of their own
 * blueprint like a rename (Fund 99). Only the name changes in a file, and only while the file still
 * says what the page showed. Each written entry gets a version (flows, scenes), the way back.
 */
@Injectable()
export class AlignNamesService {
  private readonly logger = new Logger(AlignNamesService.name);

  constructor(
    @Inject(ENTRY_REPOSITORY) private readonly entries: EntryRepository,
    private readonly names: NameInFileService,
    private readonly flowWrites: FlowWriteGate,
  ) {}

  /**
   * One entry after the other, never side by side: HA writes the whole file each time, two at once
   * could lose one. A refusal of one entry goes on with the next; a lost HA stops the rest. Once
   * {@link ALIGN_PART_MS} have passed no further row is started (`later`); the first one always
   * runs, so every request gets one row further. `clock`: the time in ms, for tests.
   */
  async align(items: readonly AlignItem[], clock: () => number = Date.now): Promise<AlignResult[]> {
    const endsAt = clock() + ALIGN_PART_MS;
    // What kind each entry is; its name and its file are read again right before each write
    const entries = new Map((await this.entries.findAll()).map((e) => [e.entityId, e]));
    const results: AlignResult[] = [];
    const seen = new Set<string>();
    let isStopped = false;

    for (const item of items) {
      if (seen.has(item.entityId)) continue;
      seen.add(item.entityId);
      if (!isStopped && results.length > 0 && clock() >= endsAt) {
        results.push({ entityId: item.entityId, result: "later" });
        continue;
      }
      const result = isStopped ? "notTried" : await this.tryOne(entries.get(item.entityId), item);
      results.push({ entityId: item.entityId, result: result === "lost" ? "failed" : result });
      if (result === "lost") isStopped = true;
      // Not written: the file is not what the card showed, or nobody knows. The check-up reads it
      // again instead of showing what it remembers (Session 151, note A)
      if (result !== "written") this.names.checked$.next(item.entityId);
    }
    return results;
  }

  /** `failed`: HA said no to this entry; `lost`: HA is gone, the rows after it are not tried. */
  private async tryOne(
    entry: Entry | undefined,
    item: AlignItem,
  ): Promise<AlignOutcome | "failed" | "lost"> {
    try {
      return await this.alignOne({ entry, item });
    } catch (error) {
      this.logger.warn(`Name of ${item.entityId} not aligned: ${logError(error)}`);
      return isRefusal(error) ? "failed" : "lost";
    }
  }

  /**
   * Renamed or gone since the page read it: nothing is written, the card reads again. The name is the
   * one the user gave the entry in HA's registry, read right before the write, so a rename in another
   * window while earlier rows ran never brings the older name into the file (Session 151, note C).
   */
  private alignOne({
    entry,
    item,
  }: {
    entry: Entry | undefined;
    item: AlignItem;
  }): Promise<AlignOutcome> {
    if (!entry?.isInRegistry) return Promise.resolve("changed");
    const run = async (): Promise<AlignOutcome> => {
      const ownName = (await this.entries.findNames(entry.entityId)).ownName;
      if (ownName !== item.name) return "changed";
      return this.names.align({ entry: { ...entry, ownName }, alias: item.alias });
    };
    return RUN_KINDS.has(entry.kind) ? this.flowWrites.run(entry.entityId, run) : run();
  }
}
