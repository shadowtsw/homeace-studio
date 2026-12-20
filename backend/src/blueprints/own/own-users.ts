import type { Raw } from "../../core/blueprints/import/tree";
import type { Recipe } from "../../core/blueprints/recipe/recipe";
import type { BlueprintUse } from "../../editor/editor.model";
import type { FlowCheckService } from "../flow-check.service";
import { planFor } from "./own-plan";

/** What the next version means for an automation on the main file, and how it stands now. */
export type JudgedUser = {
  entityId: string;
  /** Its stored values. */
  input: Raw;
  /** Required ingredients of the next version it has no value for. */
  missing: string[];
  /** Own values for ingredients the next version no longer has. */
  unused: string[];
  /** HA's reason it would not load it on the next version; not asked while a value is missing. */
  refusal: string | null;
  /** HA's reason it does not load it on the version so far: it stands still, and cannot stay. */
  stuck: string | null;
};

/** How many flows HA is asked about at a time, so a blueprint used a lot never floods it. */
const AT_ONCE = 8;

/**
 * Asks Home Assistant about every automation on an own blueprint before the next version is saved
 * (0.17.2, Fund 74): whether it would load it with its values on the next version, and whether it
 * does on the version so far. Nothing is written.
 *
 * @param options.now - What the main file holds now, or would as a frozen copy.
 * @throws ServiceUnavailableException `BLUEPRINT_NOT_CHECKED` when HA does not answer.
 */
export async function judgeUsers({
  users,
  next,
  now,
  useOf,
  checks,
}: {
  users: readonly string[];
  next: Recipe;
  now: Recipe | null;
  useOf: (entityId: string) => Promise<BlueprintUse>;
  checks: Pick<FlowCheckService, "refusalOf">;
}): Promise<JudgedUser[]> {
  const judge = async (entityId: string): Promise<JudgedUser> => {
    const { kind, input, stored } = await useOf(entityId);
    const { missing, unused } = planFor(next, input);
    const flow = { domain: kind, values: input, stored };
    const [refusal, stuck] = await Promise.all([
      missing.length > 0 ? null : checks.refusalOf({ ...flow, recipe: next }),
      now ? checks.refusalOf({ ...flow, recipe: now }) : null,
    ]);
    return { entityId, input, missing, unused, refusal, stuck };
  };

  const judged: JudgedUser[] = [];
  for (let start = 0; start < users.length; start += AT_ONCE) {
    judged.push(...(await Promise.all(users.slice(start, start + AT_ONCE).map(judge))));
  }
  return judged;
}
