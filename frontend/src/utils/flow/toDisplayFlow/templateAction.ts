import type { BlockChip, DisplayBlock } from "@/types/editor";
import { asRecord } from "@/utils/record";

import { iconForSection } from "../blockIcons";
import { parsePath } from "../configPath";
import { isTemplate } from "../valueEditors";
import { asText, baseBlock, keyIn, type BlockOptions, type Raw } from "./context";
import { fieldChips } from "./fieldChips";
import { shownOnly, wholePartChips } from "./keptParts";
import { targetChips } from "./targetChips";

/** What a step needs to stand for nothing but itself. */
const NO_STATES = { of: { entityIds: [] }, isOwnOnly: true };

/**
 * The template that names the action of a step (`action: "{{ notify_service }}"`, also the older
 * `service` and `service_template`), or undefined when it has a plain name or none.
 */
export function actionTemplateOf(raw: Raw): string | undefined {
  const name = asText(raw.action) ?? asText(raw.service) ?? asText(raw.service_template);

  return name !== undefined && isTemplate(name) ? name : undefined;
}

/**
 * A step whose action is a template: HA's "Perform action", the template, then its target and data
 * as with any action, also where one of them is a formula as a whole. Only shown: which action it is, and so which fields it takes, is known only
 * when it runs.
 */
export function templateActionBlock({
  raw,
  id,
  context,
  template,
}: BlockOptions & { template: string }): DisplayBlock {
  const { texts } = context;
  const path = parsePath(id);
  const dataKey = keyIn({ raw, keys: ["data", "data_template"] });
  const block = baseBlock({
    section: "action",
    icon: iconForSection("action"),
    title: texts.titles.service ?? "action",
    id,
    raw,
  });

  const name: BlockChip = { kind: "value", label: texts.labels.value_template, text: template };
  const target = targetChips({ raw, path, entry: undefined, context });
  const data = fieldChips({
    values: asRecord(raw[dataKey]),
    valuesPath: [...path, dataKey],
    entry: undefined,
    states: NO_STATES,
    context,
  });

  const keys = [
    { key: "target", part: "target" },
    { key: dataKey, part: "data" },
  ] as const;
  const whole = wholePartChips({ raw, keys, context });

  block.readOnly = "templateAction";
  block.chips = [name, ...target, ...data, ...whole].map(shownOnly);

  return block;
}
