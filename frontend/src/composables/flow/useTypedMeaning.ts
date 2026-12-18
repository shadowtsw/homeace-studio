import { useAttributeText } from "@/composables/texts/useAttributeText";
import { useStateText } from "@/composables/texts/useStateText";
import { useStateWords } from "@/composables/texts/useStateWords";
import type { ValueEditor } from "@/types/editor";
import { attributeOfWord, isFreeState, NO_STATES, stateOfWord } from "@/utils/flow/stateWords";

/** Attributes any entity can have, with names of our own (`flow.attributes`). */
const COMMON_ATTRIBUTES = [
  "friendly_name",
  "supported_features",
  "icon",
  "device_class",
  "unit_of_measurement",
  "attribution",
  "entity_picture",
  "assumed_state",
];

/**
 * What somebody means who types a word of the UI language into a value window: the state ("Erkannt" is
 * on) or the attribute ("Lüftermodus" is fan_mode). Null when HA has no such word there, or where the
 * text may be the value itself (the state of a sensor, the value of an attribute).
 */
export function useTypedMeaning() {
  const stateText = useStateText();
  const attributeText = useAttributeText();
  const stateWords = useStateWords();

  return ({ input, editor }: { input: string; editor: ValueEditor }): string | null => {
    if (editor.type !== "values") return null;
    const { stateOf, attributeOf } = editor;
    const reads = (text: string): boolean => text.toLowerCase() === input.toLowerCase();
    const lookup = stateWords.value;

    if (attributeOf) {
      const common = COMMON_ATTRIBUTES.find((attribute) =>
        reads(attributeText({ attribute, of: attributeOf })),
      );

      return attributeOfWord({ word: input, of: attributeOf, lookup }) ?? common ?? null;
    }
    if (!stateOf) return null;

    const none = NO_STATES.find((state) => reads(stateText({ state, of: stateOf })));
    // Other states are HA's own; a sensor's state and the value of an attribute can be any text
    const known = isFreeState(stateOf) ? null : stateOfWord({ word: input, of: stateOf, lookup });

    return none ?? known;
  };
}
