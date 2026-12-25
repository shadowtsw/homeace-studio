import type { Logger } from "@nestjs/common";

import { blueprintPathInvalid, blueprintRefused } from "../blueprint-errors";
import { isOwnPath } from "../blueprint-paths";
import type { BlueprintsService } from "../blueprints.service";
import type { BlueprintRef } from "../repositories/blueprint.repository";
import { copyNameOf, isCopyNameOf } from "../repositories/own-history-files";
import type { OwnHistoryRepository } from "../repositories/own-history.repository";
import {
  buildsAgain,
  byPath,
  copiesBuiltIn,
  foundCopies,
  isWrongCopyHistory,
  rebuiltHistory,
  type CopyVersion,
  type FoundCopy,
} from "./found-copy";
import { unfrozenTexts } from "./frozen-copy";
import { historyOfFile } from "./history-of-file";
import type { ForeignCopy } from "./own-blueprints.model";
import { foreignCopiesOf } from "./own-version-marks";
import { addOwnVersion, isUntouchedHistory, latestVersion, type OwnHistory } from "./own-history";

export type MainHistoryDeps = {
  blueprints: BlueprintsService;
  histories: OwnHistoryRepository;
  logger: Logger;
  now: () => string;
};

/**
 * The history of an own main file. One made outside HomeAce, or before it kept versions, starts
 * with its current content as version 1, written here: the GETs `/own/versions`, `/own/version`
 * and `/own/behind` write the history file on their first call (docs/api.md, review 0.17 9b).
 *
 * Frozen copies found in HA without a history (Fund 118, `found-copy.ts`): such a file never gets a
 * history and is never saved as a main file. A main file without a history, or with one begun by
 * itself, gets its history built from its copies (`isRebuilt`); a history wrongly begun for a copy
 * and the one begun by itself are kept aside, never deleted. A history with a real save is never
 * built again.
 *
 * @throws BadRequestException `BLUEPRINT_PATH_INVALID` for a path outside `homeace/` or a copy;
 *   NotFoundException `BLUEPRINT_NOT_FOUND`; UnprocessableEntityException `BLUEPRINT_REFUSED`.
 */
export async function requireMainHistory(
  deps: MainHistoryDeps,
  ref: BlueprintRef,
): Promise<OwnHistory> {
  if (!isOwnPath(ref.path)) throw blueprintPathInvalid(ref.path);
  const history = await historyOfFile(deps.histories, ref);
  if (history && history.path !== ref.path) throw blueprintPathInvalid(ref.path);
  if (history && !(await mayHaveFoundCopies(deps.histories, history))) {
    await deps.blueprints.requireEntry(ref);
    return history;
  }

  const found = foundCopies(await deps.blueprints.summaries(ref.domain));
  const self = found.find((copy) => copy.path === ref.path);
  const copies = found.filter((copy) => copy.mainPath === ref.path);
  await putAsideCopyHistories(deps, self ? [self] : copies);
  if (self) throw blueprintPathInvalid(ref.path);
  const latest = history ? (latestVersion(history)?.number ?? 0) : 0;
  const isUntouched = history ? isUntouchedHistory(history) : false;
  if (history && !buildsAgain({ isUntouched, latest, copies })) {
    await deps.blueprints.requireEntry(ref);
    return history;
  }
  return copies.length > 0 ? rebuild(deps, ref, copies, history) : start(deps, ref);
}

/** The paths of the frozen copies of a main file found by their files (Fund 118), on record or not. */
export async function foundCopyPaths(
  blueprints: BlueprintsService,
  ref: BlueprintRef,
): Promise<string[]> {
  const found = foundCopies(await blueprints.summaries(ref.domain));
  return found.filter((copy) => copy.mainPath === ref.path).map((copy) => copy.path);
}

/**
 * The frozen copies of a main file another app froze (`foreignCopiesOf`), for the tab "Versionen".
 * Only a hint: when HA does not list the files now, none (saving never fails for it).
 */
export async function foreignCopiesFor(
  blueprints: BlueprintsService,
  history: OwnHistory,
): Promise<ForeignCopy[]> {
  const rows = await blueprints.summaries(history.domain).catch(() => []);
  return foreignCopiesOf(history, foundCopies(rows));
}

/**
 * Whether a look at the files may change something: a history begun by itself (copies may have come
 * since), one of a file named like a copy (it may be a found one), or a history in this domain at a
 * name like a copy of this main file.
 */
async function mayHaveFoundCopies(
  histories: OwnHistoryRepository,
  history: OwnHistory,
): Promise<boolean> {
  if (isUntouchedHistory(history) || copyNameOf(history.path)) return true;
  const all = await histories.list(history.domain);
  return all.some((item) => isCopyNameOf({ main: history.path, path: item.path }));
}

