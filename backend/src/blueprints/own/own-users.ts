import type { Raw } from "../../core/blueprints/import/tree";
import type { Recipe } from "../../core/blueprints/recipe/recipe";
import type { BlueprintUse } from "../../editor/editor.model";
import type { FlowCheckService } from "../flow-check.service";
import { silentReason, silentRefusalOf, type SilentRefusal } from "../silent-refusals";
import { ownKeysOf } from "../trigger-variables";
import type { UpdatePlanRow } from "./own-blueprints.model";
import { asksOf, lostAsks, type PlaceAsk } from "./own-asks";
import { planFor, unknownKindsOf } from "./own-plan";

/** What the next version means for an automation on the main file, and how it stands now. */
export type JudgedUser = {
  entityId: string;
  /** Its stored values. */
  input: Raw;
  /** Its stored config. */
  stored: Raw;
  /** Required ingredients of the next version it has no value for. */
  missing: string[];
  /** Own values for ingredients the next version no longer has. */
  unused: string[];
  /** Kinds of selector in the script's fields HA does not know (Fund 93): said, not refused. */
  unknownKinds: string[];
  /** HA's reason it would not load it on the next version; not asked while a value is missing. */
  refusal: string | null;
  /** When `refusal` is a rule HomeAce found itself (`silentRefusalOf`): which one. */
  why: SilentRefusal | null;
  /** HA's reason it does not load it on the version so far: it stands still, and cannot stay. */
  stuck: string | null;
  /** IDs its own steps ask for that the next version's triggers no longer have (own-asks.ts). */
  lostAsks: PlaceAsk[];
};

export type JudgeOptions = {
  users: readonly string[];
  /** The main file; one that runs on another file by now is left out. */
  path: string;
  next: Recipe;
  /** What the main file holds now, or would as a frozen copy. */
  now: Recipe | null;
  useOf: (entityId: string) => Promise<BlueprintUse>;
  /** Null: HA is not asked, `refusal` and `stuck` stay null. */
  checks: Pick<FlowCheckService, "refusalOf"> | null;
};

/** What the plan answers of it: HA's word only when HA was asked. */
export function planRowOf(user: JudgedUser, { isAsked }: { isAsked: boolean }): UpdatePlanRow {
  const { entityId, missing, unused, unknownKinds, lostAsks: lost, refusal, why, stuck } = user;
  const row = {
    entityId,
    missing,
    unused,
    ...(unknownKinds.length > 0 && { unknownKinds }),
    ...(lost.length > 0 && { lostAsks: lost }),
  };
  if (!isAsked) return row;
  return { ...row, refusal, stuck, ...(why && { why }) };
}

/** How many flows HA is asked about at a time, so a blueprint used a lot never floods it. */
const AT_ONCE = 8;

/**
 * Asks Home Assistant about every automation on an own blueprint before the next version is saved
 * (0.17.2, Fund 74): whether it would load it with its values on the next version, and whether it
 * does on the version so far. Nothing is written.
 *
 * @throws ServiceUnavailableException `BLUEPRINT_NOT_CHECKED` when HA does not answer.
 */
export async function judgeUsers({
  users,
  path,
  next,
  now,
  useOf,
  checks,
}: JudgeOptions): Promise<JudgedUser[]> {
  const judge = async (entityId: string): Promise<JudgedUser | null> => {
    const { kind, input, stored, path: file } = await useOf(entityId);
    if (file !== path) return null;
    const { missing, unused } = planFor(next, input);
    const unknownKinds = unknownKindsOf(next, input, stored);
    const lost = now ? lostAsks({ asks: asksOf(now, input), now, next }) : [];
    const asked = { entityId, input, stored, missing, unused, unknownKinds, lostAsks: lost };
    if (!checks) return { ...asked, refusal: null, why: null, stuck: null };
    const flow = { domain: kind, values: input, stored };
    const [refusal, stuck] = await Promise.all([
      missing.length > 0 ? null : checks.refusalOf({ ...flow, recipe: next }),
      now ? checks.refusalOf({ ...flow, recipe: now }) : null,
    ]);
    // HA's own reason comes first in `refusalOf`; a silent one is said in the browser's words
    const silent = refusal === null ? null : silentRefusalOf(next, input, ownKeysOf(stored));
    const why = silent && silentReason(silent) === refusal ? silent : null;
    return { ...asked, refusal, why, stuck };
  };

  const judged: JudgedUser[] = [];
  for (let start = 0; start < users.length; start += AT_ONCE) {
    const found = await Promise.all(users.slice(start, start + AT_ONCE).map(judge));
    judged.push(...found.filter((item) => item !== null));
  }
  return judged;
}
