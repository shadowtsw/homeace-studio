import type { UpdatePlan } from "@/types/ownPlan";

import type { PlanNotice, Translate } from "./versionTargets";

/**
 * Names a trigger's formula reads that HA does not know there, where they do not stop saving
 * (0.17.3, Fund 101): one notice, each sentence once; null without such names. The plan of an own
 * blueprint in HA and the page of a new one (Fund 86) say them the same way.
 */
export function nameNotice({
  hints,
  t,
}: {
  hints: NonNullable<UpdatePlan["nameHints"]>;
  t: Translate;
}): PlanNotice | null {
  const names = hints.map(({ name, fails }) =>
    t(`blueprints.own.${fails ? "nameHintFails" : "nameHintEmpty"}`, { name }),
  );
  if (names.length === 0) return null;
  return { kind: "names", icon: "mdi-information-outline", text: [...new Set(names)].join(" ") };
}