/**
 * Histories wrongly begun for found copies, kept aside (silent: only the log names them). One with
 * saves of its own (a copy opened and saved in 0.17.0 to 0.17.2) stays where it is, kept but not
 * reachable: the file is a copy, the lock stays (Fund 118, counter-review finding 5; taking it over
 * comes with line 0.18). The log says so.
 */
async function putAsideCopyHistories(
  { histories, logger }: MainHistoryDeps,
  copies: readonly FoundCopy[],
): Promise<void> {
  for (const copy of copies) {
    const { domain, path, mainPath, number } = copy;
    const keptAs = await histories.putAside({
      domain,
      path,
      isStale: (history) => isWrongCopyHistory(history, number),
      why: `begun for a frozen copy of ${mainPath} (version ${number})`,
    });
    if (keptAs) continue;
    const all = await histories.list(domain);
    // Only one with saves of its own: an untouched one whose recipe lacks the copy's marks has none
    if (all.some((item) => item.path === path && item.isUntouched !== true)) {
      logger.warn(
        `Version file of ${domain}/${path} kept, not reachable: it has saves of its own, but the file is a frozen copy of ${mainPath} (version ${number})`,
      );
    }
  }
}

/**
 * Version 1 from the main file as it is, a file this app has never seen (made outside HomeAce, by
 * another app without copies, or after a restart without copies): when it was saved is not known,
 * `at` is the first look (`isTimeUnknown`, Fund 119). A blueprint made here has its history from
 * `create`, with its real time.
 */
async function start(deps: MainHistoryDeps, ref: BlueprintRef): Promise<OwnHistory> {
  const { view, hash } = await deps.blueprints.readFile(ref);
  const { checked } = view;
  if (!checked.isOk) throw blueprintRefused(checked.problems);
  return deps.histories.update({
    ...ref,
    change: (stored) =>
      stored.versions.length > 0
        ? stored
        : addOwnVersion({
            history: hash ? { ...stored, fileHash: hash } : stored,
            recipe: checked.recipe,
            note: "",
            at: deps.now(),
            isTimeUnknown: true,
          }),
  });
}

/**
 * The history built from the found copies; the main file is the newest version, numbered after the
 * highest copy (also one that cannot be read, like the list marks it). A history begun by itself is
 * kept aside first; one changed meanwhile is kept as it is (`isStale` asks again in the queue).
 */
async function rebuild(
  deps: MainHistoryDeps,
  ref: BlueprintRef,
  copies: readonly FoundCopy[],
  before: OwnHistory | null,
): Promise<OwnHistory> {
  const { view, hash } = await deps.blueprints.readFile(ref);
  const { checked } = view;
  if (!checked.isOk) throw blueprintRefused(checked.problems);
  const read = await readCopies(deps, copies);
  const number = Math.max(...copies.map((copy) => copy.number)) + 1;
  const main = { number, recipe: checked.recipe };
  const at = deps.now();
  const built = rebuiltHistory({ ...ref, copies: read, main, at, fileHash: hash });
  if (before) {
    const why = "begun by itself, built again from its frozen copies";
    await deps.histories.putAside({ ...ref, isStale: isUntouchedHistory, why });
  }
  const history = await deps.histories.update({
    ...ref,
    change: (stored) => (stored.versions.length > 0 ? stored : built),
  });
  const numbers = read.map((copy) => copy.number).join(", ");
  deps.logger.log(
    `Built the history of ${ref.domain}/${ref.path} from its frozen copies (${numbers}) as version ${number}`,
  );
  return history;
}

/**
 * The version each found copy holds, without the copy's name and note. One HA or the gate cannot
 * read is left out and named in the log; of two copies of the same number the first path counts
 * (`copiesBuiltIn`, as the list marks them).
 */
async function readCopies(
  { blueprints, logger }: MainHistoryDeps,
  copies: readonly FoundCopy[],
): Promise<CopyVersion[]> {
  const read: CopyVersion[] = [];
  const builtIn = new Set(copiesBuiltIn(copies));
  for (const copy of [...copies].sort(byPath)) {
    const view = builtIn.has(copy) ? await blueprints.read(copy).catch(() => null) : null;
    const recipe = view?.checked.isOk ? view.checked.recipe : null;
    const texts = recipe ? unfrozenTexts({ ...recipe, number: copy.number }) : null;
    if (!recipe || !texts) {
      logger.warn(`Frozen copy ${copy.domain}/${copy.path} left out of the history built again`);
      continue;
    }
    read.push({ number: copy.number, copyPath: copy.path, recipe: { ...recipe, ...texts } });
  }
  return read;
}
