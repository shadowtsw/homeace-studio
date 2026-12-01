import { useI18n } from "vue-i18n";

import { formatWithUnit } from "@/utils/formatNumber";
import { NO_STATES, stateWord, type StateText } from "@/utils/flow/stateWords";

import { useStateWords } from "./useStateWords";

/** The most common states, with words of our own where HA's are not to be had. */
const COMMON_STATES = ["on", "off"];

/**
 * A state as people read it: in HA's words ("Unter dem Horizont", "Geöffnet"), "nicht erreichbar",
 * "21,3 °C" with the number in the UI language.
 */
export function useStateText(): StateText {
  const { t, locale } = useI18n();
  const lookup = useStateWords();

  return ({ state, of, unit = null }) => {
    const isAttribute = of?.attribute !== undefined;
    if (!isAttribute && NO_STATES.includes(state)) return t(`picker.states.${state}`);

    const { words } = lookup.value;
    const word = of ? stateWord({ state, of, lookup: lookup.value }) : null;
    if (word !== null) return word;

    const isCommon = COMMON_STATES.includes(state);
    const isUnknown = of === undefined || Object.keys(words).length === 0;
    if (isCommon && isUnknown) return t(`flow.choices.${state}`);
    if (!unit) return state;

    return formatWithUnit({
      value: state,
      unit,
      locale: locale.value,
      percent: (value) => t("common.percent", { value }),
    });
  };
}
