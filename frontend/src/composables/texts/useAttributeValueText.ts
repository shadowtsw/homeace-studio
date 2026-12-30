import { useI18n } from "vue-i18n";

import type { EntityAttribute } from "@/types/entityAttributes";
import { formatNumber } from "@/utils/formatNumber";

import { useMomentText } from "./useMomentText";
import { useStateText } from "./useStateText";

/** What an attribute of an entity is right now, as people read it. */
export type AttributeValueText = (options: {
  entityId: string;
  attribute: EntityAttribute;
}) => string;

/**
 * The value of an attribute beside its name: yes/no as words, a number as the language writes it, a
 * moment ("Morgen, 03:00"), a text in HA's words where it has one. Only for reading: a formula gets
 * what HA has.
 */
export function useAttributeValueText(): AttributeValueText {
  const { t, locale } = useI18n();
  const stateText = useStateText();
  const momentText = useMomentText();

  return ({ entityId, attribute: { name, value } }) => {
    if (value === null) return t("flow.formula.attribute.notNow");
    if (typeof value === "boolean") return t(`flow.formula.attribute.${value ? "yes" : "no"}`);
    if (typeof value === "number") return formatNumber({ value, locale: locale.value });

    const text = stateText({ state: value, of: { entityIds: [entityId], attribute: name } });
    return text === value ? (momentText({ state: value, isDate: false }) ?? value) : text;
  };
}
