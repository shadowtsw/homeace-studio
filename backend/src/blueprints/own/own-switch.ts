import { ConflictException, HttpException, type Logger } from "@nestjs/common";

import { apiError } from "src/common/api/api-response";
import { logError } from "src/common/utils/log-text";
import { HaCommandError } from "src/ha/ha-command.error";
import { MESSAGE_ID } from "src/messages/message-ids";
import type { EditorService } from "../../editor/editor.service";
import type { VersionUser } from "../../versions/versions.model";
import { flowInvalidReason } from "../blueprint-errors";
import type { FlowCheckService } from "../flow-check.service";
import type { CopyLanguage } from "./frozen-copy";
import type { OwnCopiesService } from "./own-copies.service";
import type { OwnHistory, OwnVersion } from "./own-history";
import type { JudgedUser } from "./own-users";

/** HA loads a saved flow a moment later and refuses to delete a file until then. */
const REMOVE_ATTEMPTS = 5;
const REMOVE_PAUSE_MS = 400;

export type SwitchDeps = {
  copies: Pick<OwnCopiesService, "write" | "remove">;
  editor: Pick<EditorService, "moveToBlueprint" | "getBlueprintUse">;
  checks: Pick<FlowCheckService, "refusalOf">;
  logger: Pick<Logger, "warn">;
  /** Waits before the next try to delete the copy; tests pass their own. */
  pause?: (ms: number) => Promise<void>;
};

export type SwitchOptions = {
  /** The automations that keep the version so far, on the main file now. */
  staying: readonly JudgedUser[];
  history: OwnHistory;
  /** The version so far. */
  version: OwnVersion;
  language: CopyLanguage;
  user?: VersionUser;
};

/**
 * Puts the automations that keep the version so far onto its frozen copy, before the main file is
 * overwritten: all of them or none (0.17.2, Fund 74). When HA refuses one, those moved already go
 * back onto the main file and a copy written for this save goes again, so nothing is left half done.
 *
 * @returns Takes it all back, for a main file HA then refuses.
 * @throws ConflictException `BLUEPRINT_SWITCH_REFUSED` with the automation and HA's reason; any other
 *   error as it is (HA gone: what is moved already runs the same version from the copy).
 */
export async function switchStaying(
  deps: SwitchDeps,
  { staying, history, version, language, user }: SwitchOptions,
): Promise<() => Promise<void>> {
  const isNew = version.copyPath === undefined;
  const copyPath = await deps.copies.write({ history, version, language });
  const touched: JudgedUser[] = [];
  const takeBack = () => takeBackFrom(deps, { touched, history, copyPath, isNew, user });

  for (const item of staying) {
    const { entityId, input, stored } = item;
    touched.push(item);
    try {
      await deps.editor.moveToBlueprint({ entityId, path: copyPath, input, user });
    } catch (error) {
      await takeBack();
      const said = flowInvalidReason(error);
      if (said === null) throw error;
      const flow = { domain: history.domain, recipe: version.recipe, values: input, stored };
      const reason = await deps.checks.refusalOf(flow).catch(() => null);
      throw new ConflictException(
        apiError({
          message: MESSAGE_ID.blueprintSwitchRefused,
          details: { params: { entityId, reason: reason ?? said } },
        }),
      );
    }
  }
  return takeBack;
}

/** HA said no: nothing was written. After no answer nobody knows, so nothing is taken back then. */
export function isRefusal(error: unknown): boolean {
  return error instanceof HttpException || error instanceof HaCommandError;
}

type Touched = Pick<SwitchOptions, "history" | "user"> & {
  touched: readonly JudgedUser[];
  copyPath: string;
  /** The copy was written for this save. */
  isNew: boolean;
};

async function takeBackFrom(
  { editor, copies, logger, pause = wait }: SwitchDeps,
  { touched, history, copyPath, isNew, user }: Touched,
): Promise<void> {
  const { domain, path } = history;
  let isBack = true;
  for (const { entityId, input } of touched) {
    try {
      // The one HA refused may stand on the copy after the first of its saves, or not at all
      if ((await editor.getBlueprintUse(entityId)).path !== copyPath) continue;
      await editor.moveToBlueprint({ entityId, path, input, user });
    } catch (error) {
      isBack = false;
      logger.warn(`${entityId} stays on ${copyPath}, it could not go back: ${logError(error)}`);
    }
  }
  if (!isNew || !isBack) return;

  for (let attempt = 1; attempt <= REMOVE_ATTEMPTS; attempt += 1) {
    try {
      await copies.remove({ domain, path, copyPath });
      return;
    } catch (error) {
      if (attempt < REMOVE_ATTEMPTS) await pause(REMOVE_PAUSE_MS);
      else logger.warn(`${domain}/${copyPath} is left over: ${logError(error)}`);
    }
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
