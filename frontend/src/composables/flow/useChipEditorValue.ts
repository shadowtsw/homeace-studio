import { computed, reactive, ref, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { useLookupsStore } from "@/stores/lookupsStore";
import type { ChipEdit, ChoiceOption, ConfigPath } from "@/types/editor";
import {
  listValue,
  numberValue,
  selectedValues,
  timeValue,
  typedValue,
} from "@/utils/flow/editValue";
import { joinDuration, splitDuration } from "@/utils/flow/formatValue";
import { stateSuggestions } from "@/utils/flow/stateSuggestions";
import { toggleItem } from "@/utils/list";

/** Menus without a config path ("Aktion hinzufügen") from this length get the wide two-column form. */
const LONG_MENU = 8;
const LINE_BREAK = /[\r\n]/;

type UseChipEditorValueOptions = {
  edit: Ref<ChipEdit>;
  /** The new value; undefined removes it. */
  onApply: (value: unknown) => void;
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
  const { t, te } = useI18n();
  const lookups = useLookupsStore();

  // What the editor looks like
  const editor = computed(() => edit.value.editor);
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

  // The value being edited, in the form each input needs
  const selected = ref<string[]>(selectedValues(edit.value.value));
  const isPlainValue = edit.value.value !== undefined && typeof edit.value.value !== "object";
  const text = ref(isPlainValue ? String(edit.value.value) : "");
  const duration = reactive(
    splitDuration(edit.value.value) ?? { hours: 0, minutes: 0, seconds: 0 },
  );
  const inputAtStart = inputState();

  const choiceLabel = (value: string): string =>
    te(`flow.choices.${value}`) ? t(`flow.choices.${value}`) : value;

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

    if (current.type !== "text" || !current.stateOf) return [];

    const states = stateSuggestions({ entityIds: current.stateOf, entities: lookups.entities });

    return states.map((state) => ({ value: state, label: choiceLabel(state) }));
  });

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

  const canRemove = computed(() => edit.value.isRemovable && edit.value.value !== undefined);
  const needsApply = computed(
    () => (listOptions.value === null && editor.value.type !== "entity") || isMultiple.value,
  );

  /** Everything the inputs hold, to tell whether the user changed anything. */
  function inputState(): string {
    // A number field turns its text into a number; the order of a list says nothing
    const chosen = [...selected.value].sort();
    const { hours, minutes, seconds } = duration;

    return JSON.stringify([chosen, String(text.value), hours || 0, minutes || 0, seconds || 0]);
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

    onApply(editor.value.type === "boolean" ? value === "true" : value);
  }

  function pickSuggestion(value: string): void {
    text.value = value;
    applyInput();
  }

  function pickArea(areaId: string): void {
    const current = editor.value;

    if (current.type === "entity" && current.areaPath) {
      onApplyArea({ areaPath: current.areaPath, areaId });
    }
  }

  function applyInput(): void {
    // Nothing changed: the value stays exactly as it is written
    const isSet = edit.value.value !== undefined;
    const isUnchanged = isSet && inputState() === inputAtStart;
    const value = inputValue();
    // A required field cannot be emptied; keep it as it is.
    const isMissing = value === undefined && !edit.value.isRemovable;

    if (isUnchanged || isMissing) {
      onClose();
      return;
    }

    onApply(value);
  }

  function inputValue(): unknown {
    const current = editor.value;

    if (isMultiple.value)
      return listValue({ selected: selected.value, original: edit.value.value });
    if (current.type === "number") return numberValue(text.value);
    if (current.type === "time") return timeValue(text.value);
    if (current.type === "duration") {
      return joinDuration({
        hours: duration.hours || 0,
        minutes: duration.minutes || 0,
        seconds: duration.seconds || 0,
        original: edit.value.value,
      });
    }

    return typedValue({ input: String(text.value), original: edit.value.value });
  }

  return {
    editor,
    isLongMenu,
    isMultiline,
    isMultiple,
    selected,
    text,
    duration,
    listOptions,
    suggestions,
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
