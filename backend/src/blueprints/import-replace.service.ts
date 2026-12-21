import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { MESSAGE_ID } from "src/messages/message-ids";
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
import { judgeUsers } from "./own/own-users";
import type { SilentRefusal } from "./silent-refusals";

/** One automation on the blueprint a text from outside would replace, and what that does to it. */
export type ReplaceRow = {
  entityId: string;
  /** Required ingredients of the new text it has no value for, by key: it stands still. */
  missing: string[];
  /** HA's reason it would not load it with the new text; null when it would or a value is missing. */
  refusal: string | null;
  /** When `refusal` is a rule HomeAce found itself: which one, for the browser's words. */
  why?: SilentRefusal;
};

/** Stands still after replacing: a value is missing or HA would not load it. */
export const isStillAfter = (row: ReplaceRow): boolean =>
  row.missing.length > 0 || row.refusal !== null;

/**
 * "Bisherige ersetzen …" (0.17.3, Fund 82): HA saves a new text over a blueprint without looking at
 * the automations on it; one that lacks a value or that HA no longer loads stands still without a
 * word. So HA is asked first, the same way as before an own blueprint's next version is saved
 * (`judgeUsers`), and the dialog names each one. There is no version to stay on, so replacing goes
 * on, but only for those the dialog named (`allowStill`).
 */
@Injectable()
export class ImportReplaceService {
  constructor(
    private readonly blueprints: BlueprintsService,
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
    const users = await this.blueprints.users(ref).catch((error: unknown) => {
      if (error instanceof NotFoundException) return [];
      throw error;
    });
    const useOf = (entityId: string) => this.editor.getBlueprintUse(entityId);
    const judged = await judgeUsers({ users, path, next, now: null, useOf, checks: this.checks });
    return judged.map(({ entityId, missing, refusal, why }) => ({
      entityId,
      missing,
      refusal,
      ...(why && { why }),
    }));
  }
}
