import { computed, type ComputedRef, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useStateText } from "@/composables/texts/useStateText";
import { useStateWords } from "@/composables/texts/useStateWords";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { StateSource, ValuesEditorKind } from "@/types/editor";
import { thingKeyOf } from "@/utils/blueprints/ingredientText";
import { missingOptionOf } from "@/utils/flow/knownOptions";
import { kindsOf, knownStates } from "@/utils/flow/knownStates";
import { stateSuggestions } from "@/utils/flow/stateSuggestions";
import { isFreeState, isPlainText, isWordOnly, NO_STATES } from "@/utils/flow/stateWords";
import { capitalize } from "@/utils/text";

import { useKnownOptions } from "./useKnownOptions";
import { useTypedMeaning } from "./useTypedMeaning";

/** Up to this many states are named in the line; more stand under "Vorschläge". */
const MAX_NAMED = 3;
/**
 * HA reads a helper named as the state as "what the helper says"; an ingredient's marker stands for
 * the value of a blueprint's user. Neither is a word.
 */
const REFERENCE = /^(homeace_input|input_(select|text|number|boolean|datetime))\./;

export type StateWordNote = {
  text: string;
  /** HA stops here when it runs: said in the colour of a warning. */
  isWarning?: boolean;
  /** A stored word that stands for a state: one click puts the state in its place. */
  replace?: { from: string; to: string; text: string };
};

type UseStateWordNoteOptions = {
  editor: Ref<ValuesEditorKind>;
  /** The chosen values, as they are sent. */
  chosen: Ref<string[]>;
  /** What stands in the field for another one. */
  typed: Ref<string>;
};

/**
 * The line under the field of a state window when a value is a word and no state HA compares with
 * (0.17.0, Fund 43): what is typed goes into the config as it is, and a stored word gets its state on
 * a click. Only said, never refused: HA takes any text.
 */
export function useStateWordNote({ editor, chosen, typed }: UseStateWordNoteOptions): {
  /** The window is about states, so the line has its room from the start. */
  isChecked: ComputedRef<boolean>;
  note: ComputedRef<StateWordNote | null>;
} {
  const { t, locale } = useI18n();
  const lookups = useLookupsStore();
  const stateText = useStateText();
  const stateWords = useStateWords();
  const typedMeaning = useTypedMeaning();
  const isOptionsOnly = useKnownOptions(editor);

  const source = computed((): StateSource | null => {
    const { stateOf } = editor.value;
    return stateOf && !isPlainText(stateOf) ? stateOf : null;
  });
  const known = computed(() =>
    source.value
      ? knownStates({ of: source.value, entities: lookups.entities, lookup: stateWords.value })
      : null,
  );

  const quoted = (text: string): string => t("common.quoted", { text });

  /** "Ein Bewegungsmelder kennt nur „Erkannt“ und „Frei“." */
  function knownText(of: StateSource): string {
    const { entities } = lookups;
    const usual = stateSuggestions({ of, entities, lookup: stateWords.value, hidden: NO_STATES });
    const words = [...new Set(usual.map((state) => quoted(stateText({ state, of }))))];
    if (words.length === 0 || words.length > MAX_NAMED) {
      const heading = isOptionsOnly.value ? "flow.edit.options" : "flow.edit.suggestions";
      return t("stateWord.seeSuggestions", { suggestions: quoted(t(heading)) });
    }

    const states = new Intl.ListFormat(locale.value, { type: "conjunction" }).format(words);
    const kinds = kindsOf({ of, entities });
    const key = kinds.length === 1 && kinds[0] ? thingKeyOf(kinds[0]) : null;

    return key
      ? t("stateWord.thingKnows", { thing: capitalize(t(key)), states })
      : t("stateWord.onlyThese", { states });
  }

  function noteOf({ value, isTyped }: { value: string; isTyped: boolean }): StateWordNote | null {
    const of = source.value;
    const states = known.value;
    if (!of || value === "" || REFERENCE.test(value)) return null;
    if (states?.includes(value) || NO_STATES.includes(value)) return null;

    const reads = (text: string): boolean => text.toLowerCase() === value.toLowerCase();
    const meant =
      states?.find((state) => reads(stateText({ state, of }))) ??
      typedMeaning({ input: value, editor: editor.value });
    if (meant !== null && meant !== value) {
      // Where nobody can list the states, "Unbekannt" may be one: said when typed, kept when stored
      const isGuess = states === null && NO_STATES.includes(meant);
      if (isGuess && isTyped) {
        return { text: t("stateWord.savedAsState", { state: meant, text: value }) };
      }
      // Typed, any other word becomes its state by itself
      if (isGuess || isTyped || isFreeState(of)) return null;
      const word = stateText({ state: meant, of });

      return {
        text: t("stateWord.notState", { text: value }),
        replace: {
          from: value,
          to: meant,
          text: t("stateWord.replace", { word, state: meant }),
        },
      };
    }

    const saved = t("stateWord.savedAs", { text: value });
    if (states) return { text: `${saved} ${knownText(of)}` };

    // Nobody can list the states here, so only a word HA shows for some other thing is suspicious; a
    // sensor can say any word itself
    return !isFreeState(of) && isWordOnly({ text: value, lookup: stateWords.value })
      ? { text: `${saved} ${t("stateWord.statesUnknown")}` }
      : null;
  }

  /** An action whose value a target does not have: said first, HA stops there. */
  function missingNote(): StateWordNote | null {
    const of = source.value;
    if (!of || !editor.value.isOwnOnly) return null;

    const value = typed.value.trim() || chosen.value[0];
    const missing = missingOptionOf({ value, of, entities: lookups.entities });
    if (!missing) return null;

    const word = stateText({ state: missing.value, of });
    return {
      text: t("flow.optionMissing", { value: word, name: missing.name }),
      replace: noteOf({ value: missing.value, isTyped: false })?.replace,
      isWarning: true,
    };
  }

  const note = computed((): StateWordNote | null => {
    const gap = missingNote();
    if (gap) return gap;

    const now = noteOf({ value: typed.value.trim(), isTyped: true });
    if (now) return now;

    const notes = chosen.value.map((value) => noteOf({ value, isTyped: false }));
    return notes.find((item) => item !== null) ?? null;
  });

  return { isChecked: computed(() => source.value !== null), note };
}
