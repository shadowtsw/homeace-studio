import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";
import { FIELD_KIND } from "../core/blueprints/import/blueprintFormat";
import { isEmptyFor } from "../core/blueprints/import/selectors";
import { isEmptyValue, own, type Raw } from "../core/blueprints/import/tree";
import type { Recipe } from "../core/blueprints/recipe/recipe";
import { EditorService } from "../editor/editor.service";
import type { BlueprintSummary } from "./blueprints.model";
import {
  BlueprintsService,
  requireAccepted,
  requireWritablePath,
  type ImportOptions,
} from "./blueprints.service";
import { BlueprintCheckerService } from "./check/blueprint-checker.service";
import { FlowCheckService } from "./flow-check.service";
import { asksOf, lostAsks, type PlaceAsk } from "./own/own-asks";
import { usersOnFile } from "./own/own-in-use";
import { judgeUsers } from "./own/own-users";
import type { BlueprintRef } from "./repositories/blueprint.repository";
import type { SilentRefusal } from "./silent-refusals";
import { BlueprintStandStillService } from "./stand-still.service";

/**
 * An own value of an automation for an ingredient the new text no longer has. `name`: what the
 * blueprint there calls it now (the key when HomeAce cannot read that file); `isPlace`: a place for
 * own steps, so steps that never run again, not a setting without effect.
 */
export type UnusedValue = { key: string; name: string; isPlace: boolean };

/** One automation on the blueprint a text from outside would replace, and what that does to it. */
export type ReplaceRow = {
  entityId: string;
  /** Required ingredients of the new text it has no value for, by key: it stands still. */
  missing: string[];
  /** HA's reason it would not load it with the new text; null when it would or a value is missing. */
  refusal: string | null;
  /** When `refusal` is a rule HomeAce found itself: which one, for the browser's words. */
  why?: SilentRefusal;
  /**
   * Places whose own steps ask for a trigger ID the blueprint there has and the new text lacks
   * (`own-asks.ts`): HA loads it, the steps never run again. A hint, it does not stand still.
   */
  lostAsks?: PlaceAsk[];
  /**
   * Own values for ingredients the new text no longer has (gone or under another key): HA loads it
   * and ignores them. For a place these are own steps that never run again (counter-review of
   * Session 149, Fund 2). A hint, it does not stand still.
   */
  unused?: UnusedValue[];
  /**
   * HomeAce cannot read the blueprint as it is at the path now: which own value is a place for own
   * steps and which trigger IDs own steps ask for is not known, so `lostAsks` is never there and
   * `unused` names keys. The dialog says so instead of saying nothing (0.17.3).
   */
  isOldUnread?: true;
};

/** Stands still after replacing: a value is missing or HA would not load it. */
export const isStillAfter = (row: ReplaceRow): boolean =>
  row.missing.length > 0 || row.refusal !== null;

/**
 * "Bisherige ersetzen …" (0.17.3, Fund 82): HA saves a new text over a blueprint without looking at
 * the automations on it; one that lacks a value or that HA no longer loads stands still without a
 * word. So HA is asked first, the same way as before an own blueprint's next version is saved
 * (`judgeUsers`), and the dialog names each one. There is no version to stay on, so replacing goes
 * on, but only for those the dialog named (`allowStill`). The automations are everyone on the file,
 * also who stands still or is disabled in HA (`usersOnFile`): HA names neither as a user, and the
 * new text counts for them the moment they are enabled. Own steps that ask for a trigger ID the new
 * text no longer has are named too (`lostAsks`), and own values and steps whose ingredient the new
 * text no longer has (`unused`), read from the stored values against the blueprint as it is at
 * `path` now.
 */
@Injectable()
export class ImportReplaceService {
  constructor(
    private readonly blueprints: BlueprintsService,
    private readonly standStill: BlueprintStandStillService,
    private readonly checker: BlueprintCheckerService,
    private readonly editor: EditorService,
    private readonly checks: FlowCheckService,
  ) {}

