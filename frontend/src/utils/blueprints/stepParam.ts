import { STEP_SECTION, type StepSection } from "@/core/blueprints/recipe/stepNeeds";
import { i18n } from "@/i18n";

import { stepTitle } from "./unfinishedWords";

type Params = Record<string, string | number>;

const SECTIONS = new Set<string>(Object.values(STEP_SECTION));
const isSection = (value: unknown): value is StepSection =>
  typeof value === "string" && SECTIONS.has(value);

/**
 * A message's `{step}` as the block's title in the flow (0.17.3, Fund 83): the backend sends the
 * step's kind and its section ("numeric_state", "trigger"), the words for them live here. A kind
 * without a title of the app stays as it is.
 */
export function withStepTitle(params: Params): Params {
  const { step: kind, section } = params;
  if (typeof kind !== "string" || !isSection(section)) return params;
  const known = kind === "wait_template" ? "wait" : kind;
  const titles = Object.fromEntries(
    [`${known}_${section}`, known]
      .filter((key) => i18n.global.te(`flow.titles.${key}`))
      .map((key) => [key, i18n.global.t(`flow.titles.${key}`)]),
  );
  return { ...params, step: stepTitle({ step: { section, kind }, titles, catalog: null }) };
}
