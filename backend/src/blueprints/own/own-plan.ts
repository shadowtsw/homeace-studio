import { BadRequestException, NotFoundException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";
import { unknownFieldKinds } from "../../core/blueprints/import/haSelectorKinds";
import { isEmptyFor } from "../../core/blueprints/import/selectors";
import { own, plainText, type Raw } from "../../core/blueprints/import/tree";
import { isOwnSourceUrl } from "../../core/blueprints/recipe/identity";
import {
  fillRecipe,
  hiddenIngredients,
  INGREDIENT_ROLE,
  type Recipe,
} from "../../core/blueprints/recipe/recipe";
import type { VersionUser } from "../../versions/versions.model";
import { silentReason, silentRefusalOf } from "../silent-refusals";
import { ownKeysOf } from "../trigger-variables";
import { asksOf, lostAsks } from "./own-asks";
import type { MainNow, UpdatePlanRow } from "./own-blueprints.model";
import {
  addOwnVersion,
  addOwnVersionWithin,
  latestVersion,
  NOTE_MAX_LENGTH,
  OWN_VERSION_SOURCE,
  writtenHash,
  type OwnHistory,
  type OwnVersion,
} from "./own-history";

/** @throws NotFoundException `VERSION_NOT_FOUND` for a number the history does not have. */
export function requireVersion(history: OwnHistory, number: number): OwnVersion {
  const version = history.versions.find((item) => item.number === number);
  if (!version) throw new NotFoundException(apiError({ message: MESSAGE_ID.versionNotFound }));
  return version;
}

/** A version's note as kept: plain text, at most {@link NOTE_MAX_LENGTH} characters. */
export function cleanNote(note: string): string {
  return plainText({ text: note, maxLength: NOTE_MAX_LENGTH, isMultiline: true });
}

/**
 * Missing required values and values for ingredients the new recipe no longer has. A required
 * ingredient HA hides by `visible` is not missing: HA runs it with nothing. The same rule as the
 * form's: `{}` is no value either (review 0.17, R1-F4), nor is a target that names nothing.
 */
export function planFor(
  recipe: Recipe,
  values: Record<string, unknown>,
): { missing: string[]; unused: string[] } {
  const keys = new Set(recipe.ingredients.map((item) => item.key));
  const hidden = hiddenIngredients({ recipe, values });
  const missing = recipe.ingredients
    .filter(
      (item) =>
        item.role === INGREDIENT_ROLE.required &&
        !hidden.has(item.key) &&
        isEmptyFor({ selector: item.selector, value: own(values, item.key) }),
    )
    .map((item) => item.key);
  const unused = Object.keys(values).filter((key) => !keys.has(key));
  return { missing, unused };
}

/**
 * The kinds of selector in the script's `fields` HA does not know, once filled in with its values
 * (0.17.3, Fund 93): said in its row, never refused; empty for none or while a required value is
 * missing. `stored`: its stored config, whose own keys win in HA.
 */
export function unknownKindsOf(recipe: Recipe, values: Raw, stored: Raw = {}): string[] {
  const { config } = fillRecipe({ recipe, values, own: ownKeysOf(stored) });
  return config ? unknownFieldKinds(own(config, "fields")) : [];
}

/**
 * The same for moving an automation onto the newest version, with the reason it would never start
 * there: a trigger reads what it takes from a helper (0.17.2, Fund 77), `mode`, `max` or another key
 * beside the steps HA does not take (0.17.3, Fund 79 and 93). HA itself is not asked. `stored`: the automation's stored config; its own
 * keys win in HA (0.17.3, Fund 87). `was`: the version it runs on now; its own steps that ask for a
 * trigger ID `recipe` no longer has are named like in the plan (`lostAsks`, Session 140), whichever
 * way the move goes.
 */
export function movePlanFor(
  recipe: Recipe,
  values: Raw,
  stored: Raw = {},
  was: Recipe | null = null,
): Omit<UpdatePlanRow, "entityId"> {
  const silent = silentRefusalOf(recipe, values, ownKeysOf(stored));
  const unknownKinds = unknownKindsOf(recipe, values, stored);
  const lost = was ? lostAsks({ asks: asksOf(was, values), now: was, next: recipe }) : [];
  const plan = {
    ...planFor(recipe, values),
    ...(unknownKinds.length > 0 && { unknownKinds }),
    ...(lost.length > 0 && { lostAsks: lost }),
  };
  return silent
    ? { ...plan, refusal: silentReason(silent), why: silent }
    : { ...plan, refusal: null };
}

/**
 * The source link of an own blueprint as sent (card "Identität"): http(s); user, password, query and
 * fragment are cut when the recipe is read (`storedSourceUrl`), like on import.
 *
 * @throws BadRequestException `VALIDATION_FAILED` on `recipe.sourceUrl`.
 */
export function requireOwnSourceUrl(recipe: unknown): void {
  if (isOwnSourceUrl(recipe)) return;
  throw new BadRequestException(
    apiError({
      message: MESSAGE_ID.validationFailed,
      details: { fields: [{ field: "recipe.sourceUrl", message: MESSAGE_ID.invalidValue }] },
    }),
  );
}

/**
 * Whether the save asked for is the newest version already: the same recipe key for key, the same
 * note, the main file still as HomeAce wrote it, nobody to move onto a frozen copy. That is a save
 * whose answer got lost on the way (HA or the network away for a moment, 0.17.3). Saved again it
 * became a twin of the newest version, and a full list (`MAX_OWN_VERSIONS`) dropped its oldest one
 * for it.
 *
 * Only what is sure counts: without a hash HomeAce read back after writing (a history from before
 * 0.17.0, `UNKNOWN_FILE_HASH`) or with another hash now, the file may hold something else, and
 * skipping the save would leave that in place. Nor is a recipe with its keys in another order the
 * same save ({@link isSameInOrder}).
 */
export function isSavedAlready({
  history,
  main,
  stayOn,
  recipe,
  note,
}: {
  history: OwnHistory;
  main: MainNow;
  stayOn: readonly string[];
  recipe: Recipe;
  /** As kept ({@link cleanNote}). */
  note: string;
}): boolean {
  const latest = latestVersion(history);
  const written = writtenHash(history);
  const isFileAsWritten = written !== null && main.hash === written;
  if (!latest || !isFileAsWritten || stayOn.length > 0) return false;

  return latest.note === note && isSameInOrder(latest.recipe, recipe);
}

/**
 * The same recipe with every key in the same place. The order of a mapping counts in HA: of
 * `variables` a later one reads an earlier one, a script's `fields` are shown in theirs. So a
 * recipe that differs only there is a change to save (`sameConfig` would not see it). The save
 * that comes again after a lost answer is the same text: the check derives the same recipe from the
 * same request, and the history file gives keys back in the order they were written.
 */
function isSameInOrder(first: Recipe, second: Recipe): boolean {
  return JSON.stringify(first) === JSON.stringify(second);
}

/**
 * What saving would do, said before it (`…/own/plan`). The same save again adds no version
 * ({@link isSavedAlready}, with nobody staying: who stays is picked after the plan): then `unchanged`
 * is the newest version, which stays `next`, and nothing drops out. Else {@link plannedHistory}.
 */
export function plannedSave(
  options: Omit<Parameters<typeof plannedHistory>[0], "outside"> & { main: MainNow },
): { next: number; outside: number | null; dropping: number[]; unchanged: number | null } {
  const { history, main, recipe, note } = options;
  const latest = latestVersion(history);
  if (latest && isSavedAlready({ history, main, stayOn: [], recipe, note })) {
    return { next: latest.number, outside: null, dropping: [], unchanged: latest.number };
  }
  const planned = plannedHistory({ ...options, outside: main.outside });
  return {
    next: planned.next,
    outside: planned.outside,
    dropping: planned.dropped,
    unchanged: null,
  };
}

/**
 * What saving would make of the history, without saving: the outside version first (when the
 * file was changed outside), then the next one within the size limit.
 */
export function plannedHistory({
  history,
  outside,
  recipe,
  note,
  user,
  at,
  maxLength,
}: {
  history: OwnHistory;
  outside: Recipe | null;
  recipe: Recipe;
  note: string;
  user?: VersionUser;
  at: string;
  maxLength: number;
}): { next: number; outside: number | null; dropped: number[] } {
  const found = outside
    ? addOwnVersion({
        history,
        recipe: outside,
        note: "",
        at,
        source: OWN_VERSION_SOURCE.outside,
      })
    : history;
  const { history: next, dropped } = addOwnVersionWithin({
    history: found,
    recipe,
    note,
    at,
    user,
    maxLength,
  });
  return {
    next: latestVersion(next)?.number ?? 1,
    outside: outside ? (latestVersion(found)?.number ?? null) : null,
    dropped,
  };
}
