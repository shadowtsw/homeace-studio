import { computed, ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useAttributeText } from "@/composables/texts/useAttributeText";
import { useStateText } from "@/composables/texts/useStateText";
import { useStateWords } from "@/composables/texts/useStateWords";
import { useLookupsStore } from "@/stores/lookupsStore";
import type { ChipEdit, ChoiceOption, ConfigPath, ValueEditor } from "@/types/editor";
import type { SegmentedOption } from "@/types/segmented";
import {
  listValue,
  numberValue,
  selectedValues,
  startValueOf,
  timeValue,
  typedValue,
} from "@/utils/flow/editValue";
import { stateSuggestions } from "@/utils/flow/stateSuggestions";
import { hasPunctuation } from "@/utils/flow/sentence";
import { NO_STATES, stateOfWord } from "@/utils/flow/stateWords";
import { toggleItem } from "@/utils/list";

import { useAttributeChoices } from "./useAttributeChoices";
import { useDurationInput } from "./useDurationInput";
import { useRowsInput } from "./useRowsInput";
import { useValuesInput } from "./useValuesInput";

/** Editors whose value is chosen from something; the others have a field to type into. */
const PICKING: ValueEditor["type"][] = ["entity", "area", "choice", "boolean", "values"];
/** Menus without a config path ("Aktion hinzufügen") from this length get the wide two-column form. */
const LONG_MENU = 8;
const LINE_BREAK = /[\r\n]/;
const SENSOR_PREFIX = "sensor.";

type UseChipEditorValueOptions = {
  edit: Ref<ChipEdit>;
  /** The new value (undefined removes it), and its place in the config. */
  onApply: (options: { value: unknown; path: ConfigPath }) => void;
  /** A whole area instead of entities, at the target's area path. */
  onApplyArea: (options: { areaPath: ConfigPath; areaId: string }) => void;
  onClose: () => void;
};

/**
 * The value in the chip editor: picked from a list (entities, areas, fixed choices, yes/no) or
 * typed (text, number, time, duration, template), and what "Übernehmen" sends.
 */
