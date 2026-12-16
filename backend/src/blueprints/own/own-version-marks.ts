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
import type { OwnHistoryIndex } from "./own-history";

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
};

/** Marks of every file the histories know, by path. */
export function versionMarks(histories: readonly OwnHistoryIndex[]): Map<string, VersionMark> {
  const marks = new Map<string, VersionMark>();
  for (const history of histories) {
    const latest = history.versions.at(-1);
    if (!latest) continue;
    const base = { latest: latest.number, mainPath: history.path, name: history.name };
    marks.set(history.path, { ...base, number: latest.number });
    for (const version of history.versions) {
      if (version.copyPath && version !== latest) {
        marks.set(version.copyPath, { ...base, number: version.number });
      }
    }
  }
  return marks;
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

/** The version marks of both domains; read only, nothing is written. */
@Injectable()
export class OwnVersionMarksService {
  constructor(@Inject(OWN_HISTORY_REPOSITORY) private readonly histories: OwnHistoryRepository) {}

  async marks(): Promise<Record<BlueprintDomain, Map<string, VersionMark>>> {
    const [automation, script] = await Promise.all([
      this.histories.list(BLUEPRINT_DOMAIN.automation),
      this.histories.list(BLUEPRINT_DOMAIN.script),
    ]);
    return { automation: versionMarks(automation), script: versionMarks(script) };
  }
}
