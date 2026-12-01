import { useI18n } from "vue-i18n";

import { attributeName, madeUpName, type AttributeText } from "@/utils/flow/stateWords";

import { useStateWords } from "./useStateWords";

/**
 * The name of an attribute in HA's words ("Lüftermodus"). What every entity can have ("Symbol") HA's own
 * UI names, so those names are ours.
 */
export function useAttributeText(): AttributeText {
  const { t, te } = useI18n();
  const lookup = useStateWords();

  return ({ attribute, of }) => {
    const name = attributeName({ attribute, of, lookup: lookup.value });
    if (name !== null) return name;

    const key = `flow.attributes.${attribute}`;
    return te(key) ? t(key) : madeUpName(attribute);
  };
}
