import { useI18n } from "vue-i18n";

import { NO_STATES, stateWord, type StateText } from "@/utils/flow/stateWords";

import { useStateWords } from "./useStateWords";

/** The most common states, with words of our own where HA's are not to be had. */
const COMMON_STATES = ["on", "off"];

/** A state in HA's words ("Unter dem Horizont", "Geöffnet"); one without a word as it is. */
export function useStateText(): StateText {
  const { t } = useI18n();
  const lookup = useStateWords();

  return ({ state, of }) => {
    const isAttribute = of?.attribute !== undefined;
    if (!isAttribute && NO_STATES.includes(state)) return t(`picker.states.${state}`);

    const { words } = lookup.value;
    const word = of ? stateWord({ state, of, lookup: lookup.value }) : null;
    if (word !== null) return word;

    const isCommon = COMMON_STATES.includes(state);
    const isUnknown = of === undefined || Object.keys(words).length === 0;

    return isCommon && isUnknown ? t(`flow.choices.${state}`) : state;
  };
}
