import { Inject, Injectable } from "@nestjs/common";

import {
  BLUEPRINT_DOMAIN,
  type BlueprintDomain,
} from "../../core/blueprints/import/blueprintFormat";
import {
  OWN_HISTORY_REPOSITORY,
  type OwnHistoryRepository,
} from "../repositories/own-history.repository";
import type { BlueprintListRow } from "../blueprints.model";
import type { ForeignCopy } from "./own-blueprints.model";
import {
  buildsAgain,
  byPath,
  copiesBuiltIn,
  foundCopies,
  type FileRow,
  type FoundCopy,
} from "./found-copy";
import type { OwnHistory, OwnHistoryIndex } from "./own-history";

/**
 * Which version of an own blueprint a file holds (E3 b): the main file the newest, a frozen copy the
 * version it was frozen from. Only own blueprints have versions.
 */
export type VersionMark = {
  number: number;
  /** The newest version of that blueprint. */
  latest: number;
  /** Its main file, `homeace/<name>.yaml`; the same as the file's own path for the newest. */
  mainPath: string;
  /** The blueprint's name in its newest version (a copy's own name carries "(Version N)"). */
  name: string;
  /**
   * A frozen copy found in HA (Fund 118) that no history here holds and the first look does not
   * build in: another app's, under a main file with real saves here, or the second of two copies of
   * one number. Its number is that app's; nothing here moves an automation from it (no history of
   * this app knows it), so no "Auf Version N umstellen" (counter-review findings 1 and 2).
   */
  isForeign?: true;
};

/**
 * Marks of every file the histories know, by path, and of the frozen copies found without one
 * (Fund 118), as the next look at their main file will have them (own-main-history.ts): a history
 * wrongly begun for a copy is kept aside then, one begun by itself is built again from the copies.
 */
export function versionMarks(
  histories: readonly OwnHistoryIndex[],
  found: readonly FoundCopy[] = [],
): Map<string, VersionMark> {
  const marks = new Map<string, VersionMark>();
  const foundPaths = new Set(found.map((copy) => copy.path));
  for (const history of histories) {
    const latest = history.versions.at(-1);
    if (!latest || foundPaths.has(history.path)) continue;
    const copies = found.filter((copy) => copy.mainPath === history.path);
    const isUntouched = history.isUntouched === true;
    if (buildsAgain({ isUntouched, latest: latest.number, copies })) continue;
    const base = { latest: latest.number, mainPath: history.path, name: history.name };
    marks.set(history.path, { ...base, number: latest.number });
    for (const version of history.versions) {
      if (version.copyPath && version !== latest) {
        marks.set(version.copyPath, { ...base, number: version.number });
      }
    }
  }
  const onRecord = new Set(marks.keys());
  const builtIn = new Set(copiesBuiltIn(found));
  for (const copy of found) {
    if (marks.has(copy.path)) continue;
    // A main file with real saves keeps its numbers; one without builds on the highest copy
    const of = found.filter((item) => item.mainPath === copy.mainPath);
    const newest = Math.max(...of.map((item) => item.number)) + 1;
    const main = marks.get(copy.mainPath) ?? {
      number: newest,
      latest: newest,
      mainPath: copy.mainPath,
      name: copy.mainName,
    };
    marks.set(copy.mainPath, main);
    const isForeign = onRecord.has(copy.mainPath)
      ? !isTakenBySave(copy, main.latest)
      : !builtIn.has(copy);
    const mark: VersionMark = { ...main, number: copy.number };
    if (isForeign) mark.isForeign = true;
    marks.set(copy.path, mark);
  }
  return marks;
}

/**
 * A copy of the newest version on record that no history holds: one HA wrote after it gave no
 * answer (Fund 85), the next save takes it as that version's copy (`OwnCopiesService.write`). It
 * holds the newest version, so it is no other app's.
 */
function isTakenBySave(copy: FoundCopy, latest: number): boolean {
  return copy.number === latest;
}

/**
 * The found copies of a main file that its history here does not hold, oldest first: the other
 * app's, as the list marks them (`isForeign`), for a line in the tab "Versionen" (counter-review
 * finding 4). The history is there already: the first look has built in what it builds in.
 */
export function foreignCopiesOf(
  history: Pick<OwnHistory, "path" | "versions">,
  found: readonly FoundCopy[],
): ForeignCopy[] {
  const latest = history.versions.at(-1)?.number ?? 0;
  const held = new Set(history.versions.map((version) => version.copyPath));
  return found
    .filter((copy) => copy.mainPath === history.path && !held.has(copy.path))
    .filter((copy) => !isTakenBySave(copy, latest))
    .map(({ number, path }) => ({ number, path }))
    .sort((a, b) => a.number - b.number || byPath(a, b));
}

/**
 * List rows of own files with the version they hold; other rows stay as they are. A missing frozen
 * copy keeps its row and names its main file in `copyOf`: its stand-still flows keep that from being
 * deleted (review 16.12., finding 18).
 */
export function withVersionMarks(
  rows: readonly BlueprintListRow[],
  marks: Record<BlueprintDomain, Map<string, VersionMark>>,
): BlueprintListRow[] {
  return rows.map((row) => {
    const mark = row.isOwn ? marks[row.domain].get(row.path) : undefined;
    if (!mark) return row;
    if (!row.isMissing) return { ...row, version: mark };
    return mark.mainPath === row.path ? row : { ...row, copyOf: mark.mainPath };
  });
}

/**
 * The version marks of both domains; read only, nothing is written. With the list's `rows`, frozen
 * copies no history knows are marked too (Fund 118).
 */
@Injectable()
export class OwnVersionMarksService {
  constructor(@Inject(OWN_HISTORY_REPOSITORY) private readonly histories: OwnHistoryRepository) {}

  async marks(
    rows: readonly FileRow[] = [],
  ): Promise<Record<BlueprintDomain, Map<string, VersionMark>>> {
    const [automation, script] = await Promise.all([
      this.histories.list(BLUEPRINT_DOMAIN.automation),
      this.histories.list(BLUEPRINT_DOMAIN.script),
    ]);
    const found = (domain: BlueprintDomain) =>
      foundCopies(rows.filter((row) => row.domain === domain));
    return {
      automation: versionMarks(automation, found(BLUEPRINT_DOMAIN.automation)),
      script: versionMarks(script, found(BLUEPRINT_DOMAIN.script)),
    };
  }
}