  /**
   * What replacing the blueprint at `path` with this text does to every automation on it. Saves
   * nothing; no automation when nothing is at `path`.
   *
   * @throws UnprocessableEntityException `BLUEPRINT_REFUSED`; ServiceUnavailableException
   *   `BLUEPRINT_NOT_CHECKED` when HA does not answer.
   */
  async plan({ text, path }: { text: string; path: string }): Promise<ReplaceRow[]> {
    requireWritablePath({ path, isOwn: false });
    const { recipe } = requireAccepted(await this.checker.check({ text }));
    return this.rowsFor(recipe, path);
  }

  /**
   * Replaces the blueprint at `path` (the text checked again) when every automation that would stand
   * still afterwards is named in `allowStill`.
   *
   * @throws ConflictException `BLUEPRINT_REPLACE_STILL` naming one that is not; else like `plan` and
   *   `BlueprintsService.importText`.
   */
  async replace({
    allowStill,
    ...options
  }: Omit<ImportOptions, "allowOverride"> & {
    allowStill: readonly string[];
  }): Promise<BlueprintSummary> {
    const rows = await this.plan(options);
    const unnamed = rows.find((row) => isStillAfter(row) && !allowStill.includes(row.entityId));
    if (unnamed) {
      throw new ConflictException(
        apiError({
          message: MESSAGE_ID.blueprintReplaceStill,
          details: { params: { entityId: unnamed.entityId } },
        }),
      );
    }
    return this.blueprints.importText({ ...options, allowOverride: true });
  }

  private async rowsFor(next: Recipe, path: string): Promise<ReplaceRow[]> {
    const ref = { domain: next.domain, path };
    const users = await usersOnFile(
      { blueprints: this.blueprints, standStill: this.standStill },
      ref,
    );
    if (users.length === 0) return [];
    const now = await this.recipeAt(ref);
    const useOf = (entityId: string) => this.editor.getBlueprintUse(entityId);
    // `now: null`: HA is not asked whether it loads them on the text so far, there is no staying
    const judged = await judgeUsers({ users, path, next, now: null, useOf, checks: this.checks });
    return judged.map(({ entityId, input, missing, unused, refusal, why }) => {
      const lost = now ? lostAsks({ asks: asksOf(now, input), now, next }) : [];
      const gone = unusedValues({ keys: unused, input, now });
      return {
        entityId,
        missing,
        refusal,
        ...(why && { why }),
        ...(lost.length > 0 && { lostAsks: lost }),
        ...(gone.length > 0 && { unused: gone }),
        ...(!now && { isOldUnread: true as const }),
      };
    });
  }

  /** The blueprint at `ref` as it is now; null when nothing is there or HomeAce cannot read it. */
  private async recipeAt(ref: BlueprintRef): Promise<Recipe | null> {
    try {
      const { checked } = await this.blueprints.read(ref);
      return checked.isOk ? checked.recipe : null;
    } catch (error) {
      if (error instanceof NotFoundException) return null;
      throw error;
    }
  }
}

/**
 * The own values behind `keys` (ingredients the new text lacks), as the blueprint so far names
 * them. An empty one is left out: nothing is lost with it.
 */
function unusedValues({
  keys,
  input,
  now,
}: {
  keys: readonly string[];
  input: Raw;
  /** The blueprint as it is now; null when HomeAce cannot read it. */
  now: Recipe | null;
}): UnusedValue[] {
  return keys
    .map((key) => ({ key, ingredient: now?.ingredients.find((item) => item.key === key) }))
    .filter(({ key, ingredient }) => {
      const value = own(input, key);
      return !(ingredient ? isEmptyFor({ ...ingredient, value }) : isEmptyValue(value));
    })
    .map(({ key, ingredient }) => ({
      key,
      name: ingredient?.name ?? key,
      isPlace: ingredient?.field === FIELD_KIND.slot,
    }));
}