export function useChipEditorValue({
  edit,
  onApply,
  onApplyArea,
  onClose,
}: UseChipEditorValueOptions) {
  const { t } = useI18n();
  const lookups = useLookupsStore();
  const attributeText = useAttributeText();
  const stateText = useStateText();
  const stateWords = useStateWords();

  // The way the value is given, where there are several: a number, or an entity's
  const variantKey = ref(edit.value.variant ?? "");
  const variants = computed((): SegmentedOption<string>[] =>
    (edit.value.variants ?? []).map(({ key, label }) => ({ value: key, label })),
  );
  const variant = computed(() =>
    edit.value.variants?.find((item) => item.key === variantKey.value),
  );
  const path = computed(() => variant.value?.path ?? edit.value.path);

  // What the editor looks like
  const editor = computed(() => variant.value?.editor ?? edit.value.editor);
  /** The entity picker needs the room, so a popover that may show it has it from the start. */
  const isWide = computed(() =>
    [editor.value, ...(edit.value.variants ?? []).map((item) => item.editor)].some(
      ({ type }) => type === "entity",
    ),
  );
  const isLongMenu = computed(
    () =>
      edit.value.path.length === 0 &&
      editor.value.type === "choice" &&
      editor.value.options.length > LONG_MENU,
  );
  // A one-line field drops the line breaks of its text, whatever HA's selector says
  const isMultiline = computed(() => {
    const { value } = edit.value;
    const hasLineBreak = typeof value === "string" && LINE_BREAK.test(value);

    return editor.value.type === "text" && (editor.value.isMultiline || hasLineBreak);
  });
  const isMultiple = computed(() => {
    const current = editor.value;
    const canPickSeveral =
      current.type === "entity" || current.type === "area" || current.type === "choice";

    return canPickSeveral && current.isMultiple;
  });
  const isSingle = computed(() => editor.value.type === "values" && editor.value.isSingle === true);

  // The value being edited, or what HA takes without one, in the form each input needs
  const startValue = startValueOf(edit.value);
  const isPicking = PICKING.includes(edit.value.editor.type);
  // An empty text among several values would be one without a name
  const picked = isPicking ? selectedValues(startValue) : [];
  const isValues = edit.value.editor.type === "values";
  const selected = ref<string[]>(isValues ? picked.filter((value) => value !== "") : picked);
  const isTyped = !isPicking && startValue !== undefined && typeof startValue !== "object";
  const text = ref(isTyped ? String(startValue) : "");
  const { isAny, typed, toggleValue, toggleAny, addValue, addTyped } = useValuesInput({
    selected,
    startValue,
    isSingle: () => isSingle.value,
    meaningOf,
  });
  const { rows, setRow, addRow, removeRow, rowValues } = useRowsInput({
    editor: edit.value.editor,
    startValue,
  });
  const {
    duration,
    durationParts,
    direction,
    directions,
    isDurationOff,
    durationState,
    durationValue,
  } = useDurationInput({ edit: edit.value });
  const inputAtStart = inputState();

  const attributes = useAttributeChoices(
    computed(() => (editor.value.type === "values" ? editor.value.attributeOf : undefined)),
  );
  const byLabel = (first: ChoiceOption, second: ChoiceOption): number =>
    first.label.localeCompare(second.label);

  /** Entities, areas and fixed choices are picked from a list; everything else is typed. */
  const listOptions = computed((): ChoiceOption[] | null => {
    const current = editor.value;

    // Entities have their own picker (EntityPicker).
    if (current.type === "entity") return null;

    if (current.type === "area") {
      return lookups.areas.map((area) => ({ value: area.areaId, label: area.name }));
    }

    if (current.type === "choice") return current.options;

    if (current.type === "boolean") {
      return [
        { value: "true", label: t("detail.yes") },
        { value: "false", label: t("detail.no") },
      ];
    }

    return null;
  });

  const suggestions = computed((): ChoiceOption[] => {
    const current = editor.value;

    if (current.type !== "values") return [];
    if (current.attributeOf) return attributes.value.map(toOption).sort(byLabel);

    const { suggestions: own = [], stateOf, hiddenStates: hidden, isOwnOnly } = current;
    const { entities } = lookups;
    const lookup = stateWords.value;
    const states = stateOf
      ? stateSuggestions({ of: stateOf, entities, lookup, hidden, isOwnOnly })
      : [];

    return [...own, ...states].map(toOption);
  });

  /** The chosen values of a "values" editor. */
  const chosen = computed((): ChoiceOption[] => selected.value.map(toOption));

  /** A state or an attribute with its word; everything else (the ID of a trigger) as it is. */
  function toOption(value: string): ChoiceOption {
    const current = editor.value;
    if (current.type !== "values") return { value, label: value };

    const { stateOf, attributeOf, names } = current;
    if (names) return { value, label: names[value] ?? value };
    if (stateOf) return { value, label: stateText({ state: value, of: stateOf }) };
    if (attributeOf) return { value, label: attributeText({ attribute: value, of: attributeOf }) };

    return { value, label: value };
  }

  /** Who types the word of a state means the state, unless what they typed may be the state itself. */
  function meaningOf(input: string): string {
    if (suggestions.value.some((option) => option.value === input)) return input;

    const reads = (text: string): boolean => text.toLowerCase() === input.toLowerCase();
    const offered = suggestions.value.find((option) => reads(option.label));
    const of = editor.value.type === "values" ? editor.value.stateOf : undefined;
    if (!of) return offered?.value ?? input;

    const none = NO_STATES.find((state) => reads(stateText({ state, of })));
    const isSensor = of.entityIds.some((entityId) => entityId.startsWith(SENSOR_PREFIX));
    // Other states are HA's own; a sensor's state and the value of an attribute can be any text
    const isFree = of.attribute !== undefined || isSensor;
    const known = isFree ? null : stateOfWord({ word: input, of, lookup: stateWords.value });

    return offered?.value ?? none ?? known ?? input;
  }

  const isOn = (value: string): boolean => selected.value.includes(value);

  const inputType = computed(() => {
    const type = editor.value.type;

    if (type === "number") return "number";
    if (type === "time") return "time";
    if (type === "date") return "date";

    return "text";
  });

  const inputStep = computed(() => {
    const current = editor.value;

    if (current.type === "time") return 1;
    if (current.type === "number") return current.step ?? "any";

    return undefined;
  });

  const rowsAtStart = [...rows.value];
  /** Why HA would refuse what is typed; shown instead of applying it. What was there before may stay. */
  const problem = computed((): string | null => {
    const isSentence = editor.value.type === "rows" && editor.value.isSentence === true;
    const typedRows = rows.value.filter((row) => !rowsAtStart.includes(row));

    return isSentence && typedRows.some((row) => hasPunctuation(row.trim()))
      ? t("flow.edit.noPunctuation")
      : null;
  });

  const canRemove = computed(() => edit.value.isRemovable && edit.value.value !== undefined);
  const needsApply = computed(
    () => (listOptions.value === null && editor.value.type !== "entity") || isMultiple.value,
  );

  function apply(value: unknown): void {
    onApply({ value, path: path.value });
  }

  /** Everything the inputs hold, to tell whether the user changed anything. */
  function inputState(): string {
    // A number field turns its text into a number; the order of a list says nothing
    const picked = [...selected.value].sort();
    const inputs = [picked, String(text.value), durationState(), rows.value, isAny.value];

    return JSON.stringify([variantKey.value, typed.value.trim(), ...inputs]);
  }

  function pick(value: string): void {
    if (isMultiple.value) {
      selected.value = toggleItem({ items: selected.value, item: value });
      return;
    }

    // Chosen already: it stays as it is written, e.g. as a number
    if (selected.value.includes(value)) {
      onClose();
      return;
    }

    apply(editor.value.type === "boolean" ? value === "true" : value);
  }

  /** One of several is marked; where there is only one it is taken at once. */
  function pickSuggestion(value: string): void {
    if (!isSingle.value) {
      toggleValue(value);
      return;
    }

    addValue(value);
    applyInput();
  }

  /** Enter in the field for another value: adds it, or applies when there is none to add. */
  function enterTyped(): void {
    if (!addTyped() || isSingle.value) applyInput();
  }

  function pickArea(areaId: string): void {
    const current = editor.value;

    if (current.type === "entity" && current.areaPath) {
      onApplyArea({ areaPath: current.areaPath, areaId });
    }
  }

  function applyInput(): void {
    // Nothing changed: the value stays exactly as it is written, or not set
    const isUnchanged = startValue !== undefined && inputState() === inputAtStart;
    const value = inputValue();
    // A required field cannot be emptied, and nothing given in another way leaves it as it is
    const isOtherWay = variantKey.value !== (edit.value.variant ?? "");
    const isMissing = value === undefined && (!edit.value.isRemovable || isOtherWay);

    if (isUnchanged || isMissing) {
      onClose();
      return;
    }
    if (problem.value) return;

    apply(value);
  }

  function inputValue(): unknown {
    const current = editor.value;

    if (current.type === "values") return valuesValue(current.hasAny === true);
    if (current.type === "rows") {
      const isTyped = current.input === "text";
      return listValue({ selected: rowValues(current.input), original: edit.value.value, isTyped });
    }
    if (isMultiple.value)
      return listValue({ selected: selected.value, original: edit.value.value });
    if (current.type === "number") return numberValue(text.value);
    if (current.type === "time") return timeValue(text.value);
    if (current.type === "duration") return durationValue();

    return typedValue({ input: String(text.value), original: edit.value.value });
  }

  /** The chosen values; what still stands in the field for another one counts as well. */
  function valuesValue(hasAny: boolean): unknown {
    addTyped();

    if (hasAny && isAny.value) return null;

    return listValue({ selected: selected.value, original: edit.value.value, isTyped: true });
  }

  return {
    editor,
    problem,
    variantKey,
    variants,
    isWide,
    isLongMenu,
    isMultiline,
    isMultiple,
    isSingle,
    selected,
    text,
    duration,
    durationParts,
    direction,
    directions,
    isDurationOff,
    listOptions,
    suggestions,
    isOn,
    chosen,
    isAny,
    typed,
    toggleValue,
    toggleAny,
    addTyped,
    enterTyped,
    rows,
    setRow,
    addRow,
    removeRow,
    inputType,
    inputStep,
    canRemove,
    needsApply,
    pick,
    pickSuggestion,
    pickArea,
    applyInput,
  };
}
