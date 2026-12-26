import type { VersionsService } from "../versions/versions.service";
import type { FlowKind } from "./editor.model";
import { toFlowError } from "./flow-errors";
import type { EditorRepository } from "./repositories/editor.repository";

/** Added to the description for the middle one of the three saves of a move. */
const NUDGE = " ";

type SaveRebuiltOptions = {
  editor: Pick<EditorRepository, "saveConfig">;
  versions: Pick<VersionsService, "writeAsOwn">;
  entityId: string;
  kind: FlowKind;
  key: string;
  /** The flow on its new blueprint file. */
  config: Record<string, unknown>;
};

/**
 * Saves a flow that goes onto a blueprint file three times. HA compares the filled-in flow and keeps
 * the old one when both fill in the same (seen on 2026.12, `moveToBlueprint` in scripts/ha-check):
 * one save with a changed description and one back make HA build it anew.
 *
 * All three run under the grace of an own save (`writeAsOwn`): each makes HA reload, and a compare
 * in between (a slow HA, a compare already running) would keep a step, also the one with the
 * nudged description, as a version "outside" (0.17.3, Session 218 Fund 2).
 *
 * @throws BadRequestException `FLOW_INVALID` when HA refuses a step.
 */
export function saveRebuilt({ editor, versions, entityId, kind, key, config }: SaveRebuiltOptions) {
  const description = typeof config.description === "string" ? config.description : "";
  const nudged = { ...config, description: description + NUDGE };

  return versions.writeAsOwn({
    entityId,
    write: async () => {
      for (const step of [config, nudged, config]) {
        await editor.saveConfig({ kind, key, config: step }).catch((error: unknown) => {
          throw toFlowError(error);
        });
      }
    },
  });
}
