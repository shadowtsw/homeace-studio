import { HttpException, Inject, Injectable, Logger } from "@nestjs/common";

import { FlowWriteGate } from "../../editor/flow-write-gate";
import { HaCommandError } from "../../ha/ha-command.error";
import { HaRestError } from "../../ha/ha-rest.service";
import { ENTRY_REPOSITORY, RUN_KINDS } from "../entries.constants";
import type { Entry } from "../entry.model";
import type { EntryRepository } from "../repositories/entry.repository";
import { NameInFileService, type AlignOutcome } from "./name-in-file.service";

/**
 * Entries aligned in one request at most. HA writes the whole automations.yaml (scripts.yaml …) and
 * reloads the entry for each one, one after the other, about a second each on a slow HA: 25 keep a
 * request well under a minute, so the page shows progress between requests and an aborted request
 * leaves at most 25 open questions. The page sends more in parts of this size.
 */
export const ALIGN_NAMES_MAX = 25;

/** One row of the card as the page showed it: the entry's name and the name in its file. */
export type AlignItem = { entityId: string; name: string; alias: string };

/**
 * What happened to one entry: `written`; `same` (nothing differs any more); `changed` (the name or
 * the file is not what the page showed: nothing written); `kept` (HomeAce may not write the file);
 * `failed` (HA refused or did not answer); `notTried` (an earlier one lost HA, so nothing more ran).
 */
export type AlignResult = { entityId: string; result: AlignOutcome | "failed" | "notTried" };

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
   * could lose one. A refusal of one entry goes on with the next; a lost HA stops the rest.
   */
  async align(items: readonly AlignItem[]): Promise<AlignResult[]> {
    // What kind each entry is; its name and its file are read again right before each write
    const entries = new Map((await this.entries.findAll()).map((e) => [e.entityId, e]));
    const results: AlignResult[] = [];
    const seen = new Set<string>();
    let isStopped = false;

    for (const item of items) {
      if (seen.has(item.entityId)) continue;
      seen.add(item.entityId);
      if (isStopped) {
        results.push({ entityId: item.entityId, result: "notTried" });
        continue;
      }
      try {
        const result = await this.alignOne({ entry: entries.get(item.entityId), item });
        results.push({ entityId: item.entityId, result });
      } catch (error) {
        this.logger.warn(`Name of ${item.entityId} not aligned: ${String(error)}`);
        results.push({ entityId: item.entityId, result: "failed" });
        isStopped = !isRefusal(error);
      }
    }
    return results;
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
      const ownName = await this.entries.findOwnName(entry.entityId);
      if (ownName !== item.name) return "changed";
      return this.names.align({ entry: { ...entry, ownName }, alias: item.alias });
    };
    return RUN_KINDS.has(entry.kind) ? this.flowWrites.run(entry.entityId, run) : run();
  }
}
