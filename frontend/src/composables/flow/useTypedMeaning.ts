import { useAttributeText } from "@/composables/texts/useAttributeText";
import { useStateText } from "@/composables/texts/useStateText";
import { useStateWords } from "@/composables/texts/useStateWords";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { ChoiceOption, ValueEditor } from "@/types/editor";
import { stateSuggestions } from "@/utils/flow/stateSuggestions";
import {
  attributeOfWord,
  isFreeState,
  isPlainText,
  NO_STATES,
  stateOfWord,
} from "@/utils/flow/stateWords";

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

type TypedMeaningOptions = {
  input: string;
  editor: ValueEditor;
  /** What the window offers by name; only for what is no state (attributes, tags, trigger IDs). */
  offers?: ChoiceOption[];
};

/**
 * What somebody means who types a word of the UI language into a value window: the state ("Erkannt" is
 * on) or the attribute ("Lüftermodus" is fan_mode). What the thing itself says it can be comes first.
 * Null when HA has no such word there, or where the text is the value itself (a text helper, an
 * attribute).
 */
export function useTypedMeaning() {
  const stateText = useStateText();
  const attributeText = useAttributeText();
  const stateWords = useStateWords();
  const lookups = useLookupsStore();

  return ({ input, editor, offers = [] }: TypedMeaningOptions): string | null => {
    if (editor.type !== "values") return null;
    const { stateOf, attributeOf } = editor;
    const reads = (text: string): boolean => text.toLowerCase() === input.toLowerCase();
    const lookup = stateWords.value;

    if (!stateOf) {
      if (offers.some((option) => option.value === input)) return input;
      const named = offers.find((option) => reads(option.label));
      if (named) return named.value;
    }
    if (attributeOf) {
      const common = COMMON_ATTRIBUTES.find((attribute) =>
        reads(attributeText({ attribute, of: attributeOf })),
      );

      return attributeOfWord({ word: input, of: attributeOf, lookup }) ?? common ?? null;
    }
    if (!stateOf) return null;

    const { hiddenStates: hidden, isOwnOnly } = editor;
    const { entities } = lookups;
    const own = stateSuggestions({ of: stateOf, entities, lookup, hidden, isOwnOnly });
    if (own.includes(input)) return input;

    const isMeant = (state: string): boolean => reads(stateText({ state, of: stateOf }));
    const isText = isPlainText(stateOf);
    // A text helper without a text offers `unknown`; who types its word still means the word
    const isHelper = isText && stateOf.attribute === undefined;
    const named = isHelper ? undefined : own.find(isMeant);
    if (named !== undefined) return named;
    if (isText) return null;

    // Other states are HA's own; a sensor's can be any text
    const known = isFreeState(stateOf) ? null : stateOfWord({ word: input, of: stateOf, lookup });

    return NO_STATES.find(isMeant) ?? known;
  };
}
